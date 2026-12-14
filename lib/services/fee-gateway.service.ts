import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import prisma from "@/lib/prisma";
import {
  formatBillingMonthLabel, generateReceiptNumber, getDueDateForBillingMonth, initiateStudentFeePayment,
} from "./fee.service";
import { logAudit } from "./audit.service";
import { dispatchNotifications, queueFeeNotification } from "./notification.service";

const linksApi = "https://api.razorpay.com/v1/payment_links";
const linkSchema = z.object({
  reference_id: z.string(),
  id: z.string().startsWith("plink_"),
  status: z.string(),
  amount: z.number().int(),
  currency: z.string(),
  short_url: z.string().url(),
  upi_link: z.boolean(),
});

type ProviderLink = z.infer<typeof linkSchema>;

function providerRequest(path: string, options: RequestInit = {}) {
  const credentials = Buffer.from(`${process.env.RAZORPAY_KEY_ID}:${process.env.RAZORPAY_KEY_SECRET}`).toString("base64");
  return fetch(linksApi + path, {
    ...options,
    headers: { Authorization: `Basic ${credentials}`, "Content-Type": "application/json" },
    cache: "no-store", signal: AbortSignal.timeout(10000),
  });
}

async function findProviderLink(reference: string): Promise<ProviderLink | undefined> {
  const res = await providerRequest(`?reference_id=${encodeURIComponent(reference)}`);
  if (!res.ok) throw new Error("Could not check your existing payment link. Please try again.");
  const { payment_links } = z.object({ payment_links: z.array(linkSchema) }).parse(await res.json());
  return payment_links.find((item) => item.reference_id === reference);
}

export async function createFeeCheckout(studentId: string, billingMonth: string) {
  const fee = await initiateStudentFeePayment(studentId, billingMonth);
  if (!fee.gatewayEnabled) throw new Error("Automatic UPI verification is unavailable.");
  const amountPaise = Math.round(fee.amount * 100);
  if (!Number.isSafeInteger(amountPaise) || amountPaise < 100 || amountPaise > 2147483647) {
    throw new Error("This fee amount cannot be processed by the payment gateway.");
  }
  const latest = await prisma.feeGatewayLink.findFirst({
    where: { studentId, billingMonth }, orderBy: { createdAt: "desc" },
  });
  if (latest?.paymentId) throw new Error("A payment was already received. Refresh Fees to check its status.");
  // Only replace a link after the merchant API confirms it expired/cancelled, or
  // confirms it was never created. A delayed webhook must not invite a second payment.
  let previousReference = "";
  let candidate = latest;
  if (latest && (latest.expiresAt.getTime() <= Date.now() || latest.amountPaise !== amountPaise)) {
    const previous = await findProviderLink(latest.reference);
    if (previous && !["expired", "cancelled"].includes(previous.status)) {
      throw new Error(previous.status === "paid"
        ? "Payment received. Refresh Fees shortly to download your receipt."
        : "An earlier checkout is still open. Try again after it expires (about 20 minutes).");
    }
    previousReference = latest.reference;
    candidate = null;
  }
  if (!candidate) {
    // Concurrent requests, including retries after a server timeout, share both
    // the same DB row and the provider-enforced unique reference.
    const reference = "ml_" + createHash("sha256").update(JSON.stringify([studentId, billingMonth, previousReference])).digest("hex").slice(0, 32);
    candidate = await prisma.feeGatewayLink.upsert({
      where: { reference }, update: {},
      create: { reference, studentId, billingMonth, amountPaise, expiresAt: new Date(Date.now() + 20 * 60_000) },
    });
  }
  if (candidate.amountPaise !== amountPaise) throw new Error("Your monthly fee has changed. Reopen checkout.");
  if (candidate.checkoutUrl) return candidate.checkoutUrl;

  const res = await providerRequest("/", {
    method: "POST",
    body: JSON.stringify({
      reference_id: candidate.reference, amount: amountPaise, currency: "INR", upi_link: true,
      accept_partial: false, expire_by: Math.floor(candidate.expiresAt.getTime() / 1000),
      description: `Mindora tuition · ${fee.label}`,
    }),
  });
  const link = res.ok ? linkSchema.parse(await res.json()) : await findProviderLink(candidate.reference);
  if (!link || link.reference_id !== candidate.reference || link.amount !== amountPaise ||
      !link.upi_link || link.currency !== "INR" || link.status !== "created" ||
      new URL(link.short_url).protocol !== "https:") {
    throw new Error("A payable UPI link could not be confirmed. Check your payment status before retrying.");
  }
  await prisma.feeGatewayLink.update({
    where: { reference: candidate.reference }, data: { providerId: link.id, checkoutUrl: link.short_url },
  });
  return link.short_url;
}

export function isSignedFeeWebhook(body: string, signature: string | null, secret: string) {
  if (!secret || !signature || !/^[0-9a-f]{64}$/i.test(signature)) return false;
  const expected = createHmac("sha256", secret).update(body).digest();
  return timingSafeEqual(expected, Buffer.from(signature, "hex"));
}

const paidSchema = z.object({
  event: z.literal("payment_link.paid"),
  payload: z.object({
    payment_link: z.object({ entity: z.object({
      id: z.string(), reference_id: z.string().nullish(), amount: z.number(), amount_paid: z.number(),
      currency: z.string(), upi_link: z.boolean(), status: z.string(), order_id: z.string().optional().nullable(),
    }) }),
    payment: z.object({ entity: z.object({
      id: z.string().startsWith("pay_"), amount: z.number(), currency: z.string(), status: z.string(),
      method: z.string(), created_at: z.number(), order_id: z.string().optional().nullable(),
      captured: z.boolean(), amount_refunded: z.number().optional(), acquirer_data: z.object({ rrn: z.string().nullish() }).passthrough().nullish(),
    }) }),
  }),
});

export async function applyPaidFeeWebhook(event: unknown) {
  const { payload } = paidSchema.parse(event);
  const link = payload.payment_link.entity;
  const capture = payload.payment.entity;
  if (!link.reference_id?.startsWith("ml_")) return;
  const reference = link.reference_id;
  const ids = await prisma.$transaction(async (tx) => {
    const local = await tx.feeGatewayLink.findUnique({ where: { reference } });
    if (!local) return [];
    if (local.providerId && local.providerId !== link.id) throw new Error("Unexpected gateway link identifier.");
    const claimed = await tx.feeGatewayLink.updateMany({
      where: { reference, paymentId: null }, data: { paymentId: capture.id, providerId: link.id },
    });
    if (!claimed.count) return [];
    const matches = link.status === "paid" && link.upi_link && link.currency === "INR" &&
      capture.currency === "INR" && capture.status === "captured" && capture.captured &&
      capture.method === "upi" && !capture.amount_refunded &&
      capture.order_id === link.order_id &&
      [link.amount, link.amount_paid, capture.amount].every((a) => a === local.amountPaise);
    const key = { studentId: local.studentId, billingMonth: local.billingMonth };
    let notificationIds: string[] = [];
    let needsReview = !matches;
    if (matches) {
      const amount = local.amountPaise / 100;
      const payment = await tx.feePayment.upsert({
        where: { studentId_billingMonth: key }, update: {},
        create: { ...key, amount, dueDate: getDueDateForBillingMonth(key.billingMonth) },
      });
      const now = new Date();
      const receiptNumber = payment.receiptNumber || generateReceiptNumber(key.billingMonth);
      const changed = await tx.feePayment.updateMany({
        where: { id: payment.id, status: { not: "VERIFIED" } },
        data: {
          amount, status: "VERIFIED", receiptNumber, paymentMethod: "Razorpay UPI",
          paidAt: new Date(capture.created_at * 1000), verifiedAt: now, verifiedBy: null,
          utrReference: capture.acquirer_data?.rrn || capture.id, notes: null,
        },
      });
      if (changed.count) {
        needsReview = payment.status === "SUBMITTED" && payment.paymentMethod === "Cash";
        notificationIds = await queueFeeNotification(tx, {
          paymentId: payment.id, studentId: key.studentId, event: "APPROVED", eventKey: capture.id,
          detail: `Your UPI payment of INR ${amount} for ${formatBillingMonthLabel(key.billingMonth)} was received. Download receipt ${receiptNumber} from Fees in your student account.`,
        });
      } else {
        // Cash or a different capture may have already settled this cycle.
        needsReview = payment.amount !== amount || !payment.utrReference ||
          ![capture.id, capture.acquirer_data?.rrn].includes(payment.utrReference);
      }
    }
    if (needsReview) {
      await tx.feeGatewayLink.update({ where: { reference }, data: { needsReview: true } });
    }
    await logAudit({
      actorRole: "SYSTEM", action: needsReview ? "FEE_GATEWAY_REVIEW_REQUIRED" : "FEE_GATEWAY_CONFIRMED",
      entityType: "FeeGatewayLink", entityId: reference,
      newValue: { ...key, providerId: link.id, paymentId: capture.id, amountPaise: capture.amount, currency: capture.currency },
    }, tx);
    return notificationIds;
  });
  await dispatchNotifications(ids);
}

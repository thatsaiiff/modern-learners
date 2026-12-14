import { NextResponse } from "next/server";
import { applyPaidFeeWebhook, isSignedFeeWebhook } from "@/lib/services/fee-gateway.service";

export async function POST(req: Request) {
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
  if (!secret) return NextResponse.json({ error: "Gateway unavailable" }, { status: 503 });
  const body = await req.text();
  if (!isSignedFeeWebhook(body, req.headers.get("x-razorpay-signature"), secret)) {
    return NextResponse.json({ error: "Invalid signature" }, { status: 401 });
  }
  try {
    const event = JSON.parse(body);
    if (event.event === "payment_link.paid") await applyPaidFeeWebhook(event);
    return NextResponse.json({ received: true });
  } catch (error) {
    console.error("Razorpay fee event could not be processed", error instanceof Error ? error.name : "unknown");
    return NextResponse.json({ error: "Processing incomplete" }, { status: 503 });
  }
}

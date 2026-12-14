"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowDownToLine,
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Banknote,
  Check,
  ChevronRight,
  Clock3,
  Copy,
  FileText,
  QrCode,
  Receipt,
  Search,
  ShieldCheck,
  Wallet,
  X,
} from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { ErrorState } from "@/components/ui/error-state";
import { LoadingState } from "@/components/ui/loading-state";
import { useToast } from "@/components/ui/toast";
import type {
  FeePaymentInitiation,
  StudentFeeCycleView,
  StudentFeeOverview,
} from "@/lib/services/fee.service";
import "./fee-wallet.css";

const day = new Intl.DateTimeFormat("en-IN", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "Asia/Kolkata",
});

const money = (amount: number, currency: string) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency,
    maximumFractionDigits: 2,
    minimumFractionDigits: 0,
  }).format(amount);

const methods = ["Google Pay", "PhonePe", "UPI QR", "Other UPI"] as const;
type UpiMethod = (typeof methods)[number];
type FeeFilter = "all" | "due" | "paid";

async function postFee<T>(path: string, body: object): Promise<T> {
  const response = await fetch(`/api/student/fees/${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await response.json();
  if (!response.ok || !data.success) throw new Error(data.error || "Please try again.");
  return data;
}

function cycleLabel(cycle: StudentFeeCycleView) {
  if (cycle.status === "SUBMITTED") return "Awaiting review";
  if (cycle.status === "VERIFIED") return "Paid";
  if (cycle.status === "REJECTED") return "Rejected";
  return cycle.isLate ? "Overdue" : "Upcoming";
}

function Checkout({
  payment,
  onClose,
  onReported,
}: {
  payment: FeePaymentInitiation;
  onClose: () => void;
  onReported: () => void;
}) {
  const toast = useToast();
  const [mode, setMode] = useState<"upi" | "cash">("upi");
  const [method, setMethod] = useState<UpiMethod>("Google Pay");
  const [reference, setReference] = useState("");
  const [showQr, setShowQr] = useState(false);
  const [showReport, setShowReport] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  function chooseMethod(value: UpiMethod) {
    setMethod(value);
    setShowQr(value === "UPI QR");
    setShowReport(true);
    setError("");
  }

  async function report() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await postFee("confirm", {
        billingMonth: payment.billingMonth,
        paymentMethod: mode === "cash" ? "Cash" : method,
        utrReference: mode === "cash" ? null : reference.trim() || null,
      });
      toast.success("Payment reported", "Your PDF receipt will appear here after approval.");
      onReported();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not send your report. Try again.");
    } finally {
      setBusy(false);
    }
  }

  async function openGateway() {
    setBusy(true);
    setError("");
    try {
      const data = await postFee<{ checkoutUrl: string }>("gateway", {
        billingMonth: payment.billingMonth,
      });
      window.location.assign(data.checkoutUrl);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Checkout is unavailable. Try again.");
      setBusy(false);
    }
  }

  return (
    <Modal
      isOpen
      onClose={onClose}
      dismissible={!busy}
      hideCloseButton={busy}
      title="Tuition checkout"
      className="fee-dialog"
      size="md"
    >
      <div className="fw-checkout">
        {/* Privacy-preserving header: exact rupee amount stays hidden until UPI/GPay/PhonePe opens */}
        <div className="fw-checkout-total">
          <div>
            <span>{payment.label}</span>
            <strong aria-label="Fee amount hidden until UPI app opens">••••</strong>
            <small className="fw-amount-hint">Amount shown in Google Pay / PhonePe / UPI app</small>
          </div>
          <div className="fw-payee">
            <strong>{payment.payeeName}</strong>
            <span>Due {day.format(new Date(payment.dueDate))}</span>
          </div>
        </div>

        <div className="fw-switch" role="group" aria-label="Payment type">
          {(["upi", "cash"] as const).map((value) => (
            <button
              key={value}
              type="button"
              disabled={busy}
              aria-pressed={mode === value}
              onClick={() => {
                setMode(value);
                setError("");
              }}
            >
              {value === "upi" ? <Wallet size={17} /> : <Banknote size={18} />}
              {value === "upi" ? "Pay by UPI" : "Paid in cash"}
            </button>
          ))}
        </div>

        {mode === "cash" ? (
          <section className="fw-cash">
            <Banknote size={28} />
            <h3>Report a cash payment</h3>
            <p>
              Use this after handing your monthly tuition fee to your teacher today. An admin will
              review and verify the payment.
            </p>
            <button type="button" className="fw-primary" disabled={busy} onClick={report}>
              <Check size={17} />
              {busy ? "Sending…" : "I have paid cash today"}
            </button>
          </section>
        ) : (
          <>
            {payment.gatewayEnabled && (
              <section className="fw-gateway">
                <div>
                  <ShieldCheck size={22} />
                  <div>
                    <strong>UPI checkout</strong>
                    <p>Get your receipt automatically when payment is confirmed.</p>
                  </div>
                </div>
                <button type="button" className="fw-primary" disabled={busy} onClick={openGateway}>
                  Continue to checkout <ArrowUpRight size={17} />
                </button>
              </section>
            )}

            <div className="fw-section-label">
              <h3>{payment.gatewayEnabled ? "Pay directly by UPI" : "Choose a payment app"}</h3>
            </div>

            <div className="fw-brands">
              <a
                href={payment.gpayUrl}
                aria-label="Pay with Google Pay"
                onClick={() => chooseMethod("Google Pay")}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/images/payments/google-pay.svg" alt="Google Pay" width="76" height="36" />
                <ArrowUpRight size={15} />
              </a>
              <a
                href={payment.phonePeUrl}
                aria-label="Pay with PhonePe"
                onClick={() => chooseMethod("PhonePe")}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/images/payments/phonepe.svg" alt="PhonePe" width="82" height="30" />
                <ArrowUpRight size={15} />
              </a>
            </div>

            <div className="fw-actions">
              <button
                type="button"
                className="fw-link"
                aria-expanded={showQr}
                onClick={() => (showQr ? setShowQr(false) : chooseMethod("UPI QR"))}
              >
                <QrCode size={16} />
                {showQr ? "Hide QR code" : "Scan QR code"}
              </button>
              <a className="fw-link" href={payment.upiUrl} onClick={() => chooseMethod("Other UPI")}>
                Other UPI app <ArrowUpRight size={15} />
              </a>
            </div>

            {showQr && (
              <div className="fw-qr">
                <div className="fw-qr-frame">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    width="168"
                    height="168"
                    src={payment.qrCodeDataUrl}
                    alt={`UPI QR for ${payment.payeeName}`}
                  />
                </div>
                <p>Scan with any UPI app to view amount and pay.</p>
              </div>
            )}

            <div className="fw-upi">
              <span>{payment.upiId}</span>
              <button
                type="button"
                aria-label="Copy UPI ID"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(payment.upiId);
                    toast.success("UPI ID copied");
                  } catch {
                    toast.info("UPI ID", payment.upiId);
                  }
                }}
              >
                <Copy size={16} />
              </button>
            </div>

            <button
              type="button"
              className="fw-disclosure"
              aria-expanded={showReport}
              onClick={() => setShowReport(!showReport)}
            >
              <span>Already paid directly? Report payment</span>
              <ChevronRight size={17} />
            </button>

            {showReport && (
              <form
                className="fw-report"
                onSubmit={(event) => {
                  event.preventDefault();
                  void report();
                }}
              >
                <label>
                  Payment method
                  <select
                    value={method}
                    onChange={(event) => setMethod(event.target.value as UpiMethod)}
                  >
                    {methods.map((m) => (
                      <option key={m}>{m}</option>
                    ))}
                  </select>
                </label>
                <label>
                  UPI reference (optional)
                  <input
                    value={reference}
                    maxLength={100}
                    onChange={(event) => setReference(event.target.value)}
                    placeholder="Transaction or UTR number"
                  />
                </label>
                <p>Your admin will verify this direct payment before issuing your receipt.</p>
                <button type="submit" className="fw-primary" disabled={busy}>
                  {busy ? "Sending…" : "Submit payment for review"}
                  <ArrowRight size={16} />
                </button>
              </form>
            )}
          </>
        )}

        {error && (
          <p className="fw-error" role="alert">
            {error}
          </p>
        )}
      </div>
    </Modal>
  );
}

export function StudentFeesView() {
  const toast = useToast();
  const [overview, setOverview] = useState<StudentFeeOverview | null>(null);
  const [error, setError] = useState("");
  const [payment, setPayment] = useState<FeePaymentInitiation | null>(null);
  const [opening, setOpening] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<FeeFilter>("all");

  const refresh = useCallback(async () => {
    try {
      const res = await fetch("/api/student/fees", { cache: "no-store" });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || "Try again.");
      setOverview(data.overview);
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Please try again.");
    }
  }, []);

  useEffect(() => {
    void refresh();
    const onReturn = () => {
      if (!document.hidden) void refresh();
    };
    document.addEventListener("visibilitychange", onReturn);
    window.addEventListener("pageshow", onReturn);
    return () => {
      document.removeEventListener("visibilitychange", onReturn);
      window.removeEventListener("pageshow", onReturn);
    };
  }, [refresh]);

  async function start(billingMonth: string) {
    setOpening(billingMonth);
    try {
      const data = await postFee<{ payment: FeePaymentInitiation }>("initiate", { billingMonth });
      setPayment(data.payment);
    } catch (err) {
      toast.error(
        "Could not open checkout",
        err instanceof Error ? err.message : "Please try again."
      );
    } finally {
      setOpening(null);
    }
  }

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const filteredCycles = useMemo(() => {
    if (!overview) return [];
    return overview.cycles.filter((c) => {
      if (statusFilter === "due" && c.status !== "PENDING" && c.status !== "REJECTED") {
        return false;
      }
      if (statusFilter === "paid" && c.status !== "VERIFIED" && c.status !== "SUBMITTED") {
        return false;
      }
      if (!normalizedQuery) return true;
      const haystack = [
        c.label,
        c.billingMonth,
        cycleLabel(c),
        c.status,
        c.receiptNumber ?? "",
        c.utrReference ?? "",
        c.paymentMethod ?? "",
        c.notes ?? "",
        day.format(new Date(c.dueDate)),
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(normalizedQuery);
    });
  }, [overview, statusFilter, normalizedQuery]);

  const filteredReceipts = useMemo(() => {
    if (!overview) return [];
    const approved = overview.receipts.filter((r) => r.status === "VERIFIED");
    if (statusFilter === "due") return [];
    if (!normalizedQuery) return approved;
    return approved.filter((r) => {
      const haystack = [
        r.label,
        r.billingMonth,
        r.receiptNumber,
        r.utrReference ?? "",
        r.paymentMethod ?? "",
        r.status,
        day.format(new Date(r.paidAt)),
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(normalizedQuery);
    });
  }, [overview, statusFilter, normalizedQuery]);

  if (error) {
    return (
      <ErrorState title="Could not load your fees" description={error} onRetry={() => void refresh()} />
    );
  }
  if (!overview) return <LoadingState label="Loading your fee wallet…" />;

  const payable = overview.cycles.filter((c) => c.canPay);
  const pending = overview.cycles.filter((c) => c.status === "SUBMITTED").length;
  const approvedCount = overview.receipts.filter((r) => r.status === "VERIFIED").length;
  const next = payable[0];
  const active = overview.feesActive && overview.hasConfiguredFee;
  const hasActiveFilter = normalizedQuery.length > 0 || statusFilter !== "all";

  return (
    <div className="fw-page">
      <Link className="fw-back" href="/student">
        <ArrowLeft size={15} /> Dashboard
      </Link>

      <div className="fw-heading">
        <div>
          <h1>Fee wallet</h1>
          <p>
            {overview.studentName} <span>·</span> {overview.className}
          </p>
        </div>
        <Wallet size={25} />
      </div>

      <section className="fw-hero" aria-label="Tuition account">
        <div className="fw-hero-content">
          <span className="fw-eyebrow">
            <span />
            Monthly tuition
          </span>
          <h2>
            {active
              ? next
                ? next.label
                : pending
                ? "Payment in review"
                : "All caught up"
              : "Fee schedule"}
          </h2>
          <p>
            {active
              ? next
                ? `Due ${day.format(new Date(next.dueDate))}`
                : pending
                ? "Your receipt will be ready after approval."
                : "No outstanding tuition payments."
              : overview.feesActive
              ? "Your teacher will set your monthly fee."
              : "Fee collection is paused."}
          </p>
          {active && next && (
            <button
              type="button"
              className="fw-hero-button"
              disabled={!!opening}
              onClick={() => start(next.billingMonth)}
            >
              {opening === next.billingMonth ? "Opening…" : "Pay tuition fee"}
              <ArrowRight size={16} />
            </button>
          )}
        </div>
        <div className="fw-art" aria-hidden="true">
          <i className="fw-orbit" />
          <i className="fw-satellite" />
          <i className="fw-moon" />
          <div className="fw-planet">
            <i />
            <b />
          </div>
          <i className="fw-stardust">✧</i>
        </div>
      </section>

      {/* Search Bar & Status Filter Chips */}
      <div className="fw-toolbar" role="region" aria-label="Filter fee cycles and receipts">
        <div className="fw-search-wrap">
          <Search size={16} className="fw-search-icon" aria-hidden="true" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search month, year, status, UTR, or ML-FEE receipt…"
            aria-label="Search monthly fee cycles and receipts"
            className="fw-search-input"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery("")}
              aria-label="Clear fee search"
              className="fw-search-clear"
            >
              <X size={16} />
            </button>
          )}
        </div>

        <div className="fw-filter-chips" role="group" aria-label="Filter fee status">
          {(
            [
              { key: "all", label: `All (${overview.cycles.length})` },
              { key: "due", label: `Due (${payable.length})` },
              { key: "paid", label: `Paid (${approvedCount + pending})` },
            ] as const
          ).map((chip) => (
            <button
              key={chip.key}
              type="button"
              aria-pressed={statusFilter === chip.key}
              onClick={() => setStatusFilter(chip.key)}
              className="fw-filter-chip"
            >
              {chip.label}
            </button>
          ))}
        </div>
      </div>

      <div className="fw-columns">
        <section className="fw-panel">
          <header>
            <div>
              <h2>Monthly statement</h2>
              <p>
                {payable.length} payable · {pending} awaiting review
              </p>
            </div>
            <Clock3 size={21} />
          </header>

          {filteredCycles.length ? (
            <ul>
              {filteredCycles.map((c) => (
                <li key={c.billingMonth}>
                  <div className="fw-row">
                    <span className="fw-calendar" aria-hidden="true">
                      {new Date(c.dueDate).toLocaleString("en-IN", {
                        month: "short",
                        timeZone: "UTC",
                      })}
                      <b>{new Date(c.dueDate).getUTCDate()}</b>
                    </span>
                    <div className="fw-row-body">
                      <strong>{c.label}</strong>
                      <span className={`fw-status fw-status-${c.status.toLowerCase()}`}>
                        {cycleLabel(c)}
                        {c.receiptNumber ? ` · ${c.receiptNumber}` : ""}
                      </span>
                    </div>
                    {c.canPay && active && (
                      <button
                        type="button"
                        className="fw-open"
                        disabled={!!opening}
                        aria-label={`View payment options for ${c.label}`}
                        onClick={() => start(c.billingMonth)}
                      >
                        {opening === c.billingMonth ? "…" : "Pay"}
                        <ChevronRight size={15} />
                      </button>
                    )}
                  </div>
                  {c.notes && c.status === "REJECTED" && <p className="fw-note">{c.notes}</p>}
                </li>
              ))}
            </ul>
          ) : (
            <div className="fw-empty">
              <Clock3 size={22} />
              <div>
                <strong>
                  {hasActiveFilter ? "No matching fee cycles" : "No billing cycles yet"}
                </strong>
                <p>
                  {hasActiveFilter
                    ? "Try clearing your search or status filter."
                    : `Your billing schedule begins ${day.format(new Date(overview.feeStartDate))}.`}
                </p>
              </div>
              {hasActiveFilter && (
                <button
                  type="button"
                  className="fw-open"
                  onClick={() => {
                    setSearchQuery("");
                    setStatusFilter("all");
                  }}
                >
                  Clear filters
                </button>
              )}
            </div>
          )}
        </section>

        <section className="fw-panel">
          <header>
            <div>
              <h2>Receipts</h2>
              <p>Approved tuition payments</p>
            </div>
            <Receipt size={21} />
          </header>

          {filteredReceipts.length ? (
            <ul>
              {filteredReceipts.map((r) => (
                <li key={r.id}>
                  <div className="fw-row">
                    <FileText size={22} />
                    <div className="fw-row-body">
                      <strong>
                        {money(r.amount, r.currency)} · {r.label}
                      </strong>
                      <small>{r.receiptNumber}</small>
                    </div>
                    <a
                      className="fw-download"
                      href={`/api/student/fees/receipts/${encodeURIComponent(r.id)}`}
                      download
                      aria-label={`Download PDF receipt for ${r.label}`}
                    >
                      <ArrowDownToLine size={18} /> PDF
                    </a>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <div className="fw-empty">
              <FileText size={24} />
              <div>
                <strong>{hasActiveFilter ? "No matching receipts" : "No receipts yet"}</strong>
                <p>
                  {hasActiveFilter
                    ? "No approved receipts matched your current filter."
                    : "Download your PDF here once a payment is approved."}
                </p>
              </div>
            </div>
          )}
        </section>
      </div>

      {payment && (
        <Checkout
          payment={payment}
          onClose={() => setPayment(null)}
          onReported={() => {
            setPayment(null);
            void refresh();
          }}
        />
      )}
    </div>
  );
}

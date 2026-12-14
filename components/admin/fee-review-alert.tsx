"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { BellRing } from "lucide-react";

interface FeeAlerts {
  count: number;
  cash: number;
  gatewayReviews: { reference: string; paymentId: string; billingMonth: string; student: { name: string } }[];
}

export function FeeReviewAlert({ ledger = false }: { ledger?: boolean }) {
  const [alerts, setAlerts] = useState<FeeAlerts | null>(null);
  const [refresh, setRefresh] = useState(0);
  const [error, setError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    async function update() {
      if (document.hidden) return;
      try {
        const res = await fetch("/api/admin/fees/pending", { signal: controller.signal, cache: "no-store" });
        if (res.ok) setAlerts(await res.json());
      } catch { /* Retry on visibility change or next refresh. */ }
    }
    void update();
    const timer = window.setInterval(update, 45_000);
    document.addEventListener("visibilitychange", update);
    window.addEventListener("fee-ledger-updated", update);
    return () => {
      controller.abort();
      clearInterval(timer);
      document.removeEventListener("visibilitychange", update);
      window.removeEventListener("fee-ledger-updated", update);
    };
  }, [refresh]);
  if (!alerts || (!alerts.count && !alerts.gatewayReviews.length)) return null;
  return (
    <aside aria-label="Fee notifications" className="rounded-2xl border border-brand-500/25 bg-brand-500/10 p-4 text-body-sm text-ink-900">
      <div className="flex flex-wrap items-center gap-2" role="status">
        <BellRing aria-hidden="true" className="h-4 w-4 text-brand-600" />
        <strong>{alerts.count} payment {alerts.count === 1 ? "report" : "reports"} awaiting approval</strong>
        {alerts.cash > 0 && <span>· {alerts.cash} cash</span>}
        {alerts.gatewayReviews.length > 0 && <span>· {alerts.gatewayReviews.length} gateway {alerts.gatewayReviews.length === 1 ? "payment needs" : "payments need"} review</span>}
        {!ledger && <Link className="ml-auto font-semibold text-brand-700 underline" href="/admin/fees">Review fees</Link>}
      </div>
      {ledger && alerts.gatewayReviews.map((item) => (
        <details key={item.reference} className="mt-3 border-t border-brand-500/20 pt-3">
          <summary className="cursor-pointer font-semibold">Review gateway payment · {item.student.name} · {item.billingMonth}</summary>
          <p className="my-2">Compare payment <code>{item.paymentId}</code> in the Razorpay dashboard with the student’s ledger. Record any duplicate payment, adjustment or refund before closing this alert.</p>
          <form className="flex flex-wrap gap-2" onSubmit={async (e) => {
            e.preventDefault();
            const note = new FormData(e.currentTarget).get("note");
            try {
              const res = await fetch(`/api/admin/fees/reconciliation/${item.reference}`, {
                method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ note }),
              });
              if (!res.ok) throw new Error();
              setError("");
              setRefresh((n) => n + 1);
            } catch { setError("Could not close this alert. Refresh the ledger and try again."); }
          }}>
            <input className="rounded-lg border border-ink-300 bg-surface-raised px-3 py-2" name="note" aria-label="Reconciliation note" placeholder="Reconciliation note" minLength={3} maxLength={500} required />
            <button className="rounded-lg border border-ink-300 px-3 font-semibold" type="submit">Mark reconciled</button>
          </form>
        </details>
      ))}
      {error && <p role="alert" className="mt-2">{error}</p>}
    </aside>
  );
}

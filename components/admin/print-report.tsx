"use client";

import { Printer } from "lucide-react";

export function PrintReport() {
  return (
    <button
      type="button"
      className="inst-action"
      onClick={() => window.print()}
    >
      <Printer size={16} />
      Print report
    </button>
  );
}

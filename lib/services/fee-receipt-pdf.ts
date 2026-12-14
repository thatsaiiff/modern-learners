import PDFDocument from "pdfkit";
import path from "node:path";
import type { FeeReceiptView } from "./fee.service";

const dateLabel = (value: string) => new Date(value).toLocaleDateString("en-IN", {
  day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata",
});

export function renderFeeReceipt(receipt: FeeReceiptView): Promise<Buffer> {
  if (receipt.status !== "VERIFIED" || !receipt.verifiedAt) throw new Error("Receipt requires approval.");
  const doc = new PDFDocument({
    size: "A4", margins: { top: 48, left: 48, right: 48, bottom: 44 },
    info: { Title: `Tuition fee receipt ${receipt.receiptNumber}`, Author: "Mindora" },
  });
  const data: Buffer[] = [];
  const finished = new Promise<Buffer>((resolve, reject) => {
    doc.on("data", (chunk: Buffer) => data.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(data)));
    doc.on("error", reject);
  });
  doc.registerFont("Devanagari", path.join(process.cwd(), "node_modules/@fontsource/noto-sans-devanagari/files/noto-sans-devanagari-devanagari-400-normal.woff"));
  const left = 48;
  const width = doc.page.width - left * 2;
  const navy = "#101114";
  const muted = "#6e6a64";
  const champagne = "#d9bc85";

  doc.roundedRect(left, 48, 32, 32, 8).fill(navy);
  doc.fillColor(champagne).font("Helvetica-Bold").fontSize(13).text("M", left, 58, { width: 32, align: "center" });
  doc.fillColor(navy).fontSize(16).text("Mindora", left + 43, 49);
  doc.fillColor(muted).font("Helvetica").fontSize(10).text("Academic & Tuition Ledger", left + 43, 69);
  doc.fillColor(navy).font("Helvetica-Bold").fontSize(32).text("Tuition fee receipt", left, 120);
  doc.fillColor(muted).font("Helvetica").fontSize(11).text(receipt.receiptNumber, left, 166);
  doc.roundedRect(left, 208, width, 103, 14).fill("#f5f3ee");
  doc.fillColor("#9a7228").font("Helvetica-Bold").fontSize(10).text("AMOUNT RECEIVED", left + 20, 230);
  doc.fillColor(navy).fontSize(27).text(`${receipt.currency} ${receipt.amount.toLocaleString("en-IN", { minimumFractionDigits: 2 })}`, left + 20, 257, { width: width - 40 });

  let y = 344;
  const fields = [
    ["Student", receipt.studentName],
    ["Student ID", receipt.studentCode],
    ["Class / roll number", `${receipt.className} / ${receipt.rollNumber}`],
    ["Billing month", receipt.label],
    ["Payment method", receipt.paymentMethod || "UPI"],
    ...(receipt.utrReference ? [["Transaction reference", receipt.utrReference]] : []),
    ["Payment date", dateLabel(receipt.paidAt)],
    ["Approval date", dateLabel(receipt.verifiedAt)],
  ];
  for (const [label, value] of fields) {
    doc.fillColor(muted).font("Helvetica").fontSize(10).text(label, left, y, { width: 142 });
    const runs = value.split(/([\u0900-\u097f\u200c\u200d]+)/u).filter(Boolean);
    doc.fillColor(navy).fontSize(12);
    runs.forEach((run, index) => {
      doc.font(/[\u0900-\u097f]/u.test(run) ? "Devanagari" : "Helvetica-Bold");
      const options = { width: width - 158, continued: index < runs.length - 1 };
      if (!index) doc.text(run, left + 158, y - 1, options);
      else doc.text(run, options);
    });
    y = Math.max(y + 34, doc.y + 13);
    doc.moveTo(left, y - 9).lineTo(left + width, y - 9).lineWidth(0.55).strokeColor("#d9dce6").stroke();
  }
  doc.fillColor(muted).font("Helvetica").fontSize(10)
    .text("Issued electronically by Mindora after payment approval.", left, y + 22, { width });
  doc.end();
  return finished;
}

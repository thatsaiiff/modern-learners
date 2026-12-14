-- Additive, idempotent migration for Student Fees & UPI Payments
-- Safe: only adds fee columns to Student and creates FeePaymentStatus + FeePayment.

ALTER TABLE "Student" ADD COLUMN IF NOT EXISTS "monthlyFeeAmount" DOUBLE PRECISION;
ALTER TABLE "Student" ADD COLUMN IF NOT EXISTS "feeCurrency" TEXT NOT NULL DEFAULT 'INR';
ALTER TABLE "Student" ADD COLUMN IF NOT EXISTS "feeNotes" TEXT;
ALTER TABLE "Student" ADD COLUMN IF NOT EXISTS "feesActive" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "Student" ADD COLUMN IF NOT EXISTS "feeStartDate" TIMESTAMP(3);

DO $$
BEGIN
  CREATE TYPE "FeePaymentStatus" AS ENUM ('PENDING', 'SUBMITTED', 'VERIFIED', 'REJECTED');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS "FeePayment" (
  "id" TEXT NOT NULL,
  "studentId" TEXT NOT NULL,
  "billingMonth" TEXT NOT NULL,
  "dueDate" TIMESTAMP(3) NOT NULL,
  "amount" DOUBLE PRECISION NOT NULL,
  "status" "FeePaymentStatus" NOT NULL DEFAULT 'PENDING',
  "upiId" TEXT NOT NULL DEFAULT 'ohola@axisb',
  "paymentMethod" TEXT,
  "utrReference" TEXT,
  "receiptNumber" TEXT,
  "paidAt" TIMESTAMP(3),
  "verifiedAt" TIMESTAMP(3),
  "verifiedBy" TEXT,
  "notes" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "FeePayment_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "FeePayment_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "FeePayment_verifiedBy_fkey" FOREIGN KEY ("verifiedBy") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "FeePayment_receiptNumber_key" ON "FeePayment"("receiptNumber");
CREATE UNIQUE INDEX IF NOT EXISTS "FeePayment_studentId_billingMonth_key" ON "FeePayment"("studentId", "billingMonth");
CREATE INDEX IF NOT EXISTS "FeePayment_studentId_idx" ON "FeePayment"("studentId");
CREATE INDEX IF NOT EXISTS "FeePayment_billingMonth_idx" ON "FeePayment"("billingMonth");
CREATE INDEX IF NOT EXISTS "FeePayment_status_idx" ON "FeePayment"("status");

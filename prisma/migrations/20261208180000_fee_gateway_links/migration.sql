CREATE TABLE "FeeGatewayLink" (
    "reference" TEXT NOT NULL PRIMARY KEY,
    "studentId" TEXT NOT NULL REFERENCES "Student"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "billingMonth" TEXT NOT NULL,
    "amountPaise" INTEGER NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "providerId" TEXT,
    "checkoutUrl" TEXT,
    "paymentId" TEXT,
    "needsReview" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX "FeeGatewayLink_providerId_key" ON "FeeGatewayLink"("providerId");
CREATE UNIQUE INDEX "FeeGatewayLink_paymentId_key" ON "FeeGatewayLink"("paymentId");
CREATE INDEX "FeeGatewayLink_studentId_billingMonth_idx" ON "FeeGatewayLink"("studentId","billingMonth");
CREATE INDEX "FeeGatewayLink_needsReview_idx" ON "FeeGatewayLink"("needsReview");

ALTER TABLE "Student" ADD COLUMN "email" TEXT, ADD COLUMN "whatsappOptIn" BOOLEAN NOT NULL DEFAULT false;
CREATE TYPE "ApplicationStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');
CREATE TABLE "EnrollmentRequest" (
    "id" TEXT PRIMARY KEY, "dedupKey" TEXT, "name" TEXT NOT NULL, "classNumber" INTEGER NOT NULL,
    "email" TEXT NOT NULL, "phone" TEXT NOT NULL, "whatsappOptIn" BOOLEAN NOT NULL DEFAULT false,
    "pinHash" TEXT NOT NULL, "status" "ApplicationStatus" NOT NULL DEFAULT 'PENDING',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "reviewedAt" TIMESTAMP(3),
    "reviewedBy" TEXT, "studentId" TEXT REFERENCES "Student"("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "EnrollmentRequest_dedupKey_key" ON "EnrollmentRequest"("dedupKey");
CREATE UNIQUE INDEX "EnrollmentRequest_studentId_key" ON "EnrollmentRequest"("studentId");
CREATE INDEX "EnrollmentRequest_status_createdAt_idx" ON "EnrollmentRequest"("status","createdAt");
CREATE TYPE "NoticeChannel" AS ENUM ('EMAIL', 'WHATSAPP');
CREATE TABLE "OutboundNotice" (
    "id" TEXT PRIMARY KEY, "eventKey" TEXT NOT NULL, "channel" "NoticeChannel" NOT NULL,
    "recipient" TEXT NOT NULL, "subject" TEXT NOT NULL, "message" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "nextAttemptAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "attempts" INTEGER NOT NULL DEFAULT 0, "sentAt" TIMESTAMP(3), "lastError" TEXT
);
CREATE UNIQUE INDEX "OutboundNotice_eventKey_channel_recipient_key" ON "OutboundNotice"("eventKey","channel","recipient");
CREATE INDEX "OutboundNotice_sentAt_nextAttemptAt_idx" ON "OutboundNotice"("sentAt","nextAttemptAt");

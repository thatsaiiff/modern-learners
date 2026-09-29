-- CreateEnum
CREATE TYPE "MappingStatus" AS ENUM ('MATCHED', 'AMBIGUOUS', 'UNMATCHED');

-- CreateTable
CREATE TABLE "SubmissionMapping" (
    "id" TEXT NOT NULL,
    "submissionId" TEXT NOT NULL,
    "extractionId" TEXT NOT NULL,
    "matchedBlocks" JSONB NOT NULL,
    "mappingStatus" "MappingStatus" NOT NULL DEFAULT 'UNMATCHED',
    "mappingReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SubmissionMapping_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "SubmissionMapping_submissionId_extractionId_key" ON "SubmissionMapping"("submissionId", "extractionId");

-- CreateIndex
CREATE INDEX "SubmissionMapping_extractionId_idx" ON "SubmissionMapping"("extractionId");

-- AddForeignKey
ALTER TABLE "SubmissionMapping" ADD CONSTRAINT "SubmissionMapping_submissionId_fkey" FOREIGN KEY ("submissionId") REFERENCES "SubjectiveSubmission"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SubmissionMapping" ADD CONSTRAINT "SubmissionMapping_extractionId_fkey" FOREIGN KEY ("extractionId") REFERENCES "SubmissionDocument"("id") ON DELETE CASCADE ON UPDATE CASCADE;

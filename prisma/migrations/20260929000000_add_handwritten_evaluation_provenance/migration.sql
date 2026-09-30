-- AlterTable
ALTER TABLE "AIEvaluation" ADD COLUMN     "extractionId" TEXT,
ADD COLUMN     "mappingId" TEXT;

-- AlterTable
ALTER TABLE "EvaluationJob" ADD COLUMN     "extractionId" TEXT;

-- CreateIndex
CREATE INDEX "AIEvaluation_submissionId_extractionId_idx" ON "AIEvaluation"("submissionId", "extractionId");

-- CreateIndex
CREATE INDEX "EvaluationJob_submissionId_extractionId_idx" ON "EvaluationJob"("submissionId", "extractionId");

-- CreateIndex
CREATE UNIQUE INDEX "SubjectiveSubmission_attemptId_examQuestionId_key" ON "SubjectiveSubmission"("attemptId", "examQuestionId");

-- AI-01I: database-level idempotency for handwritten evaluation.
--
-- Prisma's schema syntax cannot express a partial (filtered) index, so this is
-- raw SQL. The predicate is essential, not cosmetic: AI-01C typed evaluations
-- always have extractionId IS NULL, and PostgreSQL's UNIQUE treats NULLs as
-- distinct, so excluding those rows lets any number of typed evaluations
-- coexist per submission while still allowing at most ONE handwritten
-- evaluation per (submissionId, extractionId).
--
-- WARNING: this index exists only in this migration file. It is invisible to
-- the Prisma datamodel, so `prisma migrate dev` will report drift and a
-- regenerated migration would drop it. Re-add this statement if the migration
-- is ever recreated.
CREATE UNIQUE INDEX "AIEvaluation_submissionId_extractionId_key"
    ON "AIEvaluation"("submissionId", "extractionId")
    WHERE "extractionId" IS NOT NULL;

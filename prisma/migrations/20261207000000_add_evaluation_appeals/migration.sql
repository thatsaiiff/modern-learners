-- Additive migration for Evaluation Appeals (Student appeals against AI/evaluated marks, reviewed by Saif Sir)
-- Safe and idempotent: never alters or drops unrelated tables.

DO $$
BEGIN
  CREATE TYPE "AppealStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS "EvaluationAppeal" (
  "id" TEXT NOT NULL,
  "resultId" TEXT NOT NULL,
  "attemptId" TEXT NOT NULL,
  "examId" TEXT NOT NULL,
  "studentId" TEXT NOT NULL,
  "submissionId" TEXT,
  "examQuestionId" TEXT,
  "questionNumber" INTEGER,
  "reason" TEXT NOT NULL,
  "status" "AppealStatus" NOT NULL DEFAULT 'PENDING',
  "previousMarks" DOUBLE PRECISION,
  "adjustedMarks" DOUBLE PRECISION,
  "reviewComment" TEXT,
  "reviewedBy" TEXT,
  "requestedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "reviewedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "EvaluationAppeal_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "EvaluationAppeal_resultId_fkey" FOREIGN KEY ("resultId") REFERENCES "Result"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "EvaluationAppeal_attemptId_fkey" FOREIGN KEY ("attemptId") REFERENCES "ExamAttempt"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "EvaluationAppeal_examId_fkey" FOREIGN KEY ("examId") REFERENCES "Exam"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "EvaluationAppeal_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "EvaluationAppeal_submissionId_fkey" FOREIGN KEY ("submissionId") REFERENCES "SubjectiveSubmission"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "EvaluationAppeal_examQuestionId_fkey" FOREIGN KEY ("examQuestionId") REFERENCES "ExamQuestion"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "EvaluationAppeal_reviewedBy_fkey" FOREIGN KEY ("reviewedBy") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "EvaluationAppeal_resultId_idx" ON "EvaluationAppeal"("resultId");
CREATE INDEX IF NOT EXISTS "EvaluationAppeal_studentId_idx" ON "EvaluationAppeal"("studentId");
CREATE INDEX IF NOT EXISTS "EvaluationAppeal_status_idx" ON "EvaluationAppeal"("status");
CREATE INDEX IF NOT EXISTS "EvaluationAppeal_submissionId_idx" ON "EvaluationAppeal"("submissionId");

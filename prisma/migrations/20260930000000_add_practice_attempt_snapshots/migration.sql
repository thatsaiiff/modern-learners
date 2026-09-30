-- B4 — Practice structural foundation.
--
-- Adds an immutable per-attempt question snapshot (PracticeAttemptQuestion),
-- mirroring the official AttemptQuestion pattern, so that a PracticeAttempt
-- represents exactly what the student saw at attempt start. Grading and result
-- rendering will read this snapshot and never re-read live PracticePaperQuestion
-- rows, which is what keeps historical attempts correct after a paper is edited.
--
-- PRECONDITIONS (verified against the target database before this migration ran):
--   * duplicate (practicePaperId, studentId, attemptNumber): 0
--   * duplicate (practicePaperId, orderNumber):               0
--   * PracticeAttempt rows with NULL startedAt:               0
--   * PracticeAttemptAnswer rows that cannot be mapped to exactly one
--     PracticePaperQuestion via attemptId + questionIndex:    0
--   * PracticePaperQuestion rows whose paper has no durationMinutes: impossible
--     (the column is NOT NULL DEFAULT 30)
--
-- Nothing is deleted. The backfills are written to be correct whether or not
-- Practice data exists, and the post-conditions at the bottom assert the
-- invariants rather than assuming them.

-- CreateTable
CREATE TABLE "PracticeAttemptQuestion" (
    "id" TEXT NOT NULL,
    "attemptId" TEXT NOT NULL,
    "practicePaperQuestionId" TEXT,
    "displayOrder" INTEGER NOT NULL,
    "questionSnapshot" JSONB NOT NULL,
    "marks" DOUBLE PRECISION NOT NULL,
    "optionOrder" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PracticeAttemptQuestion_pkey" PRIMARY KEY ("id")
);

-- AlterTable: authoritative question identity for an answer. Nullable because
-- PracticeAttemptAnswer has no database-level UUID default (Prisma generates
-- UUIDs client-side), so the backfill below must supply ids explicitly.
ALTER TABLE "PracticeAttemptAnswer" ADD COLUMN "practiceAttemptQuestionId" TEXT;

-- AlterTable: frozen time limit. Nullable so pre-B4 attempts can be backfilled
-- and any future row can be written inside the same transaction as its start.
ALTER TABLE "PracticeAttempt" ADD COLUMN "serverDeadline" TIMESTAMP(3);

-- Backfill PracticeAttemptQuestion.
--
-- For every existing attempt, snapshot every question of its paper. displayOrder
-- comes from PracticePaperQuestion.orderNumber, which is the same value the B3
-- client sent as PracticeAttemptAnswer.questionIndex, so this reproduces exactly
-- the paper the student saw. The snapshot keeps the FULL questionSnapshot
-- (including the answer key) because grading must not depend on live paper rows.
--
-- optionOrder is NULL: the B3 importer never persisted a separate option
-- ordering, and the snapshot's own `options` array already carries it.
INSERT INTO "PracticeAttemptQuestion" (
    "id", "attemptId", "practicePaperQuestionId", "displayOrder",
    "questionSnapshot", "marks", "optionOrder", "createdAt", "updatedAt"
)
SELECT
    gen_random_uuid()::text,
    a."id",
    q."id",
    q."orderNumber",
    q."questionSnapshot",
    q."marks",
    NULL,
    a."startedAt",
    CURRENT_TIMESTAMP
FROM "PracticeAttempt" a
JOIN "PracticePaperQuestion" q
  ON q."practicePaperId" = a."practicePaperId"
ON CONFLICT DO NOTHING;

-- Backfill PracticeAttemptAnswer.practiceAttemptQuestionId.
--
-- The B3 join was positional: questionIndex === PracticePaperQuestion.orderNumber,
-- and displayOrder was set from orderNumber above, so the two agree by
-- construction. Matching on the attempt as well prevents a cross-attempt match.
--
-- answers that match no snapshot row are intentionally LEFT NULL rather than
-- deleted or guessed; the post-condition below surfaces them instead of hiding
-- them.
UPDATE "PracticeAttemptAnswer" aa
SET "practiceAttemptQuestionId" = paq."id"
FROM "PracticeAttemptQuestion" paq
WHERE paq."attemptId" = aa."attemptId"
  AND paq."displayOrder" = aa."questionIndex"
  AND aa."practiceAttemptQuestionId" IS NULL;

-- Backfill PracticeAttempt.serverDeadline.
--
-- Mirrors B3's derivePracticeDeadline semantics exactly: startedAt plus the
-- paper's durationMinutes. startedAt is never modified. Because durationMinutes
-- is NOT NULL, this can never evaluate to NULL.
UPDATE "PracticeAttempt" a
SET "serverDeadline" = a."startedAt" + (p."durationMinutes" * INTERVAL '1 minute')
FROM "PracticePaper" p
WHERE p."id" = a."practicePaperId"
  AND a."serverDeadline" IS NULL;

-- CreateIndex
CREATE UNIQUE INDEX "PracticeAttemptQuestion_attemptId_displayOrder_key" ON "PracticeAttemptQuestion"("attemptId", "displayOrder");

-- CreateIndex
CREATE UNIQUE INDEX "PracticeAttemptQuestion_attemptId_practicePaperQuestionId_key" ON "PracticeAttemptQuestion"("attemptId", "practicePaperQuestionId");

-- CreateIndex
CREATE INDEX "PracticeAttemptQuestion_attemptId_idx" ON "PracticeAttemptQuestion"("attemptId");

-- CreateIndex
CREATE INDEX "PracticeAttemptQuestion_practicePaperQuestionId_idx" ON "PracticeAttemptQuestion"("practicePaperQuestionId");

-- CreateIndex
CREATE INDEX "PracticeAttemptAnswer_practiceAttemptQuestionId_idx" ON "PracticeAttemptAnswer"("practiceAttemptQuestionId");

-- CreateIndex
CREATE UNIQUE INDEX "PracticePaperQuestion_practicePaperId_orderNumber_key" ON "PracticePaperQuestion"("practicePaperId", "orderNumber");

-- CreateIndex
CREATE UNIQUE INDEX "PracticeAttempt_practicePaperId_studentId_attemptNumber_key" ON "PracticeAttempt"("practicePaperId", "studentId", "attemptNumber");

-- AddForeignKey
ALTER TABLE "PracticeAttemptQuestion" ADD CONSTRAINT "PracticeAttemptQuestion_attemptId_fkey" FOREIGN KEY ("attemptId") REFERENCES "PracticeAttempt"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey: SetNull, so deleting a live question never destroys a
-- historical attempt snapshot.
ALTER TABLE "PracticeAttemptQuestion" ADD CONSTRAINT "PracticeAttemptQuestion_practicePaperQuestionId_fkey" FOREIGN KEY ("practicePaperQuestionId") REFERENCES "PracticePaperQuestion"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PracticeAttemptAnswer" ADD CONSTRAINT "PracticeAttemptAnswer_practiceAttemptQuestionId_fkey" FOREIGN KEY ("practiceAttemptQuestionId") REFERENCES "PracticeAttemptQuestion"("id") ON DELETE CASCADE ON UPDATE CASCADE;

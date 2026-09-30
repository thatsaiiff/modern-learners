-- B6.3.3 (C7) — one answer per (attempt, attempt question).
--
-- PROBLEM
-- PracticeAttemptAnswer had no unique constraint of any kind, so the autosave
-- read-then-write in practice-attempt.service.ts (findFirst on
-- (attemptId, questionIndex), then update-or-create) could create TWO rows for
-- the same question under concurrent POSTs. Grading then joined answers with
-- `new Map(answerRows.map(a => [a.practiceAttemptQuestionId, a]))` over an
-- UNORDERED findMany, so which duplicate won was non-deterministic: the stored
-- aggregate score and the per-question detail in the result view could disagree.
--
-- INVARIANT ESTABLISHED HERE
--   One PracticeAttempt has at most ONE PracticeAttemptAnswer per
--   PracticeAttemptQuestion.
--
-- NOTE ON questionIndex
-- Deliberately NOT given a second unique constraint. `questionIndex` stays the
-- delivery/display index only and is not the historical identity; B4 moved that
-- role to practiceAttemptQuestionId. A unique constraint on (attemptId,
-- questionIndex) would additionally reject a legitimate pre-B4 answer whose
-- practiceAttemptQuestionId could not be resolved, which is the opposite of what
-- we want.
--
-- NOTHING IS DELETED AND NOTHING IS GUESSED. This migration only adds an index.

-- Step 1 — backfill any answer still missing its attempt-question link.
--
-- B4 already ran this exact join, so in a database that has applied B4 there
-- should be nothing left to do. It is repeated here so the migration is
-- correct on its own (idempotent, guarded by IS NULL), and because a row written
-- between the B4 migration and this one would otherwise be excluded from the
-- index below.
--
-- The positional join is safe for the same reason documented in B4: questionIndex
-- equalled the live question's orderNumber, and displayOrder was set from
-- orderNumber, so the two agree by construction. Scoping on attemptId prevents a
-- cross-attempt match.
UPDATE "PracticeAttemptAnswer" aa
SET "practiceAttemptQuestionId" = paq."id"
FROM "PracticeAttemptQuestion" paq
WHERE paq."attemptId" = aa."attemptId"
  AND paq."displayOrder" = aa."questionIndex"
  AND aa."practiceAttemptQuestionId" IS NULL;

-- Step 2 — surface, do not hide, any answer that STILL cannot be linked.
--
-- Postgres treats NULLs as distinct in a unique index, so an unlinkable legacy
-- answer is not covered by the constraint below. That is the intended
-- fail-open behaviour for a row that predates B4, but it must be visible rather
-- than silent, so the count is emitted in the migration log.
DO $$
DECLARE
  unlinked INTEGER;
BEGIN
  SELECT count(*) INTO unlinked
  FROM "PracticeAttemptAnswer"
  WHERE "practiceAttemptQuestionId" IS NULL;

  IF unlinked > 0 THEN
    RAISE WARNING 'C7: % PracticeAttemptAnswer row(s) have no practiceAttemptQuestionId and are not covered by the new unique constraint (they predate B4). They remain gradeable via the questionIndex fallback.', unlinked;
  END IF;
END $$;

-- Step 3 — the constraint.
--
-- Plain (non-partial) unique index, matching how Prisma declares @@unique, so
-- `prisma migrate diff` does not report drift and a regenerated migration will
-- reproduce it. Safe to create now precisely because every answer the service
-- writes sets practiceAttemptQuestionId; only pre-B4 rows could have been NULL.
CREATE UNIQUE INDEX "PracticeAttemptAnswer_attemptId_practiceAttemptQuestionId_key"
    ON "PracticeAttemptAnswer"("attemptId", "practiceAttemptQuestionId");

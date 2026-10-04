-- Durable worker lease model for EvaluationJob.
--
-- WHY THIS MIGRATION IS NECESSARY
--
-- EvaluationJob had no way for two workers to exclude each other, and no way to
-- recover a job whose worker died mid-flight. The observable consequences:
--
--   * processHandwrittenEvaluationJob and processEvaluationJob both did
--     findUnique -> update. Two concurrent triggers both read status
--     PROCESSING/COMPLETED-pending, both passed every gate, and both called the
--     AI. The unique index stopped the duplicate WRITE, not the duplicate SPEND.
--   * `retryCount` was incremented on failure and READ NOWHERE. There was no
--     backoff, so a failing job would be retried immediately and indefinitely by
--     anything that touched it.
--   * A crash between claiming and completing left a job permanently PROCESSING
--     with no reclaim path.
--
-- The five columns below make the job state a real queue in Postgres. They are
-- provider-neutral: nothing here knows or cares what eventually wakes a worker.
--
-- ADDITIVE ONLY
--   * Every column is nullable except nextAttemptAt and maxAttempts, and both of
--     those carry a DEFAULT, so no existing row needs rewriting.
--   * Existing rows read as: not claimed, no lease, immediately runnable,
--     three attempts allowed. That is the correct interpretation of a job that
--     has never been processed.
--   * No existing column is dropped, retyped, or re-constrained.
--
-- NOTE ON nextAttemptAt
-- The DEFAULT is now() rather than an epoch sentinel so that the claim query
-- `WHERE status = 'QUEUED' AND nextAttemptAt <= now()` matches runnable jobs on
-- the very first run after this migration, with no backfill.

-- AlterTable: lease/claim columns
ALTER TABLE "EvaluationJob"
ADD COLUMN "claimedAt" TIMESTAMP(3),
ADD COLUMN "lockedBy" TEXT,
ADD COLUMN "leaseUntil" TIMESTAMP(3),
ADD COLUMN "nextAttemptAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN "maxAttempts" INTEGER NOT NULL DEFAULT 3;

-- CreateIndex: the claim query's access path.
--
-- Claim reads `WHERE status IN ('QUEUED') AND "nextAttemptAt" <= now()` and
-- orders by nextAttemptAt so the longest-waiting runnable job is taken first.
-- Without this index that is a sequential scan of the table on every poll.
CREATE INDEX "EvaluationJob_status_nextAttemptAt_idx"
    ON "EvaluationJob"("status", "nextAttemptAt");

-- CreateIndex: lease recovery.
--
-- A worker that dies leaves `leaseUntil` in the past with status PROCESSING.
-- Recovery scans for exactly those rows, so the index must lead on leaseUntil.
-- Without it, every recovery pass scans every PROCESSING row ever created.
CREATE INDEX "EvaluationJob_leaseUntil_idx"
    ON "EvaluationJob"("leaseUntil");
-- Additive migration: Adaptive aspect ratio, bilingual EN/HI mix, concept image posts & StudentActivityLog telemetry

ALTER TYPE "LearnContentSource" ADD VALUE IF NOT EXISTS 'CONCEPT_IMAGE';

ALTER TABLE "LearnContentItem" ADD COLUMN IF NOT EXISTS "mediaImageUrl" TEXT;
ALTER TABLE "LearnContentItem" ADD COLUMN IF NOT EXISTS "aspectRatio" TEXT NOT NULL DEFAULT '16:9';
ALTER TABLE "LearnContentItem" ADD COLUMN IF NOT EXISTS "language" TEXT NOT NULL DEFAULT 'EN';

CREATE TABLE IF NOT EXISTS "StudentActivityLog" (
  "id" TEXT NOT NULL,
  "studentId" TEXT NOT NULL,
  "route" TEXT NOT NULL,
  "section" TEXT NOT NULL,
  "eventType" TEXT NOT NULL DEFAULT 'HEARTBEAT',
  "durationSeconds" INTEGER NOT NULL DEFAULT 0,
  "dayKey" TEXT NOT NULL,
  "metaJson" JSONB,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "StudentActivityLog_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "StudentActivityLog_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "StudentActivityLog_studentId_createdAt_idx"
  ON "StudentActivityLog"("studentId", "createdAt");
CREATE INDEX IF NOT EXISTS "StudentActivityLog_studentId_dayKey_idx"
  ON "StudentActivityLog"("studentId", "dayKey");
CREATE INDEX IF NOT EXISTS "StudentActivityLog_section_dayKey_idx"
  ON "StudentActivityLog"("section", "dayKey");

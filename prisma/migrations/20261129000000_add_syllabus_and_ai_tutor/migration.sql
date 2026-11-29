-- Additive migration for V2 Syllabus Mastery Tracker & Student AI Tutor
-- Safe and idempotent: never alters or drops unrelated tables.

DO $$
BEGIN
  CREATE TYPE "SyllabusTopicStatus" AS ENUM (
    'NOT_STARTED',
    'UNDERSTAND',
    'LEARN',
    'TEST',
    'REPEAT',
    'COMPLETED',
    'HIGHLY_DOUBTFUL',
    'NEEDS_IMPROVEMENT',
    'NOT_UNDERSTOOD'
  );
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS "SyllabusPlan" (
  "id" TEXT NOT NULL,
  "studentId" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "subjectName" TEXT NOT NULL,
  "examTargetDate" TIMESTAMP(3),
  "dailyMinutes" INTEGER NOT NULL DEFAULT 60,
  "sourceMimeType" TEXT,
  "rawExtraction" JSONB,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "SyllabusPlan_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "SyllabusPlan_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "SyllabusPlan_studentId_idx" ON "SyllabusPlan"("studentId");

CREATE TABLE IF NOT EXISTS "SyllabusTopic" (
  "id" TEXT NOT NULL,
  "planId" TEXT NOT NULL,
  "studentId" TEXT NOT NULL,
  "unitName" TEXT,
  "title" TEXT NOT NULL,
  "orderIndex" INTEGER NOT NULL DEFAULT 0,
  "status" "SyllabusTopicStatus" NOT NULL DEFAULT 'NOT_STARTED',
  "currentStage" TEXT NOT NULL DEFAULT 'INQUIRE',
  "assignedDate" TIMESTAMP(3),
  "assignedTimeSlot" TEXT,
  "estimatedMinutes" INTEGER NOT NULL DEFAULT 45,
  "studentNotes" TEXT,
  "youtubeQuery" TEXT,
  "socraticPrompt" TEXT,
  "completedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "SyllabusTopic_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "SyllabusTopic_planId_fkey" FOREIGN KEY ("planId") REFERENCES "SyllabusPlan"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "SyllabusTopic_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "SyllabusTopic_planId_orderIndex_idx" ON "SyllabusTopic"("planId", "orderIndex");
CREATE INDEX IF NOT EXISTS "SyllabusTopic_studentId_status_idx" ON "SyllabusTopic"("studentId", "status");

CREATE TABLE IF NOT EXISTS "StudentTutorMessage" (
  "id" TEXT NOT NULL,
  "studentId" TEXT NOT NULL,
  "topicId" TEXT,
  "role" TEXT NOT NULL,
  "mode" TEXT NOT NULL DEFAULT 'SOCRATIC',
  "content" TEXT NOT NULL,
  "youtubeQueries" JSONB,
  "modelName" TEXT,
  "totalTokens" INTEGER,
  "estimatedCostUsd" DOUBLE PRECISION,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "StudentTutorMessage_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "StudentTutorMessage_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "StudentTutorMessage_studentId_createdAt_idx" ON "StudentTutorMessage"("studentId", "createdAt");

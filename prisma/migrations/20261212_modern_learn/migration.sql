-- Additive schema migration for Modern Learn (Syllabus-Mapped Educational Reels & Content Studio)

DO $$ BEGIN
  CREATE TYPE "LearnContentSource" AS ENUM ('YOUTUBE_SHORT', 'INSTAGRAM_REEL', 'TEACHER_UPLOAD');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "LearnContentStatus" AS ENUM ('PENDING_REVIEW', 'PUBLISHED', 'REJECTED');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

ALTER TABLE "Student" ADD COLUMN IF NOT EXISTS "learnFeedEnabled" BOOLEAN NOT NULL DEFAULT true;

CREATE TABLE IF NOT EXISTS "LearnContentSourceChannel" (
  "id" TEXT NOT NULL,
  "platform" TEXT NOT NULL,
  "channelIdentifier" TEXT NOT NULL,
  "displayName" TEXT NOT NULL,
  "defaultSubject" TEXT,
  "isWhitelisted" BOOLEAN NOT NULL DEFAULT true,
  "isBlocked" BOOLEAN NOT NULL DEFAULT false,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "LearnContentSourceChannel_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "LearnContentSourceChannel_channelIdentifier_key"
  ON "LearnContentSourceChannel"("channelIdentifier");
CREATE INDEX IF NOT EXISTS "LearnContentSourceChannel_platform_isWhitelisted_isBlocked_idx"
  ON "LearnContentSourceChannel"("platform", "isWhitelisted", "isBlocked");

CREATE TABLE IF NOT EXISTS "LearnContentItem" (
  "id" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "description" TEXT,
  "sourceType" "LearnContentSource" NOT NULL,
  "externalId" TEXT NOT NULL,
  "sourceUrl" TEXT,
  "embedUrl" TEXT,
  "mediaBlobKey" TEXT,
  "thumbnailUrl" TEXT,
  "channelTitle" TEXT,
  "durationSeconds" INTEGER NOT NULL DEFAULT 45,
  "board" TEXT NOT NULL DEFAULT 'ICSE',
  "classNumber" INTEGER NOT NULL,
  "subjectName" TEXT NOT NULL,
  "chapterName" TEXT NOT NULL,
  "topicTitle" TEXT,
  "learningObjective" TEXT,
  "notesSummary" TEXT,
  "status" "LearnContentStatus" NOT NULL DEFAULT 'PENDING_REVIEW',
  "relevanceScore" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "accuracyScore" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "safetyScore" DOUBLE PRECISION NOT NULL DEFAULT 100,
  "qualityScore" DOUBLE PRECISION NOT NULL DEFAULT 85,
  "ageScore" DOUBLE PRECISION NOT NULL DEFAULT 100,
  "totalScore" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "aiVerdictReason" TEXT,
  "isAvailable" BOOLEAN NOT NULL DEFAULT true,
  "reviewedBy" TEXT,
  "reviewedAt" TIMESTAMP(3),
  "publishedAt" TIMESTAMP(3),
  "quizJson" JSONB,
  "likesCount" INTEGER NOT NULL DEFAULT 0,
  "savesCount" INTEGER NOT NULL DEFAULT 0,
  "viewsCount" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "LearnContentItem_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "LearnContentItem_sourceType_externalId_key"
  ON "LearnContentItem"("sourceType", "externalId");
CREATE INDEX IF NOT EXISTS "LearnContentItem_status_classNumber_subjectName_idx"
  ON "LearnContentItem"("status", "classNumber", "subjectName");
CREATE INDEX IF NOT EXISTS "LearnContentItem_chapterName_idx"
  ON "LearnContentItem"("chapterName");
CREATE INDEX IF NOT EXISTS "LearnContentItem_totalScore_idx"
  ON "LearnContentItem"("totalScore");

CREATE TABLE IF NOT EXISTS "StudentLearnInteraction" (
  "id" TEXT NOT NULL,
  "studentId" TEXT NOT NULL,
  "contentId" TEXT NOT NULL,
  "liked" BOOLEAN NOT NULL DEFAULT false,
  "saved" BOOLEAN NOT NULL DEFAULT false,
  "viewedCount" INTEGER NOT NULL DEFAULT 0,
  "completedQuiz" BOOLEAN NOT NULL DEFAULT false,
  "quizCorrect" BOOLEAN,
  "lastViewedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "StudentLearnInteraction_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "StudentLearnInteraction_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "StudentLearnInteraction_contentId_fkey" FOREIGN KEY ("contentId") REFERENCES "LearnContentItem"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "StudentLearnInteraction_studentId_contentId_key"
  ON "StudentLearnInteraction"("studentId", "contentId");
CREATE INDEX IF NOT EXISTS "StudentLearnInteraction_studentId_saved_idx"
  ON "StudentLearnInteraction"("studentId", "saved");
CREATE INDEX IF NOT EXISTS "StudentLearnInteraction_studentId_lastViewedAt_idx"
  ON "StudentLearnInteraction"("studentId", "lastViewedAt");

CREATE TABLE IF NOT EXISTS "StudentLearnSession" (
  "id" TEXT NOT NULL,
  "studentId" TEXT NOT NULL,
  "dayKey" TEXT NOT NULL,
  "cardsViewed" INTEGER NOT NULL DEFAULT 0,
  "unlockedBatches" INTEGER NOT NULL DEFAULT 1,
  "quizzesAnswered" INTEGER NOT NULL DEFAULT 0,
  "quizzesCorrect" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "StudentLearnSession_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "StudentLearnSession_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "StudentLearnSession_studentId_dayKey_key"
  ON "StudentLearnSession"("studentId", "dayKey");
CREATE INDEX IF NOT EXISTS "StudentLearnSession_dayKey_idx"
  ON "StudentLearnSession"("dayKey");

CREATE TABLE IF NOT EXISTS "StudentLearnBadge" (
  "id" TEXT NOT NULL,
  "studentId" TEXT NOT NULL,
  "badgeKey" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "description" TEXT NOT NULL,
  "earnedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "StudentLearnBadge_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "StudentLearnBadge_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "StudentLearnBadge_studentId_badgeKey_key"
  ON "StudentLearnBadge"("studentId", "badgeKey");
CREATE INDEX IF NOT EXISTS "StudentLearnBadge_studentId_earnedAt_idx"
  ON "StudentLearnBadge"("studentId", "earnedAt");

CREATE TABLE IF NOT EXISTS "LearnContentReport" (
  "id" TEXT NOT NULL,
  "contentId" TEXT NOT NULL,
  "studentId" TEXT,
  "reason" TEXT NOT NULL,
  "details" TEXT,
  "resolved" BOOLEAN NOT NULL DEFAULT false,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "LearnContentReport_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "LearnContentReport_contentId_fkey" FOREIGN KEY ("contentId") REFERENCES "LearnContentItem"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "LearnContentReport_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "LearnContentReport_resolved_createdAt_idx"
  ON "LearnContentReport"("resolved", "createdAt");
CREATE INDEX IF NOT EXISTS "LearnContentReport_contentId_idx"
  ON "LearnContentReport"("contentId");

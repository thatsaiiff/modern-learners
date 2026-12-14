-- Additive migration: LearnContentComment for cross-student video comments & replies
-- Also removes the requested seed-water-mp4 video ("Anomalous expansion of water")

CREATE TABLE IF NOT EXISTS "LearnContentComment" (
  "id" TEXT NOT NULL,
  "contentId" TEXT NOT NULL,
  "studentId" TEXT NOT NULL,
  "parentId" TEXT,
  "body" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "LearnContentComment_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "LearnContentComment_contentId_fkey" FOREIGN KEY ("contentId") REFERENCES "LearnContentItem"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "LearnContentComment_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "LearnContentComment_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "LearnContentComment"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "LearnContentComment_contentId_createdAt_idx" ON "LearnContentComment"("contentId", "createdAt");
CREATE INDEX IF NOT EXISTS "LearnContentComment_parentId_idx" ON "LearnContentComment"("parentId");
CREATE INDEX IF NOT EXISTS "LearnContentComment_studentId_idx" ON "LearnContentComment"("studentId");

DELETE FROM "LearnContentItem"
WHERE "externalId" LIKE 'seed-water-mp4%'
   OR LOWER("title") LIKE '%anomalous expansion of water%';

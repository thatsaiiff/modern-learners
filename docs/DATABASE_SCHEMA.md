# Mindora — Database Schema Reference

**Authoritative Source**: [`prisma/schema.prisma`](file:///Users/saif/Downloads/Modern_Learners/prisma/schema.prisma)  
**Database Engine**: PostgreSQL (`>= 14.x`, Neon Serverless PostgreSQL in production with `?sslmode=require`)  
**ORM**: Prisma `6.4.x`

---

## 1. Domain Architecture Overview

The schema comprises **26 enums** and **42 models** organized across 10 functional domains:

1. **Identity & Academic Hierarchy** (`User`, `Student`, `AcademicSession`, `Class`, `Subject`, `ClassSubject`, `Chapter`, `Topic`, `StudentEnrollment`, `AcademicMovement`)
2. **Question Bank & Official Assessments** (`Question`, `QuestionOption`, `QuestionPaper`, `QuestionPaperQuestion`, `Exam`, `ExamGradingRule`, `ExamQuestion`, `ExamAssignment`)
3. **Immutable Exam Execution & Official Results** (`ExamAttempt`, `AttemptQuestion`, `AttemptAnswer`, `Result`, `RetakeRequest`, `TeacherRemark`)
4. **Handwritten Subjective Evaluation & Review Pipeline** (`SubjectiveSubmission`, `SubmissionDocument`, `SubmissionMapping`, `EvaluationJob`, `AIEvaluation`, `TeacherEvaluationReview`, `EvaluationAppeal`)
5. **Isolated Practice Studio** (`PracticePaper`, `PracticePaperQuestion`, `PracticeAttempt`, `PracticeAttemptQuestion`, `PracticeAttemptAnswer`, `PracticeResult`)
6. **Syllabus Mastery Tracker (ULTR) & AI Tutor** (`SyllabusPlan`, `SyllabusTopic`, `StudentTutorMessage`)
7. **48-Hour Homework Engine** (`HomeworkAssignment`)
8. **Attendance Tracking** (`AttendanceSession`, `AttendanceRecord`)
9. **Enrollment Intake, Tuition Fees & Reconciliation** (`EnrollmentRequest`, `FeePayment`, `FeeGatewayLink`)
10. **Educational Shorts, 100 Trophies, Activity Telemetry & Outbound Messaging** (`LearnContentSourceChannel`, `LearnContentItem`, `StudentLearnInteraction`, `StudentLearnSession`, `StudentLearnBadge`, `LearnContentReport`, `LearnContentComment`, `StudentActivityLog`, `OutboundNotice`, `AuditLog`, `SystemSetting`)

---

## 2. Entity-Relationship Summary

```text
AcademicSession ──< StudentEnrollment >── Class ──< ClassSubject >── Subject
                        │                   │                         │
                     Student                └───< Chapter >───────────┘
                        │                           │
        ┌───────────────┼───────────────┬───────────┴───────┐
        ▼               ▼               ▼                   ▼
ExamAssignment     FeePayment     SyllabusPlan      HomeworkAssignment
        │               │               │
   ExamAttempt     FeeGatewayLink  SyllabusTopic
        │
  ┌─────┴───────────┬──────────────────┐
  ▼                 ▼                  ▼
AttemptQuestion   Result      SubjectiveSubmission
                    │                  │
            EvaluationAppeal     ┌─────┴──────┬───────────────┐
                                 ▼            ▼               ▼
                        SubmissionDocument  EvaluationJob  AIEvaluation
                                                              │
                                                  TeacherEvaluationReview
```

---

## 3. Complete Enum Catalog (26 Enums)

| Enum | Values |
|---|---|
| `UserRole` | `ADMIN`, `TEACHER`, `STUDENT`, `PARENT` |
| `StudentStatus` | `ACTIVE`, `INACTIVE`, `ARCHIVED` |
| `EnrollmentStatus` | `ACTIVE`, `PROMOTED`, `ROLLED_BACK`, `TRANSFERRED`, `INACTIVE` |
| `MovementType` | `PROMOTION`, `ROLLBACK`, `TRANSFER`, `MANUAL_CHANGE` |
| `QuestionType` | `MCQ`, `TRUE_FALSE`, `MULTIPLE_CORRECT`, `NUMERICAL`, `SHORT_ANSWER`, `LONG_ANSWER`, `IMAGE_BASED`, `FILL_IN_BLANK` |
| `QuestionDifficulty` | `EASY`, `MEDIUM`, `HARD` |
| `PaperSourceType` | `HTML_IMPORT`, `MANUAL`, `AI_GENERATED`, `DUPLICATED` |
| `PaperStatus` | `ACTIVE`, `ARCHIVED` |
| `SubmissionFormat` | `TYPED_TEXT`, `HANDWRITTEN_DOCUMENT`, `HYBRID` |
| `EvaluationJobStatus` | `QUEUED`, `PROCESSING`, `COMPLETED`, `FAILED`, `FAILED_VALIDATION` |
| `TeacherReviewAction` | `APPROVED`, `MODIFIED`, `REJECTED` |
| `PracticeSourceType` | `ADMIN_CREATED`, `STUDENT_UPLOAD`, `AI_GENERATED`, `DUPLICATED` |
| `PracticeVisibility` | `PRIVATE`, `SHARED_CLASS`, `PUBLIC_ACADEMY` |
| `PracticeAttemptStatus` | `IN_PROGRESS`, `SUBMITTED`, `ABANDONED` |
| `ExamStatus` | `DRAFT`, `PUBLISHED`, `ACTIVE`, `CLOSED`, `ARCHIVED` |
| `ResultVisibility` | `IMMEDIATE`, `AFTER_DEADLINE`, `TEACHER_RELEASE` |
| `MultiAttemptRule` | `FIRST`, `LATEST`, `BEST`, `TEACHER_SELECTED` |
| `AssignmentStatus` | `ASSIGNED`, `STARTED`, `COMPLETED`, `EXPIRED`, `CANCELLED` |
| `AttemptStatus` | `NOT_STARTED`, `IN_PROGRESS`, `SUBMITTED`, `AUTO_SUBMITTED`, `INVALIDATED` |
| `RetakeStatus` | `PENDING`, `APPROVED`, `REJECTED` |
| `AttendanceStatus` | `PRESENT`, `ABSENT`, `LATE` |
| `AttendanceMethod` | `TEACHER`, `STUDENT_CHECKIN` |
| `ResultStatus` | `ACTIVE`, `VOIDED` |
| `AppealStatus` | `PENDING`, `APPROVED`, `REJECTED` |
| `MappingStatus` | `MATCHED`, `AMBIGUOUS`, `UNMATCHED` |
| `SyllabusTopicStatus` | `NOT_STARTED`, `UNDERSTAND`, `LEARN`, `TEST`, `REPEAT`, `COMPLETED`, `HIGHLY_DOUBTFUL`, `NEEDS_IMPROVEMENT`, `NOT_UNDERSTOOD` |
| `FeePaymentStatus` | `PENDING`, `SUBMITTED`, `VERIFIED`, `REJECTED` |
| `ApplicationStatus` | `PENDING`, `APPROVED`, `REJECTED` |
| `HomeworkStatus` | `PENDING`, `COMPLETED`, `EXPIRED` |
| `HomeworkTriggerType` | `DAILY_MATHS_MCQ`, `SYLLABUS_COMPLETED`, `ADMIN_MANUAL`, `AUTO_9PM_SYLLABUS` |
| `NoticeChannel` | `EMAIL`, `WHATSAPP` |
| `LearnContentSource` | `YOUTUBE_SHORT`, `INSTAGRAM_REEL`, `TEACHER_UPLOAD`, `CONCEPT_IMAGE` |
| `LearnContentStatus` | `PENDING_REVIEW`, `PUBLISHED`, `REJECTED` |

---

## 4. Model Catalog by Domain

### 4.1 Identity & Academic Hierarchy
- **`User`**: Staff/Admin login accounts (`email?`, `username?`, `passwordHash`, `role`, `name`, `phone?`, `isActive`).
- **`Student`**: Core learner identity (`studentCode` unique e.g. `STU-000001`, `name`, `pinHash` 4-digit bcrypt hash, `status`, `dateOfBirth?`, `phone?`, `email?`, `whatsappOptIn`, `avatarUrl?`, `monthlyFeeAmount?`, `feeCurrency`, `feeNotes?`, `feesActive`, `feeStartDate?`, `learnFeedEnabled`, `joinedAt`).
- **`AcademicSession`**: Year/term envelope (`name` unique e.g. `"2026-27"`, `startDate`, `endDate`, `isActive`).
- **`Class`**: Grade level (`classNumber` unique e.g. `6`–`10`, `name` e.g. `"Class 8"`).
- **`Subject`**: Subject catalog (`name`, `code` unique e.g. `"MAT"`, `"PHY"`, `"CHEM"`, `"BIO"`, `"COMP"`).
- **`ClassSubject`**: Pivot linking `Class` <-> `Subject` (`@@unique([classId, subjectId])`).
- **`Chapter` & `Topic`**: Normalized curriculum taxonomy under `Class` + `Subject`.
- **`StudentEnrollment`**: Class membership per session with `rollNumber` (`@@unique([academicSessionId, classId, rollNumber])`), `status`, and self-referential promotion pointer `promotedFromEnrollmentId`.
- **`AcademicMovement`**: Immutable ledger of `PROMOTION`, `ROLLBACK`, `TRANSFER`, and `MANUAL_CHANGE`.

### 4.2 Question Bank, Papers & Official Exams
- **`Question` & `QuestionOption`**: Bank questions (`customId?` unique, `questionType`, `difficulty`, `questionText`, `explanation?`, `defaultMarks`, `imageSrc?`, `rubric?`).
- **`QuestionPaper` & `QuestionPaperQuestion`**: Versioned exam templates (`paperCode` unique e.g. `QP-000001`, `sourceType`, `sourceMeta`, `questionSnapshot` JSON).
- **`Exam`, `ExamGradingRule`, `ExamQuestion`, `ExamAssignment`**: Scheduled exams (`startAt`, `loginDeadline`, `durationMinutes`, `totalMarks`, `passingPercentage`, negative marking flags, `resultVisibility`, `multiAttemptRule`), frozen `ExamQuestion.questionSnapshot`, custom grading thresholds (`ExamGradingRule`), and per-student assignment gate (`@@unique([examId, studentId])`).

### 4.3 Immutable Attempts, Grading & Remarks
- **`ExamAttempt`**: Active/submitted attempt tracking `serverDeadline`, `autoSubmitted`, `durationSeconds`, `attemptNumber`, `status`.
- **`AttemptQuestion`**: Snapshot of randomized order (`displayOrder`, `optionOrder`) + frozen `questionSnapshot` per student attempt so future edits to the bank never corrupt past tests.
- **`AttemptAnswer`**: Objective/typed responses referencing `attemptId` & `questionId`, storing `selectedOptions` JSON, `answerText`, `numericAnswer`, `isCorrect`, `marksAwarded`.
- **`Result`**: Official scored outcome (`@@unique attemptId`, `rawMarks`, `maximumMarks`, `percentage`, `grade`, `passed`, `isOfficial`, `status` ACTIVE/VOIDED, admin `correctionReason`/`correctedAt`/`correctedBy`).
- **`RetakeRequest`**: Extra-attempt approval workflow (`PENDING`, `APPROVED`, `REJECTED`).
- **`TeacherRemark`**: Per-session academic qualitative feedback (`@@unique([studentId, academicSessionId])`).

### 4.4 Subjective Handwritten Evaluation Pipeline
- **`SubjectiveSubmission`**: Per-question submission (`@@unique([attemptId, examQuestionId])`, `submissionFormat`, `typedContent?`, `wordCount`).
- **`SubmissionDocument`**: Uploaded image/PDF metadata (`storageKey` in private Vercel Blob or inline key, `mimeType`, `fileSizeBytes`, `pageCount`, `structuredExtraction` SER JSON, `ocrConfidence`).
- **`SubmissionMapping`**: Versioned block-matching envelope linking extracted SER blocks to exam questions (`@@unique([submissionId, extractionId])`, `mappingStatus`: `MATCHED`/`AMBIGUOUS`/`UNMATCHED`).
- **`EvaluationJob`**: Lease-locked job queue (`QUEUED` -> `PROCESSING` -> `COMPLETED`/`FAILED`/`FAILED_VALIDATION`, `targetModel`, `promptVersion`, `retryCount`, `leaseUntil`, `nextAttemptAt`).
- **`AIEvaluation`**: Advisory AI output (`proposedMarks`, `maxMarks`, `confidence`, `criteriaEvaluations`, `deductions`, `positiveFeedback`, `improvementSuggestions`, `uncertainties`, `modelProvider`, `modelName`, `tokenUsage`, `estimatedCostUsd`).
- **`TeacherEvaluationReview`**: Authoritative sign-off (`aiEvaluationId?` unique, `reviewerId`, `action`, `officialMarks`, `marksModified`, `scoreDelta`, `rubricAdjustments`, `teacherNotes`, `feedbackToStudent`).
- **`EvaluationAppeal`**: Student re-evaluation dispute queue (`PENDING`, `APPROVED`, `REJECTED`).

### 4.5 Practice Studio (Isolated Non-Official Domain)
- **`PracticePaper`** (`practiceCode` unique e.g. `PRAC-000001`, `visibility`: `PRIVATE` | `SHARED_CLASS` | `PUBLIC_ACADEMY`), **`PracticePaperQuestion`**, **`PracticeAttempt`** (`serverDeadline`), **`PracticeAttemptQuestion`** (authoritative frozen snapshot), **`PracticeAttemptAnswer`** (AI formative evaluation), **`PracticeResult`** (`isOfficial` always `false`).

### 4.6 Syllabus Mastery Tracker (ULTR) & AI Tutor
- **`SyllabusPlan`**: Student curriculum plan (`subjectName`, `examTargetDate?`, `dailyMinutes`, `rawExtraction`).
- **`SyllabusTopic`**: Ordered chapter/topic unit (`status`: `SyllabusTopicStatus`, `currentStage`: `INQUIRE`..`REPEAT`, `assignedDate`, `assignedTimeSlot`, `estimatedMinutes`, `studentNotes`, `youtubeQuery`, `socraticPrompt`, `completedAt`).
- **`StudentTutorMessage`**: Chat turns (`role`, `mode`: `SOCRATIC`|`DIRECT`, `content`, `youtubeQueries`, `modelName`, `totalTokens`, `estimatedCostUsd`).

### 4.7 48-Hour Homework Engine
- **`HomeworkAssignment`**: Links to `Student`, stores `title`, `subjectName`, `topicTitle?`, `triggerType` (`DAILY_MATHS_MCQ`, `SYLLABUS_COMPLETED`, `ADMIN_MANUAL`, `AUTO_9PM_SYLLABUS`), `assignedDayKey` (`YYYY-MM-DD` IST idempotency key), `status` (`PENDING`, `COMPLETED`, `EXPIRED`), `questionsJson`, `answersJson`, `totalQuestions`, `maxMarks`, `score`, `percentage`, `dueAt` (+48h), `aiModel`.

### 4.8 Attendance
- **`AttendanceSession`**: Per-class scheduled or check-in session (`date`, `startTime`, `endTime`, `studentCheckInEnabled`, nullable `createdBy` -> `User?` on `SetNull` so self-check-in sessions never fail creator FK).
- **`AttendanceRecord`**: Per-student mark (`@@unique([sessionId, studentId])`, `status`: `PRESENT`/`ABSENT`/`LATE`, `method`: `TEACHER`/`STUDENT_CHECKIN`, `markedBy`, `remarks`).

### 4.9 Enrollment Requests, Tuition Fees & Reconciliation
- **`EnrollmentRequest`**: Public application queue (`dedupKey?` unique, `pinHash`, `status`, `whatsappOptIn`, linked to `studentId?` unique once approved).
- **`FeePayment`**: Monthly ledger (`@@unique([studentId, billingMonth])`, `dueDate`, `amount`, `status`: `PENDING`/`SUBMITTED`/`VERIFIED`/`REJECTED`, `upiId`, `paymentMethod`, `utrReference`, `receiptNumber?` unique, `verifiedBy`).
- **`FeeGatewayLink`**: Independent payment reconciliation record (`reference` `@id`, `providerId?` unique, `paymentId?` unique, `needsReview`, `amountPaise`, `expiresAt`) intentionally decoupled from `FeePayment` so deleting rejected manual claims never breaks incoming Razorpay/UPI webhooks.

### 4.10 Educational Shorts, 100 Trophies, Activity Telemetry, Config & Logs
- **`LearnContentSourceChannel`**: Curated YouTube/Instagram channel whitelist & blocklist.
- **`LearnContentItem`**: Video/image post (`sourceType`, `externalId`, `@@unique([sourceType, externalId])`, `embedUrl`, `mediaBlobKey`, `aspectRatio`, `language`, `classNumber`, `subjectName`, `chapterName`, rubric scores `relevanceScore`/`accuracyScore`/`safetyScore`/`qualityScore`/`ageScore`/`totalScore`, `quizJson`, `likesCount`/`savesCount`/`viewsCount`).
- **`StudentLearnInteraction`**: Per-student `liked`, `saved`, `viewedCount`, `completedQuiz`, `quizCorrect` (`@@unique([studentId, contentId])`).
- **`StudentLearnSession`**: Daily Shorts quota & unlock tracking (`@@unique([studentId, dayKey])`, `cardsViewed`, `unlockedBatches`, `quizzesAnswered`, `quizzesCorrect`).
- **`StudentLearnBadge`**: Earned trophy records (`@@unique([studentId, badgeKey])`, mapped to the 100-trophy catalog + `LEGACY_BADGE_MAP`).
- **`LearnContentComment`**: Student discussions & nested replies (`parentId` self-relation) shared across learners on each `LearnContentItem`.
- **`LearnContentReport`**: Broken/off-syllabus video reports.
- **`StudentActivityLog`**: Page/section study-time heartbeats (`section`, `eventType`, `durationSeconds`, `dayKey`, `metaJson`) powering BSC active time calculations & engagement analytics.
- **`OutboundNotice`**: Idempotent WhatsApp & Email dispatch log (`@@unique([eventKey, channel, recipient])`, `attempts`, `sentAt`, `lastError` storing provider delivery IDs/errors for admin inspection).
- **`AuditLog`**: Immutable administrative & security audit trail.
- **`SystemSetting`**: Key-value JSON configuration (`WHATSAPP_GLOBAL_ENABLED`, `WHATSAPP_MONTHLY_USAGE`, `WHATSAPP_CLOUD_CONFIG`, `AI_PRACTICE_QUOTA_CONFIG`, `ADMIN_INTERVENTION_CASES`, `LEADERBOARD_*`, `PROFILE_AUTO_APPROVE`, `FEE_*`).

---

## 5. Production Schema & Migration Discipline

> **Important Operational Rule** (from [`README.md`](file:///Users/saif/Downloads/Modern_Learners/README.md) & [`docs/VERCEL_NEON_DEPLOYMENT.md`](file:///Users/saif/Downloads/Modern_Learners/docs/VERCEL_NEON_DEPLOYMENT.md)):
> - Production schema changes must be applied manually via controlled `npx prisma db push` (or baselined `prisma migrate deploy`) and NEVER executed automatically inside GitHub Actions CI.
> - Always regenerate Prisma Client (`npx prisma generate`) after any edit to `prisma/schema.prisma`.

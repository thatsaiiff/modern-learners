# Mindora (Maintained by Saif)
# Technical Requirements Document (TRD) — V5

## 1. Document Scope & System Summary

This TRD specifies the live technical architecture, runtime stack, subsystems, API contracts, AI routing, storage, automation cron jobs, performance constraints, environment configuration, and native mobile wrapper targets for **Mindora** (extending [docs/PRD.md](file:///Users/saif/Downloads/Modern_Learners/docs/PRD.md) and [docs/TAD.md](file:///Users/saif/Downloads/Modern_Learners/docs/TAD.md)).

### 1.1 Tech Stack (Verified from `package.json` & App Shell)
- **Framework**: Next.js `15.5.x` (App Router, SSR + Route Handlers), React `19.x`, TypeScript `5.8.x` (`strict`)
- **Styling**: Tailwind CSS `3.4.x` + scoped CSS token layers ([landing.css](file:///Users/saif/Downloads/Modern_Learners/components/landing/landing.css), [portal-palette.css](file:///Users/saif/Downloads/Modern_Learners/app/portal-palette.css), [institution.css](file:///Users/saif/Downloads/Modern_Learners/app/admin/institution.css), [fee-wallet.css](file:///Users/saif/Downloads/Modern_Learners/components/student/fee-wallet.css))
- **Fonts**: Self-hosted `Plus_Jakarta_Sans` (`--font-plus-jakarta`) and `Oswald` (`--font-oswald`) via `next/font/google` in [app/layout.tsx](file:///Users/saif/Downloads/Modern_Learners/app/layout.tsx), italic Georgia serif editorial display accent, plus `@fontsource/noto-sans-devanagari` bundled for `pdfkit` receipts
- **Animation & Graphics**: GSAP `3.15.x`, HTML5 2D Canvas (`FloatingPages` & `LiquidTypeController`), WebGL / `three` + `liquid-gl`, `lucide-react` icons, `sharp` + `ffmpeg` animated WebP/AVIF & transparent GIF generation
- **Database & ORM**: PostgreSQL (Neon Serverless with `?sslmode=require`) + Prisma ORM `6.4.x` (`prisma/schema.prisma`)
- **Object Storage**: `@vercel/blob` private storage (`BLOB_READ_WRITE_TOKEN`) for handwritten answer sheets, profile avatars, and teacher media uploads
- **Authentication & Validation**: `jose` HS256 / RSA JWT HTTP-only cookies (`ml_admin_session`, `ml_student_session`), `bcryptjs` PIN/password hashing, `zod` schema validation
- **HTML & PDF Tooling**: `cheerio` + `sanitize-html` (HTML exam & practice paper sanitization), `pdfkit` + `qrcode` (fee receipt PDFs & UPI QR codes)
- **Messaging**: Meta WhatsApp Cloud API (`graph.facebook.com`) + `nodemailer` (Gmail SMTP) + EmailGini HTTP API
- **Testing**: Vitest `3.x` (`tests/*.test.ts`), TypeScript compiler (`tsc --noEmit`), ESLint (`next lint`)

---

## 2. Authentication, Routing & Visual Contracts

| Requirement ID | Requirement | Target Implementation | Verification |
|---|---|---|---|
| `TRD-AUTH-01` | Isolated Dual-Role HTTP-only JWT cookies (`ml_admin_session`, `ml_student_session`) | `lib/auth/*`, `/api/auth/admin/login`, `/api/auth/student/login` | `tests/*auth*`, route guards |
| `TRD-UI-01` | Single Navigation Manifest defining all Public, Student & Admin routes without duplication | [manifest.ts](file:///Users/saif/Downloads/Modern_Learners/components/navigation/manifest.ts) | `tests/navigation-manifest.test.ts` |
| `TRD-UI-02` | Public landing stage `.lg-root`: `HeroDropCurtain` Champagne preloader -> centered `MINDORA` navbar & curved hero frame over Champagne bottom strip, oversized outline-free morphing `MindoraMorphLogo` (16 transparent `360x360` animated WebP loops + `mindora-weave-60fps.mp4`), `"Learning, Reimagined."` `LiquidTypeController`, 12-sheet `FloatingPages` + articulated serpent head & 6 SVG foods, real analytics (`getLandingAnalyticsSummary`), zero fake claims | [hero-drop-curtain.tsx](file:///Users/saif/Downloads/Modern_Learners/components/landing/hero-drop-curtain.tsx), [landing-nav.tsx](file:///Users/saif/Downloads/Modern_Learners/components/landing/landing-nav.tsx), [landing-sections.tsx](file:///Users/saif/Downloads/Modern_Learners/components/landing/landing-sections.tsx), [ml-morph-logo.tsx](file:///Users/saif/Downloads/Modern_Learners/components/landing/ml-morph-logo.tsx), [liquid-type-controller.tsx](file:///Users/saif/Downloads/Modern_Learners/components/landing/liquid-type-controller.tsx), [floating-pages.tsx](file:///Users/saif/Downloads/Modern_Learners/components/landing/floating-pages.tsx) | `tests/landing-page.test.ts`, `tests/landing-visual-system.test.ts` |
| `TRD-UI-03` | Student Quiet Luxury Portal with zone-aware chrome (`homework` champagne gold, `exam` crimson focus lock) & Instagram-style liquid-glass mobile dock (`Home`, `Homework`, `Shorts`, `Performance`, `Results` + menu sheet & `Cmd/Ctrl+K` search) | [student-shell.tsx](file:///Users/saif/Downloads/Modern_Learners/components/student/student-shell.tsx), [portal-palette.css](file:///Users/saif/Downloads/Modern_Learners/app/portal-palette.css) | Visual QA + layout tests |
| `TRD-UI-04` | Admin Workspace V3 + V4 Obsidian/Champagne high-density UI using shared `v3-ui.tsx` primitives & mobile record cards | [institution.css](file:///Users/saif/Downloads/Modern_Learners/app/admin/institution.css), [v3-ui.tsx](file:///Users/saif/Downloads/Modern_Learners/components/admin/v3-ui.tsx), [admin-shell.tsx](file:///Users/saif/Downloads/Modern_Learners/components/admin/admin-shell.tsx) | Typecheck + Vite/Vitest + browser QA |
| `TRD-PERF-01` | 60–120fps motion budget: GPU-only compositor transforms (`scale3d`, `translate3d`, `opacity`), quantized `wght` steps, `1.5` canvas DPR cap, zero layout thrash, full `prefers-reduced-motion: reduce` support | [DESIGN.md](file:///Users/saif/Downloads/Modern_Learners/DESIGN.md), [liquid-type-controller.tsx](file:///Users/saif/Downloads/Modern_Learners/components/landing/liquid-type-controller.tsx) | `tests/landing-visual-system.test.ts` |

---

## 3. Core Backend Subsystems & Services (`lib/services/*`)

### 3.1 Examinations, Subjective Pipeline & Evaluation Safety
- **HTML Importer**: `exam-importer.service.ts` + `/api/exams/import-preview` + `/api/exams/import` parse ICSE/school HTML papers via Cheerio, validate JSON contract (`docs/EXAM_FORMAT.md`), sanitize HTML via `sanitize-html`, create reusable `QuestionPaper` (`QP-XXXXXX`) and `Exam`.
- **Execution Engine**: `exam-attempt.service.ts`, `grading.service.ts`, `fill-in-blank.service.ts`, `official-question-types.ts`. Freezes `AttemptQuestion.questionSnapshot` and server `serverDeadline` at start; auto-grades objective types; tracks multi-attempt eligibility (`result-eligibility.service.ts`, avoiding double-counting marks bugs).
- **Handwritten Vision & Advisory Grading**:
  - `document-storage.service.ts` compresses student uploads to WebP/AVIF via `sharp` and stores privately (Vercel Blob when configured, secure DB/route streaming fallback) behind `/api/documents/[id]`.
  - `vision-extraction.service.ts` -> `question-matching.service.ts` (`SubmissionMapping`) -> `subjective-evaluation.service.ts` (`AIEvaluation`) -> `evaluation-queue.service.ts`.
  - `subjective-review-bundle.service.ts` & `teacher-review.service.ts` & `question-mark-correction.service.ts`: **AI marks remain strictly advisory** until an authenticated Admin records `TeacherEvaluationReview` or explicit per-question mark override (`/api/admin/results/[id]/questions/[questionId]/marks`). Multi-page/image rotation happens in the unified Admin Review Modal.

### 3.2 Syllabus Mastery Tracker & AI Tutor (`syllabus.service.ts`, `student-tutor.service.ts`)
- Vision extraction (`MODEL_ROUTES.VISION`) or pasted outline ingestion into `SyllabusPlan` + de-duplicated `SyllabusTopic` rows (with topic deletion and spaced schedule recomputation on `/api/student/syllabus/[planId]/replan`).
- Socratic vs Direct AI tutor (`POST /api/student/ai-tutor`) enforces daily student quotas (`ai-quota.service.ts`), logs token/USD cost in `StudentTutorMessage`, and links matched YouTube study queries (`youtube-study.service.ts`).

### 3.3 48-Hour Homework Engine (`homework.service.ts`)
- **Triggers (`HomeworkTriggerType`)**:
  - `DAILY_MATHS_MCQ`: Automated daily Maths assignments (including auto-routing Maths-only tier students, e.g., Rs. 1000 monthly fee tier).
  - `SYLLABUS_COMPLETED`: Fires when a student marks a syllabus topic completed/in-doubt.
  - `AUTO_9PM_SYLLABUS`: Vercel Cron (`/api/cron/homework`, schedule `30 15 * * *` UTC = 21:00 IST) assigns pending syllabus-derived or fallback mixed (3 MCQ + 2 subjective) sets to students with no admin homework assigned that day.
  - `ADMIN_MANUAL`: Admin selects multiple target students/classes, customizes MCQ + subjective counts & optional custom question prompts (`/api/admin/homework`).
- **48-Hour Window & Grading**: Assignments expire automatically after `HOMEWORK_DUE_HOURS = 48` (`EXPIRED`). Students submit both MCQs and typed/handwritten photo answers (`/api/student/homework/[id]/submit`), evaluated by AI with per-question rubric feedback.

### 3.4 Educational Shorts, Home Feed, Comments & 100 Trophies
- **Feed & Onboarding (`learn-feed.service.ts`, `feed-curation.ts`, `learn-content.service.ts`)**:
  - Student onboarding lets users pick subjects (switching automatically between `Computer` for Classes 6–8 and `Computer (Java)` for Classes 9–10) + probable exam chapters.
  - `/api/student/learn/feed` serves infinite 9:16 vertical Shorts (autoplay when >50% visible, persistent mute via `lib/video-mute-store.ts`, no distracting seek bar) and Home mixed cards (16:9 lessons, concept images, Hindi/Hinglish + English mix).
  - Cross-student comments & replies stored in `LearnContentComment` (`/api/student/learn/comments`).
  - Admin Content Studio (`/admin/content-studio`) manages channels, manual uploads, AI rubric scoring (`totalScore >= 85` auto-publish threshold), moderation status (`PENDING_REVIEW`, `PUBLISHED`, `REJECTED`), and student reports (`LearnContentReport`).
- **100-Trophy System (`lib/achievements/catalog.ts`, `lib/services/learn-badges.ts`)**:
  - 100 defined trophies across 10 collections (`A`–`J`) and 5 tiers (`Bronze`, `Silver`, `Gold`, `Platinum`, `Crystal`), backed by `/public/achievements/v1/<id>.svg` and `StudentLearnBadge` + legacy badge compatibility mapping (`LEGACY_BADGE_MAP`).
  - Unlock banner (`trophy-unlock-banner.tsx`) reveals newly earned trophies dynamically; Showcase Vault displays unlocked vs locked cards.

### 3.5 Balance Score Card (BSC) Leaderboard & Telemetry (`leaderboard.service.ts`, `telemetry.service.ts`)
- Weighted BSC Formula (0–100 scale):
  - `35%` Official Exam Average Percentage
  - `20%` Homework Completion Rate
  - `15%` Attendance Rate
  - `15%` Practice Studio Sessions Done (`10` sessions = `100%`)
  - `15%` Active Study Time (`180` minutes = `100%`, tracked via `StudentActivityLog` heartbeats at `/api/student/telemetry`)
- Supports class-scoped peer scorecards, overall school leader, trophies earned summary, and admin privacy toggles (`LeaderboardPrivacySettings`).

### 3.6 Attendance Self-Check-In (`attendance.service.ts`)
- Students can self-check in (`AttendanceMethod.STUDENT_CHECKIN`) via `/api/student/attendance/check-in` when enabled; system safely handles `AttendanceSession` creation without invalid creator foreign-key violations (`createdBy: null` when triggered by student check-in, nullable FK `User?`).
- Admins view date-wise attendance sessions & audit logs (`/admin/attendance`, `/api/attendance/logs`) and override individual student statuses anytime.

### 3.7 Monthly Tuition Fees, Self-Enrollment & Profile Requests
- **Fees (`fee.service.ts`, `fee-gateway.service.ts`, `fee-receipt-pdf.ts`)**:
  - Monthly cycles anchored to 30th due date (`DEFAULT_UPI_ID = "ohola@axisb"`), QR generation via `qrcode`, PhonePe/GPay deep links, Cash Claim submission, Admin Verify / Reject / Delete Rejected Claim (`/api/admin/fees/[paymentId]`), PDF receipt download (`/api/student/fees/receipts/[paymentId]`), and decoupled Razorpay webhook reconciliation (`FeeGatewayLink` + `/api/webhooks/razorpay`).
- **Enrollment (`enrollment-request.service.ts`)**: Public intake at `/enroll` (`/api/enrollment-requests`, `/api/enrollment-requests/status`) creates `EnrollmentRequest` (`PENDING`) with hashed PIN; Admin approves into active `Student` + `StudentEnrollment` with generated roll number.
- **Profile Updates (`profile-request.service.ts`)**: Students upload compressed avatar photos (`/api/student/profile/photo`), change their 4-digit PIN using old-PIN verification, or update name/phone/email (supports Admin toggle between instant auto-approve and Admin review queue `/api/admin/profile-requests`).

### 3.8 AI Gateway Multi-Provider Fallback (`lib/ai/config.ts`, `lib/ai/gateway.service.ts`)
Provider priority (unless `AI_PROVIDER="omniroute"` forces OmniRoute first):
1. **Google Gemini** (`GEMINI_API_KEY` -> OpenAI-compatible Gemini endpoint)
2. **Groq** (`GROQ_API_KEY`)
3. **OpenAI** (`OPENAI_API_KEY`)
4. **OmniRoute** (`OMNIROUTE_BASE_URL` / `OMNIROUTE_API_KEY`, alias routes `auto`, `auto/reasoning`, `auto/vision`, `auto/multimodal`, `auto/fast`, `auto/cheap`)
Explicit quota / rate-limit errors surface clearly in Admin Review & Evaluation UIs rather than silently failing.

### 3.9 Outbound Messaging & Automations (`notification.service.ts`, `student-reminders.service.ts`)
- **Meta WhatsApp Cloud API** + **EmailGini HTTP API** + **Gmail SMTP (`nodemailer`)** backed by idempotent `OutboundNotice` ledger (`@@unique([eventKey, channel, recipient])`).
- Tracks global WhatsApp toggle (`WHATSAPP_GLOBAL_ENABLED`) and monthly cap alerts (`1000`/month budget warnings at 850, 950, 1000).
- Stores Meta message IDs & delivery errors in `OutboundNotice` (visible in Admin Reminders/Logs, hidden from students).
- Automated cron `/api/cron/notifications` (`30 1 * * *` UTC = 07:00 IST) dispatches queued fee, homework, attendance, syllabus, profile-photo, and monthly performance digest reminders.

### 3.10 Institutional Intelligence & Interventions (`institutional-intelligence.service.ts`)
- Multi-dimensional cohort analytics across mastery bands (`CRITICAL`, `NEEDS_IMPROVEMENT`, `DEVELOPING`, `PROFICIENT`, `ADVANCED`), period deltas, attendance vs score correlation, revenue/collection metrics, needs-attention detection, and persisted teacher intervention cases (`NEW` -> `UNDER_REVIEW` -> `ACTION_PLANNED` -> `PARENT_CONTACTED` -> `MONITORING` -> `RESOLVED`/`DISMISSED`).

---

## 4. Environment Variables Reference (Names & Purpose Only)

> **Security Rule**: Never commit real secret values to git or Markdown files. Set these in `.env` locally or Vercel Project Settings in production.

| Category | Environment Variables |
|---|---|
| **Core Database & Auth** | `DATABASE_URL`, `AUTH_SECRET`, `AUTH_RSA_PRIVATE_KEY`, `AUTH_RSA_PRIVATE_KEY_B64`, `AUTH_RSA_PUBLIC_KEY`, `AUTH_RSA_PUBLIC_KEY_B64`, `NODE_ENV` |
| **App Metadata & Seed** | `NEXT_PUBLIC_APP_NAME`, `NEXT_PUBLIC_APP_URL`, `ADMIN_EMAIL`, `ADMIN_USERNAME`, `ADMIN_NAME`, `ADMIN_PASSWORD` |
| **Vercel Crons & Blob** | `CRON_SECRET`, `BLOB_READ_WRITE_TOKEN` |
| **AI Providers** | `AI_PROVIDER`, `AI_01H_MATCHING_THRESHOLD`, `OMNIROUTE_BASE_URL`, `OMNIROUTE_API_KEY`, `OMNIROUTE_DEFAULT_MODEL`, `OMNIROUTE_EVAL_MODEL`, `OMNIROUTE_DEFAULT_TIMEOUT_MS`, `OMNIROUTE_MAX_RETRIES`, `OMNIROUTE_INITIAL_BACKOFF_MS`, `OMNIROUTE_BACKOFF_FACTOR`, `GEMINI_API_KEY`, `GEMINI_BASE_URL`, `GEMINI_EVAL_MODEL`, `GEMINI_REASONING_MODEL`, `GEMINI_VISION_MODEL`, `GEMINI_FALLBACK_MODEL`, `GROQ_API_KEY`, `GROQ_BASE_URL`, `GROQ_EVAL_MODEL`, `GROQ_VISION_MODEL`, `OPENAI_API_KEY`, `OPENAI_BASE_URL`, `OPENAI_EVAL_MODEL`, `OPENAI_REASONING_MODEL`, `OPENAI_VISION_MODEL` |
| **Messaging (WhatsApp & Email)** | `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_TEMPLATE_NAME`, `WHATSAPP_TEMPLATE_LANGUAGE`, `WHATSAPP_GRAPH_VERSION`, `EMAIL_GINI_API_KEY`, `EMAIL_GINI_API_URL`, `EMAIL_GINI_FROM`, `GMAIL_USER`, `GMAIL_APP_PASSWORD`, `NOTIFICATION_ADMIN_EMAIL` |
| **Media & Payments** | `YOUTUBE_API_KEY`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` |

---

## 5. Complete Route & API Surface Inventory

- **Public Routes**: `/`, `/enroll`, `/privacy`, `/policies`, `/auth/student-login`, `/auth/admin-login`, `/staff`
- **Student Routes**: `/student`, `/student/homework`, `/student/learn`, `/student/performance`, `/student/results`, `/student/results/[id]`, `/student/exams/[id]`, `/student/syllabus`, `/student/tutor`, `/student/attendance`, `/student/leaderboard`, `/student/fees`, `/student/report-card`, `/student/profile`
- **Practice Routes**: `/practice`, `/practice/import`, `/practice/[id]`, `/practice/paper/[paperId]`, `/practice/result/[id]`
- **Admin Routes**: `/admin`, `/admin/students`, `/admin/students/[id]`, `/admin/students/[id]/report-card`, `/admin/students/promotion`, `/admin/syllabus`, `/admin/content-studio`, `/admin/homework`, `/admin/fees`, `/admin/attendance`, `/admin/attendance/[id]`, `/admin/papers`, `/admin/papers/[id]`, `/admin/papers/[id]/create-exam`, `/admin/questions`, `/admin/exams`, `/admin/exams/import`, `/admin/exams/[id]`, `/admin/exams/[id]/assign`, `/admin/results`, `/admin/results/[id]`, `/admin/evaluations`, `/admin/appeals`, `/admin/practice`, `/admin/retakes`, `/admin/leaderboard`, `/admin/analytics`, `/admin/analytics/attendance`, `/admin/analytics/engagement`, `/admin/analytics/mastery`, `/admin/interventions`, `/admin/reports`, `/admin/settings`
- **API Route Groups (`/api/**`)**:
  - `academic/*` (`chapters`, `classes`, `sessions`)
  - `auth/*` (`admin/login`, `student/login`, `logout`, `me`)
  - `enrollment-requests/*` & `admin/enrollment-requests/[id]`
  - `students/*`, `admin/profile-requests`, `admin/reminders`
  - `admin/syllabus/*`, `student/syllabus/*`
  - `admin/homework/*`, `student/homework/*`, `cron/homework`, `cron/notifications`
  - `admin/fees/*`, `student/fees/*`, `webhooks/razorpay`
  - `attendance/*`, `student/attendance/*`
  - `exams/*`, `papers/*`, `questions/*`, `student/exams/*`, `student/attempts/*`, `results/*`, `admin/results/*`, `admin/evaluations/*`, `admin/submissions/*`, `admin/reviews/*`, `admin/appeals/*`, `admin/retakes/*`, `student/appeals`, `student/retakes/*`, `documents/*`
  - `practice/*`, `admin/practice/papers/*`
  - `admin/content-studio/*`, `student/learn/*`, `learn/media/[id]`, `learn/poster`, `student/study-videos`, `student/achievements`
  - `analytics/*`, `leaderboards/*`, `reports/*`, `admin/ai-usage`, `admin/settings`, `student/ai-tutor`, `student/search`, `student/telemetry`, `student/profile/*`

---

## 6. Native Mobile Wrappers (`android-student`, `android-webapp`, `ios-student`)

| Project Directory | Stack / Bundle ID | Target URL | Purpose |
|---|---|---|---|
| `android-student` | Kotlin + Jetpack Compose (`com.modernlearners.student`, `versionCode 8`, `versionName 4.0.0`) | `https://modernlearns.vercel.app` | Native Compose student shell matching Mindora Quiet Luxury + Hero Drop UI (`Mindora-Student.apk`) |
| `android-webapp` | Kotlin + Android WebView (`com.modernlearners.webapp`, `versionCode 2`, `versionName 2.0.0`) | `https://modernlearns.vercel.app` | Direct full-parity WebView APK container with Mindora Hero Drop splash matching live web UI (`Mindora-WebApp.apk`) |
| `ios-student` | SwiftUI + `WKWebView` + XcodeGen (`project.yml`, `com.modernlearners.student`, iOS `16.0+`, unsigned `.ipa` builder `build-ipa.sh` for AltStore/LiveContainer signing) | Live production portal | Native iOS launch splash (`"Learning, Reimagined."`) + full portal WebView container |

---

## 7. Coding Agent Onboarding & Repository Conventions

Any future AI coding agent cloning or extending **Mindora** *(Maintained by Saif)* should start here:
1. **Architecture Entry Points**:
   - Navigation manifest (Single Source of Truth): [`components/navigation/manifest.ts`](file:///Users/saif/Downloads/Modern_Learners/components/navigation/manifest.ts)
   - Prisma schema: [`prisma/schema.prisma`](file:///Users/saif/Downloads/Modern_Learners/prisma/schema.prisma) — summarized in [`docs/DATABASE_SCHEMA.md`](file:///Users/saif/Downloads/Modern_Learners/docs/DATABASE_SCHEMA.md)
   - Three CSS visual surfaces: [`components/landing/landing.css`](file:///Users/saif/Downloads/Modern_Learners/components/landing/landing.css) (`.lg-root`), [`app/portal-palette.css`](file:///Users/saif/Downloads/Modern_Learners/app/portal-palette.css) (Student Quiet Luxury + zones), [`app/admin/institution.css`](file:///Users/saif/Downloads/Modern_Learners/app/admin/institution.css) (Admin V3/V4)
2. **Non-Negotiable Rules**:
   - **Zero blue/indigo/violet accents** anywhere on web or Android. Always use Obsidian (`#101114`), Warm Ivory (`#F4F0E8`), and Champagne Gold (`#D9BC85` / `#E2BA64`), reserving Crimson (`#BE123C`) for Exam Focus Zone.
   - **Landing Hero Drop Isolation**: Keep landing selectors inside `.lg-root`, preserve `1` `<h1>` and `<= 3` `.lg-cta-primary` buttons, never use `infinite` animations or `transition-all` in `landing.css`.
   - **AI Advisory Gate**: `AIEvaluation` never auto-publishes official scores; `TeacherEvaluationReview` must confirm official marks.
   - **HTML Exam Backwards Compatibility**: Keep `modern-learners-exam-v1` HTML format metadata supported when importing exams.
3. **Mandatory Pre-Push Checks**:
   - `npm run typecheck && npm test && npm run lint && NODE_ENV=production npm run build`

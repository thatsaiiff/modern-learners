# Mindora

**Production Academic Management, ICSE Examination, Homework, Attendance, Tuition Fee, Shorts Learning Feed & Performance Platform** *(Maintained by Saif)*

Built with **Next.js 15.5 (App Router)**, **React 19**, **TypeScript**, **Tailwind CSS**, **Prisma ORM 6**, **PostgreSQL (Neon)**, **Vercel Blob**, **OmniRoute / Gemini / Groq / OpenAI AI Gateway**, **Meta WhatsApp Cloud API**, **EmailGini / Gmail SMTP**, **GSAP**, **Three.js**, **PDFKit**, and **Sharp**, alongside companion **Android (`android-student`, `android-webapp`)** and **iOS (`ios-student`)** mobile clients.

---

## Screenshots & Login Showcase

### Editorial Hero Drop & Animated Mindora Weave (Dark, Light & Mobile)
| Desktop Dark Mode | Desktop Light Mode | Mobile (`390×844`) |
|---|---|---|
| ![Mindora Hero Dark](docs/screenshots/hero-dark.png) | ![Mindora Hero Light](docs/screenshots/hero-light.png) | ![Mindora Mobile Hero](docs/screenshots/hero-mobile.png) |

### Student Portal Sign-In, Self-Enrollment & Encrypted Staff Entry
| Student Sign-In (`/auth/student-login`) | Student Self-Enrollment (`/enroll`) | Admin & Staff Login (`/staff`) |
|---|---|---|
| ![Mindora Student Login](docs/screenshots/student-login.png) | ![Mindora Enrollment](docs/screenshots/self-enrollment.png) | ![Mindora Staff Login](docs/screenshots/staff-login.png) |

---

## Coding Agent Architecture Map

Future agents or engineers cloning and extending **Mindora** should note:
- **Brand & Palette Rules**: Mindora uses **Obsidian (`#08080A` / `#101114` / `#161519`)**, **Warm Porcelain (`#FAFAFA` / `#F5F3EE`)**, and **Champagne Gold (`#D9BC85` / `#E2BA64`)** (with **Crimson `#BE123C`** reserved strictly for Exam Focus mode). Blue/indigo/violet accents are forbidden across Web and Android.
- **Navigation Single Source of Truth**: [`components/navigation/manifest.ts`](components/navigation/manifest.ts) drives public, student, and admin menus (enforced by `tests/navigation-manifest.test.ts`).
- **Scoping & Performance**: Landing UI lives strictly inside `.lg-root` ([`components/landing/landing.css`](components/landing/landing.css)), uses `360×360` transparent animated WebP loops in `public/brand/mindora/`, avoids layout-thrashing animations, and preserves progressive enhancement.
- **Database Schema**: All 26 enums and 42 models are mapped in [`prisma/schema.prisma`](prisma/schema.prisma) and documented in [`docs/DATABASE_SCHEMA.md`](docs/DATABASE_SCHEMA.md).

---

## Core Platform Capabilities

- **Public Editorial Stage (`/`) & Self-Enrollment (`/enroll`)**:
  - **Hero Drop Preloader & Rounded Stage**: Champagne Gold (`#D9BC85`) curtain lifts the Mindora weave mark into the centered navbar and drops the curved-bottom Obsidian stage above a Champagne accent strip.
  - Variable-font spring hero (`"Learning, Reimagined."`) powered by `LiquidTypeController` + interactive floating 12-sheet textbook canvas (`FloatingPages`) with articulated serpent physics & SVG food sprites + outline-free morphing Mindora monogram cycling 16 transparent animated WebP loops (`public/brand/mindora/*.webp` + `mindora-weave-60fps.mp4`).
  - Live student performance overview powered directly by database queries (`getLandingAnalyticsSummary`), sticky WhatsApp contact trigger, plus `/privacy` and `/policies`.
  - Self-service student enrollment intake with PIN creation and mandatory Admin approval queue.
- **Official Examinations & Handwritten AI Grading (`/admin/exams`, `/student/exams/[id]`, `/admin/evaluations`)**:
  - Strict HTML exam importer with schema validation and DOM sanitization (`cheerio` + `sanitize-html`).
  - Server-authoritative login windows, deadlines, frozen per-attempt question/option snapshots (`AttemptQuestion`), randomized MCQ order, and support for `MCQ`, `TRUE_FALSE`, `MULTIPLE_CORRECT`, `NUMERICAL`, `SHORT_ANSWER`, `LONG_ANSWER`, `IMAGE_BASED`, and `FILL_IN_BLANK`.
  - Handwritten photo upload & compression, Vision SER extraction, structured question-block mapping (`SubmissionMapping`), advisory AI grading (`AIEvaluation`), unified admin review bundle with multi-rotation viewer, and explicit `TeacherEvaluationReview` sign-off before results become official.
- **Practice Studio (`/practice`)**:
  - AI paper generator, HTML practice importer, manual question builder, private vs `SHARED_CLASS` vs `PUBLIC_ACADEMY` visibility library, and instant formative feedback (strictly isolated from official `Result` GPA/rankings).
- **Syllabus Mastery Tracker & Socratic AI Tutor (`/student/syllabus`, `/student/tutor`, `/admin/syllabus`)**:
  - Syllabus photo/text extraction into `SyllabusPlan` & `SyllabusTopic` rows with topic de-duplication, delete support, doubt tags (`NOT_STARTED`, `UNDERSTAND`, `LEARN`, `TEST`, `REPEAT`, `COMPLETED`, `HIGHLY_DOUBTFUL`, `NEEDS_IMPROVEMENT`, `NOT_UNDERSTOOD`), date/time scheduling, and individual per-student admin progress monitoring.
- **48-Hour Homework Engine (`/student/homework`, `/admin/homework`, `/api/cron/homework`)**:
  - Automated daily Maths MCQ, syllabus-completion triggered assignments, 9:00 PM IST fallback auto-assignment via Vercel Cron, admin multi-student mixed MCQ + subjective assignment builder, typed + photo answer uploads with AI rubric feedback, and peer homework completion tracking.
- **Educational Shorts & Home Feed (`/student/learn`, `/student`, `/admin/content-studio`)**:
  - Onboarding subject/chapter curation (Class 6–10 ICSE, including Computer vs Computer Java split), 9:16 vertical autoplay Shorts feed (>50% viewport threshold, persistent mute state, comment threads & replies, inline concept quizzes), mixed Hindi/English feed items, AI rubric scoring/moderation, and 100-trophy achievement catalog across 10 collections (`lib/achievements/catalog.ts`).
- **Balance Score Card (BSC) Leaderboard & 100 Trophies (`/student/leaderboard`, `/admin/leaderboard`)**:
  - Weighted BSC composite score (`35%` Exam Avg + `20%` Homework Completion + `15%` Attendance + `15%` Practice Sessions + `15%` Study Time), peer class scorecards, and interactive 100-trophy unlock vault.
- **Attendance Self Check-In, Tuition Fees & Outbound Automations (`/student/attendance`, `/student/fees`, `/admin/fees`, `/admin/interventions`)**:
  - Student self-check-in attendance sessions with date-wise teacher correction logs.
  - Monthly fee ledger (`ohola@axisb` UPI QR initiation, cash claim review, reject & delete cleanup, PDF receipt generation via `pdfkit`, and Razorpay webhook reconciliation via `FeeGatewayLink`).
  - Meta WhatsApp Cloud API + EmailGini / Gmail SMTP notification queue (`OutboundNotice`) with admin audit/message logs and institutional intelligence + intervention case tracking.

---

## Documentation Index

| Document | Scope |
|---|---|
| [docs/PRD.md](docs/PRD.md) | Product Requirements Document (V1, V2, and current V3–V5 platform modules) |
| [docs/TRD.md](docs/TRD.md) | Technical Requirements Document (architecture, AI routing, storage, crons, API map, mobile targets) |
| [docs/TAD.md](docs/TAD.md) | Foundational Technical Architecture Document & V2 addendum |
| [docs/DATABASE_SCHEMA.md](docs/DATABASE_SCHEMA.md) | Complete PostgreSQL / Prisma ORM schema reference (26 enums, 42+ models, relations & invariants) |
| [docs/UI_UX_DESIGN_SYSTEM.md](docs/UI_UX_DESIGN_SYSTEM.md) | Consolidated 3-surface UI/UX spec: Landing Stage, Student Quiet Luxury, Admin Workspace V3/V4, Figma links & 120fps rules |
| [DESIGN.md](DESIGN.md) | Normative application design contract enforced by Vitest (`tests/design-system.test.ts` & `tests/landing-visual-system.test.ts`) |
| [docs/CLONING_AND_RESTYLING_GUIDE.md](docs/CLONING_AND_RESTYLING_GUIDE.md) | Step-by-step guide to clone, white-label, re-theme CSS/brand assets, and pass all CI guardrails |
| [docs/EXAM_FORMAT.md](docs/EXAM_FORMAT.md) | Mindora (`modern-learners-exam-v1` schema) HTML Exam Format v1.0 specification |
| [docs/AI_EVALUATION_ARCHITECTURE.md](docs/AI_EVALUATION_ARCHITECTURE.md) | Vision OCR extraction, SER mapping, advisory AI grading, and teacher review architecture |
| [docs/VERCEL_NEON_DEPLOYMENT.md](docs/VERCEL_NEON_DEPLOYMENT.md) | Vercel + Neon PostgreSQL deployment workflow & disaster recovery |
| [docs/DEPLOYMENT_REQUIREMENTS.md](docs/DEPLOYMENT_REQUIREMENTS.md) | Infrastructure, external integrations, storage, and security requirements |
| [docs/DECISIONS.md](docs/DECISIONS.md) | Architecture Decision Records (ADR-001 through ADR-011) |
| [docs/PRODUCTION_CHECKLIST.md](docs/PRODUCTION_CHECKLIST.md) | Production readiness checklist |
| [docs/PRODUCTION_SMOKE_TEST.md](docs/PRODUCTION_SMOKE_TEST.md) | Post-deploy smoke verification steps |
| [docs/MANUAL_ACCEPTANCE_TESTS.md](docs/MANUAL_ACCEPTANCE_TESTS.md) | End-to-end manual QA walkthrough |

---

## Local Development Quickstart

### 1. Prerequisites
- **Node.js** `>= 20` (CI runs Node **22**)
- **PostgreSQL** (`>= 14`, local or Neon Serverless Postgres with `?sslmode=require`)
- **ffmpeg** (only needed if regenerating animated WebPs in `public/brand/mindora/` or legacy GIFs via `scripts/generate-brand-gifs.mjs`)

### 2. Configure Environment
```bash
cp .env.example .env
```
Configure at minimum `DATABASE_URL` and `AUTH_SECRET` (32+ chars), plus optional keys documented in [docs/TRD.md](docs/TRD.md) for Vercel Blob, OmniRoute/Gemini/Groq/OpenAI, Meta WhatsApp Cloud API, EmailGini/Gmail SMTP, YouTube Data API, and Razorpay webhooks. **Never commit `.env`, `.env.local`, or credential dumps.**

### 3. Install, Generate Prisma Client & Seed
```bash
npm install
npx prisma generate
npx prisma db push
npm run prisma:seed
```
Seeding initializes Academic Session `2026-27`, Classes `6`–`10`, subjects (`MAT`, `PHY`, `CHEM`, `BIO`, `COMP`), system settings, sample chapter/topics, and the Admin user (`ADMIN_PASSWORD` is mandatory when `NODE_ENV=production`).

### 4. Start Development Server
```bash
npm run dev
```
Open `http://localhost:3000`. Student sign-in is at `/auth/student-login`; Staff/Admin sign-in is at `/auth/admin-login` (also `/staff`).

---

## Verification & Automated Testing

```bash
npm test            # Vitest suite (unit, integration & design-contract tests)
npm run typecheck   # tsc --noEmit
npm run lint        # next lint
npm run build       # prisma generate && next build
```

---

## Exact Production Deployment Order

1. **Environment Configuration**: Provision `DATABASE_URL`, `AUTH_SECRET`, `NEXT_PUBLIC_APP_NAME`, `NEXT_PUBLIC_APP_URL`, `CRON_SECRET`, `BLOB_READ_WRITE_TOKEN`, and AI/messaging keys in Vercel project settings.
2. **Database Provisioning & Schema**: Provision Neon PostgreSQL (`?sslmode=require`) and apply schema (`npx prisma db push` or `npx prisma migrate deploy` per migration baseline state).
3. **Seed Baseline Data**: Execute `NODE_ENV=production ADMIN_PASSWORD=... npx tsx prisma/seed.ts`.
4. **Build & Deploy**: Deploy Next.js 15 app on Vercel (`vercel.json` automatically wires `/api/cron/notifications` and `/api/cron/homework`).
5. **Post-Deploy Verification**: Run [docs/PRODUCTION_SMOKE_TEST.md](docs/PRODUCTION_SMOKE_TEST.md) and [docs/MANUAL_ACCEPTANCE_TESTS.md](docs/MANUAL_ACCEPTANCE_TESTS.md).

---

## Continuous Integration

[`.github/workflows/ci.yml`](.github/workflows/ci.yml) runs on pull requests targeting `main` and pushes to `main` under Node `22`:
1. `npm ci`
2. `npx prisma generate`
3. `npm test` (`vitest run`)
4. `npm run typecheck` (`tsc --noEmit`)
5. `npm run lint` (`next lint`)
6. `NODE_ENV=production npm run build`

CI runs with zero repository secrets (all database calls in Vitest are mocked; `AUTH_SECRET` uses a non-production fallback in CI/test contexts) and intentionally does **not** run `prisma migrate deploy` or `prisma db push` against production.

# Modern Learners — Saif Classes

**Production-Oriented Tuition Academic Management, Examination & Student Performance Platform**

Built with Next.js 15 (App Router), React, TypeScript, Tailwind CSS, Prisma ORM, PostgreSQL, and Zod.

---

## 🚀 Exact Production Deployment Order

Follow this exact sequence when deploying to production:

```text
1. Environment Configuration
   ↓ Set DATABASE_URL, AUTH_SECRET (min 32 chars), NEXT_PUBLIC_APP_URL, and NODE_ENV="production"
2. Database Provisioning
   ↓ Provision PostgreSQL instance with SSL enabled (e.g. Neon, Supabase, Railway, RDS)
3. Prisma Migration
   ↓ Run `npx prisma migrate deploy` to establish database schema and foreign keys
4. Admin Account & Initial Seed
   ↓ Run `npx tsx prisma/seed.ts` to initialize classes 6-10, subjects, active session 2026-27, and admin account
5. Application Build & Deployment
   ↓ Deploy Next.js build (`npm run build && npm run start` or Vercel / Railway serverless deploy)
6. Post-Deployment Smoke Test
   ↓ Verify health endpoints and authentication at `/auth/admin-login` and `/auth/student-login`
7. Manual Acceptance Verification
   ↓ Execute the end-to-end journey in `docs/MANUAL_ACCEPTANCE_TESTS.md`
```

---

## 🛠 Local Development Quickstart

### 1. Prerequisites
- Node.js >= 18.x
- PostgreSQL instance running locally or cloud URL

### 2. Setup Environment
```bash
cp .env.example .env
```
Ensure `DATABASE_URL` and `AUTH_SECRET` are configured in `.env`.

### 3. Install Dependencies & Generate Database Client
```bash
npm install
npx prisma generate
```

### 4. Seed Development Database
```bash
npm run prisma:seed
```
Initializes classes 6–10, subjects, session `2026-27`, system defaults, and Admin account (`admin`). Provide `ADMIN_PASSWORD` via environment variable or use local default.

### 5. Start Development Server
```bash
npm run dev
```
Open `http://localhost:3000` in your browser.

---

## 🧪 Verification & Automated Testing

Run the full verification suite before committing or deploying:

```bash
# Run all unit, integration and E2E acceptance tests
npm test

# Run TypeScript typecheck
npm run typecheck

# Run ESLint validation
npm run lint

# Run production build compilation
npm run build
```

---

## 📚 Technical Documentation & Specifications

- `docs/PRD.md` — Product Requirements Document (PRD)
- `docs/TAD.md` — Technical Architecture Document (TAD)
- `docs/EXAM_FORMAT.md` — Modern Learners HTML Exam Format v1.0 Specification
- `docs/schemas/modern-learners-exam-v1.schema.json` — Machine-readable exam JSON schema
- `docs/DECISIONS.md` — Architectural Decisions Log (ADR-001 through ADR-011)
- `docs/IMPLEMENTATION_PLAN.md` — Complete 15-section system implementation plan
- `docs/PRODUCTION_CHECKLIST.md` — 24-point production readiness and deployment checklist
- `docs/MANUAL_ACCEPTANCE_TESTS.md` — Step-by-step manual acceptance testing guide

---

## 🛡 Security Architecture Highlights

- **Dual-Mode Session Management**: Secure HTTP-only JWT cookies for Admin (`ml_admin_session`) and Student (`ml_student_session`).
- **Server-Authoritative Exam Timing**: Exam login windows and duration deadlines are enforced strictly on the server; client clock changes cannot alter examination deadlines.
- **Answer Key Security**: Correct answers and scoring metadata are stripped from student delivery payloads before submission.
- **Untrusted HTML Sanitization**: Uploaded HTML question papers are parsed through Cheerio and sanitized using strict DOMPurify rules, stripping all executable JavaScript, iframes, and inline event handlers.
- **Non-Destructive Lifecycle**: Academic promotions and rollbacks maintain complete historical continuity; past exam attempts, enrollments, and report cards remain permanently accessible.

---

## 🔄 Continuous Integration

`.github/workflows/ci.yml` replaces the manual verification sequence. It runs the
same gates a developer runs locally, in the same order, and **fails the check on
any of them**.

### When it runs

| Trigger | Purpose |
|---|---|
| Pull request targeting `main` | Merge gate |
| Push to `main` | Confirms the branch tip is green |
| Direct push to any other branch | **Does not run** — PRs cover review branches |

Superseded runs on the same ref are cancelled automatically, so a rapid series of
pushes cannot report a stale green result against newer code.

### What it checks

In this exact order:

1. **`npm ci`** — installs the exact `package-lock.json` tree; fails if the
   lockfile and `package.json` disagree.
2. **`npx prisma generate`** — regenerates the client from `prisma/schema.prisma`
   and fails loudly if schema and client drift apart.
3. **`npm test`** — the full Vitest suite (`vitest run`).
4. **`npm run typecheck`** — `tsc --noEmit`.
5. **`npm run lint`** — `next lint`.
6. **`NODE_ENV=production npm run build`** — production compilation.

Steps 3–6 are the existing `package.json` scripts, unchanged. No new scripts were
added.

### CI needs no database and no secrets

The pipeline passes with a **completely empty environment**. This was verified on
the committed tree with `env -i`, not assumed:

- `prisma generate` reads `prisma/schema.prisma` only and never resolves the
  datasource `url = env("DATABASE_URL")`.
- No test constructs a real `PrismaClient`; every test mocks the database.
- `AUTH_SECRET` has a hard-coded fallback in `lib/auth/jwt.ts`.
- The AI and Blob token variables are read lazily inside request handlers, which
  a build never invokes.

The workflow therefore requests **no repository secrets** and declares
`permissions: contents: read`. It cannot leak a credential because it never holds
one.

Node is pinned to **major 22**, chosen from evidence: `@types/node` is `22.20.4`,
`next@15.5.24` requires `>= 20`, and `vitest@3` requires `^18 || ^20 || >= 22`
(which excludes 19 and 21).

### Lint warnings do not fail the build

The repository currently carries **5 pre-existing lint warnings** (unused
imports/variables in `grading.service.ts`, `teacher-review.service.ts` and
`vision-extraction.service.ts`), tracked as known UI debt. `next lint` exits
non-zero only on **errors**, so those warnings are reported and do not block
merging. CI does not suppress, auto-fix or ignore them.

### Production database migrations are intentionally NOT performed by CI

CI **never** runs `prisma migrate deploy`, `db push`, `migrate dev`, `migrate diff`
or `prisma:seed` — not in any branch, step or conditional.

This is deliberate. A migration applied on every push would couple merge status to
production schema state and would let an ordinary pull request mutate a real
database. Schema changes reach production through a separate, deliberate,
manually reviewed operation.

> **Operational note.** Production was provisioned with `prisma db push`, so it has
> no `_prisma_migrations` bookkeeping table. Running `migrate deploy` against it
> as-is would attempt to replay the entire migration history. That repair is a
> separate controlled task and must be resolved before migrations are first applied
> in production. See `docs/VERCEL_NEON_DEPLOYMENT.md` and
> `docs/PRODUCTION_CHECKLIST.md`.

### Vercel deployment is handled separately

This workflow **does not deploy**. Once CI is verified green, deployment remains a
separate, manually approved step so that a failing build can never ship and no
deployment credentials live in the CI configuration. See
`docs/DEPLOYMENT_REQUIREMENTS.md`.

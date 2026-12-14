# Mindora — Cloning & Restyling Guide

Use this playbook to **clone Mindora** *(Maintained by Saif)* for a new coaching institute, tuition academy, or school, OR to **restyle its colors, fonts, Hero Drop animated monogram loops, and mobile wrappers** without breaking TypeScript, Next.js build, or Vitest guardrails.

---

## 1. Quick-Clone Infrastructure Checklist

### Step 1: Repository & Clean Environment
1. Clone repository & install dependencies:
   ```bash
   git clone <your-repo-url> new-academy
   cd new-academy
   npm ci
   ```
2. Copy `.env.example` to `.env` (never commit `.env`):
   ```bash
   cp .env.example .env
   ```
3. Generate a fresh 256-bit `AUTH_SECRET`:
   ```bash
   openssl rand -base64 32
   ```

### Step 2: Provision Postgres (Neon) & Initialize Schema
1. Create a Neon PostgreSQL database (`?sslmode=require` pooled connection string for `DATABASE_URL`).
2. Push schema and regenerate Prisma client:
   ```bash
   npx prisma generate
   npx prisma db push
   ```
3. Seed initial classes (`6`–`10`), subjects (`MAT`, `PHY`, `CHEM`, `BIO`, `COMP`), session (`2026-27`), and Admin account:
   ```bash
   NODE_ENV=production \
   ADMIN_USERNAME="admin" \
   ADMIN_EMAIL="admin@youracademy.com" \
   ADMIN_NAME="Principal / Admin" \
   ADMIN_PASSWORD="<strong-password>" \
   npx tsx prisma/seed.ts
   ```
   To change classes, subjects, or session name before seeding, edit [`prisma/seed.ts`](file:///Users/saif/Downloads/Modern_Learners/prisma/seed.ts) and [`lib/services/roll.service.ts`](file:///Users/saif/Downloads/Modern_Learners/lib/services/roll.service.ts).

### Step 3: Wire Optional Cloud Services
- **File Uploads (`BLOB_READ_WRITE_TOKEN`)**: Enable Vercel Blob so handwritten answers, profile photos, and uploaded Shorts/media compress via `sharp` into WebP/AVIF inside private storage.
- **AI Gateway**: Set `GEMINI_API_KEY` (default primary) or `GROQ_API_KEY` / `OPENAI_API_KEY` / `OMNIROUTE_BASE_URL` + `OMNIROUTE_API_KEY`.
- **WhatsApp Cloud API**: Set `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_TEMPLATE_NAME` (optional graph version override), and update alert recipients in [`lib/services/notification.service.ts`](file:///Users/saif/Downloads/Modern_Learners/lib/services/notification.service.ts).
- **Email Notifications**: Configure `EMAIL_GINI_API_KEY` (+ `EMAIL_GINI_FROM`) and/or `GMAIL_USER` + `GMAIL_APP_PASSWORD`.
- **Tuition Payments (UPI & Razorpay)**: Replace `DEFAULT_UPI_ID`, `DEFAULT_PAYEE_NAME`, and `DEFAULT_FEE_START` in [`lib/services/fee.service.ts`](file:///Users/saif/Downloads/Modern_Learners/lib/services/fee.service.ts), and configure `RAZORPAY_KEY_SECRET` / `RAZORPAY_WEBHOOK_SECRET` if using automated webhook reconciliation.
- **Vercel Crons**: Ensure `CRON_SECRET` is configured in Vercel so [`vercel.json`](file:///Users/saif/Downloads/Modern_Learners/vercel.json) scheduled routes (`/api/cron/notifications` & `/api/cron/homework`) authenticate cleanly.

---

## 2. Rebranding Identity, Copy & Assets

| Branding Element | Exact File(s) to Edit |
|---|---|
| Academy name, metadata & PWA/title | `.env` (`NEXT_PUBLIC_APP_NAME`), [`app/layout.tsx`](file:///Users/saif/Downloads/Modern_Learners/app/layout.tsx), [`components/ui/brand-logo.tsx`](file:///Users/saif/Downloads/Modern_Learners/components/ui/brand-logo.tsx) |
| Landing hero headline (`Learning, Reimagined.`) & copy | [`components/landing/landing-sections.tsx`](file:///Users/saif/Downloads/Modern_Learners/components/landing/landing-sections.tsx) (keep exactly 1 `<h1>` & match route manifest) |
| Floating textbook cards (12 sheets) & food sprites | [`components/landing/floating-pages.tsx`](file:///Users/saif/Downloads/Modern_Learners/components/landing/floating-pages.tsx) (`SHEET_SPECS`, `FOOD_SVGS`, `SERPENT_THEME`) |
| Animated hero monogram loops (16 Mindora Weave WebP + 60fps MP4) | `public/brand/mindora/*.webp` + [`components/landing/ml-morph-logo.tsx`](file:///Users/saif/Downloads/Modern_Learners/components/landing/ml-morph-logo.tsx) (or procedural fallback generator [`scripts/generate-brand-gifs.mjs`](file:///Users/saif/Downloads/Modern_Learners/scripts/generate-brand-gifs.mjs)) |
| Sticky WhatsApp contact number & message | [`components/landing/landing-sections.tsx`](file:///Users/saif/Downloads/Modern_Learners/components/landing/landing-sections.tsx) (`WhatsAppStickyButton`) & [`lib/services/notification.service.ts`](file:///Users/saif/Downloads/Modern_Learners/lib/services/notification.service.ts) |
| Google Tag Manager ID | [`app/layout.tsx`](file:///Users/saif/Downloads/Modern_Learners/app/layout.tsx) (`GTM-M8T4Z8RK` — swap or remove for clones) |
| Fee receipt branding & UPI QR defaults | [`lib/services/fee.service.ts`](file:///Users/saif/Downloads/Modern_Learners/lib/services/fee.service.ts), [`lib/services/fee-receipt-pdf.ts`](file:///Users/saif/Downloads/Modern_Learners/lib/services/fee-receipt-pdf.ts) |
| Shorts curated starter videos | [`scripts/curate-study-videos.ts`](file:///Users/saif/Downloads/Modern_Learners/scripts/curate-study-videos.ts) |

---

## 3. Restyling Colors, Zones & Typography Without Breaking Tests

Modern Learners styles are cleanly tokenized across three layered files:

### 3.1 Swap Public Landing Stage Colors (`.lg-root`)
Edit CSS variables in [`components/landing/landing.css`](file:///Users/saif/Downloads/Modern_Learners/components/landing/landing.css):
- `--lg-stage`, `--lg-surface`, `--lg-ivory`, `--lg-muted`, `--lg-gold`, `--lg-line`
- Update hero light-mode variables inside `html[data-theme="light"] .lg-root` as well.
- **Rules enforced by `tests/landing-visual-system.test.ts`**:
  - Keep all landing rules scoped under `.lg-root` (never leak into app shell).
  - Keep `<h1>` count === `1` and `.lg-cta-primary` count `<= 3`.
  - Use compositor properties (`transform`, `opacity`) only; never animate layout geometry (`width`, `height`, `top`, `left`, `margin`, `padding`).
  - Keep explicit `prefers-reduced-motion: reduce` overrides intact.

### 3.2 Swap Student Portal Palette & Zone Colors
Edit [`app/portal-palette.css`](file:///Users/saif/Downloads/Modern_Learners/app/portal-palette.css):
- Base theme: `:root` (dark) & `html[data-theme="light"]` (`--canvas`, `--panel`, `--panel-solid`, `--well`, `--stroke`, `--ink`, `--secondary`, `--accent`, `--action`).
- **Homework Zone**: `[data-portal-zone="homework"]` (changes header, mobile dock active pill, and surfaces when entering `/student/homework`).
- **Exam Focus Zone**: `[data-portal-zone="exam"]` (crimson exam-lock focus chrome).

### 3.3 Swap Admin Workspace V3/V4 Palette
Edit [`app/admin/institution.css`](file:///Users/saif/Downloads/Modern_Learners/app/admin/institution.css):
- `.ml-admin` (dark) and `html[data-theme="light"] .ml-admin` (`--adm-canvas`, `--adm-sidebar`, `--adm-surface`, `--adm-elevated`, `--adm-border`, `--adm-ink`, `--adm-muted`, `--adm-gold`, `--adm-gold-ink`).
- Avoid adding blurred shadows to `.ml-glass-card` inside `.ml-admin` so high-density data tables remain crisp.

### 3.4 Swap Fonts Safely
1. Edit font imports in [`app/layout.tsx`](file:///Users/saif/Downloads/Modern_Learners/app/layout.tsx) (`Plus_Jakarta_Sans` / `Oswald` or your chosen self-hosted Google/local fonts).
2. Keep Tailwind `fontFamily.sans` & `DESIGN.md` contract alignment intact — note `tests/design-system.test.ts` verifies `DESIGN.md` still retains baseline token documentation identifiers (`Calibrated Academic`, `brand-50`, `brand-950`, `ink-900`, `surface-page`, `success-bg`) and `components/ui/*` primitives (`loading-state.tsx`, `empty-state.tsx`, `error-state.tsx`, `toast.tsx`) remain present.

### 3.5 Navigation Changes
- Declare all links **once** inside [`components/navigation/manifest.ts`](file:///Users/saif/Downloads/Modern_Learners/components/navigation/manifest.ts) (`STUDENT_NAV`, `ADMIN_NAV`, `PUBLIC_NAV`, `PUBLIC_AUTH_NAV`).
- `tests/navigation-manifest.test.ts` fails if any nav `href` lacks a matching `app/**/page.tsx` route or if destinations diverge between mobile and desktop.

---

## 4. Regenerating Brand Monogram GIFs (For New Monogram Letters or Colors)

1. Open [`scripts/generate-brand-gifs.mjs`](file:///Users/saif/Downloads/Modern_Learners/scripts/generate-brand-gifs.mjs).
2. Replace `M_PATH_COMPACT`, `L_PATH_WIDE`, and `LEAF_PATH` with your new monogram SVG paths (viewBox `0 0 320 260`), or tweak the 12 procedural theme renderers (`THEMES`).
3. Ensure `ffmpeg` and `sharp` are available, then run:
   ```bash
   node scripts/generate-brand-gifs.mjs
   ```
   This regenerates `public/brand/ml-gifs/ml-01-*.gif` through `ml-12-*.gif` plus `ml-brand-showcase.gif` with clean 1-bit transparency (`reserve_transparent=1`).

---

## 5. Rebuilding Native Mobile Clients for a Cloned Domain

1. **Android Native Compose (`android-student`)**:
   - Update `applicationId`, `versionCode`, `versionName`, and `API_BASE_URL` in [`android-student/app/build.gradle.kts`](file:///Users/saif/Downloads/Modern_Learners/android-student/app/build.gradle.kts), plus `res/values/strings.xml` / app icon.
   - Build APK: `cd android-student && ./gradlew assembleRelease`.
2. **Android WebView Container (`android-webapp`)**:
   - Update `applicationId` and `WEBAPP_URL` in [`android-webapp/app/build.gradle.kts`](file:///Users/saif/Downloads/Modern_Learners/android-webapp/app/build.gradle.kts).
   - Build APK: `cd android-webapp && ./gradlew assembleRelease`.
3. **iOS SwiftUI + WKWebView (`ios-student`)**:
   - Update `bundleIdPrefix`, `PRODUCT_BUNDLE_IDENTIFIER`, and `PRODUCT_NAME` in [`ios-student/project.yml`](file:///Users/saif/Downloads/Modern_Learners/ios-student/project.yml) and target URL in [`ios-student/Sources/WebContainerView.swift`](file:///Users/saif/Downloads/Modern_Learners/ios-student/Sources/WebContainerView.swift).
   - Run `./build-ipa.sh` to output an unsigned `.ipa` ready for LiveContainer / AltStore / developer signing.

---

## 6. Mandatory Pre-Deploy Verification Gate

After any clone or restyle change, run all four checks before deploying:

```bash
npx prisma generate
npm test
npm run typecheck
npm run lint
NODE_ENV=production npm run build
```

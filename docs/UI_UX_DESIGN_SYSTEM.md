# Mindora — UI/UX & Design System Guide

This document describes all **three live visual surfaces** of **Mindora** *(Maintained by Saif)*, their CSS token architectures, typography, motion systems, 60–120fps performance constraints, interactive mechanics, Figma design references, and dark/light theme contracts.

For the normative guardrail contract enforced by automated tests (`tests/design-system.test.ts` and `tests/landing-visual-system.test.ts`), also read [DESIGN.md](file:///Users/saif/Downloads/Modern_Learners/DESIGN.md).

---

## 1. The Three Scoped Design Surfaces

Modern Learners intentionally separates its UI into three distinct CSS token scopes so public brand storytelling, student motivation, and high-density admin operations each stay optimized without style bleed:

| Surface | Root Selector / Scope | Primary Stylesheet | Visual Philosophy |
|---|---|---|---|
| **1. Public Editorial Stage** (`/`, `/enroll`, `/privacy`, `/policies`) | `.lg-root` | [`components/landing/landing.css`](file:///Users/saif/Downloads/Modern_Learners/components/landing/landing.css) | Hero Drop centered navbar + rounded-bottom Obsidian stage over Champagne `#D9BC85` strip, cycling transparent Mindora Weave loops, liquid spring typography, floating textbook & serpent canvas |
| **2. Student Portal** (`/student/**`, `/practice/**`) | `html` + `[data-portal-zone]` (`default`, `homework`, `exam`) | [`app/portal-palette.css`](file:///Users/saif/Downloads/Modern_Learners/app/portal-palette.css) | **Quiet Luxury Monochrome + Zone-Aware Liquid Glass**: Dark obsidian (`#161519`) / Warm Porcelain (`#f5f3ee`) + Champagne Gold (`#d6af7d`), zero blue/indigo/purple globally |
| **3. Admin Workspace V3 + V4** (`/admin/**`) | `.ml-admin` | [`app/admin/institution.css`](file:///Users/saif/Downloads/Modern_Learners/app/admin/institution.css) | **Obsidian & Champagne Operational Console**: Matte charcoal (`#101114` / `#191a1f` / `#222329`), restrained `#d9bc85` gold actions, `#f4f0e8` ivory ink, zero heavy blurs on cards, dense tables on desktop & stacked cards on mobile |

---

## 2. Fonts & Global Typography (`app/layout.tsx`)

- **UI / Sans / Headings**: Self-hosted `Plus_Jakarta_Sans` (`--font-plus-jakarta`) — zero external font CDN waterfall, crisp weight hierarchy across landing, student, and admin portals.
- **Metrics / Numerals**: Self-hosted `Oswald` (`--font-oswald`) with `font-variant-numeric: tabular-nums` for exam percentages, scores, clocks, and KPIs.
- **Hero Editorial Serif Accent**: Italic Georgia serif (`font-family: Georgia, "Times New Roman", serif; font-style: italic`) applied specifically to `"Reimagined."` in the hero (`Learning, Reimagined.`) with subtle warm champagne underline glow.
- **PDF Receipt Devanagari Support**: `@fontsource/noto-sans-devanagari` bundled via `outputFileTracingIncludes` in [`next.config.ts`](file:///Users/saif/Downloads/Modern_Learners/next.config.ts).

---

## 3. Public Landing Stage (`.lg-root`) — Motion & Brand System

### 3.1 Hero Drop Curtain, Centered Header & Morphing Mindora Weave Logo ([`hero-drop-curtain.tsx`](file:///Users/saif/Downloads/Modern_Learners/components/landing/hero-drop-curtain.tsx), [`ml-morph-logo.tsx`](file:///Users/saif/Downloads/Modern_Learners/components/landing/ml-morph-logo.tsx))
- **Hero Drop Preloader Curtain**: On initial session visit (respecting `prefers-reduced-motion: reduce`), a Champagne Gold (`#D9BC85`) curtain holds the centered Mindora weave mark (`BrandLogoMark`), lifts & scales it into the centered header emblem (`landing-nav.tsx`), and drops cleanly down to reveal a curved-bottom hero frame (`border-bottom-left/right-radius`) resting over a crisp 46px Champagne Gold bottom bar.
- **Centered Navbar Anatomy**: Minimal left Menu button (opens the fullscreen navigation overlay on mobile & desktop), centered interlocking Mindora weave mark + `"MINDORA"` wordmark, and right actions (`Enroll`, `ThemeToggle`, `Enter`).
- **16 Transparent Mindora Weave Loops** (`public/brand/mindora/*.webp` + `mindora-weave-60fps.mp4`): Edge-floodfill transparent 360px animated WebPs melt cleanly onto both Obsidian (`#08080A`) and Light Porcelain (`#FAFAFA`) stages (`01-platinum.webp` through `16-spun-gold.webp`), cycling every **2.4s** or on click/tap.

### 3.2 Variable-Font Hero (`LiquidTypeController`)
- Target element: `#liquid-type-section`, headline `"Learning, Reimagined."` split into `.lg-liquid-char-wrap` / `.lg-liquid-char-inner` character spans.
- **120fps Optimization Architecture**:
  - Animates `transform: scale3d(...)` and quantized **100-unit `font-weight` buckets** (`100`–`900`) rather than continuous arbitrary floats so rasterization caches hit cleanly without tanking mobile/low-end GPUs.
  - Background `#liquid-type-canvas` renders lightweight cursor wake particles and quadratic-fade dual-ring click shockwaves at DPR capped at `1.5`.
  - Connects to the background serpent coordinates via [`lib/landing-snake-bridge.ts`](file:///Users/saif/Downloads/Modern_Learners/lib/landing-snake-bridge.ts) so the serpent slithering near hero characters creates live typography weight waves even without cursor movement.

### 3.3 Floating Textbook Canvas & Articulated Serpent ([`floating-pages.tsx`](file:///Users/saif/Downloads/Modern_Learners/components/landing/floating-pages.tsx))
- **12 Pre-baked Textbook Sheets** (Chemistry Bohr, Dalal Chem Equations & Valency, Java OOP, Data Structures, Algorithms, Optics, Geometry, Physics Heat, Chemistry Equations, Mathematics) rendered onto offscreen textures so per-frame draw calls use `ctx.drawImage()` only.
- **Interactive Articulated Serpent**:
  - Follows pointer/touch gently or cruises autonomously when idle.
  - Features an oriented sculptural **serpent head** (tapered snout, golden slit eyes, nostrils, animated jaw mouth opening up to `jawOpen` radians with fangs and flickering forked tongue as it lunges toward nearby food).
  - Swallows and respawns sheets cleanly in playful physics interactions and consumes **6 pre-baked colored SVG insect & food sprites** (apple, berry, beetle, butterfly, honeycomb/sweet, leaf bug).

---

## 4. Student Portal — Quiet Luxury & Zone-Aware Tokens

### 4.1 Base Color Tokens ([`app/portal-palette.css`](file:///Users/saif/Downloads/Modern_Learners/app/portal-palette.css))

| Token | Dark Mode (Obsidian Default) | Light Mode (`html[data-theme="light"]`) | Role |
|---|---|---|---|
| `--canvas` | `#161519` | `#f5f3ee` | Page backdrop |
| `--panel` | `rgba(34, 33, 39, 0.88)` | `rgba(255, 254, 250, 0.92)` | Translucent liquid-glass card |
| `--panel-solid` | `#222127` | `#fffefa` | Solid raised card |
| `--well` | `rgba(244, 239, 230, 0.06)` | `#eee5d8` | Inputs, recessed tracks |
| `--stroke` | `rgba(244, 239, 230, 0.14)` | `#e4dfd7` | Subtle 1px divider |
| `--ink` | `#f4efe6` | `#242321` | Primary text |
| `--secondary` | `#bdb6ae` | `#6e6a65` | Muted metadata |
| `--accent` | `#d6af7d` | `#a87846` | Champagne gold highlight |

### 4.2 Portal Zone Overrides (`data-portal-zone`)
- **`homework`** (`/student/homework`): Switches canvas & active chrome (`header.ml-glass-shell`, mobile dock pill) to **Obsidian `#111214` + Warm Champagne Gold `#e2ba64`** (dark) / `#f7f5ee` + `#9a7228` (light) so learners immediately feel they entered Homework Focus Mode.
- **`exam`** (`/student/exams/*`): Switches canvas, header & dock to **Deep Crimson (`#120609` dark / `#fff5f6` light, `#be123c` / `#fb7185` accent)** and engages fullscreen test lock (`data-exam-lock="true"`), suppressing distracting navigation drawers during active attempts.

### 4.3 Navigation & Mobile Ergonomics ([`student-shell.tsx`](file:///Users/saif/Downloads/Modern_Learners/components/student/student-shell.tsx))
- **Mobile Bottom Liquid-Glass Dock**: Fixed translucent Instagram-style dock with `Home`, `Homework`, `Shorts`, `Performance`, `Results` (plus quick `Menu` sheet access for `Syllabus`, `Practice Studio`, `AI Tutor`, `Attendance`, `Leaderboard`, `Fees`, `Report Card`, `Profile & Settings`).
- **Global Search Modal**: `Cmd+K` / `Ctrl+K` instant cross-portal jump palette (`student-search-modal.tsx`).
- **Shorts 9:16 Player**: Auto-plays when centered (`>50%` viewport intersection), pauses off-screen, persists global mute/unmute toggle (`lib/video-mute-store.ts`), omits seek bar clutter, and supports shared student comments & inline quizzes.

---

## 5. Admin Workspace V3 + V4 ([`institution.css`](file:///Users/saif/Downloads/Modern_Learners/app/admin/institution.css) & [`v3-ui.tsx`](file:///Users/saif/Downloads/Modern_Learners/components/admin/v3-ui.tsx))

### 5.1 Obsidian & Champagne Admin Palette

| Token | Dark Mode | Light Mode |
|---|---|---|
| `--adm-canvas` | `#101114` | `#f5f3ee` |
| `--adm-sidebar` | `#141519` | `#fbf9f4` |
| `--adm-surface` | `#191a1f` | `#ffffff` |
| `--adm-elevated` | `#222329` | `#f1eee7` |
| `--adm-border` | `#2c2e36` | `#e1dcd2` |
| `--adm-ink` | `#f4f0e8` | `#181715` |
| `--adm-muted` | `#a5a3a1` | `#6e6a64` |
| `--adm-gold` | `#d9bc85` | `#9a7228` |

### 5.2 Shared V3/V4 UI Primitives (`components/admin/v3-ui.tsx`)
Every redesigned admin module uses this unified component vocabulary:
- `AdminPageHeader` — Eyebrow + tight title + primary action slot
- `AdminKpiGrid` — Scannable 2–4 column metric cards with tabular `Oswald` numbers
- `AdminTabs` — Horizontal pill tab switcher with active count badges
- `AdminFilterToolbar` — Search input + inline selects on desktop + mobile filter bottom sheet
- `AdminRecordActionMenu` — Single overflow action menu (`MoreVertical`) instead of cluttered multi-button rows
- `AdminStatusPill` — High-contrast semantic pill (`success`, `warning`, `danger`, `neutral`, `gold`)
- `AdminPaginationFooter` — Page slice & record count footer
- **Grouped Sidebar (`admin-shell.tsx`)**: Organized into **Overview**, **Learning**, **Assessment**, and **Operations**.

### 5.3 Authoritative Figma Reference Files
- **Homework & Focus**: `Modern Learners — Homework & Focus` (`fileKey: RiB5Oy8GuyWCr7CeuoQbOr`)
- **Student Home & Quiet Luxury**: `Modern Learners — Student Home / Quiet Luxury` (`fileKey: xp5z9Ui5r4zC4yrJAO8Wfw`)
- **Admin Workspace V3**: `Modern Learners — Admin Workspace - V3` (`fileKey: oyfUK25g4TV08iw4hNyxVu`)

---

## 6. Interactive Motion, Sound & Verification Rules

- **Audio (`lib/ui-sound.ts`)**: Gentle soothing Web Audio feedback + optional mute toggle; strictly no intrusive popups.
- **60–120fps Compositor Rule**: Every interactive animation uses `transform`, `opacity`, or quantized font steps — **never** `transition-all` or layout-thrashing CSS properties (`width`, `height`, `top`, `left`, `margin`, `padding`).
- **Automated Enforcement**:
  - `tests/design-system.test.ts` — checks base tokens, focus-visible outlines, `min-h-[44px]` touch targets, no `alert()`, and `DESIGN.md` consistency.
  - `tests/landing-page.test.ts` & `tests/landing-visual-system.test.ts` — enforce landing `.lg-root` isolation, single `<h1>`, `<= 3` primary hero CTAs, no unverified claims, and `prefers-reduced-motion` safety.
  - `tests/navigation-manifest.test.ts` — guarantees 100% route-to-manifest parity across mobile and desktop.

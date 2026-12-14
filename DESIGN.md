---
version: alpha
name: Calibrated Academic
description: >-
  Design contract for Modern Learners (Saif Classes): an institutional, calm,
  mobile-first academic platform. Neutral ink surfaces with a single indigo
  interactive accent, a ten-step type scale in Plus Jakarta Sans, and
  deliberately designed loading, empty, error, and success states.
colors:
  brand-50: "#eef2ff"
  brand-100: "#e0e7ff"
  brand-200: "#c7d2fe"
  brand-500: "#6366f1"
  brand-600: "#4f46e5"
  brand-700: "#4338ca"
  brand-950: "#1e1b4b"
  ink-900: "#0f172a"
  ink-700: "#334155"
  ink-500: "#64748b"
  ink-400: "#94a3b8"
  ink-300: "#cbd5e1"
  ink-200: "#e2e8f0"
  ink-100: "#f1f5f9"
  ink-50: "#f8fafc"
  surface-page: "#f8fafc"
  surface-raised: "#ffffff"
  surface-sunken: "#f1f5f9"
  surface-inverse: "#0f172a"
  success-bg: "#ecfdf5"
  success-fg: "#065f46"
  success-border: "#a7f3d0"
  warning-bg: "#fffbeb"
  warning-fg: "#92400e"
  warning-border: "#fde68a"
  danger-bg: "#fff1f2"
  danger-fg: "#9f1239"
  danger-border: "#fecdd3"
  info-bg: "#eef2ff"
  info-fg: "#3730a3"
  info-border: "#c7d2fe"
typography:
  sans:
    fontFamily: "Plus Jakarta Sans Variable, Plus Jakarta Sans, system-ui, sans-serif"
    fontSize: 14px
    lineHeight: 1.5
    fontWeight: 400
  numeric:
    fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace"
    fontWeight: 600
    letterSpacing: -0.01em
    fontFeature: "tnum"
  label:
    fontFamily: "Plus Jakarta Sans Variable, Plus Jakarta Sans, system-ui, sans-serif"
    fontSize: 12px
    lineHeight: 16px
    fontWeight: 600
    letterSpacing: 0.02em
  body-sm:
    fontFamily: "Plus Jakarta Sans Variable, Plus Jakarta Sans, system-ui, sans-serif"
    fontSize: 13px
    lineHeight: 1.5
  body:
    fontFamily: "Plus Jakarta Sans Variable, Plus Jakarta Sans, system-ui, sans-serif"
    fontSize: 14px
    lineHeight: 1.5
  body-md:
    fontFamily: "Plus Jakarta Sans Variable, Plus Jakarta Sans, system-ui, sans-serif"
    fontSize: 16px
    lineHeight: 1.5
  title-sm:
    fontFamily: "Plus Jakarta Sans Variable, Plus Jakarta Sans, system-ui, sans-serif"
    fontSize: 18px
    lineHeight: 1.25
  title:
    fontFamily: "Plus Jakarta Sans Variable, Plus Jakarta Sans, system-ui, sans-serif"
    fontSize: 20px
    lineHeight: 1.25
  title-lg:
    fontFamily: "Plus Jakarta Sans Variable, Plus Jakarta Sans, system-ui, sans-serif"
    fontSize: 24px
    lineHeight: 1.25
  display:
    fontFamily: "Plus Jakarta Sans Variable, Plus Jakarta Sans, system-ui, sans-serif"
    fontSize: 30px
    lineHeight: 36px
    fontWeight: 800
  display-lg:
    fontFamily: "Plus Jakarta Sans Variable, Plus Jakarta Sans, system-ui, sans-serif"
    fontSize: 36px
    lineHeight: 1.2
    fontWeight: 800
  display-xl:
    fontFamily: "Plus Jakarta Sans Variable, Plus Jakarta Sans, system-ui, sans-serif"
    fontSize: 48px
    lineHeight: 1.2
    fontWeight: 800
rounded:
  base: 8px
  control: 12px
  panel: 16px
  pill: 9999px
spacing:
  "13": 3.25rem
  "15": 3.75rem
omitted:
  - section: components
    reason: >-
      The component contract is defined as variant NAMES and size steps
      (Button.primary, Badge.warning, Input.error, and so on), which are rules
      rather than token values. This schema's components group requires resolved
      style properties (backgroundColor, textColor, typography, rounded,
      padding, size, height, width). Populating it would require inventing
      per-variant colour and dimension values that the approved audit does not
      specify. The contract is therefore recorded in prose under "Components"
      and will become machine-readable only once real variants exist.
---

# Modern Learners — Design Contract

> This file is the **authoritative design contract** for all future UI work on
> Modern Learners (Saif Classes). It defines the visual language and the rules
> that govern it. It is **not** an implementation plan: it contains no
> scheduling, no file lists, and no work items. Every token below is normative.
> Where this document and existing code disagree, the disagreement is recorded in
> [Known UI debt](#17-known-ui-debt) and resolved in favour of this contract.

---

## 1. Design direction

**Name: Calibrated Academic.**

The product is an academic platform for a tuition setting: official timed
examinations, self-paced practice papers and attempts, attendance, performance
analytics, report cards, and a question bank — used by students under exam
pressure, often on low-end Android devices and shared family devices, and
supervised or checked by teachers and parents.

The direction is **institutional, calm, and academic**. The interface should feel
like a well-kept register rather than a consumer app: legible under fluorescent
light, quiet enough to disappear during long study sessions, and precise enough
to be trusted with a student's marks.

- **Mobile-first.** The phone is the primary surface, not an afterthought. Every
  layout must be designed at 360–430px first and widened second.
- **Low-end and shared-device aware.** Assume modest CPUs, small RAM, and
  shared devices. Prefer opacity and colour over blur and backdrop filters. Never
  make a control smaller because a device can technically render it.
- **Quiet, opaque surfaces.** Depth is reserved for genuine overlays. Content
  sits on flat, opaque paper-like surfaces.
- **One primary interactive accent.** Exactly one colour signals "you can act
  here". Everything else is ink or status.
- **Information density where appropriate.** Results tables, exam runners, and
  leaderboards are information-dense by intent. Marketing and authentication
  surfaces are not. Density is a deliberate choice per surface, never a default.

## 2. Design principles

1. **Ink on paper, not glass.** Surfaces are opaque and flat. Translucency and
   blur are reserved for the single layer that genuinely floats above content:
   an open overlay. Do not blur page chrome for effect.
2. **One accent, used sparingly.** The brand accent appears on primary actions,
   focus rings, and the active navigation item — nowhere else. If a screen shows
   the accent more than a handful of times, something else should be a button.
3. **Type creates hierarchy.** Hierarchy comes from size and weight from the
   scale, not from ad-hoc font sizes, opacity tricks, or boxes around text.
4. **Density is deliberate.** Each surface declares whether it is dense or
   spacious, and stays consistent within itself.
5. **Every state is designed.** Loading, empty, error, and success are first-class
   presentations, not per-screen improvisation. A user must never be left
   guessing whether an action worked.
6. **Motion is functional and interruptible.** Motion explains a state change or
   preserves spatial context. It is short, interruptible, and never required to
   understand the interface.

## 3. Colors

The palette is built on high-contrast neutral ink with a single decisive accent.
No other hue carries meaning.

- **Brand (the sole interactive accent):** indigo. Used for primary actions,
  links, focus rings, the active navigation item, and selected states.
- **Ink:** the neutral scale, used for all text, borders, and muted fills.
- **Surface:** four explicit layers that define the page's physical structure.
- **Status:** four semantic families — success, warning, danger, and info — each
  expressed as a background/foreground/border triple so a status presentation is
  always internally consistent.

**Rules that change implementation:**

- Do not introduce a colour that is not in this list. A new colour is a change
  to this contract.
- Status colour is never used for decoration, and brand colour is never used to
  signal status.
- Text on a status background always uses that family's `-fg` value, never
  `ink-*`, so contrast is guaranteed by construction.
- `ink-400` is for disabled and decorative content only — never for text a user
  must read.

## 4. Typography

The interface is set in **Plus Jakarta Sans**, falling back to the platform UI
font. This is the family's existing intent: it is already named in the global
font stack and its optical feature tags are already declared. **Numeric data —
marks, percentages, timers, ranks, roll numbers — is set in a monospace face
with tabular figures**, so digits align in columns and do not shift as values
change.

Four roles carry meaning: `sans` for all interface and body text, `display` for
page titles only, `label` for field labels and metadata, and `numeric` for any
figure a user compares against another figure.

**The named type scale.** Ten steps, used by role. Sizes are normative; line
height is a unitless multiplier (1.5 for body, 1.25 for titles, 1.2 for
display). There are no other font sizes — in particular no arbitrary pixel
values.

| Step | Size | Typical use |
|---|---|---|
| `label` | 12 | Field labels, metadata, table headers, badges |
| `body-sm` | 13 | Dense table cells, secondary UI text |
| `body` | 14 | Default interface and body text |
| `body-md` | 16 | Long-form reading, auth copy, empty-state prose |
| `title-sm` | 18 | Card titles |
| `title` | 20 | Section headings |
| `title-lg` | 24 | Page headings on large screens |
| `display` | 30 | Page headings, hero on small screens |
| `display-lg` | 36 | Hero |
| `display-xl` | 48 | Reserved; use only where a hero genuinely needs it |

**Rules that change implementation:**

- Choose a step by role, not by eye. If no step fits, the scale is wrong — raise
  it rather than inventing a value.
- Weight does work that size cannot: `display` and titles are heavy, body text
  is regular, labels are semibold. Do not use weight alone to create hierarchy
  within one size.
- Any figure that updates in place, or that is compared in a column, uses
  `numeric` with tabular figures.

## 5. Radius

Four levels, named by the thing they apply to.

- **base (8px)** — inputs, selects, textareas, and other inline controls.
- **control (12px)** — buttons, badges, list rows, option rows.
- **panel (16px)** — cards, modals, drawers, sheets.
- **pill** — avatars, progress tracks, status dots, anything fully rounded.

Radius is chosen by the size and role of the element. A card and its inner
control never share a radius; the control is always one step tighter.

## 6. Elevation & Depth

Four levels. Elevation signals a change in physical layer, nothing else.

- **flat** — no shadow. The default for page background, table rows, sunken
  wells, and any element already inside a raised surface.
- **raised** — resting cards and dropdowns sitting on the page.
- **lifted** — elements in an active or pressed state, and the resting state of
  primary buttons.
- **overlay** — modals and drawers only.

**Rules that change implementation:** a shadow is never decorative. If an element
does not move to a new layer, it does not gain elevation. Do not stack two
shadows on one element to invent depth.

## 7. Spacing and layout

Spacing uses **Tailwind's existing 4px rhythm unchanged**. This contract does not
introduce a new spacing scale, and no component may define a one-off spacing
value. Two steps are added to the default scale solely because the interface
already needs them and they are currently missing:

- **13 → 3.25rem** — the large button height
- **15 → 3.75rem** — the sticky header height

**Breakpoints** are Tailwind's defaults and are unchanged: `sm` 640, `md` 768,
`lg` 1024, `xl` 1280, `2xl` 1536. **There is no `xs` breakpoint**; a class such
as `xs:` is inert and must not be written.

**Layout rules that change implementation:**

- Design mobile-first at 360px; widen with `sm:` and above.
- Content is centred with a maximum readable width. Data tables are the
  exception and may use the full width.
- Vertical rhythm inside a card or form is a multiple of 4px, and consistent
  within the component.
- Padding steps increase at `sm:` rather than changing at `md:`; a component has
  one breakpoint.

## 8. Motion

Motion is functional and interruptible.

- **fast (120ms)** — hover, focus, and colour transitions.
- **base (180ms)** — enter and exit, dropdowns, drawers, modals.
- **easing** — `cubic-bezier(0.16, 1, 0.3, 1)`, an ease-out curve.
- **allowed properties** — `opacity`, `transform`, `background-color`,
  `border-color`, and nothing else. Properties that trigger layout or paint are
  not animated.

**Rules that change implementation:**

- An interrupted transition restarts from its current value; it never snaps or
  queues.
- Motion never gates understanding. A user who cannot see an animation still
  knows what happened.
- **`prefers-reduced-motion: reduce` is mandatory.** Under it, all durations
  and delays collapse to near-zero, transform-based entrances become opacity
  fades or nothing, and no auto-playing motion exists. Reduced motion is a
  supported mode, not a degraded one.

## 9. Components

Variant and size names are contractual. A component may not add a variant that is
not listed here without changing this contract.

| Component | Variants | Sizes |
|---|---|---|
| `Button` | `primary`, `secondary`, `outline`, `ghost`, `danger`, `link` | `sm` 36, `md` 44, `lg` 52, `icon` 44 |
| `Badge` | `default`, `success`, `warning`, `danger`, `info`, `outline` | `sm`, `md` |
| `Input`, `Select`, `Textarea` | `default`, `error`, `disabled` | `sm`, `md`, `lg` |
| `Card` | `raised`, `flat`, `interactive` | — |
| `Modal` | `sm`, `md`, `lg` (widths) | — |
| `Table` | `striped`, `bordered`, `compact` | `sm`, `md` |

**Rules that change implementation:**

- Exactly one `primary` action is visible per region. Where two actions compete,
  one is `primary` and the other is `outline` or `ghost`.
- A variant is a fixed appearance. Components do not accept ad-hoc colour or
  padding through `className` in application code; if a screen needs a
  different appearance, that is a missing variant.
- `danger` is used only for genuinely destructive, hard-to-reverse actions.
- `interactive` cards are the only cards that respond to hover, and they are
  used only when the whole card is a single target.

### 9.1 State primitives

Four shared presentations are required. Every screen expresses its states through
these rather than improvising:

- **`LoadingState`** — the single presentation for pending data. Never a bare
  spinner with no context; it states what is loading.
- **`EmptyState`** — the single presentation for "no data". Names what is absent
  and, where a user can act, offers that action.
- **`ErrorState`** — the single presentation for a failed load or action. States
  what failed and offers a retry where retrying is meaningful.
- **`Toast`** — the single presentation for the transient result of a completed
  action. Auto-dismisses; never the only channel for an error.

**Rules that change implementation:** a screen that fails silently is a defect. If
a fetch fails and the user is told nothing, the error state is missing, not the
data. `alert()` is not an error channel.

## 10. Accessibility

Accessibility is a requirement of the design system, not an enhancement.

- **44px minimum interactive target** for every control a user must touch. This
  applies at every breakpoint and overrides any smaller intrinsic size.
- **Keyboard focus is always visible**, on every focusable element, using the
  brand focus ring. An element is never focusable without a visible focus
  indicator, and focus is never suppressed without a replacement.
- **Semantic HTML first.** Use the element that carries the meaning — `button`
  for actions, `a` for navigation, `label` bound to its control, real headings
  in order. ARIA is a corrective, never a substitute for correct elements.
- **Expandable navigation exposes its state.** A menu or drawer trigger carries
  `aria-expanded` and identifies what it controls; focus is trapped while a modal
  is open and returned to the trigger on close.
- **Reduced motion is honoured** per §8.
- **User zoom must not be disabled.** Viewport configuration must not set
  `maximum-scale` or `user-scalable: false`.
- **Errors are announced.** A failure that results from a user action is
  announced to assistive technology, not only displayed.
- **Text contrast is sufficient** against its actual background, including status
  backgrounds and disabled states.

## 11. Navigation

Navigation is defined once and rendered, never defined twice.

- **One route manifest per role.** A role's complete navigation is declared in a
  single source.
- **One active-route predicate.** A single function decides whether a link is
  active, shared by every rendering of that navigation.
- **Student desktop and mobile navigation derive from the same source.** The
  bottom tab bar and the desktop bar are two presentations of one manifest; a
  destination reachable on one breakpoint is reachable on the other, or is
  deliberately excluded in the manifest itself.
- **Admin navigation derives from the same source.** The sidebar and the mobile
  drawer are two presentations of one manifest.
- **No duplicated navigation definitions.** A destination, label, or icon
  appearing twice is a defect, not a convenience.

**Rules that change implementation:** a route prefix must not make two sibling
destinations appear active simultaneously. Matching is on whole path segments.

## 12. Landing page direction

The public page at the application root is an **access gateway**, not a
fabricated marketing site.

Its single job is to route a visitor to the correct portal, and to give a parent
enough honest information to decide whether to make contact. It exists to
authenticate people into the product, not to persuade them the product is
superior to alternatives.

**AMENDED (visual redesign).** The gateway function, the honesty rules and the
two authentication destinations are unchanged. What changed is the *visual
register* and the *section count*: the page is now an editorial, cinematic
composition with a fullscreen menu and a scroll narrative rather than a short
three-section form.

**Structure after the amendment:** Fullscreen navigation, Hero, Platform
statement, Official examinations, Practice, Subjective evaluation, Results and
attendance, Staff console, Final CTA, Footer. That is more sections than the
original seven-item list because the original constrained the page to two portal
CARDS; the destinations themselves are still exactly two and still appear under
one label each.

**The only primary login destinations are `Student Login` and `Staff Login`.**
Each destination has exactly one label, used everywhere it appears, and both are
declared once in `components/navigation/manifest.ts` (`PUBLIC_AUTH_NAV`) and
rendered from that declaration. There is no parent login, because parent
authentication does not exist in this product.

**Rules that change implementation:**

- The page may not contain testimonials, statistics, awards, pricing, customer
  logos, or claims of superiority. There is no source data for any of them, and
  inventing them is prohibited.
- Every capability described must correspond to something the product actually
  does today.
- Factual specifics — class range and subject list — are stated precisely,
  because they are verifiable.
- **A numeral may appear only if it is asserted against the implementation.** The
  page currently shows two figures: the count of official question types, read
  from `OFFICIAL_QUESTION_TYPES`, and the count of learning modes, which is the
  existence of the Exam and Practice domains. Both are covered by tests that
  would fail if the code changed and the copy did not. This is the rule that
  replaced the original blanket ban on statistics: the intent was never "no
  numbers", it was "no unverified numbers".
- The two portal actions are the only calls to action, and they are repeated at
  the end.
- **Navigation is anchors wherever it navigates.** The fullscreen menu links to
  real fragment targets (`/#exams`) rather than invoking scroll handlers, so it
  works without JavaScript and each entry is a genuine, shareable link.
- **One primary per region.** In each region that offers the two destinations, the
  student path is the filled primary and staff is the outlined secondary, so the
  choice is never a coin flip between two equal-weight actions.

## 13. Hard boundaries

UI work must not change any of the following. These are correctness and
security properties, not styling preferences, and no design decision overrides
them.

- **Authentication logic** — credential verification, token creation and
  verification, and cookie handling.
- **Session layouts' security behaviour** — the authorisation gate each layout
  applies, and where it redirects.
- **API handlers** — request validation, authorisation, and response contracts.
- **Prisma schema and migrations.**
- **Business services** in `lib/services/**`, including grading semantics.
- **The Practice snapshot architecture.** `PracticeAttemptQuestion` is the
  historical record. No UI work may change how snapshots are created, read, or
  presented, and a live paper edit must never alter a historical attempt.
- **Sanitiser and security invariants.** The canonical HTML sanitiser and its
  allowlist are security controls. UI work consumes them and must never
  reimplement, weaken, or bypass them.
- **Route paths.** Public URLs are stable.
- **Report-card print behaviour.** Printed output is a real artifact; changes to
  it require verification on paper.

## 14. Do's and Don'ts

**Do**

- Choose type, colour, radius, and elevation by role from this contract.
- Reuse an existing primitive before creating a new one.
- Express loading, empty, error, and success through the state primitives.
- Design the mobile layout first and widen it.
- Change presentation only, and keep behaviour identical.
- Verify at 360px and with a keyboard before considering a change done.

**Don't**

- Add a colour, font size, radius, shadow, or spacing value that this contract
  does not contain.
- Apply a `className` override for colour, padding, radius, or shadow in
  application code.
- Add a dependency to achieve a styling outcome that the contract already
  covers.
- Disable user zoom, remove a focus indicator, or rely on colour alone to
  convey state.
- Use `alert()` to report an error or a success.
- Introduce a loading, empty, or error presentation inline in a screen.
- Mix a visual refactor with a business-logic change. They are separate pieces
  of work, reviewed separately.
- Declare a navigation destination more than once.
- Claim anything the product does not do.

## 15. Implementation principles

- **The design system precedes component styling.** No component is restyled
  before the contract above is agreed.
- **Reuse before building.** An existing primitive is extended by adding a
  variant, not replaced.
- **No arbitrary new colours, and no one-off spacing.** Both are contract
  changes, not local decisions.
- **No unnecessary dependencies.** A styling need that the contract already
  covers must not introduce a package.
- **Preserve behaviour while changing presentation.** A visual change that
  alters what the product does is out of scope.
- **Separate visual refactors from business-logic changes**, always.
- **Mobile-first.**
- **Test after every phase**, and verify each phase is independently
  revertible.

## 16. Token reference

Machine-readable tokens live in this file's frontmatter and are normative. The
tables in the sections above are the prose contract; where the two differ, the
frontmatter is authoritative.

## 17. Landing visual system — "Stage" (scoped)

The landing page carries its own visual system, defined in
`components/landing/landing.css` and named in `components/landing/**`.

**It is scoped, deliberately, and the scoping is the design decision.** The
"Calibrated Academic" contract above is a LIGHT system and roughly forty
screens are built on it: the admin console, the student portal, Practice, the
exam runner, the result pages and the report card. Restyling authenticated,
exam-critical surfaces into a dark editorial treatment would be a cross-cutting
rewrite for no benefit — and the exam runner in particular should stay the calm,
legible, high-contrast surface a student reads under time pressure.

So the landing page is the visually distinctive entry point, and nothing else
changes. Concretely:

- Every selector in the landing stylesheet is namespaced under `.lg-root`, and
  every custom property is declared on `.lg-root`. Nothing in the file can reach
  an application screen.
- The landing palette, display type scale and motion live in CSS custom
  properties, NOT in `tailwind.config.ts`. The application palette contract
  (section 16) is untouched, and no landing token is added to it.
- `--font-oswald` is a display face published on `<html>` and consumed only by the
  landing stylesheet. `fontFamily.sans` still resolves to Plus Jakarta Sans, so no
  application screen changes appearance.
- The application-wide rules in `tests/landing-page.test.ts` that concern Tailwind
  utilities — no hardcoded palette utility, no `bg-gradient-to`, no `backdrop-blur`,
  no off-scale `text-[Npx]`, no `transition-all`, no sub-44px target — continue to
  be asserted against the landing TSX. The landing STYLESHEET is governed by
  `tests/landing-visual-system.test.ts` instead, because it legitimately uses
  gradients as texture and owns a display scale larger than the ten-step
  application scale.

**Rules the landing system adds:**

- **Progressive enhancement is mandatory.** No `[data-reveal]` state may hide
  content unless `.lg-root` carries `data-motion="on"`, and only JavaScript sets
  it. With JavaScript disabled the page is complete. The hero never depends on the
  observer at all.
- **Motion is opacity and transform only.** A duration that animated `height`,
  `width`, `top`, `left`, `margin` or `padding` re-runs layout per frame. The
  fullscreen menu's hover indent is a `translateX` for this reason.
- **No continuous decorative animation.** No `infinite`, no pulse, ping, spin or
  bounce. Nothing animates because nothing is decorative.
- **Prefer reduced motion to less of it.** Under `prefers-reduced-motion: reduce`
  the reveal gate is resolved outright rather than shortened, and the hero
  entrance is removed — a collapsed transition still renders a frame at the wrong
  value.
- **The fullscreen menu is a modal.** `role="dialog"`, `aria-modal`, a focus trap
  that works in both directions, Escape to close, focus restored to the trigger,
  and a scroll lock that measures and restores the offset (because
  `overflow: hidden` alone neither pins nor restores correctly on iOS Safari).
- **`100svh`, never `100vh`, for full-height sections.** `vh` measures the
  viewport with the browser toolbars expanded, so a `100vh` hero puts its call to
  action underneath the chrome on an iPhone.
- **A display headline never wraps itself.** Each line is an explicit element with
  `word-break: keep-all`; a 12vw condensed face left to wrap breaks mid-word on a
  360px phone.
- **The repository contains no raster imagery.** There is no `public/`, no image
  files and no `next/image` usage, so every visual is CSS or inline SVG, and no
  external image URL may become a runtime dependency. Components are structured so
  photography can be introduced later without a layout change.

**Honesty is unchanged by any of this.** Section 12's rules apply in full to the
redesigned page, and `tests/landing-visual-system.test.ts` asserts them against
the rendered prose — including that every advertised capability corresponds to a
route that exists.

## 18. Known UI debt

Recorded, not fixed, by this contract. Each item is a place where the existing
code disagrees with the rules above. Resolving any of them is a separate piece of
work, and must bring the code into line with this document rather than the other
way round.

- **Dead Tailwind classes.** Classes requiring Tailwind v4 or the
  `tailwindcss-animate` plugin are present in source but emit no CSS, so intended
  shadows, animations, blurs, and two control heights are silently absent.
- **Inert design tokens.** A brand, accent, and surface palette plus background
  and foreground aliases are defined in the Tailwind config but referenced
  nowhere; the interface hardcodes palette utilities instead.
- **Inconsistent state presentations.** Loading, empty, error, and success each
  appear in several hand-built forms; some screens report failure only to the
  console, and some use a blocking browser dialog as an error channel.
- **Typography drift.** A large share of text uses arbitrary off-scale pixel
  sizes; the scale is effectively two sizes.
- **The intended font is not loaded.** No webfont is fetched, so the stack
  resolves to the platform UI font, and the declared font feature settings are
  inert.
- **Icon-size drift.** The same icon is rendered at several sizes across screens.
- **Radius drift.** More radius values are in use than this contract defines.
- **Duplicated navigation.** Student desktop and mobile navigation are declared
  separately; the admin sidebar and drawer share a duplicated active-state rule;
  some destinations are reachable at only one breakpoint, and one route prefix
  activates two siblings.
- **Raw tables and selects.** Data tables and select controls are hand-built per
  screen rather than using a shared primitive.
- **Broken logout navigation.** Logging out submits a form whose response is a
  raw data document, leaving the user on a non-page instead of a destination.
- **Inaccessible zoom configuration.** The root viewport disables user scaling.
- **Missing reduced-motion handling.** No motion is currently defined, and
  `prefers-reduced-motion` is not honoured.

---

## 19. Live Multi-Surface Evolution Addendum (December 2026)

Sections 1–18 above remain the normative baseline guardrail contract verified by
`tests/design-system.test.ts` (including token identifiers `Calibrated Academic`,
`brand-50`, `brand-950`, `ink-900`, `surface-page`, and `success-bg`). On top of
that verified base, the production application now implements three cohesive
layered stylesheets and interaction upgrades — documented in full in
[docs/UI_UX_DESIGN_SYSTEM.md](file:///Users/saif/Downloads/Modern_Learners/docs/UI_UX_DESIGN_SYSTEM.md):

1. **Public Editorial Stage Amendment (`.lg-root`, `components/landing/landing.css`)**:
   - Supports full Light & Dark themes while keeping `.lg-root` CSS isolated
     from authenticated application routes.
   - Replaces static/SVG-only imagery strictly on the hero emblem with local
     transparent animated monogram GIFs under `public/brand/ml-gifs/`
     (`MlMorphLogo`, zero external image dependencies), paired with
     `LiquidTypeController` (`"Learning, Reimagined."`) and the 12-sheet
     `FloatingPages` interactive textbook + serpent + 6-sprite canvas.
   - Publishes real database-backed summary analytics (`getLandingAnalyticsSummary`)
     and a sticky WhatsApp contact trigger without fabricated metrics.
2. **Student Portal "Quiet Luxury" Overlay (`app/portal-palette.css`)**:
   - Applies monochrome Obsidian (`#161519`) / Warm Porcelain (`#f5f3ee`) +
     Champagne Gold (`#d6af7d`) tokens across all student/practice surfaces,
     eliminating blue/indigo/violet accents while preserving accessible contrast.
   - Adds zone-aware chrome switches via `data-portal-zone` (`homework`
     champagne gold immersion; `exam` deep crimson focus lock) and an
     Instagram-style liquid-glass mobile bottom dock generated directly from
     `STUDENT_NAV` in `components/navigation/manifest.ts`.
3. **Admin Workspace V3 + V4 (`app/admin/institution.css`, `components/admin/v3-ui.tsx`)**:
   - Standardizes all 15+ admin modules on Matte Obsidian (`#101114` / `#191a1f`)
     & Champagne (`#d9bc85`) tokens, flat border-defined cards (zero heavy
     box-shadows), grouped sidebar navigation, overflow record action menus,
     and responsive mobile record cards.


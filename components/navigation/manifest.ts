/**
 * Navigation — DESIGN.md section 11.
 *
 * "Navigation is defined once and rendered, never defined twice."
 *
 * This module is that single definition. Both role manifests and the one active
 * route predicate live here, and every rendering of navigation — the student
 * bottom tab bar, the student desktop bar, the admin sidebar, the admin mobile
 * drawer — derives from them.
 *
 * WHAT WAS WRONG BEFORE
 *
 * The student shell declared two independent arrays with two inline predicates:
 *   desktop: `pathname === href || pathname.startsWith(href + "/")`
 *   mobile:  `pathname === href || (href !== "/student" && pathname.startsWith(href))`
 * Only the desktop form was segment-safe. Consequences that were real, not
 * theoretical:
 *   - four destinations were declared twice, two of them under CONFLICTING
 *     labels (`Performance`/`Analytics`, `My Practice`/`Practice`);
 *   - `/student/report-card` existed only in the desktop list, so a phone user
 *     had no navigation path to their report card at all;
 *   - `/admin/exams` and `/admin/exams/import` are siblings, and the admin
 *     matcher was the bare `startsWith` form, so BOTH highlighted as active on
 *     `/admin/exams/import`;
 *   - `/admin/retakes` is a real route with no manifest entry, so it rendered
 *     with nothing active.
 *
 * ALL of those are now structural impossibilities: a destination is declared in
 * exactly one place, and matching is segment-wise, so a prefix can never make two
 * siblings active at once.
 */

export interface NavItem {
  /** Stable key. Also the manifest's duplicate-detection key. */
  key: string;
  label: string;
  href: string;
  /**
   * lucide-react icon component. Declared as a loose type so this module stays
   * free of a React import and can be unit-tested in isolation.
   */
  icon: unknown;
  /**
   * Presentation windows. A destination excluded from all of a role's windows is
   * unreachable from navigation entirely and must say so here deliberately.
   *
   *  mobile      — student bottom tab bar
   *  mobile-bar  — student secondary row under the header (see the capacity note
   *                on STUDENT_NAV)
   *  desktop     — student header bar
   *  sidebar     — admin sidebar
   *  drawer      — admin mobile drawer
   */
  surfaces?: NavSurface[];
  /**
   * How this item matches the current path.
   *
   *  prefix (default) — active on its own path AND anything nested beneath it.
   *  exact            — active ONLY on its own path.
   *
   * `exact` is required for a SECTION ROOT such as `/admin` (Dashboard) or
   * `/student` (Home). With prefix matching, "Dashboard" is active on
   * `/admin/students`, `/admin/exams/import` and every other subpage, so the
   * sidebar shows two active items at once — which is the same defect DESIGN.md
   * section 11 forbids, just with an ancestor instead of a sibling. The previous
   * code patched this with an ad-hoc `item.href !== "/admin"` special case inside
   * the predicate; making it a declared property of the item is the same rule,
   * stated where it belongs.
   */
  match?: "prefix" | "exact";
}

/**
 * `public` is the unauthenticated landing page: the header nav, the fullscreen
 * menu and the footer. It is declared here for the same reason every other
 * surface is — so a destination has exactly one label and one href in the whole
 * application, and so the landing page cannot drift out of sync with the routes
 * it links to.
 *
 * The public items deliberately do NOT reuse the student/admin hrefs. Those are
 * session-gated: linking them from a marketing surface would send a signed-out
 * visitor into a redirect to a login page. The public surface links the two
 * AUTHENTICATION destinations, which is what an unauthenticated visitor can
 * actually reach.
 */
export type NavSurface =
  | "mobile"
  | "mobile-bar"
  | "desktop"
  | "sidebar"
  | "drawer"
  | "public";

/**
 * The one active-route predicate.
 *
 * Matching is on WHOLE PATH SEGMENTS, never a raw string prefix. That is what
 * stops `/admin/exams` and `/admin/exams/import` from both being active, and what
 * stops a hypothetical `/practices` from lighting up `/practice`.
 *
 * An item is active on its own exact path, or — unless it declares
 * `match: "exact"` — on any path nested beneath it.
 */
export function isNavItemActive(pathname: string | null | undefined, href: string): boolean {
  if (!pathname) return false;

  const normalise = (value: string) => {
    const trimmed = value.replace(/\/+$/, "");
    return trimmed === "" ? "/" : trimmed;
  };

  const target = normalise(href);
  const current = normalise(pathname);

  if (current === target) return true;

  // Nested: `/admin/exams/import` is beneath `/admin/exams`, but the reverse is
  // not, and neither is a same-prefix sibling.
  return current.startsWith(`${target}/`);
}

/**
 * Applies one manifest item's match rule. Use this rather than calling
 * `isNavItemActive` directly from a shell, so the `exact` opt-out is honoured
 * consistently everywhere.
 */
export function isNavActive(
  pathname: string | null | undefined,
  item: Pick<NavItem, "href" | "match">
): boolean {
  if (item.match === "exact") {
    const normalise = (value: string) => value.replace(/\/+$/, "") || "/";
    return Boolean(pathname) && normalise(pathname as string) === normalise(item.href);
  }
  return isNavItemActive(pathname, item.href);
}

/**
 * The student's complete navigation, declared once.
 *
 * REACHABILITY AT 360px
 *
 * DESIGN.md section 11 requires a destination reachable on one breakpoint to be
 * reachable on the other. That constrains the layout: at 360px a bottom tab bar
 * supports about five destinations before labels truncate into unreadability, but
 * this role has seven. The student's dashboard links ONLY to individual exam
 * attempts, so a destination dropped from mobile navigation is orphaned — there is
 * no other way in.
 *
 * So the seven are split across two mobile surfaces that both derive from this
 * one manifest:
 *   mobile      — the bottom tab bar, five highest-traffic destinations
 *   mobile-bar  — a horizontally scrollable row under the header, the remainder
 *
 * Nothing is lost on a phone, and the desktop bar still shows all seven at once.
 *
 * `/student/exams` is deliberately absent. `app/student/exams/[id]` exists but
 * there is no `app/student/exams/page.tsx`, so the path is not a destination —
 * only an attempt reached from the dashboard. DESIGN.md section 14 forbids
 * claiming anything the product does not do, and a nav entry that 404s is
 * exactly that.
 */
export const STUDENT_NAV: NavItem[] = [
  {
    key: "home",
    label: "Home",
    href: "/student",
    icon: "BookOpen",
    surfaces: ["mobile", "desktop"],
    // Section root: "Home" must not stay lit on every /student/* page, or it
    // double-highlights whichever destination you are actually on.
    match: "exact",
  },
  {
    key: "homework",
    label: "Homework",
    href: "/student/homework",
    icon: "ClipboardList",
    surfaces: ["mobile", "desktop"],
  },
  {
    key: "practice",
    label: "Practice",
    href: "/practice",
    icon: "NotebookPen",
    surfaces: ["mobile-bar", "desktop"],
  },
  {
    key: "syllabus",
    label: "Syllabus",
    href: "/student/syllabus",
    icon: "ListChecks",
    surfaces: ["mobile-bar", "desktop"],
  },
  {
    key: "tutor",
    label: "AI Tutor",
    href: "/student/tutor",
    icon: "Sparkles",
    surfaces: ["mobile-bar", "desktop"],
  },
  {
    key: "learn",
    label: "Shorts",
    href: "/student/learn",
    icon: "PlaySquare",
    surfaces: ["mobile", "desktop"],
  },
  {
    key: "attendance",
    label: "Attendance",
    href: "/student/attendance",
    icon: "CalendarCheck2",
    surfaces: ["mobile-bar", "desktop"],
  },
  {
    key: "performance",
    label: "Performance",
    href: "/student/performance",
    icon: "BarChart3",
    surfaces: ["mobile", "desktop"],
  },
  {
    key: "results",
    label: "Results",
    href: "/student/results",
    icon: "Award",
    surfaces: ["mobile", "desktop"],
  },
  {
    key: "leaderboard",
    label: "Leaderboard",
    href: "/student/leaderboard",
    icon: "Trophy",
    surfaces: ["mobile-bar", "desktop"],
  },
  {
    key: "report-card",
    label: "Report Card",
    href: "/student/report-card",
    icon: "Printer",
    surfaces: ["mobile-bar", "desktop"],
  },
  {
    key: "fees",
    label: "Fees",
    href: "/student/fees",
    icon: "Wallet",
    surfaces: ["mobile-bar", "desktop"],
  },
];

/**
 * The admin's complete navigation, declared once.
 *
 * `sidebar` and `drawer` are two presentations of THIS list. `/admin/retakes` is
 * included, closing a gap where a live route rendered with nothing active.
 */
export const ADMIN_NAV: NavItem[] = [
  {
    key: "dashboard",
    label: "Dashboard",
    href: "/admin",
    icon: "LayoutDashboard",
    surfaces: ["sidebar", "drawer"],
    // Section root: the Dashboard item must not stay lit on every /admin/* page.
    match: "exact",
  },
  { key: "students", label: "Students", href: "/admin/students", icon: "Users", surfaces: ["sidebar", "drawer"] },
  { key: "syllabus", label: "Syllabus", href: "/admin/syllabus", icon: "BookOpen", surfaces: ["sidebar", "drawer"] },
  { key: "content-studio", label: "Content Studio", href: "/admin/content-studio", icon: "Film", surfaces: ["sidebar", "drawer"] },
  { key: "homework", label: "Homework", href: "/admin/homework", icon: "NotebookPen", surfaces: ["sidebar", "drawer"] },
  { key: "fees", label: "Fees", href: "/admin/fees", icon: "Wallet", surfaces: ["sidebar", "drawer"] },
  { key: "attendance", label: "Attendance", href: "/admin/attendance", icon: "CalendarCheck2", surfaces: ["sidebar", "drawer"] },
  { key: "papers", label: "Papers", href: "/admin/papers", icon: "FileText", surfaces: ["sidebar", "drawer"] },
  { key: "questions", label: "Questions", href: "/admin/questions", icon: "HelpCircle", surfaces: ["sidebar", "drawer"] },
  { key: "exams", label: "Exams", href: "/admin/exams", icon: "ClipboardList", surfaces: ["sidebar", "drawer"] },
  { key: "exam-import", label: "Import HTML", href: "/admin/exams/import", icon: "Upload", surfaces: ["sidebar", "drawer"] },
  { key: "results", label: "Results", href: "/admin/results", icon: "Award", surfaces: ["sidebar", "drawer"] },
  { key: "evaluations", label: "Evaluations", href: "/admin/evaluations", icon: "ClipboardCheck", surfaces: ["sidebar", "drawer"] },
  { key: "appeals", label: "Appeals", href: "/admin/appeals", icon: "Scale", surfaces: ["sidebar", "drawer"] },
  { key: "practice", label: "Practice", href: "/admin/practice", icon: "ListChecks", surfaces: ["sidebar", "drawer"] },
  { key: "retakes", label: "Retakes", href: "/admin/retakes", icon: "RotateCcw", surfaces: ["sidebar", "drawer"] },
  { key: "leaderboard", label: "Leaderboard", href: "/admin/leaderboard", icon: "Trophy", surfaces: ["sidebar", "drawer"] },
  { key: "analytics", label: "Analytics", href: "/admin/analytics", icon: "BarChart3", surfaces: ["sidebar", "drawer"] },
  { key: "interventions", label: "Interventions", href: "/admin/interventions", icon: "ClipboardCheck", surfaces: ["sidebar", "drawer"] },
  { key: "reports", label: "Reports", href: "/admin/reports", icon: "FileBarChart", surfaces: ["sidebar", "drawer"] },
  { key: "settings", label: "Settings", href: "/admin/settings", icon: "Settings", surfaces: ["sidebar", "drawer"] },
];

/**
 * The landing page's navigation, declared once.
 *
 * WHY THIS LIVES IN THE MANIFEST
 *
 * Before this existed, `app/page.tsx` hardcoded its own three hrefs. That is a
 * second definition of navigation, which DESIGN.md section 11 forbids outright,
 * and it is how the two login destinations had already drifted once — the student
 * path and the staff path appeared with different labels in different places.
 *
 * WHY THE FULLSCREEN MENU LINKS TO IN-APP ANCHORS, NOT ROUTES
 *
 * Every entry below is a SECTION of the landing page, not a separate URL. Using
 * real fragment links (`/#platform`) rather than JavaScript scroll handlers means:
 *   - the menu works with JavaScript disabled,
 *   - each entry is a genuine, shareable, focusable link,
 *   - browser find-in-page, and "open in new tab", behave correctly.
 *
 * The one exception is the `student-login` entry: it is a real destination,
 * because a visitor who came to sign in must not have to hunt for a section.
 *
 * `match: "exact"` on every section root. These are the documented landings for
 * their own fragments; treating them as prefixes would light up several at once,
 * which is the sibling-highlighting bug this module exists to prevent.
 */
export const PUBLIC_NAV: NavItem[] = [
  { key: "platform", label: "Platform", href: "/#platform", icon: "Layers", surfaces: ["public"], match: "exact" },
  { key: "exams", label: "Exams", href: "/#exams", icon: "ClipboardList", surfaces: ["public"], match: "exact" },
  { key: "practice", label: "Practice", href: "/#practice", icon: "ListChecks", surfaces: ["public"], match: "exact" },
  { key: "results", label: "Results", href: "/#results", icon: "Award", surfaces: ["public"], match: "exact" },
  { key: "review", label: "Review", href: "/#review", icon: "ClipboardCheck", surfaces: ["public"], match: "exact" },
  { key: "analytics", label: "Analytics", href: "/#analytics", icon: "BarChart3", surfaces: ["public"], match: "exact" },
];

/**
 * The two authentication destinations, declared once.
 *
 * Split from `PUBLIC_NAV` because they are ROUTES rather than page sections, and
 * because they are rendered in three different places (header CTA, hero CTAs,
 * menu footer, page footer). Declaring them once is what guarantees every one of
 * those places shows the same label for the same destination — the drift DESIGN.md
 * section 12 calls out when it says each destination has exactly one label, used
 * everywhere it appears.
 */
export const PUBLIC_AUTH_NAV: NavItem[] = [
  {
    key: "student-login",
    label: "Enter",
    href: "/auth/student-login",
    icon: "GraduationCap",
    surfaces: ["public"],
    match: "exact",
  },
  {
    key: "staff-login",
    label: "Staff Login",
    href: "/staff",
    icon: "ShieldCheck",
    surfaces: [],
    match: "exact",
  },
];

/**
 * Resolves which SINGLE item of a manifest is active for a path.
 *
 * Longest match wins. This is what makes DESIGN.md section 11's rule — "a route
 * prefix must not make two sibling destinations appear active simultaneously" —
 * structural rather than dependent on the order of the array.
 *
 * It exists because a manifest legitimately contains BOTH a section and a page
 * nested inside it: `/admin/exams` and `/admin/exams/import`. On the import page
 * both satisfy a prefix match, so a naive per-item predicate highlights two items
 * — which is exactly what the previous admin shell did, and what this module's
 * tests were written to prevent.
 *
 *   /admin/exams/import  ->  /admin/exams/import  (exact, most specific)
 *   /admin/exams/abc/assign -> /admin/exams         (nearest ancestor)
 *   /admin/students      ->  /admin/students
 *   /admin               ->  /admin
 *
 * Returns null when nothing matches, which is the correct answer for an
 * unrecognised path rather than a reason to light up a fallback.
 */
export function resolveActiveNavKey(
  pathname: string | null | undefined,
  manifest: NavItem[]
): string | null {
  let best: NavItem | null = null;
  let bestSpecificity = -1;

  for (const item of manifest) {
    if (!isNavActive(pathname, item)) continue;

    // Segment count, not string length: `/a/bb` and `/a/bbbb` are not comparable
    // by character count, but both are one level deeper than `/a`.
    const specificity = item.href.replace(/\/+$/, "").split("/").length;
    if (specificity > bestSpecificity) {
      best = item;
      bestSpecificity = specificity;
    }
  }

  return best?.key ?? null;
}

/** Narrows a manifest to one presentation surface. */
export function navForSurface(manifest: NavItem[], surface: NavSurface): NavItem[] {
  return manifest.filter((item) => item.surfaces?.includes(surface));
}

/**
 * Structural self-check for a manifest.
 *
 * Guards the two invariants DESIGN.md section 11 states as rules, so a future
 * edit that breaks them fails a test rather than shipping a UI where two
 * siblings are both highlighted:
 *
 *  1. No duplicate `key` and no duplicate `href` — "a destination, label, or
 *     icon appearing twice is a defect, not a convenience".
 *  2. No item is a textual prefix of another item's href, which is what would let
 *     a prefix match make two siblings active at once. `/admin/exams` and
 *     `/admin/exams/import` are NOT a violation — one is genuinely nested beneath
 *     the other, and `isNavItemActive` handles that case correctly. What is
 *     forbidden is the reverse: a shallower item that is a prefix WITHOUT being
 *     an ancestor.
 */
export function findManifestConflicts(manifest: NavItem[]): string[] {
  const problems: string[] = [];
  const seenKeys = new Set<string>();
  const seenHrefs = new Set<string>();

  for (const item of manifest) {
    if (seenKeys.has(item.key)) problems.push(`duplicate key: ${item.key}`);
    seenKeys.add(item.key);

    if (seenHrefs.has(item.href)) problems.push(`duplicate href: ${item.href}`);
    seenHrefs.add(item.href);
  }

  for (const a of manifest) {
    for (const b of manifest) {
      if (a === b) continue;
      const child = a.href.startsWith(b.href) && a.href !== b.href;
      if (!child) continue;

      const isAncestor = a.href.startsWith(`${b.href}/`);
      if (!isAncestor) {
        problems.push(`href "${a.href}" shares the prefix "${b.href}" without being nested beneath it`);
      }
    }
  }

  return problems;
}

export const STUDENT_PROFILE_HREF = "/student/profile";

/** Single-source visual zone classifier for homework & active exam themes. */
export function resolvePortalZone(
  pathname: string | null | undefined
): "homework" | "exam" | undefined {
  if (!pathname) return undefined;
  if (
    pathname.startsWith("/student/homework") ||
    pathname.startsWith("/admin/homework") ||
    pathname.startsWith("/admin/syllabus")
  ) {
    return "homework";
  }
  if (pathname.startsWith("/student/exams") || /^\/practice\/[^/]+$/.test(pathname)) {
    return "exam";
  }
  return undefined;
}

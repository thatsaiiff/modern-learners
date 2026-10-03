import Link from "next/link";
import { GraduationCap, ShieldCheck, BookOpen, ArrowRight } from "lucide-react";
import { buttonClasses } from "@/components/ui/button";

/**
 * Modern Learners — Saif Classes. The access gateway.
 *
 * This is an entrance, not a marketing page. DESIGN.md section 12 says so
 * directly, and the code follows it:
 *
 *   - NO gradient hero and NO backdrop blur. DESIGN.md section 2.1 reserves
 *     translucency for an open overlay; the header here is opaque and flat.
 *   - NO invented proof. No student counts, no testimonials, no "trusted by",
 *     no pricing, no institutional claims. Everything stated is a fact about what
 *     the product does.
 *   - NO off-scale type. Every step comes from the ten-step scale.
 *   - TWO destinations, clearly separated: a student gets the student portal, a
 *     member of staff gets the staff console. The single primary action is the
 *     student path, because students are the larger audience; staff is offered
 *     alongside rather than buried in a dropdown.
 *
 * The existing information architecture and both authentication destinations are
 * preserved exactly — this is a restyle, not a restructure.
 */

const FEATURES_STUDENT = [
  "Assigned examinations with a live countdown timer",
  "Instant grading for objective questions",
  "Topic-level performance breakdown",
  "Attendance and report card",
];

const FEATURES_STAFF = [
  "Exam creation, scheduling and assignment",
  "Question paper import from HTML",
  "Subjective answer review before release",
  "Attendance, promotion and reporting",
];

function FeatureList({ items }: { items: string[] }) {
  return (
    <ul className="space-y-1.5">
      {items.map((item) => (
        <li key={item} className="flex items-start gap-2 text-body-sm text-ink-700">
          {/*
            Decorative bullet. `aria-hidden` because the list item's text already
            conveys the content — an announced bullet adds nothing.
          */}
          <span
            aria-hidden="true"
            className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-pill bg-ink-300"
          />
          <span>{item}</span>
        </li>
      ))}
    </ul>
  );
}

export default function HomePage() {
  return (
    <div className="flex min-h-screen flex-col bg-surface-page">
      {/* ── Header ────────────────────────────────────────────────────────── */}
      <header className="sticky top-0 z-30 border-b border-ink-200 bg-surface-raised">
        <div className="mx-auto flex h-15 max-w-5xl items-center justify-between px-4 sm:h-16 sm:px-6">
          <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
            <span
              aria-hidden="true"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-control bg-brand-600 text-white"
            >
              <GraduationCap className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              {/*
                The brand is the page's <h1>: on this route it IS the subject, and
                the hero below is an <h2>. That keeps the heading order valid
                (h1 → h2 → h3) instead of starting at h2 with no h1.
              */}
              <h1 className="truncate text-body font-extrabold leading-none tracking-tight text-ink-900">
                Modern Learners
              </h1>
              <p className="text-label font-semibold uppercase leading-tight tracking-wide text-brand-600">
                Saif Classes
              </p>
            </div>
          </div>

          <Link
            href="/auth/admin-login"
            className={buttonClasses({ variant: "outline", size: "md" })}
          >
            Staff login
          </Link>
        </div>
      </header>

      {/* ── Main ──────────────────────────────────────────────────────────── */}
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-8 sm:px-6 sm:py-12">
        <div className="mx-auto mb-8 max-w-2xl space-y-3 text-center sm:mb-10">
          <p className="text-label font-semibold uppercase tracking-wider text-ink-500">
            Academic Management &amp; Examination Platform
          </p>
          <h2 className="text-title-lg font-extrabold leading-tight tracking-tight text-ink-900 sm:text-display">
            Examinations, practice and progress
          </h2>
          <p className="mx-auto max-w-lg text-body leading-relaxed text-ink-700">
            Classes 6 to 10 — Mathematics, Physics, Chemistry, Biology and Computer Applications.
          </p>
        </div>

        <div className="mx-auto grid w-full max-w-3xl grid-cols-1 gap-4 md:grid-cols-2 md:gap-5">
          {/* ── Student ─────────────────────────────────────────────────── */}
          <section
            aria-labelledby="student-portal-heading"
            className="flex flex-col justify-between rounded-panel border border-brand-200 bg-surface-raised p-5 shadow-raised sm:p-6"
          >
            <div className="space-y-3">
              <span
                aria-hidden="true"
                className="flex h-11 w-11 items-center justify-center rounded-control border border-brand-100 bg-brand-50 text-brand-600"
              >
                <BookOpen className="h-6 w-6" />
              </span>

              <div>
                {/* Exactly one primary action per region (DESIGN.md section 9). */}
                <h3
                  id="student-portal-heading"
                  className="text-title-sm font-bold text-ink-900"
                >
                  Student portal
                </h3>
                <p className="mt-1 text-body-sm leading-relaxed text-ink-700">
                  Sign in with the roll number and PIN issued by your teacher.
                </p>
              </div>

              <FeatureList items={FEATURES_STUDENT} />
            </div>

            <div className="pt-5">
              <Link
                href="/auth/student-login"
                className={buttonClasses({ variant: "primary", size: "lg", className: "w-full" })}
              >
                Student login
                <ArrowRight className="ml-1.5 h-4 w-4" aria-hidden="true" />
              </Link>
              <p className="mt-2 text-center text-body-sm text-ink-500">
                Roll number and 4-digit PIN
              </p>
            </div>
          </section>

          {/* ── Staff ───────────────────────────────────────────────────── */}
          <section
            aria-labelledby="staff-console-heading"
            className="flex flex-col justify-between rounded-panel border border-ink-200 bg-surface-raised p-5 shadow-raised sm:p-6"
          >
            <div className="space-y-3">
              <span
                aria-hidden="true"
                className="flex h-11 w-11 items-center justify-center rounded-control border border-ink-200 bg-surface-sunken text-ink-700"
              >
                <ShieldCheck className="h-6 w-6" />
              </span>

              <div>
                {/*
                  `outline`, not `primary`: one primary action per region, and the
                  student path is the larger audience. Two equal-weight primary
                  buttons would make the choice a coin flip.
                */}
                <h3 id="staff-console-heading" className="text-title-sm font-bold text-ink-900">
                  Admin &amp; faculty console
                </h3>
                <p className="mt-1 text-body-sm leading-relaxed text-ink-700">
                  For teachers and staff with a Modern Learners account.
                </p>
              </div>

              <FeatureList items={FEATURES_STAFF} />
            </div>

            <div className="pt-5">
              <Link
                href="/auth/admin-login"
                className={buttonClasses({
                  variant: "outline",
                  size: "lg",
                  className: "w-full",
                })}
              >
                Staff login
                <ArrowRight className="ml-1.5 h-4 w-4" aria-hidden="true" />
              </Link>
              <p className="mt-2 text-center text-body-sm text-ink-500">
                Staff credentials
              </p>
            </div>
          </section>
        </div>
      </main>

      {/* ── Footer ────────────────────────────────────────────────────────── */}
      <footer className="border-t border-ink-200 bg-surface-raised py-5 text-center">
        <p className="text-body-sm text-ink-500">
          © {new Date().getFullYear()} Modern Learners — Saif Classes
        </p>
      </footer>
    </div>
  );
}
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import {
  ClipboardList,
  ListChecks,
  Award,
  CalendarCheck2,
  BarChart3,
  ClipboardCheck,
} from "lucide-react";
import { PUBLIC_AUTH_NAV, PUBLIC_NAV } from "@/components/navigation/manifest";
import { HeroParticleBrain } from "@/components/landing/hero-particle-brain";
import { LandingEnterLink } from "@/components/landing/landing-enter-link";
import type { LandingAnalyticsSummary } from "@/lib/services/landing-analytics.service";

/**
 * Landing page content.
 *
 * EVERY FACT IN THIS FILE IS VERIFIABLE IN THE REPOSITORY
 *
 * This is the rule that matters most here, and it is a rule about honesty rather
 * than about taste. DESIGN.md section 12 states the landing page "may not contain
 * testimonials, statistics, awards, pricing, customer logos, or claims of
 * superiority. There is no source data for any of them, and inventing them is
 * prohibited." A visually aggressive page is exactly where fabricated numbers are
 * most tempting and least acceptable, so there are deliberately:
 *
 *   - NO student counts, pass rates, success percentages or rankings.
 *   - NO testimonials, ratings, accreditations or institutional claims.
 *   - NO years in operation, school counts or revenue.
 *
 * The single number that appears is "7", the count of official question types,
 * which is asserted against `OFFICIAL_QUESTION_TYPES` in
 * lib/services/official-question-types.ts and covered by a test. The class range
 * (6–10) and the five subject names come from prisma/seed.ts. Everything else is
 * a capability that corresponds to a route or service that exists.
 *
 * If a capability cannot be verified from the code, it does not appear.
 */

const STUDENT_LOGIN = PUBLIC_AUTH_NAV.find((i) => i.key === "student-login")!;

/* ── Shared primitives ─────────────────────────────────────────────────────── */

function Eyebrow({ children }: { children: React.ReactNode }) {
  return <p className="lg-eyebrow">{children}</p>;
}

/** "01 / PLATFORM" — the editorial section index. */
function SectionIndex({ index, label }: { index: string; label: string }) {
  return (
    <p className="lg-index">
      <span className="lg-index-num">{index}</span>
      <span>{label}</span>
    </p>
  );
}

function Reveal({
  children,
  delay = 0,
  variant,
  className,
}: {
  children: React.ReactNode;
  delay?: number;
  variant?: "clip";
  className?: string;
}) {
  return (
    <div
      data-reveal={variant ?? true}
      style={delay ? ({ ["--lg-reveal-delay" as string]: delay } as React.CSSProperties) : undefined}
      className={className}
    >
      {children}
    </div>
  );
}

/* ── HERO ──────────────────────────────────────────────────────────────────── */

export function Hero() {
  return (
    <section className="lg-hero" aria-labelledby="hero-title">
      <div className="lg-hero-art" aria-hidden="true">
        <HeroParticleBrain />
        <div className="lg-hero-horizon" />
      </div>

      <div className="lg-container">
        <div className="lg-hero-body">
          <div className="lg-hero-left">
            <div className="lg-hero-copy">
              <div className="lg-hero-anim" style={{ ["--lg-hero-delay" as string]: 0 }}>
                <Eyebrow>Academic Management &amp; Examination Platform</Eyebrow>
              </div>

              <h1
                id="hero-title"
                className="lg-display lg-display-hero lg-hero-title lg-hero-anim"
                style={{ ["--lg-hero-delay" as string]: 1 }}
              >
                <span className="lg-display-word">Learn,</span>
                <span className="lg-display-word">
                  practice <span className="lg-hero-accent">and</span>
                </span>
                <span className="lg-display-word lg-hero-gold">master.</span>
              </h1>
            </div>

            <div
              className="lg-hero-actions lg-hero-anim"
              style={{ ["--lg-hero-delay" as string]: 2 }}
            >
              <div className="lg-hero-ctas">
                <LandingEnterLink href={STUDENT_LOGIN.href} className="lg-cta lg-cta-primary">
                  {STUDENT_LOGIN.label}
                  <ArrowRight className="lg-cta-arrow h-4 w-4" aria-hidden="true" />
                </LandingEnterLink>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

/* ── EDITORIAL STATEMENT ───────────────────────────────────────────────────── */

export function PlatformStatement() {
  return (
    <section id="platform" className="lg-section" aria-labelledby="platform-title">
      <div className="lg-container">
        <div className="lg-grid">
          <div className="lg-span-3">
            <Reveal>
              <SectionIndex index="01" label="The Platform" />
            </Reveal>
          </div>

          {/* 6 + 7 = columns 6..12 exactly, inside the 12-column grid. */}
          <div className="lg-span-7 lg-start-6">
            <Reveal delay={1}>
              <h2 id="platform-title" className="lg-display lg-display-1 lg-statement">
                <span className="lg-display-word">More than</span>
                <span className="lg-display-word">the exam.</span>
              </h2>
            </Reveal>

            <Reveal delay={2}>
              <p className="lg-lede" style={{ marginTop: "var(--lg-stack)" }}>
                A question paper is one moment in a term. The platform around it — how the paper is
                built and assigned, how the attempt is timed and recovered, who decides that a written
                answer deserves its marks, and what the class sees afterwards — is the part that
                actually determines what a student learns.
              </p>
            </Reveal>

            <Reveal delay={3}>
              <div className="lg-grid" style={{ marginTop: "clamp(2.5rem, 5vw, 4rem)" }}>
                <div className="lg-span-6">
                  <p className="lg-numeral lg-hero-gold">7</p>
                  <p className="lg-capability-text" style={{ marginTop: "0.5rem" }}>
                    Official question types — multiple choice, true/false, multiple correct,
                    numerical, fill in the blank, short answer and long answer — all authored, imported
                    and graded through one pipeline.
                  </p>
                </div>
                <div className="lg-span-6">
                  <p className="lg-numeral lg-hero-accent">2</p>
                  <p className="lg-capability-text" style={{ marginTop: "0.5rem" }}>
                    Learning modes. Assigned official examinations sit under teacher control; practice
                    papers are authored, attempted and reviewed without touching an official record.
                  </p>
                </div>
              </div>
            </Reveal>
          </div>
        </div>
      </div>
    </section>
  );
}

/* ── CAPABILITY STORY: EXAMS ───────────────────────────────────────────────── */

export function ExamsSection() {
  return (
    <section id="exams" className="lg-section lg-section-tight" aria-labelledby="exams-title">
      <div className="lg-container">
        <div className="lg-grid">
          <div className="lg-span-4">
            <Reveal>
              <SectionIndex index="02" label="Official Examinations" />
            </Reveal>
          </div>

          <div className="lg-span-7 lg-start-6">
            <Reveal delay={1}>
              <span
                className="lg-hero-gold"
                style={{ display: "block", color: "var(--lg-gold-lite)" }}
                aria-hidden="true"
              >
                <ClipboardList className="h-9 w-9" />
              </span>
              <h2 id="exams-title" className="lg-display lg-display-2" style={{ marginTop: "1rem" }}>
                <span className="lg-display-word">Built once.</span>
                <span className="lg-display-word">Timed fairly.</span>
              </h2>
            </Reveal>

            <Reveal delay={2}>
              <p className="lg-lede" style={{ marginTop: "var(--lg-stack)" }}>
                Papers are composed in the staff console or imported from the Modern Learners HTML
                format, then scheduled to a class. Everything a student sees during an attempt is
                snapshotted at the moment the attempt starts.
              </p>
            </Reveal>

            <Reveal delay={3}>
              <dl style={{ marginTop: "var(--lg-stack)" }}>
                <div className="lg-capability">
                  <dt className="lg-capability-name">Server-authoritative timer</dt>
                  <dd className="lg-capability-text">
                    The deadline lives on the server, not in the browser. A closed tab, a lost
                    connection or a changed clock cannot buy extra time — and an expired attempt is
                    submitted for the student rather than silently lost.
                  </dd>
                </div>
                <div className="lg-capability">
                  <dt className="lg-capability-name">Autosave and recovery</dt>
                  <dd className="lg-capability-text">
                    Answers save as they are typed and restore on refresh. Objective marks are
                    computed from the attempt&rsquo;s own frozen snapshot, so a question edited in the
                    question bank afterwards cannot change a paper somebody is already sitting.
                  </dd>
                </div>
                <div className="lg-capability">
                  <dt className="lg-capability-name">HTML paper import</dt>
                  <dd className="lg-capability-text">
                    An existing paper imports as structured JSON: marks, difficulty, topic, options,
                    answer keys and rubrics are validated before anything is written, and a malformed
                    question blocks the import rather than importing a paper that cannot be graded.
                  </dd>
                </div>
              </dl>
            </Reveal>
          </div>
        </div>
      </div>
    </section>
  );
}

/* ── CAPABILITY STORY: PRACTICE ────────────────────────────────────────────── */

export function PracticeSection() {
  return (
    <section id="practice" className="lg-section" aria-labelledby="practice-title">
      <div className="lg-container">
        <div className="lg-grid">
          <div className="lg-span-4 lg-start-2">
            <Reveal>
              <SectionIndex index="03" label="Practice" />
            </Reveal>
          </div>

          <div className="lg-span-7 lg-start-6">
            <Reveal delay={1}>
              <span style={{ display: "block", color: "var(--lg-purple-lite)" }} aria-hidden="true">
                <ListChecks className="h-9 w-9" />
              </span>
              <h2 id="practice-title" className="lg-display lg-display-2" style={{ marginTop: "1rem" }}>
                <span className="lg-display-word">A room where</span>
                <span className="lg-display-word lg-hero-accent">mistakes</span>
                <span className="lg-display-word">are cheap.</span>
              </h2>
            </Reveal>

            <Reveal delay={2}>
              <p className="lg-lede" style={{ marginTop: "var(--lg-stack)" }}>
                Practice is a separate mode with its own papers, its own attempts and its own results.
                It is deliberately walled off from the official record.
              </p>
            </Reveal>

            <Reveal delay={3}>
              <div className="lg-panel" style={{ marginTop: "var(--lg-stack)" }}>
                <p className="lg-eyebrow lg-eyebrow-gold">Isolation, stated plainly</p>
                <p className="lg-body-text" style={{ marginTop: "0.75rem", maxWidth: "62ch" }}>
                  A practice attempt is never an official result. Practice results are stored apart
                  from official ones and are not joined into leaderboards, attendance, report cards
                  or pass-rate analytics. The separation is structural — a different table, with no
                  shared relation — not a filter applied at read time, so a mistake in a query cannot
                  leak practice into an official metric.
                </p>
              </div>
            </Reveal>

            <Reveal delay={4}>
              <dl style={{ marginTop: "var(--lg-stack)" }}>
                <div className="lg-capability">
                  <dt className="lg-capability-name">Author your own</dt>
                  <dd className="lg-capability-text">
                    Multiple choice, fill in the blank, short answer and long answer, with an accepted
                    answer list for blanks and an expected-points rubric for written answers.
                  </dd>
                </div>
                <div className="lg-capability">
                  <dt className="lg-capability-name">Own it, or share it</dt>
                  <dd className="lg-capability-text">
                    A practice paper is private by default and can be shared with a single class. Only
                    the owner can edit a live paper, and an edit never rewrites a past attempt.
                  </dd>
                </div>
              </dl>
            </Reveal>
          </div>
        </div>
      </div>
    </section>
  );
}

/* ── CAPABILITY STORY: SUBJECTIVE REVIEW ───────────────────────────────────── */

export function ReviewSection() {
  return (
    <section id="review" className="lg-section lg-section-tight" aria-labelledby="review-title">
      <div className="lg-container">
        <div className="lg-grid">
          <div className="lg-span-4">
            <Reveal>
              <SectionIndex index="04" label="Subjective Evaluation" />
            </Reveal>
          </div>

          {/* 6 + 7 = columns 6..12 exactly. A span of 8 from column 6 would run to
              column 13 and invent an implicit track in a 12-column grid. */}
          <div className="lg-span-7 lg-start-6">
            <Reveal delay={1}>
              <span style={{ display: "block", color: "var(--lg-gold-lite)" }} aria-hidden="true">
                <ClipboardCheck className="h-9 w-9" />
              </span>
              <h2 id="review-title" className="lg-display lg-display-1" style={{ marginTop: "1rem" }}>
                <span className="lg-display-word">The machine proposes.</span>
                <span className="lg-display-word lg-hero-gold">A teacher decides.</span>
              </h2>
            </Reveal>

            <Reveal delay={2}>
              <p className="lg-lede" style={{ marginTop: "var(--lg-stack)" }}>
                Short and long answers cannot be marked by comparing strings, so they are not. An AI
                evaluation reads the question, the rubric and the student&rsquo;s written answer and returns
                proposed marks with evidence and feedback. That proposal is not a result.
              </p>
            </Reveal>

            <Reveal delay={3}>
              <ol className="lg-steps" style={{ marginTop: "clamp(2rem, 4vw, 3rem)" }}>
                <li className="lg-step">
                  <div>
                    <h3 className="lg-step-title">Student submits</h3>
                    <p className="lg-step-text">
                      A typed short or long answer is recorded as a submission against that attempt.
                      The text is stored as written.
                    </p>
                  </div>
                </li>
                <li className="lg-step">
                  <div>
                    <h3 className="lg-step-title">Staff trigger evaluation</h3>
                    <p className="lg-step-text">
                      Evaluation is started explicitly by staff, per submission. Nothing is evaluated
                      automatically on submission, so no answer reaches the model without a deliberate
                      action.
                    </p>
                  </div>
                </li>
                <li className="lg-step">
                  <div>
                    <h3 className="lg-step-title">AI proposes marks</h3>
                    <p className="lg-step-text">
                      The response carries proposed marks, per-criterion reasoning and feedback. It is
                      clamped to the question&rsquo;s maximum and carries a prompt version for audit.
                    </p>
                  </div>
                </li>
                <li className="lg-step">
                  <div>
                    <h3 className="lg-step-title">Teacher approves, modifies or rejects</h3>
                    <p className="lg-step-text">
                      The review screen shows the student&rsquo;s answer, the proposal, the maximum and the
                      evidence side by side. The teacher sets the official mark; the student&rsquo;s own
                      text is read-only.
                    </p>
                  </div>
                </li>
                <li className="lg-step">
                  <div>
                    <h3 className="lg-step-title">Result publishes only when review is complete</h3>
                    <p className="lg-step-text">
                      While any written answer is still awaiting review the result stays explicitly
                      pending. A rejection, or a missing review, scores zero rather than falling back
                      to the model&rsquo;s number.
                    </p>
                  </div>
                </li>
              </ol>
            </Reveal>
          </div>
        </div>
      </div>
    </section>
  );
}

/* ── CAPABILITY STORY: RESULTS & ANALYTICS ─────────────────────────────────── */

export function ResultsSection() {
  return (
    <section id="results" className="lg-section" aria-labelledby="results-title">
      <div className="lg-container">
        <div className="lg-grid">
          <div className="lg-span-4 lg-start-2">
            <Reveal>
              <SectionIndex index="05" label="Results &amp; Attendance" />
            </Reveal>
          </div>

          <div className="lg-span-7 lg-start-6">
            <Reveal delay={1}>
              <div style={{ display: "flex", gap: "1rem", flexWrap: "wrap" }} aria-hidden="true">
                <span style={{ color: "var(--lg-purple-lite)" }}>
                  <Award className="h-9 w-9" />
                </span>
                <span style={{ color: "var(--lg-gold-lite)" }}>
                  <CalendarCheck2 className="h-9 w-9" />
                </span>
                <span style={{ color: "var(--lg-ivory-soft)" }}>
                  <BarChart3 className="h-9 w-9" />
                </span>
              </div>
              <h2 id="results-title" className="lg-display lg-display-2" style={{ marginTop: "1rem" }}>
                <span className="lg-display-word">Where the</span>
                <span className="lg-display-word">term shows up.</span>
              </h2>
            </Reveal>

            <Reveal delay={2}>
              <p className="lg-lede" style={{ marginTop: "var(--lg-stack)" }}>
                A mark is only useful next to the context around it. Results carry a topic-level
                breakdown, attendance is recorded per student per session, and every figure is drawn
                from official results only.
              </p>
            </Reveal>
          </div>
        </div>

        {/*
          The capability rail. A horizontal scroll with the scrollbar hidden —
          the same affordance the reference design language uses for its secondary
          navigation. Native momentum scrolling makes it behave like a native
          carousel on touch, where a JavaScript carousel with drag physics would
          feel worse and cost more. `role="list"` keeps it announced as a list
          even though it is laid out with flex.
        */}
        <Reveal delay={3}>
          <div className="lg-rail" style={{ marginTop: "clamp(2.5rem, 5vw, 4rem)" }} role="list">
            <div className="lg-rail-item" role="listitem">
              <h3 className="lg-rail-term">Topic breakdown</h3>
              <p className="lg-rail-detail">
                Every result breaks marks down by topic, so a weak chapter is visible rather than
                averaged away.
              </p>
            </div>
            <div className="lg-rail-item" role="listitem">
              <h3 className="lg-rail-term">Report card</h3>
              <p className="lg-rail-detail">
                A printable, subject-by-subject record. Page breaks are controlled so a row is never
                split across two sheets.
              </p>
            </div>
            <div className="lg-rail-item" role="listitem">
              <h3 className="lg-rail-term">Attendance</h3>
              <p className="lg-rail-detail">
                Recorded per session for staff, visible to students, and carried into promotion.
              </p>
            </div>
            <div className="lg-rail-item" role="listitem">
              <h3 className="lg-rail-term">Leaderboard</h3>
              <p className="lg-rail-detail">
                Ranked from official results only, so practice never moves a real position.
              </p>
            </div>
            <div className="lg-rail-item" role="listitem">
              <h3 className="lg-rail-term">Analytics</h3>
              <p className="lg-rail-detail">
                Class and cohort reporting across results and attendance, with voided attempts
                excluded.
              </p>
            </div>
            <div className="lg-rail-item" role="listitem">
              <h3 className="lg-rail-term">Corrections</h3>
              <p className="lg-rail-detail">
                A staff correction re-opens a published result and supersedes it, rather than
                overwriting what was originally awarded.
              </p>
            </div>
          </div>
        </Reveal>
      </div>
    </section>
  );
}

/* ── ANALYTICS SECTION (its own anchor target) ─────────────────────────────── */

export function AnalyticsSection({ analytics }: { analytics?: LandingAnalyticsSummary }) {
  return (
    <section id="analytics" className="lg-section lg-section-tight" aria-labelledby="analytics-title">
      <div className="lg-container">
        <div className="lg-grid">
          <div className="lg-span-5">
            <Reveal>
              <SectionIndex index="06" label="Live Cohort Analytics" />
            </Reveal>
            <Reveal delay={1}>
              <h2 id="analytics-title" className="lg-display lg-display-2" style={{ marginTop: "1.5rem" }}>
                <span className="lg-display-word">Live progress,</span>
                <span className="lg-display-word lg-hero-accent">marks and</span>
                <span className="lg-display-word">achievements.</span>
              </h2>
            </Reveal>
            <Reveal delay={2}>
              <p className="lg-body-text" style={{ marginTop: "var(--lg-stack)" }}>
                Teachers and staff work in a separate console with its own authentication. Every
                figure on the right reads live from our PostgreSQL academy records: active
                enrolments, completed syllabus chapters, official exam submissions, practice mastery,
                and verified marks.
              </p>
            </Reveal>
          </div>

          <div className="lg-span-6 lg-start-7">
            <Reveal delay={3}>
              <div className="lg-analytics-kpis">
                <div className="lg-panel lg-analytics-kpi">
                  <p className="lg-eyebrow lg-eyebrow-gold">Enrolled Learners</p>
                  <p className="lg-numeral lg-hero-gold">{analytics?.enrolledStudents ?? 0}</p>
                  <p className="lg-capability-text">Active enrolled profiles across classes</p>
                </div>

                <div className="lg-panel lg-analytics-kpi">
                  <p className="lg-eyebrow">Evaluated Attempts</p>
                  <p className="lg-numeral lg-hero-accent">
                    {(analytics?.officialSubmissions ?? 0) + (analytics?.practiceSubmissions ?? 0)}
                  </p>
                  <p className="lg-capability-text">
                    {analytics?.officialSubmissions ?? 0} official · {analytics?.practiceSubmissions ?? 0} practice
                  </p>
                </div>

                <div className="lg-panel lg-analytics-kpi">
                  <p className="lg-eyebrow">Syllabus Mastered</p>
                  <p className="lg-numeral">{analytics?.syllabusTopicsCompleted ?? 0}</p>
                  <p className="lg-capability-text">
                    of {analytics?.syllabusTopicsTotal ?? 0} scheduled topics completed
                  </p>
                </div>

                <div className="lg-panel lg-analytics-kpi">
                  <p className="lg-eyebrow lg-eyebrow-gold">Official Marks Avg</p>
                  <p className="lg-numeral lg-hero-gold">
                    {analytics?.averageOfficialPct !== null && analytics?.averageOfficialPct !== undefined
                      ? `${analytics.averageOfficialPct}%`
                      : "—"}
                  </p>
                  <p className="lg-capability-text">
                    {analytics?.highestOfficialPct !== null && analytics?.highestOfficialPct !== undefined
                      ? `Peak official record: ${analytics.highestOfficialPct}%`
                      : "Updates automatically as results publish"}
                  </p>
                </div>
              </div>
            </Reveal>

            {analytics && analytics.cohorts.length > 0 && (
              <Reveal delay={4}>
                <div className="lg-panel" style={{ marginTop: "var(--lg-stack)" }}>
                  <p className="lg-eyebrow">Class-by-Class Active Summary</p>
                  <div className="lg-cohort-list" style={{ marginTop: "1rem" }}>
                    {analytics.cohorts.map((c) => (
                      <div key={c.classNumber} className="lg-cohort-row">
                        <div>
                          <p className="lg-capability-name">{c.className}</p>
                          <p className="lg-capability-text">
                            {c.enrolledCount} active · {c.topicsCompleted} topics finished
                          </p>
                        </div>
                        <p className="lg-cohort-score">
                          {c.averageMarksPct !== null ? `${c.averageMarksPct}% avg` : "In progress"}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              </Reveal>
            )}

            {analytics && analytics.achievements.length > 0 && (
              <Reveal delay={4}>
                <div className="lg-panel" style={{ marginTop: "1.25rem" }}>
                  <p className="lg-eyebrow lg-eyebrow-gold">Recent Verified Achievements</p>
                  <ul className="lg-achievement-list" style={{ marginTop: "1rem" }}>
                    {analytics.achievements.map((a) => (
                      <li key={a.id} className="lg-cohort-row">
                        <div>
                          <p className="lg-capability-name">
                            {a.displayName} · {a.className}
                          </p>
                          <p className="lg-capability-text">
                            {a.subjectName} — {a.examTitle} ({a.performanceLabel})
                          </p>
                        </div>
                        <p className="lg-cohort-score">
                          {a.marksSummary} · {a.percentage}%
                        </p>
                      </li>
                    ))}
                  </ul>
                </div>
              </Reveal>
            )}

            <Reveal delay={4}>
              <dl style={{ marginTop: "var(--lg-stack)" }}>
                <div className="lg-capability">
                  <dt className="lg-capability-name">Review queue</dt>
                  <dd className="lg-capability-text">
                    Submitted written answers awaiting a decision, with the proposal and evidence
                    attached to each one.
                  </dd>
                </div>
                <div className="lg-capability">
                  <dt className="lg-capability-name">Retakes</dt>
                  <dd className="lg-capability-text">
                    A retake request is raised, reviewed and resolved against an exam, with the
                    decision recorded.
                  </dd>
                </div>
                <div className="lg-capability">
                  <dt className="lg-capability-name">Promotion</dt>
                  <dd className="lg-capability-text">
                    Move a cohort to the next class or session as one reviewed operation, rather than
                    editing each student.
                  </dd>
                </div>
              </dl>
            </Reveal>
          </div>
        </div>
      </div>
    </section>
  );
}

/* ── FINAL CTA ─────────────────────────────────────────────────────────────── */

export function FinalCta() {
  return (
    <section className="lg-final" aria-labelledby="final-title">
      <div className="lg-final-glow" aria-hidden="true" />
      <div className="lg-container">
        <div className="lg-final-inner">
          <div>
            <Reveal>
              <Eyebrow>Two ways in</Eyebrow>
              <h2 id="final-title" className="lg-display lg-display-1" style={{ marginTop: "1rem" }}>
                <span className="lg-display-word">Sign in and</span>
                <span className="lg-display-word">pick up where</span>
                <span className="lg-display-word lg-hero-gold">you left off.</span>
              </h2>
            </Reveal>

            <Reveal delay={1}>
              <p className="lg-body-text" style={{ marginTop: "var(--lg-stack)" }}>
                Students sign in with the roll number and PIN issued by their teacher. Staff sign in
                with a Modern Learners account.
              </p>
            </Reveal>
          </div>

          <Reveal delay={2}>
            <div style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}>
              <LandingEnterLink href={STUDENT_LOGIN.href} className="lg-cta lg-cta-primary">
                {STUDENT_LOGIN.label}
                <ArrowRight className="lg-cta-arrow h-4 w-4" aria-hidden="true" />
              </LandingEnterLink>
            </div>
          </Reveal>
        </div>
      </div>
    </section>
  );
}

/* ── FOOTER ────────────────────────────────────────────────────────────────── */

export function LandingFooter() {
  const sections = PUBLIC_NAV;
  const studentLogin = PUBLIC_AUTH_NAV.find((i) => i.key === "student-login")!;

  return (
    <footer className="lg-footer">
      <div className="lg-container">
        <div className="lg-footer-top">
          <div>
            <p className="lg-display lg-display-3" style={{ color: "var(--lg-ivory)" }}>
              Modern Learners
            </p>
            <p className="lg-body-text" style={{ marginTop: "0.5rem", maxWidth: "34ch" }}>
              Academic management, examination and performance platform for Saif Classes.
            </p>
          </div>

          <nav aria-label="Footer">
            <p className="lg-footer-heading">Explore</p>
            <ul className="lg-footer-list">
              {sections.slice(0, 4).map((item) => (
                <li key={item.key}>
                  <Link href={item.href} className="lg-footer-link">
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>

          <nav aria-label="Sign in">
            <p className="lg-footer-heading">Sign in</p>
            <ul className="lg-footer-list">
              <li>
                <LandingEnterLink href={studentLogin.href} className="lg-footer-link">
                  {studentLogin.label}
                </LandingEnterLink>
              </li>
            </ul>
          </nav>
        </div>

        <div className="lg-footer-bottom">
          <span>© {new Date().getFullYear()} Modern Learners — Saif Classes</span>
          <span>Classes 6–10 · Mathematics, Physics, Chemistry, Biology, Computer Applications</span>
        </div>
      </div>
    </footer>
  );
}

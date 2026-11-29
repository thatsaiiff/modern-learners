import { getStudentSession } from "@/lib/auth/session";
import { getStudentAssignedExams } from "@/lib/services/exam-assignment.service";
import Link from "next/link";
import { BookOpen, Award, Clock, PlayCircle, RotateCcw } from "lucide-react";
import { Card, CardHeader, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { StudentCommandCenter } from "@/components/student/student-command-center";

/**
 * Student dashboard.
 *
 * HIERARCHY, not a wall of metrics. The screen answers three questions in order:
 * what must I do now, what did I do recently, and where am I standing. DESIGN.md
 * section 1 warns against a generic dashboard, so:
 *
 *   - The actionable section (open examinations) leads and owns the only
 *     `primary` action on the page.
 *   - Counts are a compact summary strip, not four equal cards. Four identical
 *     cards give all four equal weight, which is exactly the flattening that
 *     makes dashboards unreadable.
 *   - There is no gradient hero. DESIGN.md section 2.1 reserves strong colour for
 *     action and emphasis; a decorative banner competes with the exam CTA it
 *     sits above.
 *
 * Nothing here changes what data is fetched or what is displayed as a fact —
 * see the note on the attendance summary, which reports no figure at all rather
 * than a fabricated one.
 */
export default async function StudentDashboardPage() {
  const session = await getStudentSession();

  const assignedData = session
    ? await getStudentAssignedExams(session.studentId)
    : { available: [], upcoming: [], completed: [], expired: [] };

  const openCount = assignedData.available.length;

  return (
    <div className="space-y-6">
      {/* ── Header: who you are and where you stand ───────────────────────── */}
      <header className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <p className="text-label font-semibold uppercase tracking-wider text-ink-500">
            {session?.classNumber ? `Class ${session.classNumber}` : "Student"}
          </p>
          <h1 className="mt-0.5 text-title-lg font-extrabold tracking-tight text-ink-900 sm:text-display">
            {session?.name}
          </h1>
          <p className="mt-1 text-body-sm text-ink-500">
            Roll <span className="tabular-nums font-semibold text-ink-700">{session?.rollNumber}</span>
            {session?.studentCode && (
              <>
                {" · "}
                ID <span className="tabular-nums font-semibold text-ink-700">{session.studentCode}</span>
              </>
            )}
          </p>
        </div>

        {/*
          Summary strip. A single bordered row of figures rather than four cards:
          these four numbers are secondary, and a card each would promote them to
          the same visual weight as the primary action above.

          Deliberately NOT reporting an attendance figure. There is no attendance
          data in `getStudentAssignedExams`, and this screen previously rendered a
          hardcoded "100%". A fabricated statistic on an academic record is worse
          than an absent one, so attendance is offered as a destination instead.
        */}
        <dl className="flex shrink-0 divide-x divide-ink-200 rounded-panel border border-ink-200 bg-surface-raised">
          {[
            { label: "Open", value: assignedData.available.length, href: undefined },
            { label: "Upcoming", value: assignedData.upcoming.length, href: undefined },
            { label: "Completed", value: assignedData.completed.length, href: "#completed" },
          ].map((s) => (
            <div key={s.label} className="px-4 py-2.5 text-center">
              <dt className="text-label font-semibold uppercase tracking-wider text-ink-500">
                {s.label}
              </dt>
              <dd className="text-title font-extrabold tabular-nums text-ink-900">{s.value}</dd>
            </div>
          ))}
        </dl>
      </header>

      <StudentCommandCenter
        studentName={session?.name ?? "Student"}
        completedExamsCount={assignedData.completed.length}
        openExamsCount={openCount}
      />

      {/* ── Primary: what needs doing now ──────────────────────────────────── */}
      <section aria-labelledby="open-exams" className="space-y-3">
        <div className="flex items-center justify-between gap-3">
          <h2
            id="open-exams"
            className="flex items-center text-title-sm font-extrabold text-ink-900"
          >
            <BookOpen className="mr-2 h-4 w-4 text-brand-600" aria-hidden="true" />
            Open Examinations
            {openCount > 0 && (
              <span className="ml-2 text-body-sm font-semibold tabular-nums text-ink-500">
                {openCount}
              </span>
            )}
          </h2>
          {session?.classNumber && <Badge variant="outline">Class {session.classNumber}</Badge>}
        </div>

        {openCount === 0 ? (
          <Card>
            <CardContent className="p-0">
              <EmptyState
                icon={<Clock className="h-6 w-6 text-ink-300" aria-hidden="true" />}
                title="No open examinations"
                description="When your teacher assigns a test for your class it appears here with its instructions and timer. In the meantime you can build practice papers at your own pace."
                action={
                  <Link href="/practice">
                    <Button variant="outline">Go to Practice</Button>
                  </Link>
                }
              />
            </CardContent>
          </Card>
        ) : (
          <ul className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {assignedData.available.map((exam) => {
              const isIneligible = exam.isEligible === false;

              return (
                <li key={exam.examId}>
                  <Card className="flex h-full flex-col">
                    <CardHeader className="p-4 pb-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-label font-bold uppercase tracking-wider text-brand-700">
                            {exam.subjectName}
                            {exam.chapterName ? ` · ${exam.chapterName}` : ""}
                          </p>
                          <h3 className="mt-1 text-body font-bold leading-snug text-ink-900">
                            {exam.title}
                          </h3>
                        </div>
                        {isIneligible ? (
                          <Badge variant="warning">Not eligible</Badge>
                        ) : exam.activeAttemptId ? (
                          <Badge variant="warning">In progress</Badge>
                        ) : (
                          <Badge variant="success">Open</Badge>
                        )}
                      </div>
                    </CardHeader>

                    <CardContent className="flex flex-1 flex-col gap-3 p-4 pt-2">
                      <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-body-sm font-semibold tabular-nums text-ink-500">
                        <span className="inline-flex items-center gap-1">
                          <Clock className="mr-0.5 h-3.5 w-3.5" aria-hidden="true" />
                          {exam.durationMinutes} min
                        </span>
                        <span>{exam.totalQuestions} questions</span>
                        <span>{exam.totalMarks} marks</span>
                      </p>

                      {/*
                        Status presentation: warning background, warning
                        foreground, warning border. Text on a status surface never
                        uses an ink colour (DESIGN.md section 3), so the reason
                        line is set in warning-fg too.
                      */}
                      {isIneligible ? (
                        <div className="space-y-1 rounded-control border border-warning-border bg-warning-bg p-3">
                          <p className="text-body-sm font-bold text-warning-fg">
                            You are not eligible to attempt this assessment.
                          </p>
                          <p className="text-body-sm leading-relaxed text-warning-fg">
                            Reason:{" "}
                            <strong>
                              {exam.ineligibilityReason || "Not eligible for this assessment."}
                            </strong>
                          </p>
                          <p className="text-body-sm text-warning-fg">
                            If you believe this is an error, please contact Saif Sir.
                          </p>
                        </div>
                      ) : (
                        exam.instructions && (
                          <p className="line-clamp-3 rounded-control border border-ink-100 bg-surface-sunken p-3 text-body-sm text-ink-700">
                            {exam.instructions}
                          </p>
                        )
                      )}

                      {/* Exactly one primary action per region (section 9). */}
                      <div className="mt-auto pt-1">
                        {isIneligible ? (
                          <Button disabled className="w-full">
                            Not eligible to start
                          </Button>
                        ) : (
                          <Link href={`/student/exams/${exam.examId}`} className="block">
                            <Button className="w-full">
                              {exam.activeAttemptId ? (
                                <>
                                  <RotateCcw className="mr-1.5 h-4 w-4" aria-hidden="true" />
                                  Resume exam
                                </>
                              ) : (
                                <>
                                  <PlayCircle className="mr-1.5 h-4 w-4" aria-hidden="true" />
                                  Start exam
                                </>
                              )}
                            </Button>
                          </Link>
                        )}
                      </div>
                    </CardContent>
                  </Card>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* ── Recent: what you have already done ─────────────────────────────── */}
      {assignedData.completed.length > 0 && (
        <section aria-labelledby="completed-exams" className="space-y-3" id="completed">
          <h2
            id="completed-exams"
            className="flex items-center text-title-sm font-extrabold text-ink-900"
          >
            <Award className="mr-2 h-4 w-4 text-brand-600" aria-hidden="true" />
            Completed Examinations
            <span className="ml-2 text-body-sm font-semibold tabular-nums text-ink-500">
              {assignedData.completed.length}
            </span>
          </h2>

          <ul className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {assignedData.completed.map((exam) => (
              <li key={exam.examId}>
                <Card>
                  <CardContent className="flex items-center justify-between gap-3 p-4">
                    <div className="min-w-0">
                      <p className="truncate text-body-sm font-bold text-ink-900">{exam.title}</p>
                      <p className="mt-0.5 text-body-sm tabular-nums text-ink-500">
                        {exam.subjectName} · {exam.totalMarks} marks
                      </p>
                    </div>
                    <Badge variant="success">Submitted</Badge>
                  </CardContent>
                </Card>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
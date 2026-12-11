import Link from "next/link";
import { redirect } from "next/navigation";
import { getAdminSession } from "@/lib/auth/session";
import prisma from "@/lib/prisma";
import { reportScope, type Filters } from "@/lib/services/institution-report";

interface Snapshot {
  chapter?: string;
  customId?: string;
  question?: { text?: string };
}

export default async function MasteryPage({
  searchParams,
}: {
  searchParams: Promise<Filters>;
}) {
  if (!(await getAdminSession())) redirect("/auth/admin-login");
  const filters = await searchParams;
  const { days, custom, query, period, eligible } = reportScope(filters);
  const attempts = await prisma.examAttempt.findMany({
    where: { result: { is: { ...eligible, createdAt: period } } },
    select: {
      studentId: true,
      examId: true,
      exam: {
        select: {
          title: true,
          class: { select: { name: true } },
          subject: { select: { name: true } },
        },
      },
      result: { select: { id: true } },
      attemptQuestions: {
        select: {
          id: true,
          questionId: true,
          examQuestionId: true,
          examQuestion: {
            select: {
              marks: true,
              orderNumber: true,
              questionSnapshot: true,
              question: { select: { chapter: { select: { name: true } } } },
            },
          },
        },
      },
      attemptAnswers: { select: { questionId: true, marksAwarded: true } },
      subjectiveSubmissions: {
        select: {
          examQuestionId: true,
          teacherReviews: {
            select: { action: true, officialMarks: true },
            orderBy: { createdAt: "desc" },
            take: 1,
          },
        },
      },
    },
  });
  const groups = new Map<
    string,
    {
      label: string;
      earned: number;
      possible: number;
      students: Set<string>;
      exams: Set<string>;
      questions: Map<
        string,
        {
          title: string;
          exam: string;
          id: string;
          earned: number;
          possible: number;
          count: number;
        }
      >;
    }
  >();
  let untagged = 0;
  for (const a of attempts) {
    const answers = new Map(
      a.attemptAnswers.map((x) => [x.questionId, x.marksAwarded]),
    );
    const reviews = new Map(
      a.subjectiveSubmissions.map((x) => [
        x.examQuestionId,
        x.teacherReviews[0],
      ]),
    );
    for (const q of a.attemptQuestions) {
      const eq = q.examQuestion;
      const snap = (eq.questionSnapshot || {}) as Snapshot;
      const chapter =
        eq.question?.chapter?.name ||
        (typeof snap.chapter === "string" && snap.chapter.trim());
      if (!chapter) {
        untagged++;
        continue;
      }
      if (eq.marks <= 0) continue;
      const key = JSON.stringify([
        a.exam.class.name,
        a.exam.subject.name,
        chapter,
      ]);
      const group = groups.get(key) ?? {
        label: [a.exam.class.name, a.exam.subject.name, chapter].join(" · "),
        earned: 0,
        possible: 0,
        students: new Set<string>(),
        exams: new Set<string>(),
        questions: new Map(),
      };
      const review = reviews.get(q.examQuestionId);
      const earned = review
        ? review.action === "REJECTED"
          ? 0
          : review.officialMarks
        : (answers.get(q.questionId || snap.customId || q.id) ??
          answers.get(q.id) ??
          0);
      group.earned += earned;
      group.possible += eq.marks;
      group.students.add(a.studentId);
      group.exams.add(a.examId);
      const item = group.questions.get(q.examQuestionId) ?? {
        title: "Question " + eq.orderNumber,
        exam: a.exam.title,
        id: a.examId,
        earned: 0,
        possible: 0,
        count: 0,
      };
      item.earned += earned;
      item.possible += eq.marks;
      item.count++;
      group.questions.set(q.examQuestionId, item);
      groups.set(key, group);
    }
  }
  return (
    <div className="institution">
      <header className="inst-hero">
        <div>
          <span className="inst-kicker">Academic intelligence</span>
          <h1>Chapter mastery</h1>
          <p>
            Marks earned on tagged questions ·{" "}
            {custom
              ? query.get("from") + " to " + query.get("to")
              : "last " + days + " days"}
          </p>
        </div>
        <Link className="inst-action" href={"/admin?" + query}>
          Back to overview
        </Link>
      </header>
      <section className="inst-panel">
        <h2>Mastery by curriculum</h2>
        <p>
          Open a chapter to see question-level achievement. {untagged} assessed
          question instances have no chapter tag.
        </p>
        {[...groups]
          .sort(([, a], [, b]) => a.earned / a.possible - b.earned / b.possible)
          .map(([key, g]) => {
            const rate = (100 * g.earned) / g.possible;
            const band =
              rate < 40
                ? "Critical"
                : rate < 60
                  ? "Needs improvement"
                  : rate < 75
                    ? "Developing"
                    : rate < 90
                      ? "Proficient"
                      : "Advanced";
            return (
              <details key={key} className="inst-mastery">
                <summary>
                  <strong>{g.label}</strong>
                  <span>
                    {rate.toFixed(1)}% · {band}
                  </span>
                </summary>
                <p>
                  {g.students.size} students · {g.questions.size} questions ·{" "}
                  {g.exams.size} exams · {g.earned} / {g.possible} marks
                </p>
                {[...g.questions].map(([id, item]) => (
                  <Link
                    key={id}
                    className="inst-record"
                    href={"/admin/exams/" + item.id}
                  >
                    <span>
                      {item.exam} · {item.title}
                    </span>
                    <b>{((100 * item.earned) / item.possible).toFixed(1)}%</b>
                    <small>{item.count} graded</small>
                  </Link>
                ))}
              </details>
            );
          })}
        {!groups.size && (
          <p className="inst-empty">
            No tagged question marks in this selection. Link questions to
            curriculum chapters when preparing papers.
          </p>
        )}
      </section>
    </div>
  );
}

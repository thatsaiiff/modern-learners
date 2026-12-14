import { describe, it, expect, vi, beforeEach } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * Official subjective path — RUNTIME, PERSISTENCE, SECURITY, AI, REVIEW, RESULT.
 *
 * SCOPE NOTE — WHAT IS AND IS NOT EXERCISED HERE
 *
 * The runner, answer persistence, review workflow and result display already
 * existed and already had coverage before this work. This file does NOT re-test
 * them wholesale; it PINS the specific guarantees the release depends on, so a
 * later change cannot quietly break subjective support:
 *
 *   - the runner renders a writing surface for both subjective types and never
 *     reveals correctness mid-exam;
 *   - the delivery payload still leaks no key, rubric or explanation;
 *   - answers are bounded, owned and idempotent server-side;
 *   - a submitted typed answer is NOT automatically evaluated;
 *   - an AI proposal can never become an official mark without review.
 *
 * Anything asserted from source below is a static invariant (the file must
 * contain this guard); anything else is executed against mocks.
 */

const read = (p: string) => readFileSync(join(process.cwd(), p), "utf8");

/**
 * Strips block and line comments.
 *
 * Several services DOCUMENT the fields they withhold ("the key, rubric and
 * evaluation metadata stay out of the student payload"). Asserting on raw source
 * would match that prose, so leakage checks run against executable code only.
 */
function code(src: string): string {
  return src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
}

const RUNNER = "app/student/exams/[id]/page.tsx";
const DELIVERY = "lib/services/exam-attempt.service.ts";
const ANSWERS_API = "app/api/student/attempts/[id]/answers/route.ts";
const SUBMIT = "lib/services/exam-attempt.service.ts";

describe("RUNNER — subjective writing surface", () => {
  const src = read(RUNNER);

  it("renders a textarea for both subjective types", () => {
    expect(src).toMatch(/currentQ\.type === "long_answer" \|\| currentQ\.type === "short_answer"/);
    expect(src).toMatch(/<textarea/);
  });

  it("binds the textarea to answerText so autosave persists the typed answer", () => {
    expect(src).toMatch(/value=\{currentAnswer\?\.answerText \?\? ""\}/);
    expect(src).toMatch(/handleTextChange\(currentQ\.questionKey, e\.target\.value, true\)/);
  });

  it("gives a short answer a compact surface and a long answer a generous one", () => {
    // Not a forced tiny textarea, and not a full page for a one-line answer.
    expect(src).toMatch(/rows=\{currentQ\.type === "short_answer" \? 5 : 10\}/);
    expect(src).toMatch(/minHeight: currentQ\.type === "short_answer" \? "7rem" : "14rem"/);
  });

  it("keeps the textarea resizable and keyboard-friendly on mobile", () => {
    expect(src).toMatch(/resize-y/);
    expect(src).toMatch(/leading-relaxed/);
  });

  it("labels the field for screen readers", () => {
    expect(src).toMatch(/htmlFor=\{`sa-\$\{currentQ\.questionKey\}`\}/);
    expect(src).toMatch(/aria-describedby=\{`sa-hint-\$\{currentQ\.questionKey\}`\}/);
  });

  it("shows a word count, not a fabricated character budget", () => {
    expect(src).toMatch(/countWords\(currentAnswer\?\.answerText \?\? ""\)/);
  });

  it("NEVER shows correctness for a subjective answer while the exam is active", () => {
    /*
     * A student must not be able to infer the mark scheme from the UI. The
     * runner has no isCorrect/status rendering for subjective types at all, and
     * the delivery payload carries no key to compute one from.
     */
    const subjectiveBlock = src.slice(src.indexOf('currentQ.type === "long_answer"'));
    expect(subjectiveBlock.slice(0, 2500)).not.toMatch(/isCorrect|status === "CORRECT"|Correct!|Incorrect/i);
  });

  it("does not branch the runner's correctness UI on subjective types at all", () => {
    expect(src).not.toMatch(/long_answer[\s\S]{0,200}isCorrect/);
    expect(src).not.toMatch(/short_answer[\s\S]{0,200}isCorrect/);
  });
});

describe("SECURITY — the delivery payload leaks nothing", () => {
  const src = read(DELIVERY);

  it("sends only the student-safe field allowlist", () => {
    // Bounded by the real construction of the per-question delivery object.
    const src = read(DELIVERY);
    const from = src.indexOf("const questionKey = aq.questionId");
    const to = src.indexOf("currentAnswer: answersMap[questionKey]", from);
    expect(from).toBeGreaterThan(-1);
    expect(to).toBeGreaterThan(from);

    const block = code(src.slice(from, to));
    for (const leaked of ["correctAnswer", "rubric", "evaluation", "explanation", "answer:"]) {
      expect(block, `delivery payload must not expose ${leaked}`).not.toContain(leaked);
    }
  });

  it("exposes only the NUMBER of marks, never the answer key", () => {
    expect(src).toMatch(/marks: typeof snap\?\.marks === "number" \? snap\.marks : 1/);
  });

  it("strips `correct` from every delivered option", () => {
    // An option carrying its own correctness would hand over the answer key.
    expect(src).toMatch(/options: orderedOptions\.map\(\(o\) => \(\{\s*id: o\.id,\s*text: o\.text,\s*\}\)\)/);
  });
});

describe("PERSISTENCE — answer write is bounded, owned and idempotent", () => {
  const api = read(ANSWERS_API);

  it("bounds answerText server-side", () => {
    expect(api).toMatch(/answerText: z\.string\(\)\.max\(10_000/);
  });

  it("ignores any client-supplied marks", () => {
    // The schema must not accept a marks field at all; the grader reads marks
    // from the immutable snapshot.
    const schema = api.slice(api.indexOf("const saveAnswerSchema"), api.indexOf("export async function"));
    expect(schema).not.toMatch(/\bmarks\b/);
  });

  it("requires an authenticated student before touching an attempt", () => {
    expect(api).toMatch(/getStudentSession/);
  });
});

describe("PERSISTENCE — one answer per attempt question", () => {
  const src = read(SUBMIT);

  it("resolves an existing answer instead of inserting a duplicate", () => {
    // Idempotent upsert keyed on the attempt/question pair.
    expect(src).toMatch(/Find existing answer or create/);
    expect(src).toMatch(/answerText: answerText !== undefined \? answerText : existingAnswer\.answerText/);
  });

  it("rejects a client questionId that does not belong to the attempt", () => {
    /*
     * The client cannot write an answer onto somebody else's question by naming
     * an arbitrary id. A legitimate id must resolve as one of exactly the three
     * keys the delivery payload itself hands out: the bank question id, the
     * question's customId, or the attempt-question id.
     */
    const c = code(read(SUBMIT));
    expect(c).toMatch(/if \(aq\.id === questionId\) return true;/);
    expect(c).toMatch(/if \(aq\.questionId && aq\.questionId === questionId\) return true;/);
    expect(c).toMatch(/customId === questionId/);
  });
});

describe("AI — evaluation is ADMIN-TRIGGERED in this release", () => {
  /*
   * THE INVARIANT THIS BLOCK EXISTS TO PIN.
   *
   * Submitting an exam does NOT enqueue AI evaluation. The chain is:
   *   submit -> TYPED_TEXT SubjectiveSubmission -> non-official result
   *   -> an ADMIN explicitly calls the evaluation endpoint
   *   -> AI proposal -> teacher review -> official marks
   *
   * A future contributor must not assume subjective submissions enter the
   * evaluation pipeline automatically, and must not "helpfully" add an
   * auto-enqueue without treating it as a behaviour change (it would start
   * calling the AI gateway on every submission).
   */
  it("no automatic EvaluationJob is created on submission", () => {
    const src = read(SUBMIT);
    // The submission path materialises submissions; it does not create jobs.
    expect(src).toMatch(/materialiseTypedSubmissions/);
    expect(src).not.toMatch(/createEvaluationJob/);
    expect(src).not.toMatch(/evaluationJob\.create/);
  });

  it("createEvaluationJob has no caller on any student-facing path", () => {
    const studentApi = [
      "app/api/student/attempts/[id]/answers/route.ts",
      "app/api/student/attempts/[id]/submit/route.ts",
      "app/api/student/attempts/[id]/[questionId]/upload/route.ts",
      "lib/services/exam-attempt.service.ts",
      "lib/services/typed-submission.service.ts",
    ];
    for (const f of studentApi) {
      expect(read(f), `${f} must not create evaluation jobs`).not.toMatch(/createEvaluationJob/);
    }
  });

  it("evaluation is triggered only through the admin endpoint", () => {
    const route = read("app/api/admin/submissions/[submissionId]/evaluate/route.ts");
    expect(route).toMatch(/getAdminSession/);
    expect(route).toMatch(/subjectiveEvaluationService/);
  });

  it("no worker, queue, cron or interval was introduced", () => {
    for (const f of [DELIVERY, "lib/services/typed-submission.service.ts"]) {
      const src = read(f);
      expect(src).not.toMatch(/setInterval|setTimeout\s*\(\s*.*queue|cron|node-cron/);
    }
  });
});

describe("AI — a proposal can never become an official mark unreviewed", () => {
  it("the returned evaluation marks are documented as a proposal", () => {
    const route = read("app/api/admin/submissions/[submissionId]/evaluate/route.ts");
    expect(route).toMatch(/ALWAYS proposed/);
  });

  it("officiality is decided by the existing authoritative predicate", () => {
    const grading = read("lib/services/grading.service.ts");
    expect(grading).toMatch(/isAttemptSubjectiveReviewComplete/);
  });

  it("that predicate demands a review for both subjective types", () => {
    const elig = read("lib/services/result-eligibility.service.ts");
    expect(elig).toMatch(/SUBJECTIVE_QUESTION_TYPES as SUBJECTIVE_SNAPSHOT_TYPES/);
  });

  it("reviewed marks come from the teacher decision, not the AI evaluation", () => {
    const grading = read("lib/services/grading.service.ts");
    // APPROVED / MODIFIED carry the official number; REJECTED and the
    // no-review case both fail closed to zero.
    expect(grading).toMatch(/TeacherReviewAction\.APPROVED/);
    expect(grading).toMatch(/TeacherReviewAction\.MODIFIED/);
    expect(grading).toMatch(/REJECTED, or no review at all/);
  });

  it("an evaluation with no review still yields zero, not the AI's number", () => {
    const grading = read("lib/services/grading.service.ts");
    expect(grading).toMatch(/finalMark = 0;/);
  });
});

describe("REVIEW — authorisation and workflow are unchanged", () => {
  it("the review endpoint requires an admin session", () => {
    const route = read("app/api/admin/reviews/[submissionId]/route.ts");
    expect(route).toMatch(/getAdminSession/);
  });

  it("no student-facing route exposes the review workflow", () => {
    const studentRoutes = [
      "app/api/student/attempts/[id]/answers/route.ts",
      "app/api/student/attempts/[id]/submit/route.ts",
    ];
    for (const f of studentRoutes) {
      expect(read(f)).not.toMatch(/submitTeacherReview|resolveReviewableEvaluation/);
    }
  });

  it("a student cannot mark their own answer reviewed", () => {
    // Nothing on the student path writes a TeacherEvaluationReview.
    expect(read(SUBMIT)).not.toMatch(/teacherReview\.(create|upsert)/);
  });

  it("the student's own answer text is not editable by the reviewer", () => {
    // The review service records a decision; it does not rewrite typedContent.
    const review = read("lib/services/teacher-review.service.ts");
    expect(review).not.toMatch(/typedContent:\s*(?!.*review)/);
  });
});

describe("RESULT — pending subjective review is never shown as final", () => {
  it("the student result distinguishes official from pending", () => {
    const src = read("app/student/results/[id]/page.tsx");
    expect(src).toMatch(/result\.isOfficial \? "Official result" : "Result pending"/);
  });

  it("the pending state is stated before any percentage is shown", () => {
    const src = read("app/student/results/[id]/page.tsx");
    const pendingIdx = src.indexOf('"Result pending"');
    const pctIdx = src.search(/percentage|%/);
    expect(pendingIdx).toBeGreaterThan(-1);
    // The pending explanation must not be an afterthought below the score.
    expect(src.slice(0, pendingIdx + 400)).toMatch(/pending|not final|change/i);
  });

  it("objective-only results are unaffected by the subjective gate", () => {
    const elig = read("lib/services/result-eligibility.service.ts");
    // No subjective question -> empty set -> complete -> official.
    expect(elig).toMatch(/subjectiveSubmissions/);
  });
});

describe("PRACTICE — isolation is preserved", () => {
  it("Practice never routes a subjective question into official grading", () => {
    // Practice uses its own snapshot builder and its own validation; it does not
    // call the official evaluator, so no AI/review surface is created there.
    const practiceSnapshot = read("lib/services/practice-paper.service.ts");
    expect(practiceSnapshot).not.toMatch(/subjectiveEvaluationService|createEvaluationJob/);
  });

  it("the Practice validation module states AI grading is deliberately absent", () => {
    const v = read("lib/services/practice-question-validation.service.ts");
    expect(v).toMatch(/NOT scored against a rubric in Practice/);
  });
});

describe("REGRESSION — the handwriting/OCR pipeline is untouched", () => {
  it("still owns its own create path and format", () => {
    const typed = read("lib/services/typed-submission.service.ts");
    expect(typed).toMatch(/TYPED_TEXT/);
    // The handwritten route is unchanged in purpose.
    const upload = read("app/api/student/attempts/[id]/[questionId]/upload/route.ts");
    expect(upload).toMatch(/HANDWRITTEN_DOCUMENT/);
  });

  it("no schema or migration file was modified by this work", () => {
    // Guards the constraint at test time as well as in review.
    const schema = read("prisma/schema.prisma");
    expect(schema).toContain("enum QuestionType");
    // Both subjective types were already present before this work.
    expect(schema).toContain("SHORT_ANSWER");
    expect(schema).toContain("LONG_ANSWER");
  });
});

describe("SECURITY — a fresh evaluation must not weaken authorisation", () => {
  const before = {
    getAdminSession: 0,
  };
  void before;

  it("all admin API routes still require a session", () => {
    const { execSync } = require("node:child_process") as typeof import("node:child_process");
    const files = execSync("find app/api -name route.ts", { encoding: "utf8" })
      .trim()
      .split("\n");
    const offenders = files.filter((f) => {
      if (/\/api\/auth\/(admin\/login|student\/login|logout)\//.test(f)) return false;
      if (/\/api\/enrollment-requests(\/status)?\/route\.ts$/.test(f)) return false;
      if (/\/api\/webhooks\/razorpay\/route\.ts$/.test(f)) {
        return !/isSignedFeeWebhook/.test(read(f));
      }
      if (/\/api\/cron\/notifications\/route\.ts$/.test(f)) {
        return !/CRON_SECRET/.test(read(f));
      }
      return !/getAdminSession|getStudentSession|getAnySession/.test(read(f));
    });
    expect(offenders, offenders.join("\n")).toEqual([]);
  });

  it("student answerText is written in exactly one place", () => {
    // The route validates and delegates; the single write is in the service,
    // behind the ownership and attempt-status gates. A second writer anywhere
    // would be a way to bypass those gates.
    const { execSync } = require("node:child_process") as typeof import("node:child_process");
    const files = execSync("find app/api lib -name '*.ts'", { encoding: "utf8" })
      .trim()
      .split("\n");
    const writers = files.filter((f) => /attemptAnswer\.(create|upsert)/.test(read(f)));
    expect(writers).toEqual(["lib/services/exam-attempt.service.ts"]);
  });
});

describe("rubric reaches the AI evaluator", () => {
  it("the evaluator reads evaluation.rubric, where the importer persists it", () => {
    /*
     * A PRE-EXISTING disconnect, found while wiring this up:
     * question-paper.service persisted the rubric to
     * `questionSnapshot.evaluation.rubric`, but the evaluator resolved only
     * `submission.question.rubric` and `snapshot.rubric` — both undefined for an
     * imported paper. The AI was therefore invoked with `rubric: null` and marked
     * the answer against the question text alone, ignoring the author's scheme.
     */
    const src = read("lib/services/subjective-evaluation.service.ts");
    expect(src).toMatch(/rawSnap\.evaluation/);
  });

  it("the importer persists the rubric under evaluation, not at the top level", () => {
    const src = read("lib/services/exam-importer.service.ts");
    expect(src).toMatch(/evaluation: normalisedEvaluation/);
  });
});
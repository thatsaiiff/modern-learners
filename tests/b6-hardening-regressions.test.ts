import { describe, it, expect, vi, beforeEach } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * B6 — regression tests for the concrete defects found in the final audit.
 *
 * Each block names the defect, states the concrete risk, and pins the fix. Where a
 * fix is a source-level invariant (a guard that must exist), the assertion is on
 * source; where it is behaviour, it is exercised directly.
 */

const read = (p: string) => readFileSync(join(process.cwd(), p), "utf8");

describe("D1 — unauthenticated academic routes", () => {
  it("GET /api/academic/classes requires an admin session", async () => {
    vi.resetModules();
    const findMany = vi.fn().mockResolvedValue([]);
    vi.doMock("@/lib/prisma", () => ({ default: { class: { findMany } } }));
    vi.doMock("@/lib/auth/session", () => ({
      getAdminSession: vi.fn().mockResolvedValue(null),
      getStudentSession: vi.fn().mockResolvedValue(null),
      getAnySession: vi.fn().mockResolvedValue(null),
    }));

    const { GET } = await import("@/app/api/academic/classes/route");
    const res = await GET();
    expect(res.status).toBe(401);
    // The decisive assertion: the database was never queried.
    expect(findMany).not.toHaveBeenCalled();
  });

  it("GET /api/academic/sessions requires an admin session", async () => {
    vi.resetModules();
    const findMany = vi.fn().mockResolvedValue([]);
    vi.doMock("@/lib/prisma", () => ({ default: { academicSession: { findMany } } }));
    vi.doMock("@/lib/auth/session", () => ({
      getAdminSession: vi.fn().mockResolvedValue(null),
      getStudentSession: vi.fn().mockResolvedValue(null),
      getAnySession: vi.fn().mockResolvedValue(null),
    }));

    const { GET } = await import("@/app/api/academic/sessions/route");
    const res = await GET();
    expect(res.status).toBe(401);
    expect(findMany).not.toHaveBeenCalled();
  });

  it("an ADMIN session is served normally", async () => {
    vi.resetModules();
    const findMany = vi.fn().mockResolvedValue([{ id: "c1", classNumber: 8 }]);
    vi.doMock("@/lib/prisma", () => ({ default: { class: { findMany } } }));
    vi.doMock("@/lib/auth/session", () => ({
      getAdminSession: vi.fn().mockResolvedValue({ role: "ADMIN" }),
    }));

    const { GET } = await import("@/app/api/academic/classes/route");
    const res = await GET();
    expect(res.status).toBe(200);
    expect(findMany).toHaveBeenCalled();
  });

  it("no non-login API route is left unauthenticated", () => {
    // The whole-surface guard: login/logout are public by design; nothing else is.
    const { execSync } = require("node:child_process") as typeof import("node:child_process");
    const files = execSync("find app/api -name route.ts", { encoding: "utf8" })
      .trim()
      .split("\n");
    const offenders = files.filter((f) => {
      const src = read(f);
      if (/\/api\/auth\/(admin\/login|student\/login|logout)\//.test(f)) return false;
      if (/\/api\/enrollment-requests(\/status)?\/route\.ts$/.test(f)) return false;
      if (/\/api\/webhooks\/razorpay\/route\.ts$/.test(f)) {
        return !/isSignedFeeWebhook/.test(src);
      }
      if (/\/api\/cron\/notifications\/route\.ts$/.test(f)) {
        return !/CRON_SECRET/.test(src);
      }
      return !/getAdminSession|getStudentSession|getAnySession/.test(src);
    });
    expect(offenders, offenders.join("\n")).toEqual([]);
  });
});

describe("D2 — result-existence oracle", () => {
  const SRC = read("app/api/results/[id]/route.ts");

  it("collapses 'not found' and 'not yours' into one answer", () => {
    expect(SRC).toMatch(/RESULT_MISSING = "Result not found\."/);
    expect(SRC).toMatch(/RESULT_FORBIDDEN = "Unauthorized access to result\."/);
    expect(SRC).toMatch(/isResultLookupDenial/);
  });

  it("answers BOTH denials with an identical 404 body", () => {
    // The oracle exists precisely because the two responses differed.
    expect(SRC).toMatch(
      /if \(isResultLookupDenial\(err\.message\)\) \{[\s\S]{0,300}?status: 404/
    );
    // The forbidden message must never reach the client.
    expect(SRC).not.toMatch(/error: err\.message \|\| "Failed to fetch result details"[\s\S]{0,200}Unauthorized/);
  });

  it("does not leak the raw service message for a denial", () => {
    const handler = SRC.slice(SRC.indexOf("export async function GET"));
    expect(handler).toMatch(/error: "Result not found\."/);
  });
});

describe("D3 — CRITICAL: reviewed subjective marks discarded without an answer row", () => {
  const SRC = read("lib/services/grading.service.ts");

  it("resolves the teacher review OUTSIDE the attemptAnswer gate", () => {
    /*
     * The defect: `if (ans) { ...review lookup... }` meant a HANDWRITTEN answer —
     * which creates a SubjectiveSubmission but never an AttemptAnswer — never read
     * the approved marks, so `finalMark` stayed 0 while `rawMarks += finalMark`
     * (outside the gate) published an OFFICIAL 0 for a question the teacher had
     * awarded 8/10.
     */
    const subjectiveBlock = SRC.slice(SRC.indexOf("if (isSubjective) {"), SRC.indexOf("if (ans) {", SRC.indexOf("if (isSubjective) {")));
    expect(subjectiveBlock).toMatch(/TeacherReviewAction\.APPROVED/);
    expect(subjectiveBlock).toMatch(/review\.officialMarks/);
    // The review must not be nested inside the answer-row gate.
    expect(subjectiveBlock).not.toMatch(/^\s*if \(ans\)/m);
  });

  it("only the row WRITE remains gated on an answer row existing", () => {
    const idx = SRC.indexOf("if (ans) {", SRC.indexOf("if (isSubjective) {"));
    const gate = SRC.slice(idx, idx + 600);
    expect(gate).toMatch(/db\.attemptAnswer\.update/);
    // No review resolution may reappear inside the gate.
    expect(gate).not.toMatch(/TeacherReviewAction/);
  });

  it("fails CLOSED when there is no review at all", () => {
    expect(SRC).toMatch(/else \{\s*\n\s*\/\/ REJECTED, or no review at all[\s\S]{0,120}?finalMark = 0;/);
  });

  it("does not report a reviewed written answer as Incorrect", () => {
    // isCorrect was the objective verdict, always false for text types, so the UI
    // showed "Incorrect" on an answer awarded full marks and accuracy analytics
    // counted it as a miss.
    expect(SRC).toMatch(/isCorrect: isSubjective \? finalMark > 0 : evaluation\.isCorrect/);
  });

  it("the eligibility gate keys off the REVIEW, not an answer row (unchanged)", () => {
    const ELIG = read("lib/services/result-eligibility.service.ts");
    expect(ELIG).toMatch(/teacherReviews\.length === 0/);
  });
});

describe("D4 — handwritten upload had no attempt-status or deadline gate", () => {
  const SRC = read("app/api/student/attempts/[id]/[questionId]/upload/route.ts");

  it("refuses once the attempt is finalized", () => {
    expect(SRC).toMatch(/attempt\.status !== "IN_PROGRESS"/);
    expect(SRC).toMatch(/already been finalized/);
  });

  it("refuses after the server deadline", () => {
    expect(SRC).toMatch(/serverDeadline\.getTime\(\) \+ 15000/);
  });

  it("the gates come after ownership, before any write", () => {
    const i = SRC.indexOf('attempt.status !== "IN_PROGRESS"');
    const own = SRC.indexOf("attempt.studentId !== student.studentId");
    const write = SRC.indexOf("subjectiveSubmission.upsert");
    expect(own).toBeGreaterThan(-1);
    expect(i).toBeGreaterThan(own);
    expect(i).toBeLessThan(write);
  });
});

describe("D5 — client could dictate the auto-submission flag", () => {
  const ROUTE = read("app/api/student/attempts/[id]/submit/route.ts");
  const SVC = read("lib/services/exam-attempt.service.ts");

  it("the route never reads autoSubmitted from the body", () => {
    expect(ROUTE).not.toMatch(/body\.autoSubmitted/);
    expect(ROUTE).not.toMatch(/!!body\.autoSubmitted/);
  });

  it("submitAttempt takes no auto-submission parameter", () => {
    const sig = SVC.slice(SVC.indexOf("export async function submitAttempt"));
    const head = sig.slice(0, sig.indexOf(") {"));
    expect(head).not.toMatch(/autoSubmitted\s*[,:]/);
  });

  it("the service DERIVES it from the server deadline", () => {
    expect(SVC).toMatch(/const autoSubmitted = new Date\(\) >= attempt\.serverDeadline;/);
  });

  it("it is surfaced so the outcome message stays accurate", () => {
    expect(SVC).toMatch(/autoSubmitted,/);
    expect(ROUTE).toMatch(/result\.autoSubmitted/);
  });
});

describe("D6 — attempt limit counted a stale in-memory list", () => {
  const SVC = read("lib/services/exam-attempt.service.ts");

  it("the attempt limit is counted from the database, not the pre-autosubmit array", () => {
    /*
     * The auto-submit above closed attempt 1, but the count re-filtered the array
     * read BEFORE it, where that attempt still read IN_PROGRESS — so a student who
     * let attempt 1 expire was granted attempt 2 despite allowedAttempts === 1.
     */
    expect(SVC).not.toMatch(/completedAttemptsCount = assignment\.attempts\.filter/);
    expect(SVC).toMatch(/const settledAttempts = await prisma\.examAttempt\.findMany/);
    expect(SVC).toMatch(/const completedAttemptsCount = settledAttempts\.length/);
  });

  it("the settled count is restricted to submitted attempts", () => {
    expect(SVC).toMatch(/status: \{ in: \[AttemptStatus\.SUBMITTED, AttemptStatus\.AUTO_SUBMITTED\] \}/);
  });
});

describe("D7 — an empty selectedOptions array masked a typed answer", () => {
  const SVC = read("lib/services/grading.service.ts");

  it("selectedAnswer skips empty channels instead of trusting truthiness", () => {
    // `[] || ...` stops at an empty array, so "Clear response" permanently hid a
    // later typed answer and the result rendered "Incorrect" instead.
    expect(SVC).not.toMatch(/selectedAnswer: ans\?\.selectedOptions \|\|/);
    expect(SVC).toMatch(/Array\.isArray\(ans\?\.selectedOptions\) && ans\.selectedOptions\.length > 0/);
    expect(SVC).toMatch(/typeof ans\?\.answerText === "string" && ans\.answerText\.length > 0/);
  });
});

describe("D8 — unbounded selectedOptions on the official answer write", () => {
  const SRC = read("app/api/student/attempts/[id]/answers/route.ts");

  it("bounds the array length and each element", () => {
    expect(SRC).toMatch(/selectedOptions: z\s*\n?\s*\.array\(z\.string\(\)\.max\(/);
    expect(SRC).toMatch(/\.max\(64, "Too many selected options"\)/);
  });

  it("still accepts a normal answer", () => {
    expect(SRC).not.toMatch(/selectedOptions: z\.array\(z\.string\(\)\)\.optional\(\)/);
  });
});

describe("D9 — admin login accepted any User role", () => {
  const SRC = read("lib/auth/service.ts");

  it("the lookup is restricted to ADMIN and TEACHER", () => {
    /*
     * `UserRole` also contains STUDENT and PARENT, and the session mapping collapses
     * everything that is not ADMIN to TEACHER — which getAdminSession accepts. A
     * STUDENT/PARENT User row could therefore authenticate as admin. Latent (no
     * code creates such rows) but the allowlist belongs at the query.
     */
    expect(SRC).toMatch(/role: \{ in: \["ADMIN", "TEACHER"\] \}/);
  });

  it("the allowlist covers exactly the roles the mapping can produce", () => {
    expect(SRC).toMatch(/role: user\.role === "ADMIN" \? "ADMIN" : "TEACHER"/);
  });
});

describe("D10 — an ambiguous AI match reported success", () => {
  const SRC = read("app/api/admin/submissions/[submissionId]/match/route.ts");

  it("AMBIGUOUS is not reported as a successful match", () => {
    expect(SRC).toMatch(/mapping\?\.mappingStatus === "AMBIGUOUS"/);
    expect(SRC).toMatch(/success: !ambiguous/);
  });

  it("still returns the mapping, because a reviewer needs to see it", () => {
    expect(SRC).toMatch(/mapping,/);
  });

  it("explains that manual assignment is required", () => {
    expect(SRC).toMatch(/requires manual assignment/i);
  });
});

describe("D11 — CSV export bypassed the shared eligibility clause", () => {
  const SRC = read("lib/services/report.service.ts");

  it("uses the shared clause instead of a hand-rolled isOfficial", () => {
    expect(SRC).not.toMatch(/where: \{\s*\n\s*isOfficial: true,/);
    expect(SRC).toMatch(/\.\.\.getEligibleResultWhereClause\(/);
  });

  it("the canonical clause still requires status ACTIVE", () => {
    const ELIG = read("lib/services/result-eligibility.service.ts");
    expect(ELIG).toMatch(/status: ResultStatus\.ACTIVE/);
  });
});

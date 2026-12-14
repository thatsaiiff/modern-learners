import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { presentResultStatus } from "@/lib/result-status";
import {
  buildQuestionFilterOptions,
  classifyResultQuestion,
  filterResultQuestions,
  getEmptyFilterTitle,
  hasSelectedAnswer,
} from "@/lib/result-question-filter";

/**
 * B3 — Admin result status precedence.
 *
 * The defect this pins: the results LIST led with a green Pass badge while written
 * answers were still unreviewed, and the DETAIL view independently re-derived its
 * badge from a different condition. Two places, two rules, so a provisional
 * auto-mark read as a final grade in one and as pending in the other.
 *
 * The precedence chain is the product requirement, so it is tested as behaviour
 * rather than as markup:
 *
 *   VOIDED > PENDING > CORRECTED > PASS/FAIL
 *
 * VOIDED outranks everything because a voided result is excluded from every
 * downstream calculation. PENDING outranks CORRECTED and PASS/FAIL because the
 * marks will change.
 */

describe("presentResultStatus — precedence", () => {
  it("VOIDED wins over everything, including a pending review", () => {
    const s = presentResultStatus({
      status: "VOIDED",
      isOfficial: false,
      pendingSubjectiveReviewCount: 3,
      passed: true,
      correctionReason: "Duplicate submission",
    });
    expect(s.label).toBe("Voided");
    expect(s.excluded).toBe(true);
    expect(s.variant).toBe("danger");
  });

  it("a voided result reports NO provisional note — it is not pending, it is gone", () => {
    const s = presentResultStatus({ status: "VOIDED", isOfficial: false, pendingSubjectiveReviewCount: 2 });
    expect(s.provisional).toBe(false);
  });

  it("PENDING wins over CORRECTED", () => {
    // A correction applied while written answers are still unreviewed cannot be
    // final, so the pending signal must not be lost behind it.
    const s = presentResultStatus({
      status: "ACTIVE",
      isOfficial: false,
      correctionReason: "Marks re-checked",
    });
    expect(s.label).toBe("Pending review");
    expect(s.provisional).toBe(true);
  });

  it("PENDING wins over a green Pass", () => {
    const s = presentResultStatus({
      status: "ACTIVE",
      isOfficial: false,
      pendingSubjectiveReviewCount: 1,
      passed: true,
    });
    expect(s.label).toBe("Pending review");
    expect(s.variant).toBe("warning");
    // Crucially, NOT a success badge.
    expect(s.variant).not.toBe("success");
  });

  it("PENDING is triggered by isOfficial alone, with no count supplied", () => {
    expect(presentResultStatus({ status: "ACTIVE", isOfficial: false }).label).toBe("Pending review");
  });

  it("PENDING is triggered by a positive count even if isOfficial is true", () => {
    // Defensive: the count is the more specific signal, so it must be honoured
    // rather than trusting the coarser flag.
    const s = presentResultStatus({
      status: "ACTIVE",
      isOfficial: true,
      pendingSubjectiveReviewCount: 2,
    });
    expect(s.label).toBe("Pending review");
  });

  it("CORRECTED wins over PASS/FAIL once the result is official", () => {
    const s = presentResultStatus({
      status: "ACTIVE",
      isOfficial: true,
      passed: true,
      correctionReason: "Re-graded after a marking error",
    });
    expect(s.label).toBe("Corrected");
    expect(s.variant).toBe("info");
    expect(s.note).toContain("Re-graded after a marking error");
  });

  it("an official, uncorrected result is the only place PASS/FAIL appears", () => {
    const pass = presentResultStatus({ status: "ACTIVE", isOfficial: true, passed: true });
    expect(pass.label).toBe("Pass");
    expect(pass.variant).toBe("success");
    expect(pass.provisional).toBe(false);
    expect(pass.note).toBeNull();

    const fail = presentResultStatus({ status: "ACTIVE", isOfficial: true, passed: false });
    expect(fail.label).toBe("Fail");
    expect(fail.variant).toBe("danger");
  });

  it("pluralises the pending count correctly", () => {
    expect(
      presentResultStatus({ status: "ACTIVE", isOfficial: false, pendingSubjectiveReviewCount: 1 })!.note
    ).toContain("1 written answer awaiting review");
    expect(
      presentResultStatus({ status: "ACTIVE", isOfficial: false, pendingSubjectiveReviewCount: 3 })!.note
    ).toContain("3 written answers awaiting review");
  });

  it("never marks an official result provisional", () => {
    for (const passed of [true, false]) {
      const s = presentResultStatus({
        status: "ACTIVE",
        isOfficial: true,
        passed,
        pendingSubjectiveReviewCount: 0,
      });
      expect(s.provisional).toBe(false);
      expect(s.excluded).toBe(false);
    }
  });
});

describe("result status — list and detail share ONE implementation", () => {
  const LIST = readFileSync(join(process.cwd(), "app/admin/results/page.tsx"), "utf8");
  const DETAIL = readFileSync(
    join(process.cwd(), "components/admin/admin-result-detail-view.tsx"),
    "utf8"
  );

  it("both consume presentResultStatus", () => {
    expect(LIST).toMatch(/presentResultStatus/);
    expect(DETAIL).toMatch(/presentResultStatus/);
  });

  it("the list has no hand-rolled pass/fail badge left", () => {
    // The regression itself: `variant={r.passed ? "success" : "danger"}` beside a
    // provisional mark.
    expect(LIST).not.toMatch(/variant=\{r\.passed \? "success" : "danger"\}/);
  });

  it("the list no longer renders a bare 'Pass'/'Fail' literal", () => {
    expect(LIST).not.toMatch(/\{r\.passed \? "Pass" : "Fail"\}/);
  });

  it("the detail view no longer re-derives the badge inline", () => {
    expect(DETAIL).not.toMatch(/isCorrected\s*\?\s*"info"/);
    expect(DETAIL).not.toMatch(/"Pending review"/);
  });

  it("neither view invents marks, percentages, or eligibility", () => {
    // Presentation only. These values are rendered from the server payload.
    for (const src of [LIST, DETAIL]) {
      expect(src).not.toMatch(/Math\.round\([^)]*percentage/);
      expect(src).not.toMatch(/isOfficial\s*=\s*true/);
    }
  });
});

describe("result question filter — wrong / correct / skipped classification", () => {
  it("treats numeric 0 and boolean false as answered, and null/empty as unanswered", () => {
    expect(hasSelectedAnswer(0)).toBe(true);
    expect(hasSelectedAnswer(false)).toBe(true);
    expect(hasSelectedAnswer(["A"])).toBe(true);
    expect(hasSelectedAnswer("answer")).toBe(true);

    expect(hasSelectedAnswer(null)).toBe(false);
    expect(hasSelectedAnswer(undefined)).toBe(false);
    expect(hasSelectedAnswer("")).toBe(false);
    expect(hasSelectedAnswer("   ")).toBe(false);
    expect(hasSelectedAnswer([])).toBe(false);
  });

  it("classifies objective, pending subjective, and teacher-reviewed questions consistently with summary counts", () => {
    const sample = [
      { index: 1, type: "mcq", isCorrect: true, selectedAnswer: ["A"], marksAwarded: 1, maxMarks: 1 },
      { index: 2, type: "mcq", isCorrect: false, selectedAnswer: ["B"], marksAwarded: 0, maxMarks: 1 },
      { index: 3, type: "numerical", isCorrect: false, selectedAnswer: 0, marksAwarded: 0, maxMarks: 2 },
      { index: 4, type: "mcq", isCorrect: false, selectedAnswer: null, marksAwarded: 0, maxMarks: 1 },
      {
        index: 5,
        type: "short_answer",
        isSubjective: true,
        subjectiveStatus: "AI_EVALUATED" as const,
        isCorrect: false,
        selectedAnswer: "draft answer",
        marksAwarded: 0,
        maxMarks: 3,
      },
      {
        index: 6,
        type: "long_answer",
        isSubjective: true,
        subjectiveStatus: "TEACHER_REVIEWED" as const,
        submissionId: "sub-6",
        isCorrect: false,
        selectedAnswer: null,
        marksAwarded: 0,
        maxMarks: 5,
      },
      {
        index: 7,
        type: "short_answer",
        isSubjective: true,
        subjectiveStatus: "TEACHER_REVIEWED" as const,
        submissionId: "sub-7",
        isCorrect: true,
        selectedAnswer: "written",
        marksAwarded: 2,
        maxMarks: 3,
      },
    ];

    expect(sample.map(classifyResultQuestion)).toEqual([
      "correct",
      "wrong",
      "wrong",
      "skipped",
      "pending",
      "wrong",
      "correct",
    ]);

    expect(filterResultQuestions(sample, "all").map((q) => q.index)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(filterResultQuestions(sample, "wrong").map((q) => q.index)).toEqual([2, 3, 6]);
    expect(filterResultQuestions(sample, "correct").map((q) => q.index)).toEqual([1, 7]);
    expect(filterResultQuestions(sample, "skipped").map((q) => q.index)).toEqual([4]);

    expect(buildQuestionFilterOptions(sample)).toEqual([
      { key: "all", label: "All", count: 7 },
      { key: "wrong", label: "Wrong Only", count: 3 },
      { key: "correct", label: "Correct", count: 2 },
      { key: "skipped", label: "Skipped", count: 1 },
    ]);

    expect(getEmptyFilterTitle("wrong")).toBe("No wrong answers in this attempt.");
    expect(getEmptyFilterTitle("correct")).toBe("No correct answers in this attempt.");
    expect(getEmptyFilterTitle("skipped")).toBe("No skipped questions in this attempt.");
  });

  it("wires the question filter bar and empty state in both admin and student result views", () => {
    const adminView = readFileSync(
      join(process.cwd(), "components/admin/admin-result-detail-view.tsx"),
      "utf8"
    );
    const studentView = readFileSync(
      join(process.cwd(), "app/student/results/[id]/page.tsx"),
      "utf8"
    );

    for (const src of [adminView, studentView]) {
      expect(src).toContain("buildQuestionFilterOptions");
      expect(src).toContain("filterResultQuestions");
      expect(src).toContain("getEmptyFilterTitle");
      expect(src).toContain('aria-label="Filter questions"');
      expect(src).toContain("Show all questions");
    }
  });
});

describe("modal portal, correction chips, and AI suggestion confirmation UI", () => {
  it("renders Modal into document.body via createPortal with SSR mount guard", () => {
    const modalSrc = readFileSync(join(process.cwd(), "components/ui/modal.tsx"), "utf8");
    expect(modalSrc).toContain('from "react-dom"');
    expect(modalSrc).toContain("createPortal(");
    expect(modalSrc).toContain("document.body");
    expect(modalSrc).toMatch(/if\s*\(!isOpen\s*\|\|\s*!mounted\)\s*return null/);
  });

  it("provides prefilled justification reason chips and resets state when CorrectResultModal opens", () => {
    const correctModalSrc = readFileSync(
      join(process.cwd(), "components/admin/correct-result-modal.tsx"),
      "utf8"
    );
    expect(correctModalSrc).toContain("Already checked physically in copy; marks verified");
    expect(correctModalSrc).toContain("Handwritten answer verified by teacher");
    expect(correctModalSrc).toContain('aria-label="Quick reason suggestions"');
    expect(correctModalSrc).toMatch(/useEffect\([\s\S]*setRawMarks\(currentMarks\)/);
  });

  it("wires Re-evaluate with AI (Suggest) and the Yes/No aiSuggestionSummary banner in AdminResultDetailView", () => {
    const adminView = readFileSync(
      join(process.cwd(), "components/admin/admin-result-detail-view.tsx"),
      "utf8"
    );
    expect(adminView).toContain("Re-evaluate with AI (Suggest)");
    expect(adminView).toContain("result.aiSuggestionSummary");
    expect(adminView).toContain("Yes, Approve Marks");
    expect(adminView).toContain("No, Keep Fixed");
    expect(adminView).toContain("/api/admin/results/${result.id}/ai-suggestion");
    expect(adminView).toContain("suggestOnly: true");
  });
});
import { describe, it, expect, vi, beforeEach } from "vitest";
import { PaperStatus, PracticeVisibility } from "@prisma/client";

/**
 * Practice paper visibility — the authorization tests.
 *
 * The invariant under test is the one that was previously unenforced:
 * `PracticeVisibility` existed in the schema and was read into four selects but
 * never COMPARED. Adding the ability to share a paper without a real check would
 * have turned that dead flag into a cross-student read vulnerability.
 *
 * The cases that matter most, in order:
 *   1. A PRIVATE paper is invisible to another student.       (was the only rule)
 *   2. A CLASS paper is invisible across classes.              (new surface)
 *   3. A CLASS paper is invisible without an ACTIVE enrollment (stale enrollment)
 *   4. PUBLIC_ACADEMY is unreachable — no code path can write it.
 *   5. Discovery exposes safe metadata and never the answer key.
 *   6. Only the OWNER may change visibility. Sharing is not permission to edit.
 */

const mockDb = vi.hoisted(() => ({
  practicePaper: { findUnique: vi.fn(), findMany: vi.fn(), update: vi.fn() },
  studentEnrollment: { findFirst: vi.fn() },
  practicePaperQuestion: { create: vi.fn() },
  practiceAttempt: { findMany: vi.fn(), findUnique: vi.fn(), create: vi.fn() },
  practiceAttemptQuestion: { findMany: vi.fn(), create: vi.fn(), findFirst: vi.fn() },
  auditLog: { create: vi.fn() },
  questionPaperQuestion: { findMany: vi.fn() },
}));

vi.mock("@/lib/prisma", () => ({ default: mockDb }));

import {
  assertCanViewPracticePaper,
  listClassSharedPracticePapers,
  updatePracticePaperVisibility,
  PracticeVisibilityError,
  STUDENT_SETTABLE_VISIBILITIES,
  practiceVisibilityErrorStatus,
} from "@/lib/services/practice-visibility.service";

const OWNER = "stu-owner";
const CLASSMATE = "stu-classmate";
const OUTSIDER = "stu-outsider";
const CLASS_A = "class-a";
const CLASS_B = "class-b";

/** A paper row as `assertCanViewPracticePaper` selects it. */
function paper(over: Record<string, unknown> = {}) {
  return {
    id: "paper-1",
    ownerStudentId: OWNER,
    visibility: PracticeVisibility.PRIVATE,
    status: PaperStatus.ACTIVE,
    classId: CLASS_A,
    ...over,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  mockDb.practicePaper.findUnique.mockResolvedValue(paper());
  mockDb.studentEnrollment.findFirst.mockResolvedValue({ id: "enr-1" });
});

describe("visibility — the owner", () => {
  it("always sees their own PRIVATE paper", async () => {
    await expect(
      assertCanViewPracticePaper("paper-1", { studentId: OWNER, classId: CLASS_A })
    ).resolves.toMatchObject({ id: "paper-1" });
  });

  it("always sees their own CLASS paper", async () => {
    mockDb.practicePaper.findUnique.mockResolvedValue(
      paper({ visibility: PracticeVisibility.SHARED_CLASS })
    );
    await expect(
      assertCanViewPracticePaper("paper-1", { studentId: OWNER, classId: null })
    ).resolves.toBeTruthy();
  });

  it("does not need an enrollment check for their own paper", async () => {
    await assertCanViewPracticePaper("paper-1", { studentId: OWNER, classId: CLASS_A });
    expect(mockDb.studentEnrollment.findFirst).not.toHaveBeenCalled();
  });
});

describe("visibility — another student's PRIVATE paper", () => {
  it("refuses a classmate", async () => {
    await expect(
      assertCanViewPracticePaper("paper-1", { studentId: CLASSMATE, classId: CLASS_A })
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("refuses even for a student in the same class", async () => {
    await expect(
      assertCanViewPracticePaper("paper-1", { studentId: CLASSMATE, classId: CLASS_A })
    ).rejects.toBeInstanceOf(PracticeVisibilityError);
  });

  it("does not consult the enrollment table", async () => {
    await assertCanViewPracticePaper("paper-1", { studentId: CLASSMATE, classId: CLASS_A }).catch(() => {});
    expect(mockDb.studentEnrollment.findFirst).not.toHaveBeenCalled();
  });
});

describe("visibility — a CLASS paper", () => {
  beforeEach(() => {
    mockDb.practicePaper.findUnique.mockResolvedValue(
      paper({ visibility: PracticeVisibility.SHARED_CLASS })
    );
  });

  it("allows an actively enrolled classmate in the SAME class", async () => {
    await expect(
      assertCanViewPracticePaper("paper-1", { studentId: CLASSMATE, classId: CLASS_A })
    ).resolves.toBeTruthy();
    expect(mockDb.studentEnrollment.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ studentId: CLASSMATE, classId: CLASS_A, status: "ACTIVE" }),
      })
    );
  });

  it("CROSS-CLASS DENIAL: refuses a student from a different class", async () => {
    await expect(
      assertCanViewPracticePaper("paper-1", { studentId: OUTSIDER, classId: CLASS_B })
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    // Refused before the enrollment lookup, because the class does not match.
    expect(mockDb.studentEnrollment.findFirst).not.toHaveBeenCalled();
  });

  it("refuses a student with no class at all", async () => {
    await expect(
      assertCanViewPracticePaper("paper-1", { studentId: OUTSIDER, classId: null })
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("refuses when the paper itself has no class", async () => {
    mockDb.practicePaper.findUnique.mockResolvedValue(
      paper({ visibility: PracticeVisibility.SHARED_CLASS, classId: null })
    );
    await expect(
      assertCanViewPracticePaper("paper-1", { studentId: CLASSMATE, classId: CLASS_A })
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("refuses when the viewer has no ACTIVE enrollment (stale enrollment)", async () => {
    // A student promoted, rolled back or transferred out of the class must not
    // keep access through the enrollment row they left behind.
    mockDb.studentEnrollment.findFirst.mockResolvedValue(null);
    await expect(
      assertCanViewPracticePaper("paper-1", { studentId: CLASSMATE, classId: CLASS_A })
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
});

describe("visibility — fail-closed on unexpected values", () => {
  it("refuses PUBLIC_ACADEMY like any non-CLASS value", async () => {
    // Even if a row somehow held this value, the read path must not honour it.
    mockDb.practicePaper.findUnique.mockResolvedValue(
      paper({ visibility: "PUBLIC_ACADEMY" as PracticeVisibility })
    );
    await expect(
      assertCanViewPracticePaper("paper-1", { studentId: OUTSIDER, classId: CLASS_A })
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("refuses a paper with NO owner, even when CLASS", async () => {
    // An admin-created paper has no student owner. No student may discover it.
    mockDb.practicePaper.findUnique.mockResolvedValue(
      paper({ visibility: PracticeVisibility.SHARED_CLASS, ownerStudentId: null })
    );
    await expect(
      assertCanViewPracticePaper("paper-1", { studentId: CLASSMATE, classId: CLASS_A })
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("reports a missing paper as NOT FOUND, not FORBIDDEN", async () => {
    mockDb.practicePaper.findUnique.mockResolvedValue(null);
    await expect(
      assertCanViewPracticePaper("nope", { studentId: CLASSMATE, classId: CLASS_A })
    ).rejects.toMatchObject({ code: "PAPER_NOT_FOUND" });
  });
});

describe("visibility — only the owner may change it", () => {
  it("lets the owner share with their class", async () => {
    mockDb.practicePaper.findUnique.mockResolvedValue(paper({ visibility: PracticeVisibility.PRIVATE }));
    mockDb.practicePaper.update.mockResolvedValue({
      id: "paper-1",
      visibility: PracticeVisibility.SHARED_CLASS,
    });

    await expect(
      updatePracticePaperVisibility("paper-1", OWNER, PracticeVisibility.SHARED_CLASS)
    ).resolves.toEqual({ id: "paper-1", visibility: PracticeVisibility.SHARED_CLASS });

    expect(mockDb.practicePaper.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: { visibility: PracticeVisibility.SHARED_CLASS } })
    );
  });

  it("refuses a NON-OWNER, even a classmate who can read the paper", async () => {
    // Sharing is not permission to edit. getOwnedPracticePaper remains the choke
    // point for every mutation.
    mockDb.practicePaper.findUnique.mockResolvedValue(
      paper({ visibility: PracticeVisibility.SHARED_CLASS })
    );
    await expect(
      updatePracticePaperVisibility("paper-1", CLASSMATE, PracticeVisibility.PRIVATE)
    ).rejects.toMatchObject({ code: "PAPER_NOT_OWNED" });
    expect(mockDb.practicePaper.update).not.toHaveBeenCalled();
  });

  it("refuses PUBLIC_ACADEMY", async () => {
    await expect(
      updatePracticePaperVisibility("paper-1", OWNER, PracticeVisibility.PUBLIC_ACADEMY)
    ).rejects.toMatchObject({ code: "INVALID_VISIBILITY" });
    expect(mockDb.practicePaper.update).not.toHaveBeenCalled();
  });

  it("does not list PUBLIC_ACADEMY as student-settable", () => {
    expect([...STUDENT_SETTABLE_VISIBILITIES]).toEqual([
      PracticeVisibility.PRIVATE,
      PracticeVisibility.SHARED_CLASS,
    ]);
  });

  it("refuses to share a paper that has no class", async () => {
    mockDb.practicePaper.findUnique.mockResolvedValue(paper({ classId: null }));
    await expect(
      updatePracticePaperVisibility("paper-1", OWNER, PracticeVisibility.SHARED_CLASS)
    ).rejects.toMatchObject({ code: "INVALID_VISIBILITY" });
    expect(mockDb.practicePaper.update).not.toHaveBeenCalled();
  });

  it("refuses to share an ARCHIVED paper", async () => {
    mockDb.practicePaper.findUnique.mockResolvedValue(paper({ status: PaperStatus.ARCHIVED }));
    await expect(
      updatePracticePaperVisibility("paper-1", OWNER, PracticeVisibility.SHARED_CLASS)
    ).rejects.toMatchObject({ code: "ARCHIVED" });
  });

  it("records the transition in the audit log without paper content", async () => {
    mockDb.practicePaper.findUnique.mockResolvedValue(paper({ visibility: PracticeVisibility.PRIVATE }));
    mockDb.practicePaper.update.mockResolvedValue({
      id: "paper-1",
      visibility: PracticeVisibility.SHARED_CLASS,
    });
    await updatePracticePaperVisibility("paper-1", OWNER, PracticeVisibility.SHARED_CLASS);
    const audit = mockDb.auditLog.create.mock.calls[0][0].data;
    expect(audit.action).toBe("PRACTICE_PAPER_VISIBILITY_CHANGED");
    expect(audit.newValue).toEqual({ from: PracticeVisibility.PRIVATE, to: PracticeVisibility.SHARED_CLASS });
  });
});

describe("visibility — class discovery returns safe metadata only", () => {
  beforeEach(() => {
    mockDb.practicePaper.findMany.mockResolvedValue([
      {
        id: "paper-1",
        practiceCode: "PRAC-000001",
        title: "Photosynthesis drill",
        description: "Six questions",
        totalQuestions: 6,
        totalMarks: 10,
        durationMinutes: 20,
        createdAt: new Date("2026-01-01"),
        class: { name: "Class 8" },
        ownerStudent: { name: "Asha R" },
        // The snapshots ARE selected so types can be listed — but the payload must
        // contain only the TYPE strings.
        questions: [
          { questionSnapshot: { type: "mcq", correctAnswer: "B", options: [{ id: "B", text: "secret", correct: true }] } },
          { questionSnapshot: { type: "fill_in_blank", correctAnswer: "Delhi" } },
          { questionSnapshot: { type: "mcq" } },
        ],
      },
    ]);
  });

  it("scopes the query to the viewer's class, non-owner, CLASS, ACTIVE", async () => {
    await listClassSharedPracticePapers({ studentId: CLASSMATE, classId: CLASS_A });
    expect(mockDb.practicePaper.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          visibility: PracticeVisibility.SHARED_CLASS,
          classId: CLASS_A,
          status: PaperStatus.ACTIVE,
          ownerStudentId: { not: CLASSMATE },
        }),
      })
    );
  });

  it("lists types and owner display name", async () => {
    const [row] = await listClassSharedPracticePapers({ studentId: CLASSMATE, classId: CLASS_A });
    expect(row.questionTypes).toEqual(["fill_in_blank", "mcq"]);
    expect(row.ownerDisplayName).toBe("Asha R");
    expect(row.className).toBe("Class 8");
    expect(row.title).toBe("Photosynthesis drill");
  });

  it("NEVER leaks the answer key or question text", async () => {
    const [row] = await listClassSharedPracticePapers({ studentId: CLASSMATE, classId: CLASS_A });
    const serialized = JSON.stringify(row);
    expect(serialized).not.toContain("correctAnswer");
    expect(serialized).not.toContain("Delhi");
    expect(serialized).not.toContain("secret");
    expect(serialized).not.toContain("questionSnapshot");
  });

  it("never exposes the owner's id", async () => {
    const [row] = await listClassSharedPracticePapers({ studentId: CLASSMATE, classId: CLASS_A });
    expect(Object.keys(row)).not.toContain("ownerStudentId");
    expect(JSON.stringify(row)).not.toContain(OWNER);
  });

  it("returns nothing for a student with no class", async () => {
    expect(await listClassSharedPracticePapers({ studentId: CLASSMATE, classId: null })).toEqual([]);
    expect(mockDb.practicePaper.findMany).not.toHaveBeenCalled();
  });
});

describe("visibility — HTTP mapping", () => {
  it("maps each refusal code to the right status", () => {
    expect(practiceVisibilityErrorStatus("PAPER_NOT_FOUND")).toBe(404);
    expect(practiceVisibilityErrorStatus("FORBIDDEN")).toBe(403);
    expect(practiceVisibilityErrorStatus("PAPER_NOT_OWNED")).toBe(403);
    expect(practiceVisibilityErrorStatus("ARCHIVED")).toBe(409);
    expect(practiceVisibilityErrorStatus("INVALID_VISIBILITY")).toBe(400);
  });
});

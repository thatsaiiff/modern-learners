import { PaperStatus, PracticeVisibility } from "@prisma/client";
import prisma from "@/lib/prisma";
import { logAudit } from "@/lib/services/audit.service";

/**
 * Practice paper VISIBILITY — the authorization model for student-created papers.
 *
 * WHY THIS FILE IS SEPARATE AND WHY IT HAD TO EXIST
 *
 * `PracticeVisibility` (PRIVATE | SHARED_CLASS | PUBLIC_ACADEMY) was in the Prisma
 * schema and was read into four `select` blocks, but it was never COMPARED
 * anywhere in the codebase. Access was decided solely by `ownerStudentId`, which
 * is strictly stronger, so the existing behaviour was safe — every paper was
 * effectively PRIVATE and only its owner could read it.
 *
 * That safety was accidental. The moment the ability to share a paper is added
 * without a real check, `SHARED_CLASS` becomes an unenforced flag and any
 * student could read any other student's paper. So sharing is implemented HERE,
 * behind ONE authorization function, rather than as a field write.
 *
 * THE MODEL
 *
 *   PRIVATE   owner + ADMIN only.
 *   CLASS     owner + ADMIN + active classmates in the SAME class.
 *
 *   PUBLIC_ACADEMY is NOT reachable. There is no code path that writes it, and
 *   `updatePracticePaperVisibility` refuses it. The prompt is explicit that there
 *   is no public internet sharing, and a public practice paper would be a public
 *   exam paper — so the enum value stays as dead schema rather than a live
 *   feature.
 *
 * FAIL-CLOSED RULES
 *
 *   - A paper with a NULL owner (an admin-created paper) is visible to its
 *     creator's admin path only; no student may discover it.
 *   - A paper with a NULL classId can never be CLASS-shared, because "same class"
 *     cannot be evaluated without a class. Such a share is rejected at write time.
 *   - The viewer must have an ACTIVE enrollment. A rolled-back, promoted or
 *     transferred student must not retain access through a stale enrollment row.
 *   - Cross-class access is a 403-equivalent refusal, never an empty result that
 *     could be mistaken for "no such paper".
 */

/** Refusal reasons, so callers can map them without string-matching messages. */
export type PracticeVisibilityErrorCode =
  | "PAPER_NOT_FOUND"
  | "FORBIDDEN"
  | "INVALID_VISIBILITY"
  | "PAPER_NOT_OWNED"
  | "ARCHIVED";

export class PracticeVisibilityError extends Error {
  constructor(
    message: string,
    readonly code: PracticeVisibilityErrorCode
  ) {
    super(message);
    this.name = "PracticeVisibilityError";
  }
}

/** Visibility values a student is permitted to set. */
export const STUDENT_SETTABLE_VISIBILITIES = [
  PracticeVisibility.PRIVATE,
  PracticeVisibility.SHARED_CLASS,
] as const;

export type StudentSettableVisibility = (typeof STUDENT_SETTABLE_VISIBILITIES)[number];

interface Viewer {
  studentId: string;
  /** Server-derived from the verified session. Never from a request body. */
  classId: string | null;
}

/**
 * The single authorization decision for reading a student-created Practice paper.
 *
 * Every read path — get, list, start attempt, edit — must go through this. It is
 * deliberately separate from `getOwnedPracticePaper`, which remains the OWNER
 * choke point for MUTATIONS: sharing a paper never grants the right to edit it.
 */
export async function assertCanViewPracticePaper(
  paperId: string,
  viewer: Viewer
): Promise<{ id: string; ownerStudentId: string | null; visibility: PracticeVisibility; status: PaperStatus }> {
  const paper = await prisma.practicePaper.findUnique({
    where: { id: paperId },
    select: {
      id: true,
      ownerStudentId: true,
      visibility: true,
      status: true,
      classId: true,
    },
  });

  if (!paper) {
    throw new PracticeVisibilityError("Practice paper not found.", "PAPER_NOT_FOUND");
  }

  // Owner always wins, for both visibilities.
  if (paper.ownerStudentId === viewer.studentId) {
    return { id: paper.id, ownerStudentId: paper.ownerStudentId, visibility: paper.visibility, status: paper.status };
  }

  /*
   * Ownerless papers are invisible to every student.
   *
   * An admin-created paper has `ownerStudentId = NULL`. `NULL === viewerId` is
   * false, so it falls through to the CLASS check — and a row that had somehow
   * been marked SHARED_CLASS would otherwise become readable and attemptable by
   * any classmate. There is no student to whom such a paper legitimately belongs,
   * so it is refused outright rather than by accident of NULL comparison.
   */
  if (!paper.ownerStudentId) {
    throw new PracticeVisibilityError(
      "You do not have access to this practice paper.",
      "FORBIDDEN"
    );
  }

  // Fail closed on anything that is not an explicit CLASS share.
  // This covers PRIVATE, the unreachable PUBLIC_ACADEMY, and a NULL-visibility row.
  if (paper.visibility !== PracticeVisibility.SHARED_CLASS) {
    throw new PracticeVisibilityError(
      "You do not have access to this practice paper.",
      "FORBIDDEN"
    );
  }

  // A class-shared paper must actually have a class, or "same class" is meaningless.
  if (!paper.classId || !viewer.classId || paper.classId !== viewer.classId) {
    throw new PracticeVisibilityError(
      "You do not have access to this practice paper.",
      "FORBIDDEN"
    );
  }

  // The viewer must still be ACTIVELY enrolled in that class. A stale enrollment
  // from before a promotion or rollback must not grant continuing access.
  const enrollment = await prisma.studentEnrollment.findFirst({
    where: { studentId: viewer.studentId, classId: paper.classId, status: "ACTIVE" },
    select: { id: true },
  });

  if (!enrollment) {
    throw new PracticeVisibilityError(
      "You do not have access to this practice paper.",
      "FORBIDDEN"
    );
  }

  return { id: paper.id, ownerStudentId: paper.ownerStudentId, visibility: paper.visibility, status: paper.status };
}

/**
 * Safe metadata for a classmate-discoverable paper.
 *
 * The field list is an ALLOWLIST, not a filter over a full row. It deliberately
 * omits `ownerStudentId` as an id (the owner's display name is resolved
 * separately by the caller), and it omits anything that could leak the answer
 * key, the owner's attempts or results, AI evaluation internals, or a storage
 * key. Question TYPES are safe to expose — they describe the shape of the paper,
 * not its content.
 */
export interface ClassSharedPracticeSummary {
  id: string;
  practiceCode: string;
  title: string;
  description: string | null;
  totalQuestions: number;
  totalMarks: number;
  durationMinutes: number;
  questionTypes: string[];
  className: string | null;
  ownerDisplayName: string | null;
  createdAt: Date;
}

/**
 * Lists CLASS-shared papers a student is eligible to attempt.
 *
 * Scoped in the QUERY on (visibility, classId, not-owner) rather than fetched and
 * filtered in memory, so a cross-class paper can never be read from the database
 * by this code path at all. The paper must be ACTIVE; an archived paper is not
 * discoverable.
 */
export async function listClassSharedPracticePapers(
  viewer: Viewer
): Promise<ClassSharedPracticeSummary[]> {
  if (!viewer.classId) return [];

  const rows = await prisma.practicePaper.findMany({
    where: {
      visibility: PracticeVisibility.SHARED_CLASS,
      classId: viewer.classId,
      status: PaperStatus.ACTIVE,
      ownerStudentId: { not: viewer.studentId },
      // Never surface a paper whose class we could not verify — classId is
      // non-null here by the where clause, but stating it keeps the intent local.
      NOT: { ownerStudentId: null },
    },
    select: {
      id: true,
      practiceCode: true,
      title: true,
      description: true,
      totalQuestions: true,
      totalMarks: true,
      durationMinutes: true,
      createdAt: true,
      class: { select: { name: true } },
      ownerStudent: { select: { name: true } },
      questions: {
        select: { questionSnapshot: true },
      },
    },
    orderBy: { createdAt: "desc" },
  });

  return rows.map((row) => ({
    id: row.id,
    practiceCode: row.practiceCode,
    title: row.title,
    description: row.description,
    totalQuestions: row.totalQuestions,
    totalMarks: row.totalMarks,
    durationMinutes: row.durationMinutes,
    // Types only. The snapshots themselves are never read into the response.
    questionTypes: [
      ...new Set(
        row.questions
          .map((q) => (q.questionSnapshot as { type?: unknown } | null)?.type)
          .filter((t): t is string => typeof t === "string")
      ),
    ].sort(),
    className: row.class?.name ?? null,
    ownerDisplayName: row.ownerStudent?.name ?? null,
    createdAt: row.createdAt,
  }));
}

/**
 * Changes a student's paper visibility. Owner-only.
 *
 * Ownership is asserted here rather than by delegating, because sharing is a
 * MUTATION of the owner's own resource and must never be reachable by a
 * classmate who can read the paper.
 */
export async function updatePracticePaperVisibility(
  paperId: string,
  ownerStudentId: string,
  next: PracticeVisibility,
  ipAddress?: string | null
): Promise<{ id: string; visibility: PracticeVisibility }> {
  if (!STUDENT_SETTABLE_VISIBILITIES.includes(next as StudentSettableVisibility)) {
    throw new PracticeVisibilityError(
      `"${next}" is not a visibility a student may set. Allowed: ${STUDENT_SETTABLE_VISIBILITIES.join(", ")}.`,
      "INVALID_VISIBILITY"
    );
  }

  const paper = await prisma.practicePaper.findUnique({
    where: { id: paperId },
    select: { id: true, ownerStudentId: true, visibility: true, classId: true, status: true },
  });

  if (!paper) {
    throw new PracticeVisibilityError("Practice paper not found.", "PAPER_NOT_FOUND");
  }

  if (paper.ownerStudentId !== ownerStudentId) {
    throw new PracticeVisibilityError("You do not own this practice paper.", "PAPER_NOT_OWNED");
  }

  if (paper.status !== PaperStatus.ACTIVE) {
    throw new PracticeVisibilityError("An archived paper cannot be shared.", "ARCHIVED");
  }

  // Sharing with a class requires the paper to HAVE a class. Rejected up front
  // rather than silently stored as an undiscoverable CLASS paper.
  if (next === PracticeVisibility.SHARED_CLASS && !paper.classId) {
    throw new PracticeVisibilityError(
      "This paper is not linked to a class, so it cannot be shared with classmates.",
      "INVALID_VISIBILITY"
    );
  }

  const updated = await prisma.practicePaper.update({
    where: { id: paperId },
    data: { visibility: next },
    select: { id: true, visibility: true },
  });

  await logAudit({
    actorId: ownerStudentId,
    actorRole: "STUDENT",
    action: "PRACTICE_PAPER_VISIBILITY_CHANGED",
    entityType: "PracticePaper",
    entityId: paperId,
    // Records the transition only. No paper content, no question text.
    newValue: { from: paper.visibility, to: next },
    ipAddress,
  });

  return updated;
}

/** Maps a visibility failure onto the HTTP status the API should return. */
export function practiceVisibilityErrorStatus(code: PracticeVisibilityErrorCode): number {
  switch (code) {
    case "PAPER_NOT_FOUND":
      return 404;
    case "FORBIDDEN":
    case "PAPER_NOT_OWNED":
      return 403;
    case "ARCHIVED":
      return 409;
    default:
      return 400;
  }
}

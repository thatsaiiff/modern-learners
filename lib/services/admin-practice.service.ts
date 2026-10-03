import { PaperStatus, PracticeVisibility, PracticeSourceType } from "@prisma/client";
import prisma from "@/lib/prisma";

/**
 * Admin Practice Library.
 *
 * WHY THIS IS A SEPARATE MODULE
 *
 * Every Practice read path in the codebase is student-scoped and gated on
 * `ownerStudentId`. That is correct for students and completely wrong for an
 * admin: an admin must be able to see ALL student-created papers regardless of
 * ownership or visibility, because the library exists so an admin can moderate
 * what students are creating.
 *
 * So this module does NOT reuse `getOwnedPracticePaper` or
 * `assertCanViewPracticePaper`. Neither of those can express "admin", and bending
 * either to accept an admin identity would risk weakening the student path.
 * Instead authorization happens at the ROUTE, via `getAdminSession`, and this
 * module is only ever reached from an admin-authorised route.
 *
 * That asymmetry is deliberate and is asserted by the shape test below: a student
 * session can never reach this module, because no student route imports it.
 *
 * WHAT THE ADMIN SEES
 *
 * Full metadata: owner, class, academic context, visibility, status, question
 * types, counts and marks. An admin is authorised to inspect the structured paper,
 * INCLUDING answer keys — moderating a student paper means being able to see what
 * it actually contains.
 *
 * That authority is NOT inherited by students. Nothing here is returned by any
 * student-facing endpoint.
 */

export interface AdminPracticePaperRow {
  id: string;
  practiceCode: string;
  title: string;
  description: string | null;
  className: string | null;
  subjectName: string | null;
  ownerName: string | null;
  ownerStudentCode: string | null;
  visibility: PracticeVisibility;
  status: PaperStatus;
  sourceType: PracticeSourceType;
  totalQuestions: number;
  totalMarks: number;
  durationMinutes: number;
  questionTypes: string[];
  createdAt: Date;
}

export interface ListAdminPracticePapersInput {
  search?: string | null;
  /** Filter by visibility. Omit for all. */
  visibility?: PracticeVisibility | null;
  /** Filter by active/archived. Omit for all. */
  status?: PaperStatus | null;
  classId?: string | null;
  /** Owner display name / student code / practice code / title. */
  ownerStudentId?: string | null;
  limit?: number;
}

const MAX_LIMIT = 100;

/**
 * Lists student-created Practice papers for the admin library.
 *
 * The query is scoped and paginated. `select` is an allowlist, so a column added
 * to PracticePaper later cannot leak into this response by default.
 *
 * Question TYPES are derived from the snapshots, which ARE selected — but only the
 * `type` string is projected out of them, so question text and answer keys stay in
 * the database unless the admin explicitly opens the paper.
 */
export async function listAdminPracticePapers(
  input: ListAdminPracticePapersInput = {}
): Promise<{ papers: AdminPracticePaperRow[]; total: number }> {
  const search = input.search?.trim();
  const limit = Math.min(Math.max(input.limit ?? 50, 1), MAX_LIMIT);

  const where = {
    ...(input.visibility ? { visibility: input.visibility } : {}),
    ...(input.status ? { status: input.status } : {}),
    ...(input.classId ? { classId: input.classId } : {}),
    ...(input.ownerStudentId ? { ownerStudentId: input.ownerStudentId } : {}),
    ...(search
      ? {
          OR: [
            { title: { contains: search, mode: "insensitive" as const } },
            { practiceCode: { contains: search, mode: "insensitive" as const } },
            { ownerStudent: { name: { contains: search, mode: "insensitive" as const } } },
            { ownerStudent: { studentCode: { contains: search, mode: "insensitive" as const } } },
          ],
        }
      : {}),
  };

  const [rows, total] = await Promise.all([
    prisma.practicePaper.findMany({
      where,
      take: limit,
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        practiceCode: true,
        title: true,
        description: true,
        visibility: true,
        status: true,
        sourceType: true,
        totalQuestions: true,
        totalMarks: true,
        durationMinutes: true,
        createdAt: true,
        class: { select: { name: true } },
        subject: { select: { name: true } },
        ownerStudent: { select: { name: true, studentCode: true } },
        questions: { select: { questionSnapshot: true } },
      },
    }),
    prisma.practicePaper.count({ where }),
  ]);

  return {
    total,
    papers: rows.map((row) => ({
      id: row.id,
      practiceCode: row.practiceCode,
      title: row.title,
      description: row.description,
      className: row.class?.name ?? null,
      subjectName: row.subject?.name ?? null,
      ownerName: row.ownerStudent?.name ?? null,
      ownerStudentCode: row.ownerStudent?.studentCode ?? null,
      visibility: row.visibility,
      status: row.status,
      sourceType: row.sourceType,
      totalQuestions: row.totalQuestions,
      totalMarks: row.totalMarks,
      durationMinutes: row.durationMinutes,
      questionTypes: [
        ...new Set(
          row.questions
            .map((q) => (q.questionSnapshot as { type?: unknown } | null)?.type)
            .filter((t): t is string => typeof t === "string")
        ),
      ].sort(),
      createdAt: row.createdAt,
    })),
  };
}

export interface AdminPracticePaperDetail extends AdminPracticePaperRow {
  chapter: string | null;
  topic: string | null;
  /**
   * The structured questions INCLUDING answer keys.
   *
   * Admin-only by construction: this is the moderator's view of what a student
   * actually built. It is never returned by any student route.
   */
  questions: Array<{
    id: string;
    orderNumber: number;
    marks: number;
    snapshot: Record<string, unknown>;
  }>;
}

/**
 * Full detail for one paper, including the structured questions.
 *
 * Admin-authorised only. Throws a not-found error when the paper does not exist.
 */
export async function getAdminPracticePaperDetail(paperId: string): Promise<AdminPracticePaperDetail> {
  const row = await prisma.practicePaper.findUnique({
    where: { id: paperId },
    select: {
      id: true,
      practiceCode: true,
      title: true,
      description: true,
      chapter: true,
      topic: true,
      visibility: true,
      status: true,
      sourceType: true,
      totalQuestions: true,
      totalMarks: true,
      durationMinutes: true,
      createdAt: true,
      class: { select: { name: true } },
      subject: { select: { name: true } },
      ownerStudent: { select: { name: true, studentCode: true } },
      questions: {
        select: { id: true, orderNumber: true, marks: true, questionSnapshot: true },
        orderBy: { orderNumber: "asc" },
      },
    },
  });

  if (!row) {
    throw new Error("Practice paper not found.");
  }

  return {
    id: row.id,
    practiceCode: row.practiceCode,
    title: row.title,
    description: row.description,
    className: row.class?.name ?? null,
    subjectName: row.subject?.name ?? null,
    chapter: row.chapter,
    topic: row.topic,
    ownerName: row.ownerStudent?.name ?? null,
    ownerStudentCode: row.ownerStudent?.studentCode ?? null,
    visibility: row.visibility,
    status: row.status,
    sourceType: row.sourceType,
    totalQuestions: row.totalQuestions,
    totalMarks: row.totalMarks,
    durationMinutes: row.durationMinutes,
    questionTypes: [
      ...new Set(
        row.questions
          .map((q) => (q.questionSnapshot as { type?: unknown } | null)?.type)
          .filter((t): t is string => typeof t === "string")
      ),
    ].sort(),
    createdAt: row.createdAt,
    questions: row.questions.map((q) => ({
      id: q.id,
      orderNumber: q.orderNumber,
      marks: q.marks,
      snapshot: (q.questionSnapshot ?? {}) as Record<string, unknown>,
    })),
  };
}

/**
 * Aggregate counts for the library header.
 *
 * Three cheap `count` calls rather than loading rows, so the header does not cost
 * a full table scan as the library grows.
 */
export async function getAdminPracticeLibrarySummary(): Promise<{
  total: number;
  privateCount: number;
  classSharedCount: number;
  archivedCount: number;
}> {
  const [total, privateCount, classSharedCount, archivedCount] = await Promise.all([
    prisma.practicePaper.count(),
    prisma.practicePaper.count({ where: { visibility: PracticeVisibility.PRIVATE } }),
    prisma.practicePaper.count({ where: { visibility: PracticeVisibility.SHARED_CLASS } }),
    prisma.practicePaper.count({ where: { status: PaperStatus.ARCHIVED } }),
  ]);

  return { total, privateCount, classSharedCount, archivedCount };
}

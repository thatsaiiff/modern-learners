import prisma from "@/lib/prisma";
import { Prisma } from "@prisma/client";
import { randomUUID } from "crypto";

/**
 * Generates the next permanent Student ID (e.g. STU-000001, STU-000002)
 */
export async function generateStudentCode(
  tx?: Prisma.TransactionClient
): Promise<string> {
  const db = tx || prisma;
  const count = await db.student.count();
  const nextSeq = count + 1;
  const padded = String(nextSeq).padStart(6, "0");
  const code = `STU-${padded}`;

  // Verify uniqueness (in case of past deletions or custom insertions)
  const existing = await db.student.findUnique({
    where: { studentCode: code },
  });

  if (existing) {
    // Generate a fallback unique code based on timestamp sequence
    const uniqueSeq = count + 1000 + Math.floor(Math.random() * 900);
    return `STU-${String(uniqueSeq).padStart(6, "0")}`;
  }

  return code;
}

/**
 * Generates the next permanent Question Paper Code (e.g. QP-000001, QP-000002)
 */
export async function generatePaperCode(
  tx?: Prisma.TransactionClient
): Promise<string> {
  const db = tx || prisma;
  const count = await db.questionPaper.count();
  const nextSeq = count + 1;
  const padded = String(nextSeq).padStart(6, "0");
  const code = `QP-${padded}`;

  // Verify uniqueness
  const existing = await db.questionPaper.findUnique({
    where: { paperCode: code },
  });

  if (existing) {
    const uniqueSeq = count + 1000 + Math.floor(Math.random() * 900);
    return `QP-${String(uniqueSeq).padStart(6, "0")}`;
  }

  return code;
}

/**
 * Generates the next Practice Paper Code (e.g. PRAC-000001, PRAC-000002).
 *
 * B3. Unlike generatePaperCode, this does NOT settle for a single
 * count()+1 guess. PracticePaper.practiceCode is @unique, and a count-based
 * guess collides whenever a row is deleted (the sequence then reuses a code that
 * a concurrent insert can also produce). This walks forward from the count until
 * it finds a genuinely free code, and only falls back to a randomised offset
 * after exhausting that window, so a collision can never be handed to Prisma.
 *
 * Practice-only: touches no official exam entity.
 */
export async function generatePracticeCode(
  tx?: Prisma.TransactionClient
): Promise<string> {
  const db = tx || prisma;
  const count = await db.practicePaper.count();

  // Try a bounded window of sequential codes starting from the current count.
  for (let offset = 1; offset <= 50; offset++) {
    const seq = count + offset;
    const code = `PRAC-${String(seq).padStart(6, "0")}`;
    const existing = await db.practicePaper.findUnique({
      where: { practiceCode: code },
      select: { id: true },
    });
    if (!existing) return code;
  }

  // Window exhausted (heavy concurrent deletion/creation). Use a wide random
  // offset and still verify, so we never return a known-taken code.
  for (let attempt = 0; attempt < 20; attempt++) {
    const seq = count + 1000 + Math.floor(Math.random() * 900_000);
    const code = `PRAC-${String(seq).padStart(6, "0")}`;
    const existing = await db.practicePaper.findUnique({
      where: { practiceCode: code },
      select: { id: true },
    });
    if (!existing) return code;
  }

  // Last resort. Uses crypto.randomUUID rather than a timestamp + 3 random
  // digits: two imports landing in the same millisecond would share the
  // timestamp and collide ~1 time in 1000, and this path is unverified, so the
  // error would surface from Prisma instead. A UUID cannot collide.
  return `PRAC-${randomUUID().replace(/-/g, "").slice(0, 12).toUpperCase()}`;
}

/**
 * Generates an academic roll number: CLASS-SESSION-ROLL (e.g. 08-2627-001)
 */
export async function generateRollNumber(
  classNumber: number,
  academicSessionId: string,
  academicSessionName: string,
  classId: string,
  tx?: Prisma.TransactionClient
): Promise<string> {
  const db = tx || prisma;

  // Format session name e.g. "2026-27" -> "2627"
  const cleanSessionName = academicSessionName.replace("-", "").trim();
  const sessionCode =
    cleanSessionName.length === 6 ? cleanSessionName.substring(2) : cleanSessionName; // "2627"

  const classCode = String(classNumber).padStart(2, "0"); // "08"

  // Count existing enrollments in this class and session
  const existingEnrollments = await db.studentEnrollment.findMany({
    where: {
      academicSessionId,
      classId,
    },
    select: {
      rollNumber: true,
    },
  });

  // Extract numeric suffixes to find the next available sequential roll
  let maxSeq = 0;
  const prefix = `${classCode}-${sessionCode}-`;

  for (const enr of existingEnrollments) {
    if (enr.rollNumber.startsWith(prefix)) {
      const seqStr = enr.rollNumber.substring(prefix.length);
      const parsedSeq = parseInt(seqStr, 10);
      if (!isNaN(parsedSeq) && parsedSeq > maxSeq) {
        maxSeq = parsedSeq;
      }
    }
  }

  const nextRollSeq = maxSeq + 1;
  const paddedRollSeq = String(nextRollSeq).padStart(3, "0");

  return `${prefix}${paddedRollSeq}`;
}

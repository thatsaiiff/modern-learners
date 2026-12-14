import prisma from "@/lib/prisma";
import { StudentStatus, Prisma } from "@prisma/client";
import { hashPin, validatePinFormat } from "@/lib/auth/hash";
import { generateStudentCode, generateRollNumber } from "./roll.service";
import { logAudit } from "./audit.service";
import { getEligibleResultWhereClause } from "./result-eligibility.service";
import { resolveEffectiveFeeStartDate } from "./fee.service";

export interface CreateStudentInput {
  name: string;
  classNumber: number;
  pin: string;
  phone?: string | null;
  email?: string | null;
  whatsappOptIn?: boolean;
  dateOfBirth?: string | Date | null;
  academicSessionId?: string;
  monthlyFeeAmount?: number | null;
  feesActive?: boolean;
  feeNotes?: string | null;
  feeStartDate?: string | Date | null;
}

export interface UpdateStudentInput {
  name?: string;
  phone?: string | null;
  email?: string | null;
  whatsappOptIn?: boolean;
  dateOfBirth?: string | Date | null;
  status?: StudentStatus;
  monthlyFeeAmount?: number | null;
  feesActive?: boolean;
  feeNotes?: string | null;
  feeStartDate?: string | Date | null;
}

export interface GetStudentsQuery {
  page?: number;
  limit?: number;
  search?: string;
  classNumber?: number;
  academicSessionId?: string;
  status?: StudentStatus;
}

export async function createStudent(
  input: CreateStudentInput,
  actor?: { userId: string; role: string } | null,
  ipAddress?: string | null
) {
  if (!input.name || input.name.trim().length === 0) {
    throw new Error("Student name is required.");
  }

  if (!validatePinFormat(input.pin)) {
    throw new Error("Invalid PIN. PIN must be exactly 4 numeric digits.");
  }

  const pinHash = await hashPin(input.pin.trim());
  return prisma.$transaction((tx) => createEnrolledStudent(tx, input, pinHash, actor, ipAddress));
}

export async function createEnrolledStudent(
  tx: Prisma.TransactionClient,
  input: Omit<CreateStudentInput, "pin">,
  pinHash: string,
  actor?: { userId: string; role: string } | null,
  ipAddress?: string | null
) {
  const targetClass = await tx.class.findUnique({ where: { classNumber: input.classNumber } });
  if (!targetClass || targetClass.isActive === false) {
    throw new Error(`Class ${input.classNumber} is unavailable.`);
  }
  const session = input.academicSessionId
    ? await tx.academicSession.findUnique({ where: { id: input.academicSessionId } })
    : await tx.academicSession.findFirst({ where: { isActive: true } });
  if (!session) throw new Error("No active academic session found.");
  const studentCode = await generateStudentCode(tx);
  const rollNumber = await generateRollNumber(
    targetClass.classNumber,
    session.id,
    session.name,
    targetClass.id,
    tx
  );

  const student = await tx.student.create({
    data: {
      studentCode,
      name: input.name.trim(),
      pinHash,
      phone: input.phone?.trim() || null,
      email: input.email?.trim().toLowerCase() || null,
      whatsappOptIn: input.whatsappOptIn ?? false,
      dateOfBirth: input.dateOfBirth ? new Date(input.dateOfBirth) : null,
      status: StudentStatus.ACTIVE,
      ...(input.monthlyFeeAmount !== undefined
        ? { monthlyFeeAmount: input.monthlyFeeAmount }
        : {}),
      ...(input.feesActive !== undefined ? { feesActive: input.feesActive } : {}),
      ...(input.feeNotes !== undefined
        ? { feeNotes: input.feeNotes ? input.feeNotes.trim() : null }
        : {}),
      ...(input.feeStartDate !== undefined
        ? {
            feeStartDate: input.feeStartDate
              ? resolveEffectiveFeeStartDate(input.feeStartDate)
              : null,
          }
        : {}),
    },
  });

  const enrollment = await tx.studentEnrollment.create({
    data: {
      studentId: student.id,
      academicSessionId: session.id,
      classId: targetClass.id,
      rollNumber,
      status: "ACTIVE",
    },
    include: {
      class: true,
      academicSession: true,
    },
  });

  await logAudit(
    {
      actorId: actor?.userId,
      actorRole: actor?.role,
      action: "STUDENT_CREATED",
      entityType: "Student",
      entityId: student.id,
      newValue: {
        studentCode,
        name: student.name,
        rollNumber,
        class: targetClass.classNumber,
        session: session.name,
      },
      ipAddress,
    },
    tx
  );

  return {
    student,
    enrollment,
  };
}

export async function getStudents(query: GetStudentsQuery) {
  const page = Math.max(1, query.page || 1);
  const limit = Math.min(100, Math.max(1, query.limit || 20));
  const skip = (page - 1) * limit;

  // Active session
  let sessionId = query.academicSessionId;
  if (!sessionId) {
    const activeSession = await prisma.academicSession.findFirst({
      where: { isActive: true },
    });
    sessionId = activeSession?.id;
  }

  const whereCondition: Prisma.StudentWhereInput = {};

  if (query.status) {
    whereCondition.status = query.status;
  }

  if (query.search && query.search.trim().length > 0) {
    const s = query.search.trim();
    whereCondition.OR = [
      { name: { contains: s, mode: "insensitive" } },
      { studentCode: { contains: s, mode: "insensitive" } },
      {
        enrollments: {
          some: {
            rollNumber: { contains: s, mode: "insensitive" },
          },
        },
      },
    ];
  }

  if (query.classNumber || sessionId) {
    whereCondition.enrollments = {
      some: {
        ...(query.classNumber
          ? { class: { classNumber: query.classNumber } }
          : {}),
        ...(sessionId ? { academicSessionId: sessionId } : {}),
      },
    };
  }

  const [total, students] = await Promise.all([
    prisma.student.count({ where: whereCondition }),
    prisma.student.findMany({
      where: whereCondition,
      include: {
        enrollments: {
          where: sessionId ? { academicSessionId: sessionId } : undefined,
          include: {
            class: true,
            academicSession: true,
          },
          orderBy: { createdAt: "desc" },
        },
      },
      orderBy: { createdAt: "desc" },
      skip,
      take: limit,
    }),
  ]);

  const formattedStudents = students.map((stu) => {
    const activeEnrollment =
      stu.enrollments.find((e) => e.status === "ACTIVE") || stu.enrollments[0];
    return {
      id: stu.id,
      studentCode: stu.studentCode,
      name: stu.name,
      status: stu.status,
      phone: stu.phone,
      email: stu.email,
      whatsappOptIn: stu.whatsappOptIn,
      dateOfBirth: stu.dateOfBirth,
      joinedAt: stu.joinedAt,
      rollNumber: activeEnrollment?.rollNumber || "N/A",
      className: activeEnrollment?.class?.name || "Unassigned",
      classNumber: activeEnrollment?.class?.classNumber || null,
      sessionName: activeEnrollment?.academicSession?.name || "N/A",
      enrollmentId: activeEnrollment?.id || null,
      monthlyFeeAmount: stu.monthlyFeeAmount,
      feeCurrency: stu.feeCurrency,
      feesActive: stu.feesActive,
      feeNotes: stu.feeNotes,
      feeStartDate: stu.feeStartDate,
    };
  });

  return {
    students: formattedStudents,
    pagination: {
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    },
  };
}

export async function getStudentById(id: string) {
  const student = await prisma.student.findUnique({
    where: { id },
    include: {
      enrollments: {
        include: {
          class: true,
          academicSession: true,
        },
        orderBy: { createdAt: "desc" },
      },
      academicMovements: {
        include: {
          fromEnrollment: {
            include: { class: true, academicSession: true },
          },
          toEnrollment: {
            include: { class: true, academicSession: true },
          },
        },
        orderBy: { createdAt: "desc" },
      },
      results: {
        where: getEligibleResultWhereClause(),
        include: {
          exam: {
            include: { subject: true },
          },
        },
        orderBy: { createdAt: "desc" },
        take: 10,
      },
    },
  });

  if (!student) {
    return null;
  }

  const activeEnrollment =
    student.enrollments.find((e) => e.status === "ACTIVE") ||
    student.enrollments[0];

  return {
    ...student,
    activeEnrollment,
  };
}

export async function updateStudent(
  id: string,
  input: UpdateStudentInput,
  actor?: { userId: string; role: string } | null,
  ipAddress?: string | null
) {
  const existing = await prisma.student.findUnique({
    where: { id },
  });

  if (!existing) {
    throw new Error("Student not found.");
  }

  const dataToUpdate: Prisma.StudentUpdateInput = {};

  if (input.name !== undefined) {
    dataToUpdate.name = input.name.trim();
  }
  if (input.phone !== undefined) {
    dataToUpdate.phone = input.phone ? input.phone.trim() : null;
  }
  if (input.email !== undefined) dataToUpdate.email = input.email?.trim().toLowerCase() || null;
  if (input.whatsappOptIn !== undefined) dataToUpdate.whatsappOptIn = input.whatsappOptIn;
  if (input.dateOfBirth !== undefined) {
    dataToUpdate.dateOfBirth = input.dateOfBirth
      ? new Date(input.dateOfBirth)
      : null;
  }
  if (input.status !== undefined) {
    dataToUpdate.status = input.status;
  }
  if (input.monthlyFeeAmount !== undefined) {
    if (input.monthlyFeeAmount !== null && (!Number.isFinite(input.monthlyFeeAmount) || input.monthlyFeeAmount < 0)) {
      throw new Error("Monthly fee amount must be a valid non-negative number.");
    }
    dataToUpdate.monthlyFeeAmount = input.monthlyFeeAmount;
  }
  if (input.feesActive !== undefined) {
    dataToUpdate.feesActive = input.feesActive;
  }
  if (input.feeNotes !== undefined) {
    dataToUpdate.feeNotes = input.feeNotes ? input.feeNotes.trim() : null;
  }
  if (input.feeStartDate !== undefined) {
    dataToUpdate.feeStartDate = input.feeStartDate
      ? resolveEffectiveFeeStartDate(input.feeStartDate)
      : null;
  }

  const updated = await prisma.student.update({
    where: { id },
    data: dataToUpdate,
  });

  await logAudit({
    actorId: actor?.userId,
    actorRole: actor?.role,
    action: "STUDENT_UPDATED",
    entityType: "Student",
    entityId: id,
    oldValue: {
      name: existing.name,
      phone: existing.phone,
      status: existing.status,
    },
    newValue: {
      name: updated.name,
      phone: updated.phone,
      status: updated.status,
    },
    ipAddress,
  });

  return updated;
}

export async function resetStudentPin(
  id: string,
  newPin: string,
  actor?: { userId: string; role: string } | null,
  ipAddress?: string | null
) {
  if (!validatePinFormat(newPin)) {
    throw new Error("Invalid PIN format. PIN must be exactly 4 numeric digits.");
  }

  const student = await prisma.student.findUnique({
    where: { id },
  });

  if (!student) {
    throw new Error("Student not found.");
  }

  const pinHash = await hashPin(newPin.trim());

  await prisma.student.update({
    where: { id },
    data: { pinHash },
  });

  await logAudit({
    actorId: actor?.userId,
    actorRole: actor?.role,
    action: "STUDENT_PIN_RESET",
    entityType: "Student",
    entityId: id,
    newValue: { studentCode: student.studentCode, name: student.name },
    ipAddress,
  });

  return { success: true, message: "PIN reset successfully." };
}

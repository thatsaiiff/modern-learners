import prisma from "@/lib/prisma";
import { comparePassword, comparePin } from "./hash";
import { AdminSessionPayload, StudentSessionPayload, AuthResult } from "./types";

export async function authenticateAdmin(
  identifier: string,
  password: string
): Promise<AuthResult<AdminSessionPayload>> {
  if (!identifier || !password) {
    return { success: false, error: "Username/Email and password are required." };
  }

  const trimmedIdentifier = identifier.trim().toLowerCase();

  const user = await prisma.user.findFirst({
    where: {
      OR: [
        { username: trimmedIdentifier },
        { email: trimmedIdentifier },
      ],
      isActive: true,
      /*
       * B6 — role allowlist AT THE QUERY.
       *
       * `UserRole` also contains STUDENT and PARENT, and the session mapping below
       * collapses everything that is not ADMIN to TEACHER — which `getAdminSession`
       * accepts. So without this filter, a `User` row holding STUDENT or PARENT
       * would authenticate here and receive the whole admin surface.
       *
       * Currently LATENT: nothing in the codebase creates a STUDENT or PARENT
       * `User` (students authenticate against the separate `Student` table via
       * roll number + PIN, and no `prisma.user.create` exists). This is
       * defence in depth, not a live exploit — but the allowlist belongs at the
       * query rather than being implied by the mapping, and it cannot affect any
       * valid account because ADMIN and TEACHER are exactly the two roles the
       * mapping can produce.
       */
      role: { in: ["ADMIN", "TEACHER"] },
    },
  });

  if (!user) {
    return { success: false, error: "Invalid credentials." };
  }

  const isValidPassword = await comparePassword(password, user.passwordHash);
  if (!isValidPassword) {
    return { success: false, error: "Invalid credentials." };
  }

  const payload: AdminSessionPayload = {
    type: "admin",
    userId: user.id,
    role: user.role === "ADMIN" ? "ADMIN" : "TEACHER",
    username: user.username,
    email: user.email,
    name: user.name,
  };

  return { success: true, data: payload };
}

export async function authenticateStudent(
  rollNumber: string,
  pin: string
): Promise<AuthResult<StudentSessionPayload>> {
  if (!rollNumber || !pin) {
    return { success: false, error: "Roll number and 4-digit PIN are required." };
  }

  const trimmedRoll = rollNumber.trim();
  const trimmedPin = pin.trim();

  if (!/^\d{4}$/.test(trimmedPin)) {
    return { success: false, error: "PIN must be exactly 4 digits." };
  }

  // Find active enrollment for this roll number
  const enrollment = await prisma.studentEnrollment.findFirst({
    where: {
      rollNumber: trimmedRoll,
      status: "ACTIVE",
      student: {
        status: "ACTIVE",
      },
      academicSession: {
        isActive: true,
      },
    },
    include: {
      student: true,
      class: true,
      academicSession: true,
    },
  });

  if (!enrollment) {
    return {
      success: false,
      error: "Student not found or inactive for current academic session.",
    };
  }

  const isValidPin = await comparePin(trimmedPin, enrollment.student.pinHash);
  if (!isValidPin) {
    return { success: false, error: "Invalid roll number or PIN." };
  }

  const payload: StudentSessionPayload = {
    type: "student",
    studentId: enrollment.student.id,
    studentCode: enrollment.student.studentCode,
    rollNumber: enrollment.rollNumber,
    classId: enrollment.class.id,
    classNumber: enrollment.class.classNumber,
    name: enrollment.student.name,
    role: "STUDENT",
  };

  return { success: true, data: payload };
}

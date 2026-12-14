import { redirect } from "next/navigation";
import { getStudentSession } from "@/lib/auth/session";
import { StudentShell } from "@/components/student/student-shell";
import prisma from "@/lib/prisma";

export default async function StudentLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await getStudentSession();

  if (!session) {
    redirect("/auth/student-login");
  }

  const pendingHomeworkCount = await prisma.homeworkAssignment
    .count({
      where: {
        studentId: session.studentId,
        status: "PENDING",
      },
    })
    .catch(() => 0);

  return (
    <StudentShell session={session} pendingHomeworkCount={pendingHomeworkCount}>
      {children}
    </StudentShell>
  );
}

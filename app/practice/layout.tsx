import { redirect } from "next/navigation";
import { getStudentSession } from "@/lib/auth/session";
import { StudentShell } from "@/components/student/student-shell";

/**
 * Practice pages live under /practice rather than /student, so they get their
 * own layout. It performs the same student-session gate as app/student/layout.tsx
 * and reuses the identical StudentShell, keeping navigation consistent.
 */
export default async function PracticeLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await getStudentSession();

  if (!session) {
    redirect("/auth/student-login");
  }

  return <StudentShell session={session}>{children}</StudentShell>;
}

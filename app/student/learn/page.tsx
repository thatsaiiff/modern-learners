import { redirect } from "next/navigation";
import { getStudentSession } from "@/lib/auth/session";
import { ModernLearnFeedView } from "@/components/student/modern-learn-feed";

export default async function StudentModernLearnPage() {
  const session = await getStudentSession();
  if (!session) {
    redirect("/auth/student-login");
  }

  return <ModernLearnFeedView studentClass={session.classNumber ?? 9} />;
}

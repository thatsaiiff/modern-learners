import { redirect } from "next/navigation";
import { getAdminSession } from "@/lib/auth/session";
import { AdminContentStudioView } from "@/components/admin/admin-content-studio-view";

export default async function AdminContentStudioPage() {
  const session = await getAdminSession();
  if (!session) {
    redirect("/auth/admin-login");
  }

  return <AdminContentStudioView />;
}

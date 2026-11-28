import { redirect } from "next/navigation";
import { getAdminSession } from "@/lib/auth/session";
import { EvaluationsQueueView } from "@/components/admin/evaluations-queue-view";
import { getPendingEvaluationQueue } from "@/lib/services/evaluation-queue.service";

export const metadata = {
  title: "Evaluation Queue — Modern Learners",
};

export default async function EvaluationsQueuePage() {
  const admin = await getAdminSession();
  if (!admin) {
    redirect("/auth/admin-login");
  }

  const queue = await getPendingEvaluationQueue().catch(() => []);

  return <EvaluationsQueueView items={queue} />;
}

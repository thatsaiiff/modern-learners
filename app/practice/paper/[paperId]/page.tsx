import { notFound } from "next/navigation";
import { getStudentSession } from "@/lib/auth/session";
import {
  listPracticeQuestionsForAuthoring,
  PracticeImportError,
} from "@/lib/services/practice-paper.service";
import { PracticePaperEditor } from "@/components/practice/practice-paper-editor";

/**
 * B5 C3 — paper authoring/editing page.
 *
 * Deliberately a SERVER component that reads through the owner-scoped service
 * rather than a client fetch: the ownership check happens on the server before
 * any question data is serialised, and there is no first-paint fetch waterfall.
 *
 * Path is `/practice/paper/[paperId]`, not `/practice/[id]`, because that route is
 * the ATTEMPT runner. Next.js resolves the more specific static segment first, so
 * the two never collide — the same pattern as `/practice/result/[id]`.
 */
export default async function PracticePaperEditPage({
  params,
}: {
  params: Promise<{ paperId: string }>;
}) {
  const student = await getStudentSession();
  if (!student) {
    notFound();
  }

  const { paperId } = await params;

  let data;
  try {
    data = await listPracticeQuestionsForAuthoring(paperId, student.studentId);
  } catch (error) {
    // A non-owner must not learn whether the paper exists.
    if (error instanceof PracticeImportError) {
      notFound();
    }
    throw error;
  }

  return (
    <PracticePaperEditor
      paper={data.paper}
      initialQuestions={data.questions.map((q) => ({
        id: q.id,
        orderNumber: q.orderNumber,
        marks: q.marks,
        authored: q.authored as never,
      }))}
    />
  );
}

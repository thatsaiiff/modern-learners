import type { ResultDetailsData } from "@/lib/services/grading.service";

export type ResultQuestionItem = ResultDetailsData["questions"][number];
export type QuestionFilterMode = "all" | "wrong" | "correct" | "skipped";
export type QuestionOutcome = "correct" | "wrong" | "skipped" | "pending";

export interface QuestionFilterOption {
  key: QuestionFilterMode;
  label: string;
  count: number;
}

export interface QuestionFilterCounts {
  all: number;
  wrong: number;
  correct: number;
  skipped: number;
  pending: number;
}

/**
 * Checks whether a question has a non-empty student answer.
 * Handles numeric `0` and boolean `false` without treating them as unanswered.
 */
export function hasSelectedAnswer(selectedAnswer: unknown): boolean {
  if (selectedAnswer === null || selectedAnswer === undefined) return false;
  if (Array.isArray(selectedAnswer)) return selectedAnswer.length > 0;
  if (typeof selectedAnswer === "string") return selectedAnswer.trim().length > 0;
  if (typeof selectedAnswer === "number") return !Number.isNaN(selectedAnswer);
  if (typeof selectedAnswer === "boolean") return true;
  return Boolean(selectedAnswer);
}

/**
 * Classifies a result question into `correct`, `wrong`, `skipped`, or `pending`
 * consistently with the summary KPI card counts (`correctCount`, `wrongCount`,
 * `unansweredCount`) and question-level status badges.
 */
export function classifyResultQuestion(
  q: Pick<
    ResultQuestionItem,
    | "isCorrect"
    | "selectedAnswer"
    | "marksAwarded"
    | "isSubjective"
    | "type"
    | "subjectiveStatus"
    | "submissionId"
  >
): QuestionOutcome {
  const isSubj = Boolean(
    q.isSubjective || q.type === "short_answer" || q.type === "long_answer"
  );
  const isPendingSubj =
    isSubj &&
    (q.subjectiveStatus === "AI_EVALUATED" ||
      q.subjectiveStatus === "PENDING_EVALUATION");

  if (isPendingSubj) return "pending";

  if (
    q.isCorrect ||
    (isSubj && q.subjectiveStatus === "TEACHER_REVIEWED" && q.marksAwarded > 0)
  ) {
    return "correct";
  }

  if (
    hasSelectedAnswer(q.selectedAnswer) ||
    (isSubj && q.subjectiveStatus === "TEACHER_REVIEWED" && Boolean(q.submissionId))
  ) {
    return "wrong";
  }

  return "skipped";
}

export function getQuestionFilterCounts(
  questions: ReadonlyArray<
    Pick<
      ResultQuestionItem,
      | "isCorrect"
      | "selectedAnswer"
      | "marksAwarded"
      | "isSubjective"
      | "type"
      | "subjectiveStatus"
      | "submissionId"
    >
  >
): QuestionFilterCounts {
  const counts: QuestionFilterCounts = {
    all: questions.length,
    wrong: 0,
    correct: 0,
    skipped: 0,
    pending: 0,
  };

  for (const q of questions) {
    const outcome = classifyResultQuestion(q);
    counts[outcome] += 1;
  }

  return counts;
}

export function filterResultQuestions<
  T extends Pick<
    ResultQuestionItem,
    | "isCorrect"
    | "selectedAnswer"
    | "marksAwarded"
    | "isSubjective"
    | "type"
    | "subjectiveStatus"
    | "submissionId"
  >
>(questions: ReadonlyArray<T>, filter: QuestionFilterMode): T[] {
  if (filter === "all") return [...questions];
  return questions.filter((q) => classifyResultQuestion(q) === filter);
}

export function buildQuestionFilterOptions(
  questions: ReadonlyArray<
    Pick<
      ResultQuestionItem,
      | "isCorrect"
      | "selectedAnswer"
      | "marksAwarded"
      | "isSubjective"
      | "type"
      | "subjectiveStatus"
      | "submissionId"
    >
  >
): QuestionFilterOption[] {
  const counts = getQuestionFilterCounts(questions);
  return [
    { key: "all", label: "All", count: counts.all },
    { key: "wrong", label: "Wrong Only", count: counts.wrong },
    { key: "correct", label: "Correct", count: counts.correct },
    { key: "skipped", label: "Skipped", count: counts.skipped },
  ];
}

export function getEmptyFilterTitle(filter: QuestionFilterMode): string {
  switch (filter) {
    case "wrong":
      return "No wrong answers in this attempt.";
    case "correct":
      return "No correct answers in this attempt.";
    case "skipped":
      return "No skipped questions in this attempt.";
    default:
      return "No questions in this attempt.";
  }
}

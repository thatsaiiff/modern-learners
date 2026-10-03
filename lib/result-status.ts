/**
 * Result status presentation.
 *
 * PURE and shared by the admin results list and the admin result detail view, so
 * the two cannot disagree about what a result's status IS. That disagreement was
 * the defect: the list led with a green Pass while a written answer was still
 * unreviewed, and the detail view led with a gradient keyed only to pass/fail —
 * so a provisional auto-mark looked final in one place and final in the other.
 *
 * The precedence chain below is the whole point. `VOIDED` beats everything because
 * a voided result is excluded from every downstream calculation, so presenting it
 * as anything else is a lie. `PENDING` beats `CORRECTED` and `OFFICIAL` for the
 * same reason: the marks will change.
 *
 * This module decides LABEL and TONE only. It never computes marks, percentages,
 * or eligibility — those come from the server and are rendered verbatim.
 */

export type ResultBadgeVariant =
  | "default"
  | "success"
  | "warning"
  | "danger"
  | "info"
  | "outline";

export interface ResultStatusInput {
  /** Prisma `ResultStatus`. VOIDED means excluded from the record entirely. */
  status: string;
  /** False whenever subjective review is incomplete (see isAttemptSubjectiveReviewComplete). */
  isOfficial: boolean;
  /** Number of written answers still awaiting review, when the server supplied it. */
  pendingSubjectiveReviewCount?: number;
  /** Present when an administrator corrected the score. */
  correctionReason?: string | null;
  passed?: boolean;
}

export interface ResultStatusPresentation {
  /** Short badge text. */
  label: string;
  variant: ResultBadgeVariant;
  /** One line explaining what the state means, or null when nothing is unusual. */
  note: string | null;
  /**
   * True when the marks on screen are provisional and will change. Callers should
   * use this to soften any pass/fail framing rather than to hide a real figure.
   */
  provisional: boolean;
  /** True when the result does not count towards the academic record at all. */
  excluded: boolean;
}

export function presentResultStatus(input: ResultStatusInput): ResultStatusPresentation {
  // 1. VOIDED — excluded from leaderboards, pass rates and report cards.
  if (input.status === "VOIDED") {
    return {
      label: "Voided",
      variant: "danger",
      note: input.correctionReason
        ? `Excluded from the academic record. Reason: ${input.correctionReason}`
        : "Excluded from the academic record.",
      provisional: false,
      excluded: true,
    };
  }

  const pending =
    !input.isOfficial || (input.pendingSubjectiveReviewCount ?? 0) > 0;

  // 2. PENDING — the marks will change once written answers are reviewed, so this
  //    outranks a corrected score and any pass/fail verdict.
  if (pending) {
    const count = input.pendingSubjectiveReviewCount ?? 0;
    return {
      label: "Pending review",
      variant: "warning",
      note:
        count > 0
          ? `${count} written answer${count === 1 ? "" : "s"} awaiting review. These marks are provisional.`
          : "Written answers are still being evaluated. These marks are provisional.",
      provisional: true,
      excluded: false,
    };
  }

  // 3. CORRECTED — an administrator changed the score. Not an error, and not the
  //    same as "official": the record was amended.
  if (input.correctionReason) {
    return {
      label: "Corrected",
      variant: "info",
      note: `Score corrected by an administrator. Reason: ${input.correctionReason}`,
      provisional: false,
      excluded: false,
    };
  }

  // 4. OFFICIAL — settled. Only here is a pass/fail verdict meaningful.
  return {
    label: input.passed ? "Pass" : "Fail",
    variant: input.passed ? "success" : "danger",
    note: null,
    provisional: false,
    excluded: false,
  };
}
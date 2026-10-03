/**
 * FILL_IN_BLANK — deterministic grading.
 *
 * DESIGN DECISION: fill-in-the-blank is graded by EXACT, NORMALISED string
 * comparison. It is never sent to the AI. A blank is either right or wrong, and
 * a fuzzy or model-graded comparison would award marks the answer key does not
 * authorise — which is the one thing a deterministic type exists to prevent.
 *
 * CANONICAL ANSWER-KEY REPRESENTATION
 *
 * The key lives in `snapshot.correctAnswer`, reusing the field that already
 * carries every other type's key. No new format is invented:
 *
 *   "Delhi"                              one accepted answer
 *   ["Delhi", "New Delhi", "Dilli"]      several accepted alternatives
 *
 * For a question with SEVERAL blanks, the alternatives are whole-answer
 * alternatives: the student's entire typed text is matched as one string. This
 * is deliberate. Splitting a multi-blank answer would require a new field, a new
 * delimiter contract, and new UI, for a case an author can express by writing
 * one question per blank. The trade-off is recorded here rather than hidden.
 *
 * NORMALISATION RULES — exhaustive and deliberately conservative
 *
 * Each rule below removes a TYPOGRAPHIC ARTEFACT, never content:
 *
 *   1. Unicode non-breaking spaces (\u00a0) become ordinary spaces. A student on
 *      a phone keyboard can produce these without noticing, and a blank they
 *      filled in correctly would otherwise be marked wrong.
 *   2. Leading/trailing whitespace is trimmed. Padded answer boxes are normal.
 *   3. Internal whitespace runs collapse to a single space. "New  Delhi" and
 *      "New Delhi" are the same answer.
 *   4. A matched pair of surrounding quotes — straight, curly, or guillemets —
 *      is unwrapped. Quoting a blank is a normal convention.
 *   5. Trailing sentence punctuation ( . , ; : ) is stripped, and only from the
 *      END. A period inside a word ("U.S.") is untouched because only the tail
 *      is considered. Commas inside the answer are preserved: "1,000" must not
 *      become "1000".
 *   6. Case is IGNORED by default and can be made significant per question with
 *      `caseSensitive: true`. Chemistry symbols, units and variable names are
 *      genuinely case-sensitive; ordinary prose is not. Defaulting to
 *      case-insensitive matches how fill-in-the-blank is taught and graded.
 *
 * WHAT IS DELIBERATELY NOT DONE
 *
 *   - No fuzzy matching, edit distance, or "close enough" scoring.
 *   - No stemming or lemmatisation.
 *   - No synonym knowledge and no thesaurus.
 *   - No number/unit coercion beyond what `correctAnswer` declares explicitly.
 *   - No internal punctuation is removed, because doing so can make a genuinely
 *     wrong answer match.
 *
 * If a marking scheme requires any of the above, the accepted alternatives must
 * be written into the key explicitly by the author. That is a deliberate
 * editorial decision, not something inferred at grade time.
 */

/** A student-entered or author-supplied answer, already known to be a string. */
export type FillInBlankAnswer = string;

/** Options that change how comparison is performed. */
export interface FillInBlankOptions {
  /** When true, "Mumbai" and "mumbai" are different answers. Default false. */
  caseSensitive?: boolean;
}

/** Resolved, normalised acceptance set for one question. */
export interface ResolvedFillInBlankKey {
  /** Normalised accepted answers. Empty when the question has no usable key. */
  accepted: string[];
  caseSensitive: boolean;
  /** False when the snapshot carried no answer key at all. */
  hasKey: boolean;
}

/**
 * Normalises one answer for comparison. Pure and total: it returns "" for any
 * input it cannot interpret, and never throws.
 */
export function normalizeFillInBlankAnswer(
  value: unknown,
  options: FillInBlankOptions = {}
): string {
  if (typeof value !== "string") return "";

  let text = value.replace(/\u00a0/g, " ");

  // Rule 4 — unwrap ONE matched pair of surrounding quotes. A quoted answer that
  // itself begins and ends with quotes is not unwrapped twice.
  const QUOTE_PAIRS: Array<[string, string]> = [
    ['"', '"'],
    ["'", "'"],
    ["“", "”"],
    ["‘", "’"],
    ["«", "»"],
  ];
  // Single pass, deliberately. Unwrapping repeatedly would silently strip
  // '""Delhi""' down to "delhi", which is not a rule an author would predict.
  if (text.length >= 2) {
    const first = text[0];
    const last = text[text.length - 1];
    for (const [open, close] of QUOTE_PAIRS) {
      if (first === open && last === close) {
        text = text.slice(1, -1).trim();
        break;
      }
    }
  }

  // Rules 2 and 3 — trim, then collapse internal whitespace runs.
  text = text.replace(/\s+/g, " ").trim();

  // Rule 5 — trailing sentence punctuation only. `!` and `?` are included
  // because at the tail of an answer they are punctuation, never content.
  text = text.replace(/[.,;:!?]+$/, "").trim();

  if (!options.caseSensitive) {
    // Locale-independent lower-casing. `toLowerCase` rather than `toLocaleLowerCase`
    // so grading does not change behaviour with the server's locale.
    text = text.toLowerCase();
  }

  return text;
}

/**
 * Reads the acceptance set out of a snapshot's `correctAnswer`.
 *
 * Accepts the forms the importer can produce. Anything else yields an empty
 * key with `hasKey: false`, which the grader treats as "no key configured" and
 * scores as unanswered rather than guessing.
 */
export function resolveFillInBlankKey(
  correctAnswer: unknown,
  options: FillInBlankOptions = {}
): ResolvedFillInBlankKey {
  const caseSensitive = options.caseSensitive === true;

  const candidates: string[] = [];
  if (typeof correctAnswer === "string") {
    candidates.push(correctAnswer);
  } else if (Array.isArray(correctAnswer)) {
    for (const entry of correctAnswer) {
      if (typeof entry === "string") candidates.push(entry);
    }
  } else if (correctAnswer && typeof correctAnswer === "object") {
    // Tolerates an object form such as { accepted: ["Delhi"] }, which an author
    // may reach for. Only `accepted` is read; nothing else is inferred.
    const accepted = (correctAnswer as { accepted?: unknown }).accepted;
    if (typeof accepted === "string") candidates.push(accepted);
    else if (Array.isArray(accepted)) {
      for (const entry of accepted) {
        if (typeof entry === "string") candidates.push(entry);
      }
    }
  }

  if (candidates.length === 0) {
    return { accepted: [], caseSensitive, hasKey: false };
  }

  // De-duplicate after normalising, so ["Delhi", "delhi", " Delhi "] collapse to
  // one entry. This also means a key of only-empty strings is correctly reported
  // as having no usable key.
  const accepted = [...new Set(candidates.map((c) => normalizeFillInBlankAnswer(c, options)))]
    .filter((c) => c.length > 0);

  return { accepted, caseSensitive, hasKey: accepted.length > 0 };
}

export interface FillInBlankVerdict {
  /** True only when the student typed something and it matched the key. */
  isCorrect: boolean;
  /** Awarded marks, already negative-marking adjusted. */
  marksAwarded: number;
  /** True when the student submitted no usable text. */
  isUnanswered: boolean;
  /** True when the question has no answer key, so it cannot be graded. */
  keyMissing: boolean;
}

/**
 * Grades one fill-in-the-blank answer. Pure: no I/O, no AI, no clock.
 *
 * `keyMissing` is surfaced rather than silently scored wrong, because a blank
 * with no key is an AUTHORING error and an admin needs to see it, not a student
 * losing marks for it.
 */
export function gradeFillInBlank(input: {
  studentAnswer: string | null | undefined;
  correctAnswer: unknown;
  maxMarks: number;
  negativeMarkingEnabled?: boolean;
  negativeMarkValue?: number;
  options?: FillInBlankOptions;
}): FillInBlankVerdict {
  const { maxMarks, negativeMarkingEnabled = false, negativeMarkValue = 0 } = input;

  const key = resolveFillInBlankKey(input.correctAnswer, input.options);
  if (!key.hasKey) {
    return { isCorrect: false, marksAwarded: 0, isUnanswered: false, keyMissing: true };
  }

  const normalizedStudent = normalizeFillInBlankAnswer(input.studentAnswer, input.options);
  if (normalizedStudent.length === 0) {
    return { isCorrect: false, marksAwarded: 0, isUnanswered: true, keyMissing: false };
  }

  if (key.accepted.includes(normalizedStudent)) {
    return { isCorrect: true, marksAwarded: maxMarks, isUnanswered: false, keyMissing: false };
  }

  const penalty =
    negativeMarkingEnabled && Number.isFinite(negativeMarkValue) ? Math.abs(negativeMarkValue) : 0;

  // `0 - penalty` rather than `-penalty`: negating zero yields -0, which is not
  // equal to 0 under Object.is and can leak into persisted marks.
  const awarded = penalty === 0 ? 0 : 0 - penalty;

  return { isCorrect: false, marksAwarded: awarded, isUnanswered: false, keyMissing: false };
}
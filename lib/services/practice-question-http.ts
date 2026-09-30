import { PracticeImportError } from "./practice-paper.service";

/**
 * B5 — single HTTP status mapping for every Practice paper/question error.
 *
 * Extracted because B5 C3 adds four more routes, each of which would otherwise
 * carry its own copy of the same switch. Two divergent copies of an error mapping
 * is a real bug source: a new error code added to one and forgotten in the other
 * silently degrades to a 500.
 *
 * Pure and total — every known code is mapped explicitly, with a conservative
 * default.
 */
export function questionAuthoringHttpStatus(error: PracticeImportError): number {
  switch (error.code) {
    case "FORBIDDEN":
      return 403;
    case "PAPER_NOT_FOUND":
    case "QUESTION_NOT_FOUND":
      return 404;
    // A state conflict, not a malformed request.
    case "PAPER_ARCHIVED":
    // B6.3.2: a concurrent mutation won the race (P2002 / P2025).
    case "PAPER_CONFLICT":
      return 409;
    // A malformed request: this question type is not gradable by Practice.
    // B6.3.1.
    case "DEFERRED_QUESTION_TYPE":
    case "INVALID_METADATA":
    case "INVALID_QUESTION":
    case "INVALID_ORDER":
    case "UNSUPPORTED":
    case "EMPTY_PAPER":
    case "INVALID_PAPER":
    default:
      return 400;
  }
}

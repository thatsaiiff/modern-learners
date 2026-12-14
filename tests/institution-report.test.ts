import { describe, expect, it } from "vitest";
import { reportScope, scoreBand } from "@/lib/services/institution-report";

describe("institutional analytics", () => {
  it("starts the selected window at Kolkata midnight across year boundaries", () => {
    const r = reportScope(
      { days: "7", class: "c", subject: "s" },
      new Date("2026-01-05T05:00:00Z"),
    );
    expect(r.start.toISOString()).toBe("2025-12-29T18:30:00.000Z");
    expect(r.prior.lt).toEqual(r.start);
    expect(r.scope).toEqual({ classId: "c", subjectId: "s" });
    expect(r.eligible).toMatchObject({ isOfficial: true, status: "ACTIVE" });
  });
  it("bins zero, negative deductions, partial scores and threshold values", () => {
    expect(
      [-1, 0, 19.9, 20, 40, 60, 80, 89.99, 90, 100].map(scoreBand),
    ).toEqual([0, 0, 0, 1, 2, 3, 4, 4, 5, 5]);
  });
});

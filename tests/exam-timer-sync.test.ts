import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

describe("Student exam runner wall-clock timer synchronization", () => {
  it("anchors countdown to server remainingSeconds via wall-clock Date.now() instead of naive prev-1 ticks", () => {
    const src = readFileSync(join(process.cwd(), "app/student/exams/[id]/page.tsx"), "utf8");

    expect(src).toContain("deadlineLocalMsRef.current = Date.now() + delivery.remainingSeconds * 1000");
    expect(src).toContain("Math.ceil((deadlineMs - Date.now()) / 1000)");
    expect(src).toContain('document.addEventListener("visibilitychange", syncFromWallClock)');
    expect(src).toContain('window.addEventListener("focus", syncFromWallClock)');
    expect(src).not.toMatch(/setRemainingTime\(\s*\(prev\)\s*=>/);
    expect(src).not.toMatch(/\[\s*attemptData\s*,\s*remainingTime/);
  });
});

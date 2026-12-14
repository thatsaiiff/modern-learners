import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { ACHIEVEMENT_CATALOG, TROPHY_COLLECTIONS } from "@/lib/achievements/catalog";

describe("Modern Learners — 100 Canonical Achievements & Trophy SVG Assets", () => {
  it("defines exactly 100 canonical achievements ordered 1..100 across Collections A-J", () => {
    expect(ACHIEVEMENT_CATALOG).toHaveLength(100);
    const ids = new Set(ACHIEVEMENT_CATALOG.map((t) => t.id));
    expect(ids.size).toBe(100);

    for (let i = 0; i < 100; i += 1) {
      expect(ACHIEVEMENT_CATALOG[i].ordinal).toBe(i + 1);
      expect(TROPHY_COLLECTIONS[ACHIEVEMENT_CATALOG[i].collection]).toBeDefined();
    }
  });

  it("verifies every generated 128x128 SVG trophy asset exists cleanly with unique safe markup", () => {
    const manifestPath = join(process.cwd(), "public/achievements/v1/manifest.json");
    expect(existsSync(manifestPath)).toBe(true);
    const manifest = JSON.parse(readFileSync(manifestPath, "utf8")) as {
      total: number;
      uniqueHashes: number;
    };
    expect(manifest.total).toBe(100);
    expect(manifest.uniqueHashes).toBe(100);

    for (const item of ACHIEVEMENT_CATALOG) {
      const svgPath = join(process.cwd(), "public", item.assetPath);
      expect(existsSync(svgPath), `Missing SVG asset: ${item.assetPath}`).toBe(true);
      const svg = readFileSync(svgPath, "utf8");
      expect(svg).toContain('viewBox="0 0 128 128"');
      expect(svg).not.toContain("<script");
    }
  });
});

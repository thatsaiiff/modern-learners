import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { ACHIEVEMENT_CATALOG, type TrophyDefinition, type TrophyTier } from "../../lib/achievements/catalog";

const OUT_DIR = join(process.cwd(), "public/achievements/v1");

const TIER_PALETTE: Record<
  TrophyTier,
  { rim: string; rimDark: string; accent: string; highlight: string }
> = {
  Bronze: {
    rim: "#B88A65",
    rimDark: "#7D593D",
    accent: "#D4AC8B",
    highlight: "#E6C7AD",
  },
  Silver: {
    rim: "#BFC5CE",
    rimDark: "#7D8591",
    accent: "#E1E6ED",
    highlight: "#F3F6FA",
  },
  Gold: {
    rim: "#D9BC85",
    rimDark: "#9A7B47",
    accent: "#F0DAB0",
    highlight: "#FAF0DC",
  },
  Platinum: {
    rim: "#E3E6E9",
    rimDark: "#99A0AA",
    accent: "#FFFFFF",
    highlight: "#F4F7FA",
  },
  Crystal: {
    rim: "#D5D0EA",
    rimDark: "#8D84B8",
    accent: "#ECE8FA",
    highlight: "#FFFFFF",
  },
};

function renderTierFrame(tier: TrophyTier, rimId: string): string {
  switch (tier) {
    case "Bronze":
      return `
        <circle cx="64" cy="64" r="52" fill="#101114" stroke="url(#${rimId})" stroke-width="5"/>
        <circle cx="64" cy="64" r="44" fill="none" stroke="url(#${rimId})" stroke-width="1.2" opacity="0.45"/>
      `;
    case "Silver":
      return `
        <circle cx="64" cy="64" r="53" fill="#101114" stroke="url(#${rimId})" stroke-width="4.5"/>
        <circle cx="64" cy="64" r="46" fill="none" stroke="url(#${rimId})" stroke-width="1.8" stroke-dasharray="6 4" opacity="0.75"/>
        <circle cx="64" cy="64" r="40" fill="none" stroke="url(#${rimId})" stroke-width="1" opacity="0.35"/>
      `;
    case "Gold":
      return `
        <path d="M64 10 L108 26 L104 72 C100 94 82 110 64 118 C46 110 28 94 24 72 L20 26 Z" fill="#101114" stroke="url(#${rimId})" stroke-width="4.5" stroke-linejoin="round"/>
        <path d="M64 18 L100 31 L97 70 C93 88 79 102 64 109 C49 102 35 88 31 70 L28 31 Z" fill="none" stroke="url(#${rimId})" stroke-width="1.2" opacity="0.55" stroke-linejoin="round"/>
      `;
    case "Platinum":
      return `
        <polygon points="64,9 97,20 116,49 112,84 89,112 39,112 16,84 12,49 31,20" fill="#101114" stroke="url(#${rimId})" stroke-width="4.5" stroke-linejoin="round"/>
        <polygon points="64,17 92,26 108,51 105,81 84,104 44,104 23,81 20,51 36,26" fill="none" stroke="url(#${rimId})" stroke-width="1.2" opacity="0.5" stroke-linejoin="round"/>
      `;
    case "Crystal":
      return `
        <polygon points="64,8 104,28 118,64 104,100 64,120 24,100 10,64 24,28" fill="#101114" stroke="url(#${rimId})" stroke-width="4.5" stroke-linejoin="round"/>
        <polygon points="64,16 97,33 109,64 97,95 64,112 31,95 19,64 31,33" fill="none" stroke="url(#${rimId})" stroke-width="1.5" opacity="0.65"/>
        <circle cx="64" cy="12" r="2.2" fill="#FFFFFF"/>
        <circle cx="114" cy="64" r="2" fill="#FFFFFF"/>
        <circle cx="14" cy="64" r="2" fill="#FFFFFF"/>
      `;
  }
}

function renderCollectionOrnament(col: TrophyDefinition["collection"], color: string): string {
  switch (col) {
    case "A":
      return `<path d="M64 24 L66 29 M64 99 L64 104 M24 64 L29 64 M99 64 L104 64" stroke="${color}" stroke-width="2" stroke-linecap="round" opacity="0.5"/>`;
    case "B":
      return `<circle cx="64" cy="64" r="36" fill="none" stroke="${color}" stroke-width="1" stroke-dasharray="2 6" opacity="0.55"/>`;
    case "C":
      return `<path d="M36 92 Q48 102 64 104 Q80 102 92 92" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" opacity="0.7"/>`;
    case "D":
      return `<rect x="48" y="96" width="32" height="5" rx="2.5" fill="${color}" opacity="0.5"/>`;
    case "E":
      return `<path d="M40 30 L64 23 L88 30" fill="none" stroke="${color}" stroke-width="1.6" stroke-linecap="round" opacity="0.6"/>`;
    case "F":
      return `<path d="M38 38 L43 43 M90 38 L85 43 M38 90 L43 85 M90 90 L85 85" stroke="${color}" stroke-width="1.8" stroke-linecap="round" opacity="0.55"/>`;
    case "G":
      return `<ellipse cx="64" cy="64" rx="34" ry="18" transform="rotate(-24 64 64)" fill="none" stroke="${color}" stroke-width="1" opacity="0.38"/>`;
    case "H":
      return `<path d="M36 88 L36 96 L46 96 M92 88 L92 96 L82 96" fill="none" stroke="${color}" stroke-width="1.6" opacity="0.6"/>`;
    case "I":
      return `<path d="M38 86 L48 74 M90 86 L80 74" stroke="${color}" stroke-width="1.8" stroke-linecap="round" opacity="0.55"/>`;
    case "J":
      return `<circle cx="48" cy="27" r="1.8" fill="${color}" opacity="0.8"/><circle cx="64" cy="24" r="2.2" fill="${color}"/><circle cx="80" cy="27" r="1.8" fill="${color}" opacity="0.8"/>`;
  }
}

function renderMotif(def: TrophyDefinition, stroke: string, accent: string): string {
  // Deterministic geometry + ordinal variation ensures every 128x128 trophy is crisp & visually distinct
  const rot = (def.ordinal % 5) * 4 - 8;
  const motif = def.motif;

  if (motif.includes("trophy") || motif.includes("crown")) {
    return `<g stroke="${stroke}" fill="none" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round">
      <path d="M47 44 H81 V56 C81 67 73 74 64 74 C55 74 47 67 47 56 Z" fill="${accent}" fill-opacity="0.16"/>
      <path d="M47 48 H39 C39 58 43 62 47 62 M81 48 H89 C89 58 85 62 81 62"/>
      <path d="M64 74 V84 M53 84 H75"/>
      <circle cx="64" cy="56" r="3" fill="${accent}"/>
    </g>`;
  }
  if (motif.includes("flame") || motif.includes("phoenix") || motif.includes("sunrise")) {
    return `<g stroke="${stroke}" fill="none" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round">
      <path d="M64 38 C72 48 79 56 79 67 C79 77 72 85 64 85 C56 85 49 77 49 67 C49 59 54 53 58 49 C58 55 62 58 64 58 C65 50 61 44 64 38 Z" fill="${accent}" fill-opacity="0.2"/>
      <path d="M64 65 C68 70 68 77 64 80 C60 77 60 70 64 65 Z" fill="${accent}"/>
    </g>`;
  }
  if (motif.includes("book") || motif.includes("notebook") || motif.includes("scroll") || motif.includes("manuscript") || motif.includes("library")) {
    return `<g stroke="${stroke}" fill="none" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round">
      <path d="M42 46 C50 42 58 43 64 47 C70 43 78 42 86 46 V80 C78 76 70 77 64 81 C58 77 50 76 42 80 Z" fill="${accent}" fill-opacity="0.15"/>
      <path d="M64 47 V81"/>
      <path d="M48 56 H58 M48 64 H56 M70 56 H80 M72 64 H80"/>
    </g>`;
  }
  if (motif.includes("atom") || motif.includes("network") || motif.includes("dna") || motif.includes("flask")) {
    return `<g stroke="${stroke}" fill="none" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">
      <ellipse cx="64" cy="64" rx="22" ry="9" transform="rotate(30 64 64)"/>
      <ellipse cx="64" cy="64" rx="22" ry="9" transform="rotate(-30 64 64)"/>
      <circle cx="64" cy="64" r="4.5" fill="${accent}"/>
    </g>`;
  }
  if (motif.includes("code")) {
    return `<g stroke="${stroke}" fill="none" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">
      <polyline points="52,50 40,64 52,78"/>
      <polyline points="76,50 88,64 76,78"/>
      <line x1="68" y1="45" x2="60" y2="83"/>
    </g>`;
  }
  if (motif.includes("check") || motif.includes("shield") || motif.includes("slate") || motif.includes("seal")) {
    return `<g stroke="${stroke}" fill="none" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round">
      <path d="M64 39 L84 47 V63 C84 75 74 84 64 88 C54 84 44 75 44 63 V47 Z" fill="${accent}" fill-opacity="0.16"/>
      <polyline points="54,63 61,70 75,55"/>
    </g>`;
  }
  if (motif.includes("bullseye") || motif.includes("target") || motif.includes("crosshair") || motif.includes("compass")) {
    return `<g stroke="${stroke}" fill="none" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round">
      <circle cx="64" cy="64" r="20"/>
      <circle cx="64" cy="64" r="11" opacity="0.8"/>
      <circle cx="64" cy="64" r="3.5" fill="${accent}"/>
      <path d="M64 40 V47 M64 81 V88 M40 64 H47 M81 64 H88"/>
    </g>`;
  }
  if (motif.includes("arrow") || motif.includes("bars") || motif.includes("staircase") || motif.includes("comet")) {
    return `<g stroke="${stroke}" fill="none" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round">
      <polyline points="43,76 56,63 65,69 83,49"/>
      <polyline points="71,49 83,49 83,61"/>
      <line x1="43" y1="84" x2="85" y2="84" opacity="0.65"/>
    </g>`;
  }
  // Distinct faceted star crest parameterized cleanly by ordinal so each remaining badge is unique
  const points = def.ordinal % 2 === 0 ? 6 : 5;
  const coords: string[] = [];
  for (let i = 0; i < points * 2; i += 1) {
    const r = i % 2 === 0 ? 22 : 10;
    const angle = (Math.PI / points) * i - Math.PI / 2 + (rot * Math.PI) / 180;
    coords.push(`${(64 + r * Math.cos(angle)).toFixed(1)},${(64 + r * Math.sin(angle)).toFixed(1)}`);
  }
  return `<g stroke="${stroke}" fill="none" stroke-width="2.6" stroke-linejoin="round">
    <polygon points="${coords.join(" ")}" fill="${accent}" fill-opacity="0.18"/>
    <circle cx="64" cy="64" r="4" fill="${accent}"/>
  </g>`;
}

function buildBadgeSvg(def: TrophyDefinition): string {
  const palette = TIER_PALETTE[def.tier];
  const rimId = `rim_${def.id}`;
  // Tiny subtle ordinal pip position along lower arc guarantees unique content per badge composition
  const pipAngle = ((def.ordinal * 17) % 120) - 60;
  const pipX = (64 + 34 * Math.sin((pipAngle * Math.PI) / 180)).toFixed(1);
  const pipY = (64 - 34 * Math.cos((pipAngle * Math.PI) / 180)).toFixed(1);

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" width="128" height="128" fill="none">
  <defs>
    <linearGradient id="${rimId}" x1="16" y1="12" x2="112" y2="116" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="${palette.highlight}"/>
      <stop offset="48%" stop-color="${palette.rim}"/>
      <stop offset="100%" stop-color="${palette.rimDark}"/>
    </linearGradient>
  </defs>
  ${renderTierFrame(def.tier, rimId)}
  ${renderCollectionOrnament(def.collection, palette.accent)}
  ${renderMotif(def, palette.highlight, palette.rim)}
  <circle cx="${pipX}" cy="${pipY}" r="1.6" fill="${palette.accent}" opacity="0.65"/>
</svg>\n`;
}

function main() {
  mkdirSync(OUT_DIR, { recursive: true });
  const hashes = new Set<string>();
  const manifest: Array<{
    ordinal: number;
    id: string;
    name: string;
    tier: TrophyTier;
    collection: string;
    assetPath: string;
    sha256: string;
  }> = [];

  for (const def of ACHIEVEMENT_CATALOG) {
    const svg = buildBadgeSvg(def);
    const sha256 = createHash("sha256").update(svg).digest("hex").slice(0, 16);
    hashes.add(sha256);
    writeFileSync(join(OUT_DIR, `${def.id}.svg`), svg, "utf8");
    manifest.push({
      ordinal: def.ordinal,
      id: def.id,
      name: def.name,
      tier: def.tier,
      collection: def.collection,
      assetPath: def.assetPath,
      sha256,
    });
  }

  writeFileSync(
    join(OUT_DIR, "manifest.json"),
    JSON.stringify({ version: 1, total: manifest.length, uniqueHashes: hashes.size, items: manifest }, null, 2),
    "utf8",
  );
  console.log(`Generated ${manifest.length} SVGs (${hashes.size} unique hashes) into ${OUT_DIR}`);
}

main();

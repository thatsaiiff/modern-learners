import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
const require = createRequire(path.resolve(process.cwd(), "package.json"));
const sharp = require("sharp");

const OUT_DIR = path.resolve(process.cwd(), "public/brand/ml-gifs");
const W = 320;
const H = 260;
const FRAMES_PER_GIF = 24;
const FPS = 16;

// Bold sculpted geometric ML silhouette paths (viewBox 0 0 320 260)
const L_PATH_WIDE =
  "M 204 82 C 204 72 212 64 222 64 H 238 C 248 64 256 72 256 82 V 184 H 296 C 306 184 314 192 314 202 V 218 C 314 228 306 236 296 236 H 222 C 212 236 204 228 204 218 Z";
const M_PATH_COMPACT =
  "M 10 218 V 56 C 10 44 19 36 31 36 H 56 C 65 36 73 41 77 49 L 100 100 L 123 49 C 127 41 135 36 144 36 H 169 C 181 36 190 44 190 56 V 218 C 190 228 182 236 172 236 H 153 C 143 236 135 228 135 218 V 124 L 112 172 C 106 182 94 182 88 172 L 65 124 V 218 C 65 228 57 236 47 236 H 28 C 18 236 10 228 10 218 Z";
const LEAF_PATH =
  "M 244 54 C 242 32 259 16 284 14 C 287 34 270 52 244 54 Z";

function wrapSvg(innerContent, defsExtra = "", bgPaths = null) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <defs>
    <clipPath id="mlClip">
      <path d="${M_PATH_COMPACT}" />
      <path d="${L_PATH_WIDE}" />
      <path d="${LEAF_PATH}" />
    </clipPath>
    <clipPath id="mlLettersClip">
      <path d="${M_PATH_COMPACT}" />
      <path d="${L_PATH_WIDE}" />
    </clipPath>
    <clipPath id="leafClip">
      <path d="${LEAF_PATH}" />
    </clipPath>
    ${defsExtra}
  </defs>
  ${bgPaths ?? `<g clip-path="url(#mlClip)">${innerContent}</g>`}
</svg>`;
}

// Deterministic pseudo-random helper
function hash(i, j = 1) {
  const x = Math.sin(i * 127.1 + j * 311.7) * 43758.5453123;
  return x - Math.floor(x);
}

const THEMES = [
  {
    file: "ml-01-binary-matrix.gif",
    name: "Binary Code Matrix",
    renderFrame(t) {
      let body = `<rect width="${W}" height="${H}" fill="#050809"/>`;
      const stepX = 14;
      const stepY = 14;
      for (let gx = 10; gx < 312; gx += stepX) {
        for (let gy = 14; gy < 248; gy += stepY) {
          const seed = hash(gx, gy);
          const wave = Math.sin((gx * 0.04 + gy * 0.05) + t * Math.PI * 2);
          const bit = ((Math.floor(seed * 10 + t * 4) % 2) === 0) ? "1" : "0";
          const inLeaf = gx > 246 && gy < 62;
          const op = (0.28 + 0.65 * (0.5 + 0.5 * wave)).toFixed(2);
          const color = inLeaf ? "#34d399" : seed > 0.8 ? "#fda4af" : "#ef4444";
          body += `<text x="${gx}" y="${gy}" font-family="monospace" font-weight="bold" font-size="11" fill="${color}" fill-opacity="${op}">${bit}</text>`;
        }
      }
      return wrapSvg(body);
    },
  },
  {
    file: "ml-02-prism-mosaic.gif",
    name: "Prism Poly Mosaic",
    renderFrame(t) {
      const palette = ["#0ea5e9", "#10b981", "#f59e0b", "#f43f5e", "#a78bfa", "#facc15", "#2dd4bf", "#fb923c", "#f4f0e8"];
      let body = `<rect width="${W}" height="${H}" fill="#13161f"/>`;
      const cell = 24;
      let idx = 0;
      for (let y = 0; y < H + cell; y += cell) {
        for (let x = 0; x < W + cell; x += cell) {
          const c1 = palette[(idx + Math.floor(t * 9 * hash(idx, 1))) % palette.length];
          const c2 = palette[(idx + 3 + Math.floor(t * 7 * hash(idx, 2))) % palette.length];
          const b1 = (0.72 + 0.28 * Math.sin(t * Math.PI * 2 + idx * 0.6)).toFixed(2);
          const b2 = (0.72 + 0.28 * Math.cos(t * Math.PI * 2 + idx * 0.8)).toFixed(2);
          if ((idx % 2) === 0) {
            body += `<polygon points="${x},${y} ${x + cell},${y} ${x},${y + cell}" fill="${c1}" fill-opacity="${b1}"/>`;
            body += `<polygon points="${x + cell},${y} ${x + cell},${y + cell} ${x},${y + cell}" fill="${c2}" fill-opacity="${b2}"/>`;
          } else {
            body += `<polygon points="${x},${y} ${x + cell},${y} ${x + cell},${y + cell}" fill="${c1}" fill-opacity="${b1}"/>`;
            body += `<polygon points="${x},${y} ${x + cell},${y + cell} ${x},${y + cell}" fill="${c2}" fill-opacity="${b2}"/>`;
          }
          idx++;
        }
      }
      return wrapSvg(body);
    },
  },
  {
    file: "ml-03-botanical-garden.gif",
    name: "Botanical Living Flora",
    renderFrame(t) {
      const sway = Math.sin(t * Math.PI * 2) * 7;
      let body = `<rect width="${W}" height="${H}" fill="#064e3b"/>`;
      const greens = ["#047857", "#10b981", "#34d399", "#059669", "#15803d"];
      for (let i = 0; i < 24; i++) {
        const lx = 20 + hash(i, 4) * 285;
        const ly = 50 + hash(i, 7) * 195;
        const rx = 20 + hash(i, 9) * 18;
        const ry = 36 + hash(i, 11) * 26;
        const rot = -35 + hash(i, 2) * 70 + sway * (i % 2 === 0 ? 1 : -0.8);
        const col = greens[i % greens.length];
        body += `<ellipse cx="${lx.toFixed(1)}" cy="${ly.toFixed(1)}" rx="${rx.toFixed(1)}" ry="${ry.toFixed(1)}" transform="rotate(${rot.toFixed(1)} ${lx.toFixed(1)} ${ly.toFixed(1)})" fill="${col}" fill-opacity="0.9"/>`;
      }
      // Blossoming coral & sunny petals + golden ribbon
      const flowers = [
        [68, 112, "#fb7185"],
        [176, 152, "#fbbf24"],
        [258, 198, "#f472b6"],
        [274, 38, "#4ade80"],
      ];
      flowers.forEach(([fx, fy, fc], k) => {
        const sc = 0.85 + 0.15 * Math.sin(t * Math.PI * 2 + k);
        body += `<circle cx="${fx}" cy="${fy}" r="${(12 * sc).toFixed(1)}" fill="${fc}"/>`;
        body += `<circle cx="${fx}" cy="${fy}" r="${(4.5 * sc).toFixed(1)}" fill="#fef08a"/>`;
      });
      body += `<path d="M 35 168 Q ${120 + sway} ${112 - sway} 210 155 T 305 140" stroke="#facc15" stroke-width="10" fill="none" stroke-linecap="round" opacity="0.88"/>`;
      return wrapSvg(body);
    },
  },
  {
    file: "ml-04-neon-contours.gif",
    name: "Neon Circuit Traces",
    renderFrame(t) {
      const dashOffset = Math.round(-t * 520);
      const customGroup = `
        <g clip-path="url(#mlClip)">
          <rect width="${W}" height="${H}" fill="#05060a" fill-opacity="0.92"/>
          <path d="${M_PATH_COMPACT}" fill="none" stroke="#38bdf8" stroke-width="14" stroke-linecap="round" stroke-dasharray="68 38 42 52" stroke-dashoffset="${dashOffset}"/>
          <path d="${M_PATH_COMPACT}" fill="none" stroke="#f43f5e" stroke-width="10" stroke-linecap="round" stroke-dasharray="48 90 36 86" stroke-dashoffset="${dashOffset - 90}"/>
          <path d="${M_PATH_COMPACT}" fill="none" stroke="#facc15" stroke-width="7" stroke-linecap="round" stroke-dasharray="28 110" stroke-dashoffset="${dashOffset - 160}"/>
          <path d="${L_PATH_WIDE}" fill="none" stroke="#2dd4bf" stroke-width="14" stroke-linecap="round" stroke-dasharray="56 32 34 44" stroke-dashoffset="${dashOffset}"/>
          <path d="${L_PATH_WIDE}" fill="none" stroke="#a78bfa" stroke-width="9" stroke-linecap="round" stroke-dasharray="36 74" stroke-dashoffset="${dashOffset - 60}"/>
          <path d="${LEAF_PATH}" fill="none" stroke="#34d399" stroke-width="12" stroke-linecap="round" stroke-dasharray="30 16" stroke-dashoffset="${dashOffset}"/>
          <path d="${LEAF_PATH}" fill="none" stroke="#fde047" stroke-width="6" stroke-linecap="round" stroke-dasharray="16 28" stroke-dashoffset="${-dashOffset}"/>
        </g>`;
      return wrapSvg("", "", customGroup);
    },
  },
  {
    file: "ml-05-sculpted-3d-blocks.gif",
    name: "Sculpted Tactile 3D",
    renderFrame(t) {
      const s = Math.sin(t * Math.PI * 2);
      const c = Math.cos(t * Math.PI * 2);
      const defs = `
        <linearGradient id="gAmber" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#fde047"/><stop offset="100%" stop-color="#d97706"/></linearGradient>
        <linearGradient id="gCoral" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#fb7185"/><stop offset="100%" stop-color="#be123c"/></linearGradient>
        <linearGradient id="gTeal" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#2dd4bf"/><stop offset="100%" stop-color="#0f766e"/></linearGradient>
        <linearGradient id="gOnyx" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#3f3f46"/><stop offset="100%" stop-color="#18181b"/></linearGradient>
      `;
      const body = `
        <rect width="${W}" height="${H}" fill="#0f766e"/>
        <circle cx="${62 + s * 10}" cy="${95 + c * 8}" r="64" fill="url(#gAmber)"/>
        <circle cx="${168 - c * 10}" cy="${165 + s * 12}" r="66" fill="url(#gCoral)"/>
        <rect x="${92 + s * 8}" y="${36 - c * 8}" width="78" height="92" rx="34" fill="url(#gOnyx)"/>
        <circle cx="${262 + c * 9}" cy="${152 - s * 10}" r="58" fill="url(#gTeal)"/>
        <rect x="${222 - s * 8}" y="${168 + c * 8}" width="96" height="74" rx="28" fill="url(#gAmber)"/>
        <circle cx="${274 + s * 6}" cy="${36 + c * 4}" r="26" fill="url(#gCoral)"/>
      `;
      return wrapSvg(body, defs);
    },
  },
  {
    file: "ml-06-amber-silk-ribbons.gif",
    name: "Molten Amber Ribbons",
    renderFrame(t) {
      const ph = t * Math.PI * 2;
      const defs = `
        <linearGradient id="moltenBg" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#facc15"/><stop offset="55%" stop-color="#f97316"/><stop offset="100%" stop-color="#c2410c"/></linearGradient>
        <linearGradient id="moltenWave" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#fef08a"/><stop offset="100%" stop-color="#ea580c"/></linearGradient>
      `;
      const y1 = 128 + Math.sin(ph) * 24;
      const y2 = 165 + Math.cos(ph) * 20;
      const body = `
        <rect width="${W}" height="${H}" fill="url(#moltenBg)"/>
        <path d="M -20 ${y1} Q 90 ${y1 - 45} 180 ${y1 + 10} T 340 ${y1 - 20} V 280 H -20 Z" fill="url(#moltenWave)" fill-opacity="0.78"/>
        <path d="M -20 ${y2} Q 100 ${y2 + 36} 200 ${y2 - 22} T 340 ${y2 + 12} V 280 H -20 Z" fill="#9a3412" fill-opacity="0.65"/>
        <ellipse cx="${160 + Math.cos(ph) * 40}" cy="${82 + Math.sin(ph) * 14}" rx="110" ry="34" fill="#fef9c3" fill-opacity="0.32"/>
      `;
      return wrapSvg(body, defs);
    },
  },
  {
    file: "ml-07-cobalt-ink-petals.gif",
    name: "Cerulean Ink Petals",
    renderFrame(t) {
      const a = t * 360;
      const body = `
        <rect width="${W}" height="${H}" fill="#082f49"/>
        <g transform="translate(114 140) rotate(${(a * 0.5).toFixed(1)})">
          <ellipse cx="0" cy="-42" rx="34" ry="56" fill="#0284c7"/>
          <ellipse cx="42" cy="18" rx="52" ry="34" fill="#38bdf8"/>
          <ellipse cx="-42" cy="24" rx="50" ry="32" fill="#0ea5e9"/>
          <ellipse cx="0" cy="48" rx="30" ry="44" fill="#7dd3fc" fill-opacity="0.85"/>
          <circle cx="0" cy="0" r="18" fill="#0c4a6e"/>
        </g>
        <g transform="translate(262 152) rotate(${(-a * 0.5).toFixed(1)})">
          <ellipse cx="0" cy="-36" rx="28" ry="48" fill="#38bdf8"/>
          <ellipse cx="32" cy="24" rx="44" ry="26" fill="#0284c7"/>
          <ellipse cx="-30" cy="20" rx="38" ry="24" fill="#7dd3fc"/>
          <circle cx="0" cy="0" r="14" fill="#082f49"/>
        </g>
        <circle cx="274" cy="36" r="24" fill="#38bdf8"/>
        <circle cx="278" cy="32" r="10" fill="#bae6fd"/>
      `;
      return wrapSvg(body);
    },
  },
  {
    file: "ml-08-bohr-atomic-lab.gif",
    name: "Bohr Atomic Physics",
    renderFrame(t) {
      const ph = t * Math.PI * 2;
      const e1x = 114 + Math.cos(ph) * 76;
      const e1y = 140 + Math.sin(ph) * 26;
      const e2x = 114 + Math.cos(-ph + 2) * 28;
      const e2y = 140 + Math.sin(-ph + 2) * 76;
      const e3x = 262 + Math.cos(ph + 1) * 34;
      const e3y = 152 + Math.sin(ph + 1) * 52;
      const body = `
        <rect width="${W}" height="${H}" fill="#06201f"/>
        <g transform="translate(114 140)">
          <ellipse rx="78" ry="28" transform="rotate(-24)" fill="none" stroke="#2dd4bf" stroke-width="3.5" opacity="0.75"/>
          <ellipse rx="78" ry="28" transform="rotate(36)" fill="none" stroke="#34d399" stroke-width="3.5" opacity="0.75"/>
          <ellipse rx="28" ry="76" transform="rotate(8)" fill="none" stroke="#fde047" stroke-width="3" opacity="0.65"/>
          <circle r="13" fill="#facc15"/>
          <circle r="6" fill="#ffffff" opacity="0.8"/>
        </g>
        <ellipse cx="262" cy="152" rx="38" ry="56" transform="rotate(-18 262 152)" fill="none" stroke="#38bdf8" stroke-width="3.5" opacity="0.78"/>
        <circle cx="${e1x.toFixed(1)}" cy="${e1y.toFixed(1)}" r="7" fill="#fef08a"/>
        <circle cx="${e2x.toFixed(1)}" cy="${e2y.toFixed(1)}" r="7" fill="#34d399"/>
        <circle cx="${e3x.toFixed(1)}" cy="${e3y.toFixed(1)}" r="6.5" fill="#7dd3fc"/>
        <circle cx="274" cy="36" r="${(16 + Math.sin(ph) * 3).toFixed(1)}" fill="#facc15"/>
      `;
      return wrapSvg(body);
    },
  },
  {
    file: "ml-09-harmonic-mathematics.gif",
    name: "Harmonic Mathematics",
    renderFrame(t) {
      const ph = t * Math.PI * 2;
      let wave1 = "M 10 140";
      let wave2 = "M 10 140";
      for (let x = 10; x <= 315; x += 8) {
        const yA = 142 + Math.sin(x * 0.045 + ph) * 44;
        const yB = 142 + Math.cos(x * 0.035 - ph) * 38;
        wave1 += ` L ${x} ${yA.toFixed(1)}`;
        wave2 += ` L ${x} ${yB.toFixed(1)}`;
      }
      let body = `<rect width="${W}" height="${H}" fill="#17151b"/>`;
      for (let gx = 20; gx < 310; gx += 22) {
        body += `<line x1="${gx}" y1="0" x2="${gx}" y2="${H}" stroke="#ffffff" stroke-opacity="0.08" stroke-width="1"/>`;
      }
      for (let gy = 20; gy < H; gy += 22) {
        body += `<line x1="0" y1="${gy}" x2="${W}" y2="${gy}" stroke="#ffffff" stroke-opacity="0.08" stroke-width="1"/>`;
      }
      body += `<path d="${wave1}" fill="none" stroke="#d9bc85" stroke-width="6" stroke-linecap="round"/>`;
      body += `<path d="${wave2}" fill="none" stroke="#38bdf8" stroke-width="5" stroke-linecap="round" opacity="0.88"/>`;
      body += `<text x="42" y="96" font-family="Georgia, serif" font-style="italic" font-size="30" fill="#facc15" opacity="0.9">π</text>`;
      body += `<text x="164" y="198" font-family="Georgia, serif" font-size="30" fill="#f4f0e8" opacity="0.88">∑</text>`;
      body += `<text x="242" y="218" font-family="Georgia, serif" font-style="italic" font-size="28" fill="#38bdf8" opacity="0.9">∫</text>`;
      body += `<circle cx="274" cy="36" r="20" fill="#d9bc85"/>`;
      return wrapSvg(body);
    },
  },
  {
    file: "ml-10-starlight-cosmos.gif",
    name: "Starlight Nebula",
    renderFrame(t) {
      const defs = `
        <radialGradient id="neb" cx="${(0.4 + 0.15 * Math.cos(t * Math.PI * 2)).toFixed(2)}" cy="0.45" r="0.7">
          <stop offset="0%" stop-color="#6d28d9" stop-opacity="0.85"/>
          <stop offset="55%" stop-color="#1e1b4b"/>
          <stop offset="100%" stop-color="#090714"/>
        </radialGradient>
      `;
      let body = `<rect width="${W}" height="${H}" fill="url(#neb)"/>`;
      // Constellation lines
      body += `<polyline points="42,200 54,78 114,148 182,78 190,202" fill="none" stroke="#a78bfa" stroke-width="2" opacity="0.55"/>`;
      body += `<polyline points="252,92 252,212 296,212" fill="none" stroke="#38bdf8" stroke-width="2" opacity="0.55"/>`;
      for (let i = 0; i < 36; i++) {
        const sx = 18 + hash(i, 3) * 290;
        const sy = 20 + hash(i, 6) * 215;
        const r = 1.2 + 2.1 * (0.5 + 0.5 * Math.sin(t * Math.PI * 2 + i * 0.9));
        const col = i % 3 === 0 ? "#fde047" : i % 3 === 1 ? "#e0e7ff" : "#7dd3fc";
        body += `<circle cx="${sx.toFixed(1)}" cy="${sy.toFixed(1)}" r="${r.toFixed(1)}" fill="${col}"/>`;
      }
      const mx = 10 + ((t * 340) % 330);
      const my = 220 - ((t * 210) % 210);
      body += `<line x1="${mx}" y1="${my}" x2="${mx - 28}" y2="${my + 18}" stroke="#fde047" stroke-width="3.5" stroke-linecap="round"/>`;
      body += `<circle cx="${mx}" cy="${my}" r="4.5" fill="#ffffff"/>`;
      return wrapSvg(body, defs);
    },
  },
  {
    file: "ml-11-champagne-liquid-gold.gif",
    name: "Champagne Liquid Gold",
    renderFrame(t) {
      const shift = Math.round(-220 + t * 560);
      const defs = `
        <linearGradient id="goldBase" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#2c2519"/>
          <stop offset="50%" stop-color="#6b5634"/>
          <stop offset="100%" stop-color="#191611"/>
        </linearGradient>
        <linearGradient id="goldSweep" x1="0" y1="0" x2="1" y2="0.4">
          <stop offset="0%" stop-color="#d9bc85" stop-opacity="0"/>
          <stop offset="45%" stop-color="#f4f0e8" stop-opacity="0.95"/>
          <stop offset="55%" stop-color="#d9bc85" stop-opacity="0.98"/>
          <stop offset="100%" stop-color="#d9bc85" stop-opacity="0"/>
        </linearGradient>
      `;
      const body = `
        <rect width="${W}" height="${H}" fill="url(#goldBase)"/>
        <rect x="${shift}" y="-20" width="180" height="300" transform="skewX(-24)" fill="url(#goldSweep)"/>
        <path d="${M_PATH_COMPACT}" fill="none" stroke="#f4f0e8" stroke-opacity="0.28" stroke-width="3"/>
        <path d="${L_PATH_WIDE}" fill="none" stroke="#d9bc85" stroke-opacity="0.35" stroke-width="3"/>
      `;
      return wrapSvg(body, defs);
    },
  },
  {
    file: "ml-12-pixel-arcade-blocks.gif",
    name: "Retro Pixel Synth",
    renderFrame(t) {
      const pal = ["#f43f5e", "#facc15", "#2dd4bf", "#38bdf8", "#a78bfa", "#4ade80", "#fb923c"];
      let body = `<rect width="${W}" height="${H}" fill="#18181b"/>`;
      const s = 16;
      let n = 0;
      for (let y = 0; y < H; y += s) {
        for (let x = 0; x < W; x += s) {
          const step = Math.floor(t * 7 + hash(x, y) * 7);
          const col = pal[(n + step) % pal.length];
          const sz = 11 + Math.round(3 * Math.sin(t * Math.PI * 2 + n * 0.4));
          const pad = (s - sz) / 2;
          body += `<rect x="${(x + pad).toFixed(1)}" y="${(y + pad).toFixed(1)}" width="${sz}" height="${sz}" rx="2.5" fill="${col}"/>`;
          n++;
        }
      }
      return wrapSvg(body);
    },
  },
];

async function renderPngBuffer(svgString) {
  return sharp(Buffer.from(svgString)).png().toBuffer();
}

function encodeGifWithFfmpeg(pngBuffers, outPath, fps = FPS) {
  return new Promise((resolve, reject) => {
    const args = [
      "-y",
      "-f",
      "image2pipe",
      "-framerate",
      String(fps),
      "-c:v",
      "png",
      "-i",
      "-",
      "-vf",
      "split[s0][s1];[s0]palettegen=max_colors=128:reserve_transparent=1:stats_mode=diff[p];[s1][p]paletteuse=alpha_threshold=128:dither=bayer:bayer_scale=3",
      outPath,
    ];
    const ff = spawn("ffmpeg", args, { stdio: ["pipe", "ignore", "pipe"] });
    let stderr = "";
    ff.stderr.on("data", (d) => (stderr += d.toString()));
    ff.on("close", (code) => {
      if (code === 0) resolve();
      else reject(new Error(`ffmpeg exited ${code}: ${stderr.slice(-500)}`));
    });
    for (const buf of pngBuffers) {
      ff.stdin.write(buf);
    }
    ff.stdin.end();
  });
}

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const masterFrames = [];

  for (const theme of THEMES) {
    const frames = [];
    for (let f = 0; f < FRAMES_PER_GIF; f++) {
      const t = f / FRAMES_PER_GIF;
      const svg = theme.renderFrame(t);
      const png = await renderPngBuffer(svg);
      frames.push(png);
    }
    const outPath = path.join(OUT_DIR, theme.file);
    await encodeGifWithFfmpeg(frames, outPath, FPS);
    // Pick ~10 frames from each theme to assemble the combined morph showcase GIF
    for (let f = 0; f < frames.length; f += 2) {
      masterFrames.push(frames[f]);
    }
    const sizeKb = Math.round(fs.statSync(outPath).size / 1024);
    console.log(`Generated ${theme.file} (${sizeKb} KB)`);
  }

  const masterPath = path.join(OUT_DIR, "ml-brand-showcase.gif");
  await encodeGifWithFfmpeg(masterFrames, masterPath, 10);
  const masterKb = Math.round(fs.statSync(masterPath).size / 1024);
  console.log(`Generated ml-brand-showcase.gif (${masterKb} KB)`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

"use client";

import { useEffect, useRef, useState } from "react";
import { Volume2, VolumeX } from "lucide-react";
import { playSoothingChime, setAmbientSoundEnabled, unlockIosAudio } from "@/lib/ui-sound";
import { landingSnakeBridge } from "@/lib/landing-snake-bridge";

const FOOD_SVG_SOURCES: readonly string[] = [
  // Cute Red Ladybug
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 36 36"><path d="M9 12L4 9M9 18H3M9 24L4 27M27 12L32 9M27 18H33M27 24L32 27" stroke="#f87171" stroke-width="2.1" stroke-linecap="round"/><ellipse cx="18" cy="20" rx="9" ry="10" fill="#ef4444"/><path d="M18 10V30" stroke="#18181b" stroke-width="1.6"/><circle cx="14" cy="17" r="1.8" fill="#18181b"/><circle cx="22" cy="17" r="1.8" fill="#18181b"/><circle cx="13.5" cy="24" r="1.6" fill="#18181b"/><circle cx="22.5" cy="24" r="1.6" fill="#18181b"/><circle cx="18" cy="9" r="4.5" fill="#18181b"/><circle cx="16.3" cy="8.2" r="1" fill="#ffffff"/><circle cx="19.7" cy="8.2" r="1" fill="#ffffff"/></svg>`,
  // Golden Honeybee
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 36 36"><ellipse cx="12" cy="12" rx="6" ry="4" transform="rotate(-25 12 12)" fill="#bae6fd" opacity="0.88"/><ellipse cx="24" cy="12" rx="6" ry="4" transform="rotate(25 24 12)" fill="#bae6fd" opacity="0.88"/><ellipse cx="18" cy="21" rx="7.5" ry="9" fill="#facc15"/><rect x="11.2" y="17" width="13.6" height="2.4" rx="1.2" fill="#18181b"/><rect x="11.6" y="22.5" width="12.8" height="2.4" rx="1.2" fill="#18181b"/><circle cx="15.5" cy="14.5" r="1.2" fill="#18181b"/><circle cx="20.5" cy="14.5" r="1.2" fill="#18181b"/></svg>`,
  // Glowing Emerald Firefly
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 36 36"><path d="M14 9L10 4M22 9L26 4" stroke="#34d399" stroke-width="1.8" stroke-linecap="round"/><ellipse cx="11" cy="18" rx="6" ry="3.6" transform="rotate(-35 11 18)" fill="#a7f3d0" opacity="0.82"/><ellipse cx="25" cy="18" rx="6" ry="3.6" transform="rotate(35 25 18)" fill="#a7f3d0" opacity="0.82"/><ellipse cx="18" cy="16" rx="5.2" ry="6.5" fill="#10b981"/><ellipse cx="18" cy="25" rx="4.5" ry="4.8" fill="#fde047"/><circle cx="16" cy="12.5" r="1.1" fill="#09090b"/><circle cx="20" cy="12.5" r="1.1" fill="#09090b"/></svg>`,
  // Sky-Violet Butterfly
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 36 36"><ellipse cx="11" cy="14" rx="7.5" ry="6.5" fill="#a78bfa"/><ellipse cx="25" cy="14" rx="7.5" ry="6.5" fill="#a78bfa"/><ellipse cx="12" cy="23.5" rx="5.5" ry="4.5" fill="#38bdf8"/><ellipse cx="24" cy="23.5" rx="5.5" ry="4.5" fill="#38bdf8"/><circle cx="10.5" cy="13.5" r="2" fill="#fde047"/><circle cx="25.5" cy="13.5" r="2" fill="#fde047"/><rect x="16.5" y="10" width="3" height="16" rx="1.5" fill="#18181b"/><path d="M17 10L13 5M19 10L23 5" stroke="#e4e4e7" stroke-width="1.6" stroke-linecap="round"/></svg>`,
  // Crisp Red Apple
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 36 36"><path d="M18 11C18 8 20 6 22.5 5" stroke="#a16207" stroke-width="2.2" stroke-linecap="round"/><ellipse cx="22.5" cy="8.5" rx="4.2" ry="2.2" transform="rotate(-20 22.5 8.5)" fill="#22c55e"/><path d="M18 11.5C13 9.5 7 13 7 19.5C7 26.5 12 31 16 30.5C17.2 30.3 18.8 30.3 20 30.5C24 31 29 26.5 29 19.5C29 13 23 9.5 18 11.5Z" fill="#f43f5e"/><ellipse cx="12.5" cy="16.5" rx="2" ry="3.8" transform="rotate(-18 12.5 16.5)" fill="#ffe4e6" opacity="0.65"/></svg>`,
  // Cute Strawberry
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 36 36"><path d="M18 10C12 10 8.5 14 9.5 20.5C10.5 26.5 14.5 31 18 31C21.5 31 25.5 26.5 26.5 20.5C27.5 14 24 10 18 10Z" fill="#fb7185"/><path d="M11 11.5L15 8L18 11L21 8L25 11.5L18 13Z" fill="#4ade80"/><circle cx="14.5" cy="17.5" r="1.1" fill="#fef08a"/><circle cx="21.5" cy="17.5" r="1.1" fill="#fef08a"/><circle cx="18" cy="22" r="1.1" fill="#fef08a"/><circle cx="15" cy="25.5" r="1" fill="#fef08a"/><circle cx="21" cy="25.5" r="1" fill="#fef08a"/></svg>`,
];

type SheetKind =
  | "chem-atom"
  | "chem-formula"
  | "chem-reaction"
  | "java"
  | "java-oop"
  | "computer"
  | "ds"
  | "algo"
  | "physics"
  | "maths"
  | "geometry"
  | "optics";

interface SheetSpec {
  subject: string;
  chapter: string;
  x: number;
  y: number;
  angle: number;
  kind: SheetKind;
}

const sheets: SheetSpec[] = [
  { subject: "Chemistry", chapter: "Atomic Structure · Bohr", x: 0.06, y: 0.2, angle: -13, kind: "chem-atom" },
  { subject: "Dalal Chem", chapter: "Formulas & Valency", x: 0.94, y: 0.2, angle: 14, kind: "chem-formula" },
  { subject: "Chem Eqns", chapter: "Balanced Reactions", x: 0.09, y: 0.81, angle: -11, kind: "chem-reaction" },
  { subject: "Java", chapter: "class Student { }", x: 0.91, y: 0.81, angle: 12, kind: "java" },
  { subject: "Computer", chapter: "Binary Trees", x: 0.3, y: 0.12, angle: -8, kind: "computer" },
  { subject: "Algorithms", chapter: "O(log n) Search", x: 0.7, y: 0.12, angle: 9, kind: "algo" },
  { subject: "Java OOP", chapter: "Inheritance & Streams", x: 0.95, y: 0.52, angle: -9, kind: "java-oop" },
  { subject: "Data Structs", chapter: "Linked Lists & Maps", x: 0.68, y: 0.89, angle: 8, kind: "ds" },
  { subject: "Physics", chapter: "Wave & Heat", x: 0.04, y: 0.52, angle: 15, kind: "physics" },
  { subject: "Mathematics", chapter: "Harmonics", x: 0.32, y: 0.89, angle: -12, kind: "maths" },
  { subject: "Geometry", chapter: "Plane Figures", x: 0.82, y: 0.14, angle: 11, kind: "geometry" },
  { subject: "Optics", chapter: "Light & Lenses", x: 0.18, y: 0.14, angle: -7, kind: "optics" },
];

const COVER_PALETTES: Array<{ bg: string; ink: string; accent: string }> = [
  { bg: "#fff7ed", ink: "#431407", accent: "#ea580c" }, // Dalal Atomic Structure - Classic Crisp Cream + Saffron
  { bg: "#fefce8", ink: "#422006", accent: "#ca8a04" }, // Dalal Formulas - Warm Parchment Amber
  { bg: "#fef2f2", ink: "#450a0a", accent: "#dc2626" }, // Dalal Reactions - Analytical Crimson
  { bg: "#18181b", ink: "#fafafa", accent: "#f59e0b" }, // Java - Onyx Gold
  { bg: "#27272a", ink: "#fafafa", accent: "#a1a1aa" }, // Computer - Obsidian Slate
  { bg: "#ecfdf5", ink: "#064e3b", accent: "#10b981" }, // Algorithms - Emerald Ink
  { bg: "#18181b", ink: "#fafafa", accent: "#facc15" }, // Java OOP - Champagne Gold
  { bg: "#1c1917", ink: "#f5f5f4", accent: "#d97706" }, // Data Structs - Warm Bronze
  { bg: "#fafaf9", ink: "#18181b", accent: "#52525b" }, // Physics - Graphite Stone
  { bg: "#fef3c7", ink: "#78350f", accent: "#d97706" }, // Mathematics - Ochre Paper
  { bg: "#27272a", ink: "#f4f4f5", accent: "#e11d48" }, // Geometry - Charcoal Crimson
  { bg: "#f8fafc", ink: "#09090b", accent: "#10b981" }, // Optics - Pearl Emerald
];

// Sprite padding allows baked-in high-DPI soft shadow so runtime draw uses 1 GPU-friendly blit per sheet
const SPRITE_PAD = 18;
const CARD_W = 144;
const CARD_H = 184;

function drawPlate(ctx: CanvasRenderingContext2D, spec: SheetSpec, index: number) {
  const pal = COVER_PALETTES[index % COVER_PALETTES.length];

  // Crisp page shadow baked once at setup -> zero per-frame shadowBlur cost
  ctx.save();
  ctx.shadowColor = "rgba(2, 6, 23, 0.28)";
  ctx.shadowBlur = 14;
  ctx.shadowOffsetY = 6;
  ctx.fillStyle = pal.bg;
  ctx.fillRect(-CARD_W / 2, -CARD_H / 2, CARD_W, CARD_H);
  ctx.restore();

  // Subtle card border + accent spine rule (Dalal simplified textbook style)
  ctx.strokeStyle = "rgba(15, 23, 42, 0.14)";
  ctx.lineWidth = 1;
  ctx.strokeRect(-CARD_W / 2, -CARD_H / 2, CARD_W, CARD_H);

  ctx.fillStyle = pal.accent;
  ctx.fillRect(-CARD_W / 2, -CARD_H / 2, CARD_W, 4);

  ctx.fillStyle = pal.ink;
  ctx.strokeStyle = pal.accent;
  ctx.font = "600 7.5px monospace";
  ctx.fillText(
    spec.kind.startsWith("chem") ? "SIMPLIFIED ICSE CHEM" : "MINDORA",
    -60,
    -73
  );
  ctx.font = "700 18px Georgia, serif";
  ctx.fillText(spec.subject, -60, -49, 122);
  ctx.lineWidth = 1;

  if (spec.kind === "chem-atom") {
    // Dalal Atomic Structure: Nucleus + K, L, M Bohr shells + electrons
    ctx.beginPath();
    ctx.fillStyle = pal.accent;
    ctx.arc(0, 6, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 6.5px monospace";
    ctx.fillText("11p", -6, 8);

    [19, 32, 45].forEach((r, shellIdx) => {
      ctx.beginPath();
      ctx.strokeStyle = pal.accent;
      ctx.lineWidth = 0.9;
      ctx.arc(0, 6, r, 0, Math.PI * 2);
      ctx.stroke();

      const electrons = shellIdx === 0 ? 2 : shellIdx === 1 ? 8 : 1;
      ctx.fillStyle = pal.ink;
      for (let e = 0; e < electrons; e++) {
        const theta = (e / electrons) * Math.PI * 2 + shellIdx * 0.4;
        ctx.beginPath();
        ctx.arc(Math.cos(theta) * r, 6 + Math.sin(theta) * r, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
    });
    ctx.fillStyle = pal.ink;
    ctx.font = "600 8.5px monospace";
    ctx.fillText("Na (2, 8, 1)", -30, -24);
  } else if (spec.kind === "chem-formula") {
    // Dalal Chemical Formulas & Criss-Cross Valency table
    ctx.font = "600 11px monospace";
    [
      "H2SO4   Ca(OH)2",
      "Al2(SO4)3  Fe2O3",
      "----------------",
      "Ca2+   X   Cl1-",
      "  =>   CaCl2",
    ].forEach((line, i) => ctx.fillText(line, -60, -18 + i * 15, 122));
  } else if (spec.kind === "chem-reaction") {
    // Balanced Equations & Stoichiometry
    ctx.font = "600 10px monospace";
    [
      "2H2 + O2 -> 2H2O",
      "Zn + 2HCl ->",
      "  ZnCl2 + H2(g)",
      "CuO + H2 ->",
      "  Cu + H2O (Δ)",
    ].forEach((line, i) => ctx.fillText(line, -60, -18 + i * 15, 122));
  } else if (spec.kind === "java") {
    ctx.font = "11px monospace";
    [
      "public class Main {",
      "  for (int i=0; i<5;",
      "       i++) solve(i);",
      "}",
    ].forEach((line, i) => ctx.fillText(line, -61, -18 + i * 16, 122));
  } else if (spec.kind === "java-oop") {
    ctx.font = "10.5px monospace";
    [
      "class Exam extends",
      "  Assessment {",
      "  double score() {",
      "    return 100.0;",
      "  }",
      "}",
    ].forEach((line, i) => ctx.fillText(line, -61, -22 + i * 13, 122));
  } else if (spec.kind === "computer") {
    for (let depth = 0; depth < 4; depth++) {
      for (let j = 0; j < 2 ** depth; j++) {
        const x = ((j + 0.5) * 120) / 2 ** depth - 60;
        const y = depth * 18 - 22;
        if (depth) {
          const parent = ((Math.floor(j / 2) + 0.5) * 120) / 2 ** (depth - 1) - 60;
          ctx.beginPath();
          ctx.moveTo(parent, y - 18);
          ctx.lineTo(x, y);
          ctx.stroke();
        }
        ctx.beginPath();
        ctx.arc(x, y, 2.8, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else if (spec.kind === "ds") {
    for (let k = 0; k < 4; k++) {
      const bx = -58 + k * 31;
      ctx.strokeRect(bx, -14, 22, 22);
      ctx.fillText(String((k + 1) * 12), bx + 5, 1);
      if (k < 3) {
        ctx.beginPath();
        ctx.moveTo(bx + 22, -3);
        ctx.lineTo(bx + 31, -3);
        ctx.stroke();
      }
    }
  } else if (spec.kind === "algo") {
    ctx.beginPath();
    for (let j = 0; j <= 40; j++) {
      const t = j / 40;
      const x = -58 + t * 116;
      const y = 34 - Math.log2(1 + t * 7) * 18;
      if (!j) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  } else {
    for (let i = 0; i < 10; i++) {
      ctx.beginPath();
      for (let j = 0; j <= 50; j++) {
        const t = j / 50;
        const a = t * Math.PI * 2;
        let x = 0;
        let y = 0;
        if (index % 3 === 0) {
          x = (t - 0.5) * 114;
          y = Math.sin(a * 1.6 + i * 0.28) * 20 + i * 1.6;
        } else if (index % 3 === 1) {
          x = Math.cos(a) * 46 * Math.cos(i * 0.16) - Math.sin(a) * 17 * Math.sin(i * 0.16);
          y = Math.cos(a) * 46 * Math.sin(i * 0.16) + Math.sin(a) * 17 * Math.cos(i * 0.16);
        } else {
          x = (t - 0.5) * 98;
          y = Math.sin(t * Math.PI) * Math.cos(i * 0.25) * 40 + x * 0.32;
        }
        if (!j) ctx.moveTo(x, y + 4);
        else ctx.lineTo(x, y + 4);
      }
      ctx.stroke();
    }
  }

  ctx.fillStyle = pal.accent;
  ctx.fillRect(-60, 58, 120, 1);
  ctx.fillStyle = pal.ink;
  ctx.font = "italic 10px Georgia, serif";
  ctx.fillText(spec.chapter, -60, 77, 100);
  ctx.font = "600 8px monospace";
  ctx.fillText(String(index + 1).padStart(2, "0"), 46, 77);
}

export function FloatingPages() {
  const [sound, setSound] = useState(true);
  const soundRef = useRef(true);
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const hero = canvas?.closest<HTMLElement>(".lg-folio");
    const ctx = canvas?.getContext("2d", { alpha: true, desynchronized: true });
    if (!canvas || !hero || !ctx) return;

    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    const dpr = Math.min(1.5, window.devicePixelRatio || 1);
    const spriteW = Math.ceil((CARD_W + SPRITE_PAD * 2) * dpr);
    const spriteH = Math.ceil((CARD_H + SPRITE_PAD * 2) * dpr);

    const plates = sheets.map((spec, i) => {
      const offscreen = document.createElement("canvas");
      offscreen.width = spriteW;
      offscreen.height = spriteH;
      const ink = offscreen.getContext("2d")!;
      ink.scale(dpr, dpr);
      ink.translate((CARD_W + SPRITE_PAD * 2) / 2, (CARD_H + SPRITE_PAD * 2) / 2);
      drawPlate(ink, spec, i);
      return {
        offscreen,
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        vr: 0,
        r: 0,
        digested: false,
        eatenAt: 0,
        eatenUntil: 0,
        biteCooldownUntil: 0,
        scaleOverride: 1,
      };
    });

    const foodSprites = FOOD_SVG_SOURCES.map((svgText) => {
      const img = new Image();
      img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgText)}`;
      return img;
    });

    let frame = 0;
    let visible = true;
    let width = 0;
    let height = 0;
    let lastTime = 0;
    let elapsedSec = 0;
    let lastHoverChime = 0;
    let chompFlashUntil = 0;
    let eatMouthStartSec = -10;
    let eatMouthUntilSec = -10;
    let headAngle = 0;

    // ── Background Ambient Snake Game State (renders BEHIND floating textbook sheets & title) ──
    interface GridCell {
      x: number;
      y: number;
    }
    let snakeCols = 32;
    let snakeRows = 20;
    let snakeCell = 28;
    let snakeBody: GridCell[] = [];
    let prevHead: GridCell = { x: 8, y: 10 };
    let snakeDir: GridCell = { x: 1, y: 0 };
    let queuedDir: GridCell | null = null;
    let food: GridCell = { x: 18, y: 10 };
    let foodKind = 0;
    let snakeStepAccum = 0;
    let manualControlUntil = 0;
    let pointerGoal: { col: number; row: number; until: number } | null = null;
    const SNAKE_STEP_SEC = 0.12;

    function spawnFood(cols: number, rows: number, occupied: GridCell[]): GridCell {
      foodKind = (foodKind + 1 + Math.floor(Math.random() * (FOOD_SVG_SOURCES.length - 1))) % FOOD_SVG_SOURCES.length;
      for (let attempt = 0; attempt < 40; attempt++) {
        const fx = Math.floor(Math.random() * cols);
        const fy = Math.floor(Math.random() * rows);
        if (!occupied.some((c) => c.x === fx && c.y === fy)) {
          return { x: fx, y: fy };
        }
      }
      return { x: Math.floor(cols / 2), y: Math.floor(rows / 2) };
    }

    function resetSnake(w: number, h: number) {
      snakeCell = w < 640 ? 22 : 28;
      snakeCols = Math.max(10, Math.floor(w / snakeCell));
      snakeRows = Math.max(10, Math.floor(h / snakeCell));
      const sy = Math.max(2, Math.floor(snakeRows * 0.62));
      const sx = Math.max(5, Math.floor(snakeCols * 0.25));
      snakeBody = [
        { x: sx, y: sy },
        { x: sx - 1, y: sy },
        { x: sx - 2, y: sy },
        { x: sx - 3, y: sy },
        { x: sx - 4, y: sy },
      ];
      prevHead = { ...snakeBody[0] };
      snakeDir = { x: 1, y: 0 };
      queuedDir = null;
      food = spawnFood(snakeCols, snakeRows, snakeBody);
      snakeStepAccum = 0;
    }

    function pickAutoPilotDir(): GridCell {
      const head = snakeBody[0];
      const candidates: GridCell[] = [
        { x: 1, y: 0 },
        { x: -1, y: 0 },
        { x: 0, y: 1 },
        { x: 0, y: -1 },
      ];
      const safe = candidates.filter((d) => {
        if (d.x === -snakeDir.x && d.y === -snakeDir.y) return false;
        const nx = head.x + d.x;
        const ny = head.y + d.y;
        if (nx < 0 || nx >= snakeCols || ny < 0 || ny >= snakeRows) return false;
        // Tail will vacate unless growing
        return !snakeBody.slice(0, -1).some((seg) => seg.x === nx && seg.y === ny);
      });
      if (safe.length === 0) return snakeDir;

      const nowPerf = performance.now();
      const target =
        pointerGoal && nowPerf <= pointerGoal.until
          ? { x: pointerGoal.col, y: pointerGoal.row }
          : food;

      // Steer smoothly toward user's cursor (or food when idle) while avoiding collisions
      safe.sort((a, b) => {
        const ax = head.x + a.x;
        const ay = head.y + a.y;
        const bx = head.x + b.x;
        const by = head.y + b.y;
        const distA = Math.abs(ax - target.x) + Math.abs(ay - target.y);
        const distB = Math.abs(bx - target.x) + Math.abs(by - target.y);
        const keepMomentumA = a.x === snakeDir.x && a.y === snakeDir.y ? -0.2 : 0;
        const keepMomentumB = b.x === snakeDir.x && b.y === snakeDir.y ? -0.2 : 0;
        return distA + keepMomentumA - (distB + keepMomentumB);
      });
      return safe[0];
    }

    function stepSnake(dtSec: number) {
      if (snakeBody.length === 0) return;
      snakeStepAccum += dtSec;
      while (snakeStepAccum >= SNAKE_STEP_SEC) {
        snakeStepAccum -= SNAKE_STEP_SEC;
        const nowPerf = performance.now();
        if (queuedDir) {
          if (!(queuedDir.x === -snakeDir.x && queuedDir.y === -snakeDir.y)) {
            snakeDir = queuedDir;
          }
          queuedDir = null;
        } else if (nowPerf > manualControlUntil) {
          snakeDir = pickAutoPilotDir();
        }

        const head = snakeBody[0];
        prevHead = { ...head };
        const nextX = head.x + snakeDir.x;
        const nextY = head.y + snakeDir.y;

        const outOfBounds = nextX < 0 || nextX >= snakeCols || nextY < 0 || nextY >= snakeRows;
        const hitSelf = snakeBody.slice(0, -1).some((s) => s.x === nextX && s.y === nextY);
        if (outOfBounds || hitSelf || snakeBody.length > 26) {
          resetSnake(width, height);
          return;
        }

        const nextHead = { x: nextX, y: nextY };
        const ateFood = nextX === food.x && nextY === food.y;
        snakeBody.unshift(nextHead);
        if (ateFood) {
          eatMouthStartSec = elapsedSec;
          eatMouthUntilSec = elapsedSec + 0.42;
          food = spawnFood(snakeCols, snakeRows, snakeBody);
          if (soundRef.current) {
            playSoothingChime("gust", snakeBody.length);
          }
        } else {
          snakeBody.pop();
        }
      }
    }

    function getSnakeHeadTailPx() {
      if (snakeBody.length === 0 || width === 0 || height === 0) {
        return { hx: -999, hy: -999, tx: width * 0.5, ty: height * 0.5 };
      }
      const offsetX = (width - snakeCols * snakeCell) / 2;
      const offsetY = (height - snakeRows * snakeCell) / 2;
      const interp = reduced.matches ? 1 : Math.min(1, snakeStepAccum / SNAKE_STEP_SEC);
      const head = snakeBody[0];
      const tail = snakeBody[snakeBody.length - 1];
      return {
        hx: offsetX + (prevHead.x + (head.x - prevHead.x) * interp + 0.5) * snakeCell,
        hy: offsetY + (prevHead.y + (head.y - prevHead.y) * interp + 0.5) * snakeCell,
        tx: offsetX + (tail.x + 0.5) * snakeCell,
        ty: offsetY + (tail.y + 0.5) * snakeCell,
      };
    }

    function drawBackgroundSnake() {
      if (!ctx || snakeBody.length === 0 || width === 0 || height === 0) return;
      const isLightTheme = document.documentElement.getAttribute("data-theme") === "light";
      const offsetX = (width - snakeCols * snakeCell) / 2;
      const offsetY = (height - snakeRows * snakeCell) / 2;
      const interp = reduced.matches ? 1 : Math.min(1, snakeStepAccum / SNAKE_STEP_SEC);

      ctx.save();

      // Subtle architectural dot grid behind everything
      ctx.fillStyle = isLightTheme ? "rgba(9, 9, 11, 0.055)" : "rgba(255, 255, 255, 0.04)";
      for (let gx = 0; gx <= snakeCols; gx += 2) {
        for (let gy = 0; gy <= snakeRows; gy += 2) {
          ctx.beginPath();
          ctx.arc(offsetX + gx * snakeCell, offsetY + gy * snakeCell, 1.1, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Colored Cute Insect / Food Sprite (pre-baked SVG)
      const fx = offsetX + (food.x + 0.5) * snakeCell;
      const fy = offsetY + (food.y + 0.5) * snakeCell;
      const pulse = 1 + Math.sin(elapsedSec * 4.5) * 0.08;
      const wobble = Math.sin(elapsedSec * 6.2) * 0.12;
      ctx.beginPath();
      ctx.arc(fx, fy, snakeCell * 0.52 * pulse, 0, Math.PI * 2);
      ctx.fillStyle = isLightTheme ? "rgba(16, 185, 129, 0.14)" : "rgba(250, 204, 21, 0.14)";
      ctx.fill();

      const foodImg = foodSprites[foodKind];
      const foodSize = snakeCell * 0.96 * pulse;
      if (foodImg && foodImg.complete && foodImg.naturalWidth > 0) {
        ctx.save();
        ctx.translate(fx, fy);
        ctx.rotate(wobble);
        ctx.drawImage(foodImg, -foodSize / 2, -foodSize / 2, foodSize, foodSize);
        ctx.restore();
      } else {
        ctx.beginPath();
        ctx.arc(fx, fy, snakeCell * 0.24 * pulse, 0, Math.PI * 2);
        ctx.fillStyle = isLightTheme ? "rgba(5, 150, 105, 0.72)" : "rgba(250, 204, 21, 0.78)";
        ctx.fill();
      }

      // Smoothly interpolated snake path from tail to interpolated head
      const head = snakeBody[0];
      const interpHeadX = offsetX + (prevHead.x + (head.x - prevHead.x) * interp + 0.5) * snakeCell;
      const interpHeadY = offsetY + (prevHead.y + (head.y - prevHead.y) * interp + 0.5) * snakeCell;

      // Sync snake head coordinate with Liquid Type Hero text controller
      landingSnakeBridge.x = interpHeadX;
      landingSnakeBridge.y = interpHeadY;
      landingSnakeBridge.active = visible && !reduced.matches;
      if (
        landingSnakeBridge.active &&
        Math.abs(interpHeadX - width * 0.5) < Math.min(width * 0.45, 580) &&
        Math.abs(interpHeadY - height * 0.46) < 260
      ) {
        landingSnakeBridge.wake?.();
      }

      for (let idx = snakeBody.length - 1; idx >= 0; idx--) {
        const seg = snakeBody[idx];
        const px = idx === 0 ? interpHeadX : offsetX + (seg.x + 0.5) * snakeCell;
        const py = idx === 0 ? interpHeadY : offsetY + (seg.y + 0.5) * snakeCell;
        const t = 1 - idx / snakeBody.length;
        // Swallowed paper digest bulge traveling from head -> tail
        let digestBulge = 0;
        for (let k = 0; k < plates.length; k++) {
          const pl = plates[k];
          if (!pl.digested) continue;
          const progress = Math.max(0, Math.min(1, (elapsedSec - pl.eatenAt) / Math.max(0.1, pl.eatenUntil - pl.eatenAt)));
          const bulgeIdx = progress * (snakeBody.length - 1);
          const distSeg = Math.abs(idx - bulgeIdx);
          if (distSeg < 1.25) digestBulge = Math.max(digestBulge, (1 - distSeg / 1.25) * 0.45);
        }
        const rad = snakeCell * (0.24 + t * 0.16 + digestBulge);
        const alpha = 0.08 + t * (isLightTheme ? 0.28 : 0.34) + digestBulge * 0.4;

        ctx.beginPath();
        ctx.arc(px, py, rad, 0, Math.PI * 2);
        ctx.fillStyle = isLightTheme
          ? `rgba(180, 83, 9, ${alpha.toFixed(3)})`
          : `rgba(250, 204, 21, ${alpha.toFixed(3)})`;
        ctx.fill();
      }

      // Expressive Serpent Head + Animated Open/Close Eating Mouth + Forked Tongue
      const targetAngle = Math.atan2(snakeDir.y, snakeDir.x);
      let angleDelta = targetAngle - headAngle;
      while (angleDelta > Math.PI) angleDelta -= Math.PI * 2;
      while (angleDelta < -Math.PI) angleDelta += Math.PI * 2;
      headAngle += angleDelta * 0.32;

      const distToFood = Math.hypot(fx - interpHeadX, fy - interpHeadY);
      const approachGape =
        distToFood < snakeCell * 1.65
          ? Math.max(0, Math.min(0.85, (1 - distToFood / (snakeCell * 1.65)) * 1.05))
          : 0;
      let biteGape = 0;
      if (elapsedSec >= eatMouthStartSec && elapsedSec <= eatMouthUntilSec) {
        const p = (elapsedSec - eatMouthStartSec) / Math.max(0.05, eatMouthUntilSec - eatMouthStartSec);
        biteGape = Math.sin(p * Math.PI);
      } else if (elapsedSec < chompFlashUntil) {
        const p = Math.max(0, Math.min(1, (chompFlashUntil - elapsedSec) / 0.3));
        biteGape = Math.sin(p * Math.PI);
      }
      const gape = Math.max(approachGape, biteGape);

      const hR = snakeCell * (0.56 + gape * 0.08);
      const hW = snakeCell * 0.44;
      const jawOpenRad = gape * 0.56;

      ctx.save();
      ctx.translate(interpHeadX, interpHeadY);
      ctx.rotate(headAngle);

      // Flicking forked coral tongue when eating or periodically breathing
      const periodicTongue = gape < 0.08 && (elapsedSec % 3.4) < 0.26;
      if (gape > 0.12 || periodicTongue) {
        const flickLen = hR * (0.75 + Math.sin(elapsedSec * 28) * 0.16 + gape * 0.38);
        ctx.strokeStyle = "#fb7185";
        ctx.lineWidth = Math.max(1.4, snakeCell * 0.055);
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(hR * 0.38, 0);
        ctx.lineTo(flickLen, 0);
        ctx.lineTo(flickLen + hR * 0.18, -hW * 0.16);
        ctx.moveTo(flickLen, 0);
        ctx.lineTo(flickLen + hR * 0.18, hW * 0.16);
        ctx.stroke();
      }

      // Dark inner mouth cavity when jaws open
      if (jawOpenRad > 0.04) {
        ctx.fillStyle = isLightTheme ? "#450a0a" : "#2b0b12";
        ctx.beginPath();
        ctx.moveTo(-hR * 0.1, 0);
        ctx.arc(0, 0, hR * 0.92, -jawOpenRad, jawOpenRad);
        ctx.closePath();
        ctx.fill();
      }

      const headFill = isLightTheme ? "rgba(217, 119, 6, 0.92)" : "rgba(250, 204, 21, 0.94)";
      const jawShade = isLightTheme ? "rgba(180, 83, 9, 0.94)" : "rgba(234, 179, 8, 0.92)";

      // Lower jaw (swings down on open)
      ctx.save();
      ctx.rotate(jawOpenRad);
      ctx.fillStyle = jawShade;
      ctx.beginPath();
      ctx.moveTo(-hR * 0.72, 0);
      ctx.bezierCurveTo(-hR * 0.52, hW * 1.15, hR * 0.38, hW * 0.92, hR * 0.94, 0.5);
      ctx.lineTo(-hR * 0.4, 0);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      // Upper jaw / serpent snout (swings up on open)
      ctx.save();
      ctx.rotate(-jawOpenRad);
      ctx.fillStyle = headFill;
      ctx.beginPath();
      ctx.moveTo(-hR * 0.72, 0);
      ctx.bezierCurveTo(-hR * 0.52, -hW * 1.18, hR * 0.38, -hW * 0.92, hR * 0.96, -0.5);
      ctx.lineTo(-hR * 0.4, 0);
      ctx.closePath();
      ctx.fill();

      // Cute tiny white upper fangs when mouth opens wide
      if (gape > 0.2) {
        ctx.fillStyle = "#ffffff";
        ctx.beginPath();
        ctx.moveTo(hR * 0.62, -1);
        ctx.lineTo(hR * 0.5, -1);
        ctx.lineTo(hR * 0.56, hW * 0.24);
        ctx.closePath();
        ctx.fill();
      }

      // Expressive glossy eyes on upper head crest
      const eyeX = hR * 0.08;
      const eyeY = -hW * 0.56;
      const eyeR = Math.max(2.6, snakeCell * 0.115);
      ctx.fillStyle = isLightTheme ? "#ffffff" : "#fefce8";
      ctx.beginPath();
      ctx.arc(eyeX, eyeY, eyeR, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "#09090b";
      ctx.beginPath();
      ctx.arc(eyeX + eyeR * 0.25, eyeY, eyeR * 0.55, 0, Math.PI * 2);
      ctx.fill();

      // Tiny nostril on upper snout tip
      ctx.fillStyle = isLightTheme ? "rgba(69, 26, 3, 0.55)" : "rgba(24, 24, 27, 0.55)";
      ctx.beginPath();
      ctx.arc(hR * 0.72, -hW * 0.18, 1.1, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Second eye on side/lower cheek when mouth closed so head reads symmetrically top-down
      if (gape <= 0.1) {
        const eyeX = hR * 0.08;
        const eyeY = hW * 0.56;
        const eyeR = Math.max(2.6, snakeCell * 0.115);
        ctx.fillStyle = isLightTheme ? "#ffffff" : "#fefce8";
        ctx.beginPath();
        ctx.arc(eyeX, eyeY, eyeR, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#09090b";
        ctx.beginPath();
        ctx.arc(eyeX + eyeR * 0.25, eyeY, eyeR * 0.55, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = isLightTheme ? "rgba(69, 26, 3, 0.55)" : "rgba(24, 24, 27, 0.55)";
        ctx.beginPath();
        ctx.arc(hR * 0.72, hW * 0.18, 1.1, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.restore();

      ctx.restore();
    }

    function draw(now: number) {
      frame = 0;
      const dtSec = lastTime ? Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000)) : 0.016;
      lastTime = now;

      if (!reduced.matches) {
        elapsedSec += dtSec;
        stepSnake(dtSec);
      }

      ctx!.clearRect(0, 0, width, height);

      // 1. Background Snake Game drawn BEHIND floating textbooks & hero text
      drawBackgroundSnake();

      const drawW = CARD_W + SPRITE_PAD * 2;
      const drawH = CARD_H + SPRITE_PAD * 2;
      const halfW = drawW / 2;
      const halfH = drawH / 2;
      const baseScale = Math.min(1.08, Math.max(0.46, width / 1180));

      // Exponential damping keeps velocity identical across 60Hz, 120Hz, and 144Hz monitors
      const damping = Math.exp(-5.2 * dtSec);
      const spring = 14.5 * dtSec;
      const { hx, hy, tx, ty } = getSnakeHeadTailPx();
      let digestedCount = 0;
      for (let k = 0; k < plates.length; k++) {
        if (plates[k].digested) digestedCount++;
      }

      for (let i = 0; i < plates.length; i++) {
        const p = plates[i];
        const spec = sheets[i];
        if (width < 640 && (spec.kind === "optics" || spec.kind === "geometry")) continue;
        if (width < 1280 && (spec.kind === "physics" || spec.kind === "java-oop")) continue;

        if (!reduced.matches) {
          // Handle swallowed sheet -> travel through snake & excrete out from tail after ~1.65s!
          if (p.digested) {
            if (elapsedSec >= p.eatenUntil) {
              p.digested = false;
              p.biteCooldownUntil = elapsedSec + 4.8;
              p.x = tx - width * spec.x;
              p.y = ty - height * spec.y;
              const ejectAngle = (i * 1.3 + elapsedSec) % (Math.PI * 2);
              p.vx = Math.cos(ejectAngle) * 14 - snakeDir.x * 16;
              p.vy = Math.sin(ejectAngle) * 14 - snakeDir.y * 16;
              p.vr = (i % 2 === 0 ? 1 : -1) * 0.28;
              p.scaleOverride = 0.2;
              if (soundRef.current) {
                playSoothingChime("tap");
              }
            } else {
              continue;
            }
          }

          p.scaleOverride += (1 - p.scaleOverride) * Math.min(1, dtSec * 8.5);
          p.vx = (p.vx - p.x * spring) * damping;
          p.vy = (p.vy - p.y * spring) * damping;
          p.vr = (p.vr - p.r * spring) * damping;

          // Snake approaching paper -> paper flees & swirls around, then randomly gets eaten suddenly!
          const curX = width * spec.x + p.x;
          const curY = height * spec.y + p.y;
          const sdx = curX - hx;
          const sdy = curY - hy;
          const sDist = Math.max(1, Math.hypot(sdx, sdy));
          const dodgeRadius = width < 640 ? 130 : 170;

          if (sDist < 68 && elapsedSec >= p.biteCooldownUntil && digestedCount < 2 && Math.random() < dtSec * 3.8) {
            p.digested = true;
            p.eatenAt = elapsedSec;
            p.eatenUntil = elapsedSec + 1.65;
            chompFlashUntil = elapsedSec + 0.3;
            digestedCount++;
            if (soundRef.current) {
              playSoothingChime("success");
            }
            continue;
          } else if (sDist < dodgeRadius) {
            const push = (1 - sDist / dodgeRadius) * dtSec * 155;
            // Radial push + tangential orbit swirl ("गोल-गोल होता रहेगा")
            const nx = sdx / sDist;
            const ny = sdy / sDist;
            const swirlSign = i % 2 === 0 ? 1 : -1;
            p.vx = Math.max(-36, Math.min(36, p.vx + nx * push - ny * push * 0.65 * swirlSign));
            p.vy = Math.max(-36, Math.min(36, p.vy + ny * push + nx * push * 0.65 * swirlSign));
            p.vr = Math.max(-0.6, Math.min(0.6, p.vr + push * 0.015 * swirlSign));
          }

          p.x += p.vx * dtSec * 60;
          p.y += p.vy * dtSec * 60;
          p.r += p.vr * dtSec * 60;
        } else if (p.digested) {
          p.digested = false;
          p.scaleOverride = 1;
        }

        const phase = elapsedSec * 0.85 + i * 0.9;
        const speed = Math.hypot(p.vx, p.vy);
        const cx = width * spec.x + p.x + Math.sin(phase) * 10;
        const cy = height * spec.y + p.y + Math.cos(phase * 0.9) * 12;
        const tilt = (spec.angle * Math.PI) / 180 + Math.sin(phase) * 0.065 + p.r;
        const gustScale = baseScale * p.scaleOverride * (1 + Math.min(0.14, speed * 0.0045));

        ctx!.save();
        ctx!.translate(cx, cy);
        ctx!.rotate(tilt);
        ctx!.scale(gustScale, gustScale);
        // Single fast GPU blit per sheet -> locked 60-120+ FPS
        ctx!.drawImage(p.offscreen, -halfW, -halfH, drawW, drawH);
        ctx!.restore();
      }

      if (visible && !document.hidden && !reduced.matches) {
        frame = requestAnimationFrame(draw);
      }
    }

    function restart() {
      cancelAnimationFrame(frame);
      lastTime = performance.now();
      frame = requestAnimationFrame(draw);
    }

    function resize() {
      width = hero!.clientWidth;
      height = hero!.clientHeight;
      canvas!.width = width * dpr;
      canvas!.height = height * dpr;
      ctx!.setTransform(dpr, 0, 0, dpr, 0, 0);
      resetSnake(width, height);
      restart();
    }

    function handleSnakeKey(e: KeyboardEvent) {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA")) return;
      const keyMap: Record<string, GridCell> = {
        ArrowUp: { x: 0, y: -1 },
        w: { x: 0, y: -1 },
        W: { x: 0, y: -1 },
        ArrowDown: { x: 0, y: 1 },
        s: { x: 0, y: 1 },
        S: { x: 0, y: 1 },
        ArrowLeft: { x: -1, y: 0 },
        a: { x: -1, y: 0 },
        A: { x: -1, y: 0 },
        ArrowRight: { x: 1, y: 0 },
        d: { x: 1, y: 0 },
        D: { x: 1, y: 0 },
      };
      const next = keyMap[e.key];
      if (!next || !visible) return;
      if (e.key.startsWith("Arrow")) e.preventDefault();
      queuedDir = next;
      manualControlUntil = performance.now() + 8000;
      unlockAnyGesture();
    }

    function gustAtPoint(clientX: number, clientY: number, strong: boolean, isDrag: boolean) {
      if (soundRef.current) {
        unlockIosAudio();
        setAmbientSoundEnabled(true);
      }

      const rect = hero!.getBoundingClientRect();
      const px = clientX - rect.left;
      const py = clientY - rect.top;

      // Direct background snake toward cursor / touch location cleanly
      if (snakeCell > 0 && snakeCols > 0 && snakeRows > 0) {
        const offsetX = (width - snakeCols * snakeCell) / 2;
        const offsetY = (height - snakeRows * snakeCell) / 2;
        const col = Math.max(0, Math.min(snakeCols - 1, Math.floor((px - offsetX) / snakeCell)));
        const row = Math.max(0, Math.min(snakeRows - 1, Math.floor((py - offsetY) / snakeCell)));
        pointerGoal = { col, row, until: performance.now() + 3200 };
      }

      let closestIdx = 0;
      let closestDist = Infinity;

      if (!reduced.matches) {
        for (let i = 0; i < plates.length; i++) {
          const p = plates[i];
          const spec = sheets[i];
          if (width < 640 && (spec.kind === "optics" || spec.kind === "geometry")) continue;
        if (width < 1280 && (spec.kind === "physics" || spec.kind === "java-oop")) continue;
          const dx = width * spec.x + p.x - px;
          const dy = height * spec.y + p.y - py;
          const distance = Math.max(1, Math.hypot(dx, dy));

          if (distance < closestDist) {
            closestDist = distance;
            closestIdx = i;
          }

          const radius = strong ? 320 : 230;
          if (distance < radius) {
            const strength = (1 - distance / radius) * (strong ? 28 : 5.2);
            p.vx = Math.max(-34, Math.min(34, p.vx + (dx / distance) * strength));
            p.vy = Math.max(-34, Math.min(34, p.vy + (dy / distance) * strength));
            p.vr = Math.max(-0.55, Math.min(0.55, p.vr + ((dx / distance) * strength) * 0.012));
          }
        }
      }

      if (soundRef.current) {
        if (strong) {
          playSoothingChime("gust", closestIdx);
        } else if (isDrag && closestDist < 140) {
          const now = performance.now();
          if (now - lastHoverChime > 260) {
            lastHoverChime = now;
            playSoothingChime("gust", closestIdx);
          }
        }
      }
    }

    function gust(e: PointerEvent) {
      if ((e.target as HTMLElement).closest("button,a")) return;
      gustAtPoint(e.clientX, e.clientY, e.type === "pointerdown", e.type === "pointermove");
    }

    function onTouch(e: TouchEvent) {
      if ((e.target as HTMLElement).closest("button,a")) return;
      const t = e.touches[0];
      if (!t) return;
      gustAtPoint(t.clientX, t.clientY, e.type === "touchstart", e.type === "touchmove");
    }

    function unlockAnyGesture() {
      if (!soundRef.current) return;
      unlockIosAudio();
      setAmbientSoundEnabled(true);
    }

    const ro = new ResizeObserver(resize);
    ro.observe(hero);
    const io = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      if (!visible) {
        landingSnakeBridge.active = false;
      }
      if (visible) restart();
      else cancelAnimationFrame(frame);
    });
    io.observe(hero);
    hero.addEventListener("pointermove", gust, { passive: true });
    hero.addEventListener("pointerdown", gust, { passive: true });
    hero.addEventListener("touchstart", onTouch, { passive: true });
    hero.addEventListener("touchmove", onTouch, { passive: true });
    window.addEventListener("touchstart", unlockAnyGesture, { passive: true });
    window.addEventListener("pointerdown", unlockAnyGesture, { passive: true });
    window.addEventListener("keydown", handleSnakeKey);
    reduced.addEventListener("change", restart);
    document.addEventListener("visibilitychange", restart);
    resize();

    return () => {
      landingSnakeBridge.active = false;
      cancelAnimationFrame(frame);
      ro.disconnect();
      io.disconnect();
      hero.removeEventListener("pointermove", gust);
      hero.removeEventListener("pointerdown", gust);
      hero.removeEventListener("touchstart", onTouch);
      hero.removeEventListener("touchmove", onTouch);
      window.removeEventListener("touchstart", unlockAnyGesture);
      window.removeEventListener("pointerdown", unlockAnyGesture);
      window.removeEventListener("keydown", handleSnakeKey);
      reduced.removeEventListener("change", restart);
      document.removeEventListener("visibilitychange", restart);
      setAmbientSoundEnabled(false);
    };
  }, []);

  return (
    <>
      <canvas ref={ref} className="lg-folio-pages" aria-hidden="true" />
      <button
        type="button"
        className="lg-page-sound"
        aria-pressed={sound}
        onClick={() => {
          const next = !sound;
          soundRef.current = next;
          setSound(next);
          if (next) {
            unlockIosAudio();
            setAmbientSoundEnabled(true);
            playSoothingChime("success");
          } else {
            setAmbientSoundEnabled(false);
          }
        }}
      >
        {sound ? <Volume2 size={15} aria-hidden="true" /> : <VolumeX size={15} aria-hidden="true" />}
        <span>Study ambiance: {sound ? "On" : "Off"}</span>
      </button>
    </>
  );
}

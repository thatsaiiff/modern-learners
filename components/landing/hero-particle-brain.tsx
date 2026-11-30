"use client";

import { useEffect, useRef } from "react";

const TAU = Math.PI * 2;
const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));

const PALETTE = ["#ffcf45", "#f4eaff", "#a68aff", "#56e6d3", "#72b8ff"];

const SYMBOLS = [
  "α", "β", "γ", "δ", "θ", "λ", "μ", "π", "ρ", "σ", "φ", "ψ", "Ω", "Δ",
  "∑", "∫", "√", "∞", "∇", "∂", "±", "≠", "∝", "ℏ", "x²", "r²", "H₂", "O₂",
  "Na", "Cl", "Fe", "C", "N", "H⁺", "e⁻", "CO₂", "H₂O", "DNA", "E=mc²",
  "F=ma", "V=IR", "p=mv", "a²+b²=c²", "PV=nRT", "sin θ", "∫ f(x)dx",
  "λ=h/p", "c=λν", "ΔG=ΔH−TΔS",
];

const OUTLINE: [number, number][] = [
  [-0.22, -0.91], [0.12, -0.94], [0.46, -0.87], [0.76, -0.73],
  [1.01, -0.52], [1.19, -0.25], [1.25, 0.03], [1.18, 0.26],
  [0.99, 0.39], [0.73, 0.43], [0.43, 0.51], [0.12, 0.61],
  [-0.20, 0.63], [-0.54, 0.56], [-0.86, 0.45], [-1.11, 0.30],
  [-1.25, 0.08], [-1.28, -0.17], [-1.18, -0.42], [-0.98, -0.65],
  [-0.68, -0.82], [-0.43, -0.89],
];

function rng(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function edge(a: number): [number, number] {
  const n = OUTLINE.length;
  const u = (((a % TAU) + TAU) % TAU) / TAU * n;
  const i = Math.floor(u);
  const t = u - i;
  const p = [-1, 0, 1, 2].map((j) => OUTLINE[(i + j + n) % n]);
  return [0, 1].map(
    (k) =>
      0.5 *
      (2 * p[1][k] +
        (-p[0][k] + p[2][k]) * t +
        (2 * p[0][k] - 5 * p[1][k] + 4 * p[2][k] - p[3][k]) * t * t +
        (-p[0][k] + 3 * p[1][k] - 3 * p[2][k] + p[3][k]) * t * t * t)
  ) as [number, number];
}

interface BrainPoint {
  x: number;
  y: number;
  z: number;
  kind: "main" | "cerebellum" | "stem" | "ambient";
  fold: number;
  color: number;
  index: number;
  size: number;
  phase: number;
  dx: number;
  dy: number;
  vx: number;
  vy: number;
  spin: number;
  px: number;
  py: number;
  depth: number;
  persp: number;
  influence: number;
}

function makePoints(count: number): BrainPoint[] {
  const rand = rng(7112026);
  const out: BrainPoint[] = [];

  function add(
    x: number,
    y: number,
    z: number,
    kind: BrainPoint["kind"],
    fold: number
  ) {
    const noise =
      Math.sin(x * 8 + y * 5 + z * 4) +
      0.65 * Math.cos(x * 4 - y * 10 + z * 7) +
      0.4 * Math.sin(z * 14 + x * 5);
    let color =
      noise > 0.55 ? 0 : noise < -0.82 ? 2 : noise < -0.38 ? 3 : noise > 0.02 ? 1 : 4;
    if (rand() < 0.22) color = rand() < 0.57 ? 0 : 1;

    const r = rand();
    let index =
      r < 0.055
        ? 39 + Math.floor(rand() * (SYMBOLS.length - 39))
        : r < 0.37
        ? 24 + Math.floor(rand() * 15)
        : Math.floor(rand() * 24);
    if (kind === "ambient") {
      index = 39 + Math.floor(rand() * (SYMBOLS.length - 39));
    }

    out.push({
      x,
      y,
      z,
      kind,
      fold,
      color,
      index,
      size: (0.68 + Math.pow(rand(), 1.65) * 1.1) * (kind === "ambient" ? 1.25 : 1),
      phase: rand() * TAU,
      dx: 0,
      dy: 0,
      vx: 0,
      vy: 0,
      spin: (rand() - 0.5) * 0.45,
      px: 0,
      py: 0,
      depth: 0,
      persp: 1,
      influence: 0,
    });
  }

  const main = Math.floor(count * 0.79);
  const half = Math.floor(main / 2);

  for (const side of [-1, 1]) {
    for (let i = 0; i < half; i++) {
      const a = (i * 2.399963229728653 + side * 0.14) % TAU;
      const q = (i + 0.5) / half;
      const phi = Math.acos(1 - q);
      const r = Math.sin(phi);
      const [ex, ey] = edge(a);
      let x = ex * r;
      let y = -0.12 + (ey + 0.12) * r;
      const f1 = Math.sin(15 * x + 2.7 * Math.sin(y * 7 + side * 0.55) + 1.5 * Math.cos(y * 12));
      const f2 = Math.sin(13 * y + 2.5 * Math.sin(x * 8) + 0.8 * side);
      const groove = Math.pow(Math.max(0, (f1 + f2 * 0.37) / 1.37), 5);
      const wrinkle = 0.035 * f2 - 0.085 * groove;
      const z = side * (0.045 + (0.68 + wrinkle) * Math.cos(phi));
      x += 0.011 * Math.sin(a * 19 + phi * 9);
      y += 0.012 * Math.cos(a * 15 - phi * 13);
      if (groove > 0.74 && rand() < 0.35) continue;
      add(x, y, z, "main", groove);
    }
  }

  const cb = Math.floor(count * 0.14);
  for (let i = 0; i < cb; i++) {
    const u = 1 - (2 * (i + 0.5)) / cb;
    const a = i * 2.3999632297;
    const s = Math.sqrt(1 - u * u);
    const x = 0.77 + 0.47 * s * Math.cos(a);
    const y = 0.51 + 0.3 * u;
    let z = 0.45 * s * Math.sin(a);
    const f = Math.sin(y * 64 + x * 11);
    z *= 0.91 + 0.09 * f;
    add(x, y, z, "cerebellum", (1 - f) * 0.28);
  }

  const stem = Math.floor(count * 0.045);
  for (let i = 0; i < stem; i++) {
    const t = rand();
    const a = rand() * TAU;
    const rad = 0.18 - 0.085 * t;
    add(
      0.27 + 0.15 * t + rad * Math.cos(a),
      0.44 + t * 0.55,
      rad * 0.85 * Math.sin(a),
      "stem",
      0
    );
  }

  const ambientCount = Math.max(20, Math.floor(count * 0.025));
  for (let i = 0; i < ambientCount; i++) {
    const a = rand() * TAU;
    const r = 1.23 + rand() * 0.8;
    add(
      Math.cos(a) * r,
      Math.sin(a) * r * 0.81 - 0.08,
      (rand() - 0.5) * 1.7,
      "ambient",
      0
    );
  }

  return out;
}

function buildAtlas(): HTMLCanvasElement[][] {
  const c = document.createElement("canvas");
  const ctx = c.getContext("2d");
  if (!ctx) return [];
  ctx.font = "500 48px Arial, sans-serif";
  return PALETTE.map((color) =>
    SYMBOLS.map((symbol) => {
      const w = Math.ceil(ctx.measureText(symbol).width) + 10;
      const p = document.createElement("canvas");
      p.width = w;
      p.height = 65;
      const g = p.getContext("2d");
      if (g) {
        g.font = "500 48px Arial, sans-serif";
        g.textAlign = "center";
        g.textBaseline = "middle";
        g.fillStyle = color;
        g.fillText(symbol, w / 2, 33);
      }
      return p;
    })
  );
}

export function HeroParticleBrain() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d", { alpha: true });
    if (!ctx) return;

    const opts = { density: 4500, mobileDensity: 2300, interactive: true, rotate: true };
    const spriteAtlas = buildAtlas();
    const pointer = { x: 0, y: 0, active: false, strength: 0, touch: false };
    let t = 0;
    let last = 0;
    let yaw = -0.2;
    let pitch = -0.08;
    let frame = 0;
    let alive = true;
    let visible = true;
    let w = 1;
    let h = 1;
    let dpr = 1;
    let count = 0;
    let scrollFactor = 0;
    let points: BrainPoint[] = [];

    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");

    const updateScroll = () => {
      const heroHeight = Math.max(window.innerHeight * 0.9, 520);
      scrollFactor = clamp(window.scrollY / heroHeight, 0, 1.25);
      if (motion.matches) draw(0, true);
    };

    const draw = (dt: number, still: boolean) => {
      if (!points.length) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);

      const reduced = motion.matches;
      const scrollSpin = reduced ? 0 : scrollFactor * 0.42;
      const targetYaw =
        -0.2 +
        scrollSpin +
        (opts.rotate && !reduced ? 0.18 * Math.sin(t * 0.4) : 0) +
        (pointer.active && !reduced ? (pointer.x / w - 0.5) * 0.28 : 0);
      const targetPitch =
        -0.08 +
        (opts.rotate && !reduced ? 0.075 * Math.cos(t * 0.33) : 0) +
        (pointer.active && !reduced ? (pointer.y / h - 0.5) * 0.16 : 0);

      yaw += (targetYaw - yaw) * (still ? 1 : 0.055 * dt);
      pitch += (targetPitch - pitch) * (still ? 1 : 0.055 * dt);
      pointer.strength += (Number(pointer.active) - pointer.strength) * (still ? 1 : 0.1 * dt);

      const cy = Math.cos(yaw);
      const sy = Math.sin(yaw);
      const cx = Math.cos(pitch);
      const sx = Math.sin(pitch);
      const expand = reduced ? 1 : 1 + scrollFactor * 0.34;
      const scale = Math.min(w / 3.05, h / 2.25) * (reduced ? 1 : 1 + scrollFactor * 0.22);
      const centerX = w * 0.5;
      const centerY = h * 0.49;
      const radius = Math.max(85, Math.min(185, w * 0.23));
      const step = still ? 0 : dt;

      for (const q of points) {
        const drift = reduced ? 0 : Math.sin(t * 0.8 + q.phase) * 0.012;
        const x = (q.x + (q.kind === "ambient" ? drift * 5 : drift)) * expand;
        const y = (q.y + (q.kind === "ambient" ? Math.cos(t * 0.5 + q.phase) * 0.07 : drift * 0.6)) * expand;
        const z = q.z * expand;

        const X = x * cy + z * sy;
        let Z = -x * sy + z * cy;
        const Y = y * cx - Z * sx;
        Z = y * sx + Z * cx;

        const persp = 4.9 / (4.9 - Z);
        const px = centerX + X * scale * persp;
        const py = centerY + Y * scale * persp;
        q.depth = Z;
        q.persp = persp;

        const dx = px - pointer.x;
        const dy = py - pointer.y;
        const d = Math.hypot(dx, dy);
        let influence = 0;
        let tx = 0;
        let ty = 0;

        if (d < radius && pointer.strength > 0 && q.kind !== "ambient") {
          influence = Math.pow(1 - d / radius, 1.5) * pointer.strength;
          const a = d > 2 ? Math.atan2(dy, dx) : q.phase;
          const push = (pointer.touch ? 99 : 76) * influence * (0.65 + q.size * 0.35);
          tx = Math.cos(a) * push + Math.sin(q.phase + t * 2) * 14 * influence;
          ty = Math.sin(a) * push - 23 * influence;
        }

        if (step) {
          q.vx = (q.vx + (tx - q.dx) * 0.07 * step) * Math.pow(0.82, step);
          q.vy = (q.vy + (ty - q.dy) * 0.07 * step) * Math.pow(0.82, step);
          q.dx += q.vx * step;
          q.dy += q.vy * step;
        } else if (reduced) {
          q.dx = tx * 0.35;
          q.dy = ty * 0.35;
        }

        q.px = px + q.dx;
        q.py = py + q.dy;
        q.influence = influence;
      }

      points.sort((a, b) => a.depth - b.depth);
      const base = clamp(scale * 0.031, 4.6, 9.1);

      for (const q of points) {
        const spr = spriteAtlas[q.color]?.[q.index];
        if (!spr) continue;
        const front = clamp((q.depth + 0.8) / 1.55, 0, 1);
        const ambient = q.kind === "ambient";
        let size = base * q.size * q.persp * (0.77 + front * 0.32);
        if (q.index >= 39) size *= 0.82;
        if (ambient) size *= 1.08;
        size *= 1 + q.influence * 0.75;

        let opacity = ambient ? 0.12 + 0.14 * front : 0.15 + 0.84 * front;
        opacity *= 1 - q.fold * 0.45;
        if (q.kind === "stem") opacity *= 0.77;
        opacity = clamp(opacity + q.influence * 0.38, 0, 1);

        const sh = (size * 65) / 48;
        const sw = (size * spr.width) / 48;
        ctx.globalAlpha = opacity;
        ctx.drawImage(spr, q.px - sw / 2, q.py - sh / 2, sw, sh);
      }

      ctx.globalAlpha = 1;
    };

    const tick = (now: number) => {
      frame = 0;
      if (!alive || !visible || document.hidden || motion.matches) return;
      const dt = last ? Math.min((now - last) / 16.667, 2) : 1;
      last = now;
      t += dt * 0.016667;
      draw(dt, false);
      start();
    };

    const start = () => {
      if (!alive || frame || !visible || document.hidden || motion.matches) return;
      frame = requestAnimationFrame(tick);
    };

    const resize = () => {
      const r = canvas.getBoundingClientRect();
      w = Math.max(1, r.width);
      h = Math.max(1, r.height);
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      const nextCount = w < 540 ? opts.mobileDensity : opts.density;
      if (nextCount !== count) {
        count = nextCount;
        points = makePoints(count);
      }
      draw(0, true);
    };

    const handleMotion = () => {
      if (motion.matches) {
        cancelAnimationFrame(frame);
        frame = 0;
        draw(0, true);
      } else {
        start();
      }
    };

    const move = (e: PointerEvent) => {
      if (!opts.interactive) return;
      const r = canvas.getBoundingClientRect();
      pointer.x = e.clientX - r.left;
      pointer.y = e.clientY - r.top;
      pointer.active = true;
      pointer.touch = e.pointerType === "touch";
      if (motion.matches) draw(0, true);
    };

    const leave = () => {
      pointer.active = false;
      if (motion.matches) draw(0, true);
    };

    const down = (e: PointerEvent) => {
      move(e);
      if (e.pointerType === "touch") pointer.strength = 0.8;
    };

    const up = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") leave();
    };

    const onVisibility = () => {
      if (document.hidden) {
        cancelAnimationFrame(frame);
        frame = 0;
        last = 0;
      } else {
        start();
      }
    };

    const host = (canvas.closest("section") as HTMLElement | null) ?? canvas;

    const touchMove = (e: TouchEvent) => {
      if (!opts.interactive || e.touches.length === 0) return;
      const r = canvas.getBoundingClientRect();
      pointer.x = e.touches[0].clientX - r.left;
      pointer.y = e.touches[0].clientY - r.top;
      pointer.active = true;
      pointer.touch = true;
      pointer.strength = Math.max(pointer.strength, 0.85);
      if (motion.matches) draw(0, true);
    };

    updateScroll();
    motion.addEventListener?.("change", handleMotion);
    host.addEventListener("pointermove", move, { passive: true });
    host.addEventListener("pointerdown", down, { passive: true });
    host.addEventListener("pointerleave", leave, { passive: true });
    host.addEventListener("pointerup", up, { passive: true });
    host.addEventListener("pointercancel", leave, { passive: true });
    host.addEventListener("touchmove", touchMove, { passive: true });
    window.addEventListener("scroll", updateScroll, { passive: true });
    document.addEventListener("visibilitychange", onVisibility);

    const ro = new ResizeObserver(resize);
    ro.observe(canvas);

    const io = new IntersectionObserver((entries) => {
      visible = entries[0].isIntersecting;
      if (visible) start();
      else {
        cancelAnimationFrame(frame);
        frame = 0;
        last = 0;
      }
    });
    io.observe(canvas);

    resize();
    start();

    return () => {
      alive = false;
      cancelAnimationFrame(frame);
      ro.disconnect();
      io.disconnect();
      motion.removeEventListener?.("change", handleMotion);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("scroll", updateScroll);
      host.removeEventListener("pointermove", move);
      host.removeEventListener("pointerdown", down);
      host.removeEventListener("pointerleave", leave);
      host.removeEventListener("pointerup", up);
      host.removeEventListener("pointercancel", leave);
      host.removeEventListener("touchmove", touchMove);
    };
  }, []);

  return (
    <div className="lg-hero-brain-stage" aria-hidden="true">
      <canvas ref={canvasRef} className="lg-hero-brain-canvas" />
    </div>
  );
}

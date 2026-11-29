"use client";

import { useEffect, useRef } from "react";

interface Particle {
  baseX: number;
  baseY: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  rotation: number;
  vRot: number;
  color: string;
  alpha: number;
  depth: number;
  phase: number;
}

const PALETTE = [
  "#f3c85a", // warm gold
  "#fbbf24", // amber gold
  "#818cf8", // indigo
  "#a78bfa", // violet
  "#38bdf8", // cyan
  "#f8fafc", // crisp white
];

/**
 * Generates points inside a stylized side-profile brain silhouette
 * normalized to [-1, 1] x [-1, 1], with denser clusters along cortical folds.
 */
function generateBrainParticles(count: number): Particle[] {
  const particles: Particle[] = [];
  let attempts = 0;

  while (particles.length < count && attempts < count * 12) {
    attempts++;
    const u = (Math.random() * 2 - 1) * 1.05;
    const v = (Math.random() * 2 - 1) * 0.95;

    // Main cerebrum ellipse (slightly tilted, wider at front/back)
    const inCerebrum = (u * u) / (0.88 * 0.88) + ((v + 0.08) * (v + 0.08)) / (0.68 * 0.68) <= 1;

    // Frontal lobe bulge (right side)
    const inFrontal = ((u - 0.34) * (u - 0.34)) / (0.48 * 0.48) + ((v + 0.02) * (v + 0.02)) / (0.52 * 0.52) <= 1;

    // Temporal/occipital lower curve (left-center)
    const inCerebellum = ((u + 0.32) * (u + 0.32)) / (0.34 * 0.34) + ((v - 0.42) * (v - 0.42)) / (0.26 * 0.26) <= 1;

    // Brain stem (bottom center-left)
    const inStem = Math.abs(u + 0.04) <= 0.11 && v >= 0.42 && v <= 0.88;

    // Carve out a subtle base notch under the frontal lobe so it reads unmistakably as a brain
    const inBaseNotch = u > 0.12 && v > 0.44;

    if ((inCerebrum || inFrontal || inCerebellum || inStem) && !inBaseNotch) {
      // Bias toward cortical ridges/folds using trigonometric wave density
      const foldWave = Math.sin(u * 11 + v * 5) * Math.cos(v * 10 - u * 4);
      if (foldWave < -0.55 && Math.random() < 0.65) continue;

      const depth = 0.4 + Math.random() * 0.6;
      const color = PALETTE[Math.floor(Math.random() * PALETTE.length)];
      particles.push({
        baseX: u,
        baseY: v,
        x: u,
        y: v,
        vx: 0,
        vy: 0,
        size: (3.2 + Math.random() * 5.8) * (0.7 + depth * 0.5),
        rotation: Math.random() * Math.PI * 2,
        vRot: (Math.random() - 0.5) * 0.018,
        color,
        alpha: 0.42 + Math.random() * 0.55,
        depth,
        phase: Math.random() * Math.PI * 2,
      });
    }
  }

  return particles;
}

export function HeroParticleBrain() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const prefersReducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

    const particles = generateBrainParticles(440);
    let width = 0;
    let height = 0;
    let dpr = 1;
    let rafId = 0;
    let time = 0;
    let scrollProgress = 0;

    const pointer = {
      x: -9999,
      y: -9999,
      active: false,
      radius: 130,
    };

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      width = Math.max(280, rect.width);
      height = Math.max(280, rect.height);
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const updateScroll = () => {
      const heroHeight = Math.max(window.innerHeight, 600);
      scrollProgress = Math.min(1.5, Math.max(0, window.scrollY / heroHeight));
    };

    const setPointerFromClient = (clientX: number, clientY: number) => {
      const rect = canvas.getBoundingClientRect();
      pointer.x = clientX - rect.left;
      pointer.y = clientY - rect.top;
      pointer.active = true;
    };

    const onPointerMove = (e: PointerEvent) => {
      setPointerFromClient(e.clientX, e.clientY);
    };

    const onTouchMove = (e: TouchEvent) => {
      if (e.touches.length > 0) {
        setPointerFromClient(e.touches[0].clientX, e.touches[0].clientY);
      }
    };

    const onPointerLeave = () => {
      pointer.active = false;
    };

    resize();
    updateScroll();

    window.addEventListener("resize", resize);
    window.addEventListener("scroll", updateScroll, { passive: true });
    canvas.addEventListener("pointermove", onPointerMove);
    canvas.addEventListener("pointerdown", onPointerMove);
    canvas.addEventListener("pointerleave", onPointerLeave);
    canvas.addEventListener("touchmove", onTouchMove, { passive: true });
    canvas.addEventListener("touchend", onPointerLeave);

    const drawTriangle = (
      cx: number,
      cy: number,
      size: number,
      rot: number,
      color: string,
      alpha: number,
      filled: boolean
    ) => {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(rot);
      ctx.globalAlpha = alpha;
      ctx.beginPath();
      for (let i = 0; i < 3; i++) {
        const angle = (i * Math.PI * 2) / 3 - Math.PI / 2;
        const px = Math.cos(angle) * size;
        const py = Math.sin(angle) * size;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      if (filled) {
        ctx.fillStyle = color;
        ctx.fill();
      } else {
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.15;
        ctx.stroke();
      }
      ctx.restore();
    };

    const renderFrame = () => {
      ctx.clearRect(0, 0, width, height);

      const centerX = width * 0.52;
      const centerY = height * 0.49;
      const scale = Math.min(width, height) * (0.42 + scrollProgress * 0.14);

      // Subtle ambient radial glow behind brain
      const grad = ctx.createRadialGradient(
        centerX,
        centerY,
        scale * 0.08,
        centerX,
        centerY,
        scale * 1.15
      );
      grad.addColorStop(0, "rgba(129, 140, 248, 0.16)");
      grad.addColorStop(0.5, "rgba(243, 200, 90, 0.07)");
      grad.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, width, height);

      if (!prefersReducedMotion) {
        time += 0.016;
      }

      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];

        // Scroll-driven radial expansion + gentle organic float
        const scrollExpand = 1 + scrollProgress * (0.35 + p.depth * 0.45);
        const floatX = prefersReducedMotion
          ? 0
          : Math.sin(time * 1.1 + p.phase) * 0.014 * p.depth;
        const floatY = prefersReducedMotion
          ? 0
          : Math.cos(time * 0.95 + p.phase * 1.3) * 0.014 * p.depth;

        const targetX = centerX + (p.baseX * scrollExpand + floatX) * scale;
        const targetY = centerY + (p.baseY * scrollExpand + floatY) * scale;

        if (p.x === p.baseX && p.y === p.baseY) {
          p.x = targetX;
          p.y = targetY;
        }

        // Spring back toward target position
        p.vx += (targetX - p.x) * 0.055;
        p.vy += (targetY - p.y) * 0.055;

        // Pointer / touch repulsion so particles flow outward
        if (pointer.active && !prefersReducedMotion) {
          const dx = p.x - pointer.x;
          const dy = p.y - pointer.y;
          const dist = Math.hypot(dx, dy);
          if (dist < pointer.radius && dist > 0.001) {
            const force = ((pointer.radius - dist) / pointer.radius) * 4.4 * p.depth;
            p.vx += (dx / dist) * force;
            p.vy += (dy / dist) * force;
          }
        }

        p.vx *= 0.84;
        p.vy *= 0.84;
        p.x += p.vx;
        p.y += p.vy;

        if (!prefersReducedMotion) {
          p.rotation += p.vRot + (Math.abs(p.vx) + Math.abs(p.vy)) * 0.012;
        }

        const filled = i % 5 === 0;
        const fade = Math.max(0.15, p.alpha - scrollProgress * 0.22);
        drawTriangle(p.x, p.y, p.size, p.rotation, p.color, fade, filled);
      }

      if (!prefersReducedMotion) {
        rafId = requestAnimationFrame(renderFrame);
      }
    };

    renderFrame();

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener("resize", resize);
      window.removeEventListener("scroll", updateScroll);
      canvas.removeEventListener("pointermove", onPointerMove);
      canvas.removeEventListener("pointerdown", onPointerMove);
      canvas.removeEventListener("pointerleave", onPointerLeave);
      canvas.removeEventListener("touchmove", onTouchMove);
      canvas.removeEventListener("touchend", onPointerLeave);
    };
  }, []);

  return (
    <div className="lg-hero-brain-stage" aria-hidden="true">
      <canvas ref={canvasRef} className="lg-hero-brain-canvas" />
    </div>
  );
}

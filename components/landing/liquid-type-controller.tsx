"use client";

import { useEffect } from "react";
import gsap from "gsap";
import { landingSnakeBridge } from "@/lib/landing-snake-bridge";

interface CharState {
  wrapper: HTMLElement;
  inner: HTMLElement;
  isSerifEm: boolean;
  cx: number;
  cy: number;
  weight: number;
  wVel: number;
  lastWeightBucket: number;
  scale: number;
  sVel: number;
  ready: boolean;
}

interface TrailDot {
  x: number;
  y: number;
  size: number;
  age: number;
  maxAge: number;
}

interface RippleWave {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
}

const BASE_W = 600;
const LOCK_MEASURE_W = 700;
const MAX_W = 800;
const RADIUS = 180;
const SNAKE_RADIUS = 175;
const SPRING = 0.035;
const DAMP = 0.92;
const SCALE_PEAK = 0.16;
const DOT_INTERVAL_MS = 22;
const RIPPLE_SPEED = 5.5;
const SHOCKWAVE_BAND = 60;

/**
 * LiquidTypeController (120fps-tuned, pointer + snake-reactive)
 *
 * Keeps the classic Plus Jakarta Sans + Georgia serif "Learning, Reimagined."
 * typography while applying spring-physics scaling & quantized weights whenever
 * the user's cursor OR the background snake passes near characters.
 */
export function LiquidTypeController() {
  useEffect(() => {
    const section = document.getElementById("liquid-type-section");
    const canvas = document.getElementById("liquid-type-canvas") as HTMLCanvasElement | null;
    const titleEl = document.getElementById("hero-title");
    if (!section || !canvas || !titleEl) return;

    const ctx = canvas.getContext("2d");
    const wrappers = Array.from(titleEl.querySelectorAll<HTMLElement>("[data-liquid-wrapper]"));
    const inners = Array.from(titleEl.querySelectorAll<HTMLElement>("[data-liquid-char]"));
    const revealEls = Array.from(section.querySelectorAll<HTMLElement>("[data-liquid-reveal]"));
    if (wrappers.length === 0 || wrappers.length !== inners.length) return;

    const prefersReducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const states: CharState[] = wrappers.map((wrapper, idx) => {
      const inner = inners[idx];
      const isSerifEm = Boolean(wrapper.closest("em"));
      return {
        wrapper,
        inner,
        isSerifEm,
        cx: 0,
        cy: 0,
        weight: BASE_W,
        wVel: 0,
        lastWeightBucket: BASE_W,
        scale: 1,
        sVel: 0,
        ready: prefersReducedMotion,
      };
    });

    let isDarkTheme = document.documentElement.getAttribute("data-theme") !== "light";
    const themeObserver = new MutationObserver(() => {
      isDarkTheme = document.documentElement.getAttribute("data-theme") !== "light";
    });
    themeObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme"],
    });

    let widthsLocked = false;
    let isSectionVisible = true;
    let isCursorInside = false;
    let mouseX = -9999;
    let mouseY = -9999;
    let prevMouseX = 0;
    let prevMouseY = 0;
    let lastDotTime = 0;
    let canvasHadInk = false;
    let rafId = 0;
    let initRafId = 0;
    let tl: gsap.core.Timeline | null = null;
    let canvasWidth = 0;
    let canvasHeight = 0;

    const dots: TrailDot[] = [];
    const ripples: RippleWave[] = [];

    const sizeCanvas = () => {
      const rect = section.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      canvasWidth = Math.max(1, rect.width);
      canvasHeight = Math.max(1, rect.height);
      canvas.width = Math.max(1, Math.floor(canvasWidth * dpr));
      canvas.height = Math.max(1, Math.floor(canvasHeight * dpr));
      canvas.style.width = `${canvasWidth}px`;
      canvas.style.height = `${canvasHeight}px`;
      if (ctx) {
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      }
      return rect;
    };

    const measureChars = () => {
      const containerRect = section.getBoundingClientRect();
      for (const s of states) {
        const r = s.wrapper.getBoundingClientRect();
        s.cx = r.left - containerRect.left + r.width / 2;
        s.cy = r.top - containerRect.top + r.height / 2;
      }
    };

    const lockWidths = () => {
      for (const s of states) {
        s.wrapper.style.width = "";
        if (!s.isSerifEm) {
          s.inner.style.fontVariationSettings = `'wght' ${LOCK_MEASURE_W}`;
        }
      }
      void titleEl.offsetHeight;
      const measured = states.map((s) => s.inner.getBoundingClientRect().width);
      states.forEach((s, i) => {
        s.wrapper.style.width = `${(Math.max(measured[i], 4) + 1.5).toFixed(2)}px`;
        if (!s.isSerifEm) {
          s.inner.style.fontVariationSettings = `'wght' ${s.lastWeightBucket}`;
        }
      });
      widthsLocked = true;
      measureChars();
    };

    const ensureWidthsLocked = () => {
      if (!widthsLocked) {
        lockWidths();
      }
    };

    let lastTick = performance.now();

    const ensureLoop = () => {
      if (rafId || prefersReducedMotion || !isSectionVisible || document.hidden) return;
      lastTick = performance.now();
      rafId = requestAnimationFrame(tick);
    };

    // Allow background snake to wake the text spring loop whenever it slithers near the title
    landingSnakeBridge.wake = () => {
      if (!prefersReducedMotion && isSectionVisible && !document.hidden) {
        ensureWidthsLocked();
        ensureLoop();
      }
    };

    if (!prefersReducedMotion) {
      for (const s of states) {
        s.inner.style.opacity = "0";
      }
      for (const el of revealEls) {
        el.style.opacity = "0";
      }
    }

    initRafId = requestAnimationFrame(() => {
      sizeCanvas();
      measureChars();

      if (prefersReducedMotion) {
        for (const s of states) {
          s.inner.style.opacity = "1";
        }
        return;
      }

      tl = gsap.timeline();
      tl.fromTo(
        canvas,
        { opacity: 0 },
        { opacity: 1, duration: 1.2, ease: "power2.out" },
        0,
      );

      revealEls.forEach((el, idx) => {
        tl!.fromTo(
          el,
          { opacity: 0, y: 20, scale: 0.96 },
          {
            opacity: 1,
            y: 0,
            scale: 1,
            duration: 0.75,
            delay: 0.25 + idx * 0.1,
            ease: "power4.out",
          },
          0,
        );
      });

      states.forEach((s, i) => {
        const isLast = i === states.length - 1;
        tl!.fromTo(
          s.inner,
          { opacity: 0, y: 28, scale: 0.88 },
          {
            opacity: 1,
            y: 0,
            scale: 1,
            duration: 0.7,
            delay: 0.28 + i * 0.032,
            ease: "power4.out",
            onComplete: () => {
              s.ready = true;
              if (isLast) {
                measureChars();
              }
            },
          },
          0,
        );
      });
    });

    const onMouseMove = (e: MouseEvent) => {
      if (prefersReducedMotion) return;
      const rect = section.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;

      ensureWidthsLocked();

      const now = performance.now();
      if (isCursorInside && now - lastDotTime >= DOT_INTERVAL_MS) {
        const speed = Math.hypot(x - prevMouseX, y - prevMouseY);
        const size = Math.max(3, 11 - speed * 0.04);
        dots.push({
          x,
          y,
          size,
          age: 0,
          maxAge: 42 + Math.random() * 14,
        });
        if (dots.length > 48) dots.shift();
        lastDotTime = now;
      }

      prevMouseX = x;
      prevMouseY = y;
      mouseX = x;
      mouseY = y;
      isCursorInside = true;
      ensureLoop();
    };

    const onMouseLeave = () => {
      isCursorInside = false;
      ensureLoop();
    };

    const onClick = (e: MouseEvent) => {
      if (prefersReducedMotion) return;
      ensureWidthsLocked();
      const rect = section.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      const maxRadius = Math.max(window.innerWidth, window.innerHeight) * 0.6;
      ripples.push({ x, y, radius: 0, maxRadius });
      if (ripples.length > 4) ripples.shift();
      ensureLoop();
    };

    const onResize = () => {
      sizeCanvas();
      if (widthsLocked) {
        lockWidths();
      } else {
        measureChars();
      }
      ensureLoop();
    };

    const io = new IntersectionObserver(([entry]) => {
      isSectionVisible = entry.isIntersecting;
      if (isSectionVisible) {
        ensureLoop();
      } else if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
    });
    io.observe(section);

    const onVisibilityChange = () => {
      if (document.hidden && rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      } else if (!document.hidden && isSectionVisible) {
        ensureLoop();
      }
    };

    section.addEventListener("mousemove", onMouseMove, { passive: true });
    section.addEventListener("mouseleave", onMouseLeave, { passive: true });
    section.addEventListener("click", onClick, { passive: true });
    window.addEventListener("resize", onResize, { passive: true });
    document.addEventListener("visibilitychange", onVisibilityChange);

    const tick = (now: number) => {
      rafId = 0;
      if (prefersReducedMotion || !isSectionVisible || document.hidden) return;

      const dtScale = Math.min(2, Math.max(0.4, (now - lastTick) / 16.667));
      lastTick = now;

      const snakeActive = landingSnakeBridge.active;
      const snakeX = landingSnakeBridge.x;
      const snakeY = landingSnakeBridge.y;

      let stillAnimating = isCursorInside || dots.length > 0 || ripples.length > 0;

      if (ctx) {
        if (dots.length > 0 || ripples.length > 0 || canvasHadInk) {
          ctx.clearRect(0, 0, canvasWidth, canvasHeight);
          canvasHadInk = dots.length > 0 || ripples.length > 0;
        }

        if (dots.length > 0) {
          const trailR = isDarkTheme ? 245 : 100;
          const trailG = isDarkTheme ? 235 : 90;
          const trailB = isDarkTheme ? 210 : 75;
          const trailAlphaMax = isDarkTheme ? 0.055 : 0.045;

          for (let i = dots.length - 1; i >= 0; i--) {
            const d = dots[i];
            d.age += dtScale;
            if (d.age >= d.maxAge) {
              dots.splice(i, 1);
              continue;
            }
            const life = 1 - d.age / d.maxAge;
            const r = d.size * (0.5 + life * 0.5);
            ctx.beginPath();
            ctx.arc(d.x, d.y, r, 0, Math.PI * 2);
            ctx.fillStyle = `rgba(${trailR}, ${trailG}, ${trailB}, ${(life * trailAlphaMax).toFixed(3)})`;
            ctx.fill();
          }
        }

        if (ripples.length > 0) {
          const ripR = isDarkTheme ? 200 : 140;
          const ripG = isDarkTheme ? 190 : 130;
          const ripB = isDarkTheme ? 170 : 110;

          for (let i = ripples.length - 1; i >= 0; i--) {
            const rip = ripples[i];
            rip.radius += RIPPLE_SPEED * dtScale;
            if (rip.radius > rip.maxRadius) {
              ripples.splice(i, 1);
              continue;
            }
            const progress = rip.radius / rip.maxRadius;
            const alpha = Math.pow(1 - progress, 2);

            ctx.beginPath();
            ctx.arc(rip.x, rip.y, rip.radius, 0, Math.PI * 2);
            ctx.strokeStyle = `rgba(${ripR}, ${ripG}, ${ripB}, ${(alpha * 0.22).toFixed(3)})`;
            ctx.lineWidth = 2.5 * (1 - progress * 0.5);
            ctx.stroke();

            ctx.beginPath();
            ctx.arc(rip.x, rip.y, rip.radius * 0.92, 0, Math.PI * 2);
            ctx.strokeStyle = `rgba(${ripR}, ${ripG}, ${ripB}, ${(alpha * 0.1).toFixed(3)})`;
            ctx.lineWidth = Math.max(0.5, 8 * (1 - progress));
            ctx.stroke();

            const fade = 1 - progress;
            for (const s of states) {
              if (!s.ready) continue;
              const charDist = Math.hypot(s.cx - rip.x, s.cy - rip.y);
              const bandDelta = Math.abs(charDist - rip.radius);
              if (bandDelta < SHOCKWAVE_BAND) {
                const proximity = 1 - bandDelta / SHOCKWAVE_BAND;
                s.wVel += fade * proximity * 45;
                s.sVel += fade * proximity * 0.01;
              }
            }
          }
        }
      }

      const damping = Math.pow(DAMP, dtScale);
      const springStep = SPRING * dtScale;
      let anySnakeNear = false;

      for (let i = 0; i < states.length; i++) {
        const s = states[i];
        if (!s.ready) continue;

        let cursorInf = 0;
        if (isCursorInside) {
          const dist = Math.hypot(s.cx - mouseX, s.cy - mouseY);
          if (dist < RADIUS) {
            cursorInf = Math.pow(1 - dist / RADIUS, 2);
          }
        }

        let snakeInf = 0;
        if (snakeActive) {
          const sDist = Math.hypot(s.cx - snakeX, s.cy - snakeY);
          if (sDist < SNAKE_RADIUS) {
            snakeInf = Math.pow(1 - sDist / SNAKE_RADIUS, 2) * 0.92;
            anySnakeNear = true;
          }
        }

        const inf = Math.max(cursorInf, snakeInf);
        const targetW = BASE_W + (MAX_W - BASE_W) * inf;
        const targetS = 1 + SCALE_PEAK * inf;

        s.wVel = (s.wVel + (targetW - s.weight) * springStep) * damping;
        s.weight += s.wVel;

        s.sVel = (s.sVel + (targetS - s.scale) * springStep) * damping;
        s.scale += s.sVel;

        const isSettled =
          Math.abs(s.weight - targetW) < 0.8 &&
          Math.abs(s.wVel) < 0.2 &&
          Math.abs(s.scale - targetS) < 0.0005 &&
          Math.abs(s.sVel) < 0.0003;

        if (!isSettled) {
          stillAnimating = true;
        } else if (!isCursorInside && ripples.length === 0 && !anySnakeNear) {
          s.weight = targetW;
          s.wVel = 0;
          s.scale = targetS;
          s.sVel = 0;
        }

        if (!s.isSerifEm) {
          const bucket = Math.min(800, Math.max(400, Math.round(s.weight / 100) * 100));
          if (bucket !== s.lastWeightBucket) {
            s.lastWeightBucket = bucket;
            s.inner.style.fontVariationSettings = `'wght' ${bucket}`;
          }
        }

        s.inner.style.transform = `scale3d(${s.scale.toFixed(4)}, ${s.scale.toFixed(4)}, 1)`;
      }

      if (stillAnimating || anySnakeNear) {
        rafId = requestAnimationFrame(tick);
      }
    };

    return () => {
      landingSnakeBridge.wake = null;
      cancelAnimationFrame(initRafId);
      if (rafId) cancelAnimationFrame(rafId);
      io.disconnect();
      section.removeEventListener("mousemove", onMouseMove);
      section.removeEventListener("mouseleave", onMouseLeave);
      section.removeEventListener("click", onClick);
      window.removeEventListener("resize", onResize);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      themeObserver.disconnect();
      if (tl) tl.kill();
    };
  }, []);

  return null;
}

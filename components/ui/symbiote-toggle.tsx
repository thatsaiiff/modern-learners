"use client";

import React, { useEffect, useId, useRef } from "react";

/**
 * SymbioteToggle — React wrapper around the `<symbiote-switch>` Web Component
 * from `symbiote-toggle.html`.
 *
 * Preserves:
 *  - Glossy black oil tendrils, softbox rim, fold-light relief, and falling droplet
 *  - 620ms engage spread across the white ceramic track
 *  - 1,250ms release ending in a falling droplet
 *  - Smooth reversal on a second click during either transition
 *  - Native `<input type="checkbox" role="switch">` for Tab focus, Space activation,
 *    and immediate React `onChange` updates
 *  - Instant transitions when `prefers-reduced-motion: reduce` is active
 */

const DURATION = { engage: 620, release: 1250 } as const;

function ramp(start: number, end: number, value: number): number {
  const t = Math.max(0, Math.min(1, (value - start) / (end - start)));
  return t * t * (3 - 2 * t);
}

function filmOutline(
  left: number,
  right: number,
  y: number,
  radius: number,
  spread: number,
  bead: number
): string {
  const cap = Math.min(radius, (right - left) / 2);
  const a = left + cap;
  const b = right - cap;
  const span = b - a;
  const top = y - radius;
  const bottom = y + radius;
  const k = 0.552285;
  const tip = top - 4.5 * bead;
  return `M ${a} ${tip}
    C ${a + span * 0.13} ${tip + 1.7 * spread}, ${a + span * 0.16} ${top + 1.4 * spread}, ${a + span * 0.2} ${top - 2.4 * spread}
    S ${a + span * 0.26} ${top + 2 * spread}, ${a + span * 0.29} ${top - 0.5 * spread}
    S ${a + span * 0.39} ${top + 3 * spread}, ${a + span * 0.46} ${top + 1.4 * spread}
    S ${a + span * 0.55} ${top - 3.5 * spread}, ${a + span * 0.58} ${top - 0.2 * spread}
    S ${a + span * 0.68} ${top + 1.7 * spread}, ${a + span * 0.71} ${top - 2 * spread}
    S ${a + span * 0.78} ${top + 2 * spread}, ${b} ${tip}
    C ${b + k * cap * (1 - 0.45 * bead)} ${top + 3 * bead}, ${right} ${y - k * radius}, ${right} ${y}
    C ${right} ${y + k * radius}, ${b + k * cap} ${bottom}, ${b} ${bottom}
    C ${b - span * 0.09} ${bottom + 1.3 * spread}, ${b - span * 0.14} ${bottom - 1.9 * spread}, ${b - span * 0.22} ${bottom - 0.6 * spread}
    S ${a + span * 0.43} ${bottom - 1.8 * spread}, ${a + span * 0.34} ${bottom - 0.4 * spread}
    S ${a + span * 0.1} ${bottom - 1.5 * spread}, ${a} ${bottom}
    C ${a - k * cap} ${bottom}, ${left} ${y + k * radius}, ${left} ${y}
    C ${left} ${y - k * radius}, ${a - k * cap * (1 - 0.45 * bead)} ${top + 3 * bead}, ${a} ${tip} Z`;
}

const SYMBIOTE_TEMPLATE_HTML = `
  <style>
    :host { display: inline-block; position: relative; vertical-align: middle; width: var(--symbiote-width, 3.75rem); max-width: 100%; aspect-ratio: 2 / 1; flex-shrink: 0; }
    slot { display: contents; }
    ::slotted(input[type="checkbox"]) { position: absolute; inset: 0; z-index: 1; width: 100%; height: 100%; margin: 0; padding: 0; appearance: none; -webkit-appearance: none; background: transparent; border: 0; border-radius: 999px; outline: none; cursor: pointer; }
    ::slotted(input[type="checkbox"]:focus-visible) { outline: 2px solid var(--symbiote-focus, #4f46e5); outline-offset: 4px; }
    ::slotted(input:disabled) { cursor: default; }
    svg { display: block; width: 100%; height: 100%; overflow: visible; pointer-events: none; }
    :host(:has(input:disabled)) svg { opacity: .48; }
    @keyframes folds { to { transform: translateY(1.2px) skewY(-.8deg); } }
    @media (prefers-reduced-motion: no-preference) {
      [data-settled] .fold-surface { transform-origin: 194px 85px; animation: folds 2.8s ease-in-out infinite alternate; }
    }
    @media (forced-colors: active) {
      svg { visibility: hidden; }
      ::slotted(input[type="checkbox"]) { appearance: auto; -webkit-appearance: auto; }
      ::slotted(input[type="checkbox"]:focus-visible) { outline-color: Highlight; }
    }
  </style>
  <slot></slot>
  <svg viewBox="0 0 360 180" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">
    <defs>
      <linearGradient id="ceramic" x2=".16" y2="1" gradientUnits="objectBoundingBox">
        <stop stop-color="#f5f3f6"/><stop offset=".48" stop-color="#e2e0e7"/><stop offset=".85" stop-color="#d3d0dc"/><stop offset="1" stop-color="#aaa8b6"/>
      </linearGradient>
      <linearGradient id="well" x2=".12" y2="1">
        <stop stop-color="#99969f"/><stop offset=".11" stop-color="#c4c2cb"/><stop offset=".40" stop-color="#d1d0d7"/><stop offset=".86" stop-color="#d9d7df"/><stop offset="1" stop-color="#e0dfe6"/>
      </linearGradient>
      <clipPath id="well-clip"><rect x="17" y="18.5" width="326" height="143" rx="71.5"/></clipPath>
      <linearGradient id="well-shadow" x2="0" y2="1"><stop stop-color="#5f5a6b" stop-opacity=".58"/><stop offset=".48" stop-color="#75707e" stop-opacity=".15"/><stop offset="1" stop-color="#74707e" stop-opacity="0"/></linearGradient>
      <radialGradient id="porcelain" cx=".34" cy=".23" r=".85">
        <stop stop-color="#eae9ec"/><stop offset=".53" stop-color="#e1e0e4"/><stop offset=".84" stop-color="#d4d2da"/><stop offset="1" stop-color="#b7b5be"/>
      </radialGradient>
      <linearGradient id="ceramic-edge" x2=".52" y2="1">
        <stop stop-color="#fff" stop-opacity=".85"/><stop offset=".48" stop-color="#eceaf0" stop-opacity=".12"/><stop offset="1" stop-color="#aaa7b5" stop-opacity=".8"/>
      </linearGradient>
      <radialGradient id="ground"><stop stop-opacity=".45"/><stop offset=".7" stop-opacity=".17"/><stop offset="1" stop-opacity="0"/></radialGradient>
      <filter id="thumb-blur" x="-35%" y="-35%" width="170%" height="185%"><feGaussianBlur stdDeviation="4.1"/></filter>
      <filter id="broad-reflection" x="-25%" y="-25%" width="150%" height="150%"><feGaussianBlur stdDeviation="2.2"/></filter>
      <filter id="fold-light" filterUnits="userSpaceOnUse" x="8" y="20" width="211" height="138" color-interpolation-filters="sRGB">
        <feGaussianBlur in="SourceAlpha" stdDeviation="1.8" result="relief"/>
        <feSpecularLighting in="relief" surfaceScale="5.8" specularConstant=".86" specularExponent="24" lighting-color="#e1e0ef" result="light"><feDistantLight azimuth="232" elevation="46"/></feSpecularLighting>
        <feComposite in="light" in2="SourceAlpha" operator="in" result="gloss"/>
        <feMerge><feMergeNode in="SourceGraphic"/><feMergeNode in="gloss"/></feMerge>
      </filter>
      <linearGradient id="oil" x1=".4" x2=".56" y2="1">
        <stop stop-color="#1b1b22"/><stop offset=".17" stop-color="#111115"/><stop offset=".39" stop-color="#0a0a0d"/><stop offset=".72" stop-color="#050507"/><stop offset="1" stop-color="#0b0b10"/>
      </linearGradient>
      <radialGradient id="softbox" cx=".43" cy=".01" r=".66" gradientTransform="matrix(1 0 0 .75 0 0)">
        <stop stop-color="#c1c2d3" stop-opacity=".78"/><stop offset=".18" stop-color="#9b9caf" stop-opacity=".42"/><stop offset=".49" stop-color="#666877" stop-opacity=".16"/><stop offset="1" stop-color="#454657" stop-opacity="0"/>
      </radialGradient>
      <linearGradient id="wet-edge" x1="0" y1="0" x2=".69" y2="1">
        <stop stop-color="#f0f0fc"/><stop offset=".2" stop-color="#8c8d9c"/><stop offset=".39" stop-color="#2b2b31"/><stop offset=".65" stop-color="#131e1d"/><stop offset=".88" stop-color="#161921"/><stop offset="1" stop-color="#444053"/>
      </linearGradient>
      <radialGradient id="dome" cx=".26" cy=".19" r=".83">
        <stop stop-color="#34343d"/><stop offset=".14" stop-color="#23232b"/><stop offset=".36" stop-color="#0d0d11"/><stop offset=".71" stop-color="#050507"/><stop offset="1" stop-color="#060609" stop-opacity=".34"/>
      </radialGradient>
      <linearGradient id="glint" x1="0" y1="0" x2="1" y2=".65">
        <stop stop-color="#36363e" stop-opacity=".08"/><stop offset=".24" stop-color="#c4c4d3" stop-opacity=".85"/><stop offset=".51" stop-color="#7e7e91" stop-opacity=".46"/><stop offset="1" stop-color="#545465" stop-opacity="0"/>
      </linearGradient>
      <linearGradient id="ridge" gradientUnits="userSpaceOnUse" x1="14" y1="0" x2="201" y2="36">
        <stop stop-color="#0b0c0e"/><stop offset=".12" stop-color="#858592"/><stop offset=".2" stop-color="#141519"/><stop offset=".31" stop-color="#4c4c58"/><stop offset=".4" stop-color="#a3a3b2"/><stop offset=".49" stop-color="#22232a"/><stop offset=".67" stop-color="#6f707e"/><stop offset=".82" stop-color="#262730"/><stop offset="1" stop-color="#09090c"/>
      </linearGradient>
      <linearGradient id="hairline" gradientUnits="userSpaceOnUse" x1="16" y1="0" x2="207" y2="48">
        <stop stop-color="#d4d3e2" stop-opacity=".16"/><stop offset=".18" stop-color="#cecfdb"/><stop offset=".29" stop-color="#656675" stop-opacity=".38"/><stop offset=".52" stop-color="#eeecfe" stop-opacity=".94"/><stop offset=".68" stop-color="#7c7d8b"/><stop offset="1" stop-color="#32343f" stop-opacity=".03"/>
      </linearGradient>
      <path id="skin" data-part="skin"/>
      <clipPath id="inside"><use href="#skin"/></clipPath>
      <g id="thread">
        <path d="M 3 -5 C -4 -2 -11 2 -19 1 C -24 0 -25 -3 -28 -2 C -33 0 -31 5 -27 5 C -24 5 -23 3 -19 3 C -9 3 -4 5 5 8 Z" fill="#0b0b10"/>
        <path d="M -29 0 Q -27 -2 -24 1 M -20 2 Q -9 2 -3 -1" fill="none" stroke="#9e9dab" stroke-width=".75"/>
      </g>
      <g id="drip-shape">
        <path d="M -16 -3 C -7 -1 -7 4 -5 10 C -4 15 -1 16 -3 20 C -9 30 5 34 5 24 C 5 20 1 17 4 11 C 6 5 6 0 15 -3 Z" fill="url(#oil)" stroke="#08080c" stroke-width="1.3"/>
        <path d="M -9 0 C -5 4 -6 10 -2 13 M -3 23 Q -5 28 -1 28" fill="none" stroke="url(#glint)" stroke-width="1.5" stroke-linecap="round"/>
      </g>
    </defs>
    <ellipse cx="180" cy="171" rx="171" ry="17" fill="url(#ground)"/>
    <g data-part="ceramic">
      <rect x="2" y="3.5" width="356" height="173" rx="86.5" fill="url(#ceramic)" stroke="url(#ceramic-edge)" stroke-width="1.25"/>
      <rect x="17" y="18.5" width="326" height="143" rx="71.5" fill="url(#well)"/>
      <g clip-path="url(#well-clip)"><rect x="16.5" y="19.5" width="327" height="144" rx="72" fill="none" stroke="url(#well-shadow)" stroke-width="7" filter="url(#broad-reflection)"/></g>
      <path d="M18 88 A70 70 0 0 1 88 19 H272 A70 70 0 0 1 340 68" fill="none" stroke="#706e7d" stroke-opacity=".33" stroke-width="1.4"/>
      <g data-part="thumb">
        <circle cy="94.2" r="63.8" fill="#524e60" opacity=".34" filter="url(#thumb-blur)"/>
        <circle cy="89.5" r="63" fill="url(#porcelain)" stroke="url(#ceramic-edge)" stroke-width=".8"/>
      </g>
    </g>
    <g data-part="liquid">
      <use href="#drip-shape" data-part="fringe"/>
      <use href="#drip-shape" data-part="foot"/>
      <g data-part="strands"><use href="#thread" data-part="strandTop"/><use href="#thread" data-part="strandBottom"/></g>
      <use href="#skin" fill="url(#oil)" stroke="#070709" stroke-width="2.4"/>
      <use href="#skin" fill="url(#softbox)" stroke="url(#wet-edge)" stroke-width="1.1"/>
      <g clip-path="url(#inside)">
        <g data-part="ribbons"><g class="fold-surface" filter="url(#fold-light)">
          <path d="M17 66 C31 50 40 69 49 54 C65 31 74 61 87 61 C102 61 114 35 140 35 C162 34 174 55 202 63 C167 61 159 46 141 46 C117 44 107 70 86 70 C67 68 64 45 54 58 C41 75 30 59 18 74 Z" fill="#08090c"/>
          <path d="M18 66 C33 51 41 69 50 54 C65 32 74 61 87 61 C104 61 115 35 140 35 C162 35 176 56 201 63 C174 59 157 41 141 41 C117 38 105 66 87 66 C69 66 65 42 53 56 C40 73 31 57 18 70 Z" fill="url(#ridge)"/>
          <path d="M21 62 C34 54 41 67 50 53 C64 34 72 59 84 60 M95 59 C111 55 118 36 140 36 C159 35 171 51 185 56" fill="none" stroke="url(#hairline)" stroke-width="1.05" stroke-linecap="round"/>
          <path d="M14 75 C36 63 52 69 70 72 C89 75 104 86 123 89 C143 92 159 83 176 80 C158 89 145 101 122 96 C100 92 87 81 68 79 C47 78 30 71 17 82 Z" fill="#09090c"/>
          <path d="M17 74 C40 63 53 71 70 73 C89 75 107 89 126 90 C143 91 155 85 169 82 C147 96 132 97 117 92 C98 88 86 79 68 78 C46 75 30 70 18 78 Z" fill="url(#ridge)"/>
          <path d="M29 70 C54 67 61 75 79 76 C95 78 109 91 128 91" fill="none" stroke="url(#hairline)" stroke-width=".85"/>
          <path d="M24 107 C50 98 73 112 92 127 C108 140 128 144 149 143 C124 151 103 145 87 131 C67 113 47 104 24 112 Z" fill="url(#ridge)" opacity=".51"/>
          <path d="M47 104 C75 110 84 128 105 135" fill="none" stroke="url(#hairline)" stroke-width=".65" opacity=".6"/>
          <path d="M61 73 C82 73 93 91 109 107 C133 132 144 146 171 149 C187 151 208 148 217 152 C222 156 211 158 206 156 C172 154 152 156 130 137 C105 117 89 84 62 77 Z" fill="url(#ridge)" opacity=".42"/>
          <path d="M27 55 C44 52 59 63 77 62 C98 63 105 54 127 54 C155 52 180 66 201 66 Q207 64 210 65 Q215 70 204 72 C174 71 148 57 126 59 C106 58 96 69 77 68 C57 67 40 59 28 61 Q24 60 27 55 Z" fill="url(#ridge)" opacity=".77"/>
          <path d="M117 56 C146 49 171 62 188 64 M26 56 Q28 55 31 56" fill="none" stroke="url(#hairline)" stroke-width=".7"/>
          <path d="M50 74 C55 83 51 97 54 104 C58 109 64 110 68 114 C58 111 50 110 49 105 C49 96 52 83 48 74 Z" fill="#27282e" opacity=".7"/>
          <path d="M20 64 C16 64 15 71 21 76 C25 79 26 76 25 72 C23 73 20 71 21 68 Z M44 67 C52 70 53 61 59 60 C65 58 66 64 74 67 C64 65 63 62 59 63 C54 64 55 71 44 70 Z" fill="url(#ridge)"/>
        </g></g>
        <g data-part="dome">
          <ellipse rx="67" ry="68" fill="url(#dome)"/>
          <path d="M -65 -2 C -63 -36 -41 -59 -12 -63 C -35 -54 -49 -38 -57 -12 Z" fill="url(#glint)" opacity=".9" filter="url(#broad-reflection)"/>
          <path d="M -63 -12 C -59 -33 -45 -50 -26 -58" fill="none" stroke="url(#glint)" stroke-width="1.05"/>
        </g>
        <g data-part="glints" fill="url(#glint)"><ellipse cx="326" cy="40" rx="2.1" ry="4.6" transform="rotate(29 326 40)"/><ellipse cx="200" cy="77" rx="4.1" ry="1.75" transform="rotate(-18 200 77)"/></g>
      </g>
    </g>
  </svg>
`;

interface SymbioteSwitchElement extends HTMLElement {
  checked: boolean;
  sync: (animate: boolean) => void;
}

function registerSymbioteSwitch() {
  if (typeof window === "undefined" || typeof customElements === "undefined") return;
  if (customElements.get("symbiote-switch")) return;

  const template = document.createElement("template");
  template.innerHTML = SYMBIOTE_TEMPLATE_HTML;

  class SymbioteSwitch extends HTMLElement {
    private parts: Record<string, Element>;
    private position = 0;
    private target = 0;
    private frame = 0;
    private lastTime = 0;
    private motion: MediaQueryList;
    private resetRoot: Node | null = null;
    private onChangeBound: (e: Event) => void;
    private onResetBound: (e: Event) => void;
    private onMotionBound: () => void;

    constructor() {
      super();
      const root = this.attachShadow({ mode: "open" });
      root.append(template.content.cloneNode(true));
      this.parts = Object.fromEntries(
        Array.from(root.querySelectorAll("[data-part]"), (el) => [
          (el as HTMLElement).dataset.part!,
          el,
        ])
      );
      this.motion = window.matchMedia("(prefers-reduced-motion: reduce)");
      this.onChangeBound = (event: Event) => {
        if (event.target === this.input) this.sync(true);
      };
      this.onResetBound = (event: Event) => {
        if (event.target === this.input?.form) queueMicrotask(() => this.sync(false));
      };
      this.onMotionBound = () => this.sync(false);
      root.querySelector("slot")?.addEventListener("slotchange", () => this.sync(false));
      this.step = this.step.bind(this);
    }

    get input(): HTMLInputElement | null {
      return this.querySelector('input[type="checkbox"]');
    }

    get checked(): boolean {
      return this.input?.checked ?? false;
    }

    set checked(value: boolean) {
      if (this.input) this.input.checked = Boolean(value);
      this.sync(true);
    }

    connectedCallback() {
      this.addEventListener("change", this.onChangeBound);
      this.resetRoot = this.getRootNode();
      this.resetRoot.addEventListener("reset", this.onResetBound, true);
      this.motion.addEventListener("change", this.onMotionBound);
      this.sync(false);
    }

    disconnectedCallback() {
      this.removeEventListener("change", this.onChangeBound);
      this.resetRoot?.removeEventListener("reset", this.onResetBound, true);
      this.motion.removeEventListener("change", this.onMotionBound);
      cancelAnimationFrame(this.frame);
      this.frame = 0;
    }

    sync(animate: boolean) {
      this.target = Number(this.checked);
      if (!animate || this.motion.matches || !this.isConnected) {
        cancelAnimationFrame(this.frame);
        this.frame = 0;
        this.position = this.target;
        this.draw();
      } else if (!this.frame && this.position !== this.target) {
        this.lastTime = performance.now();
        this.frame = requestAnimationFrame(this.step);
      }
    }

    step(time: number) {
      const elapsed = Math.max(0, time - this.lastTime);
      this.lastTime = time;
      this.position = this.target
        ? Math.min(1, this.position + elapsed / DURATION.engage)
        : Math.max(0, this.position - elapsed / DURATION.release);
      this.draw();
      this.frame = this.position === this.target ? 0 : requestAnimationFrame(this.step);
    }

    draw() {
      const p = this.position;
      const art = this.parts;
      const cx = 269;
      const cy = 89.5 + 140 * (1 - ramp(0.025, 0.54, p));
      const radius = 19 + 46 * ramp(0.22, 0.54, p);
      const spread = ramp(0.54, 0.94, p);
      const rim = ramp(0.6, 0.92, p);
      const left = (cx - radius) * (1 - spread) + 2 * spread;
      const right = cx + radius + (358 - cx - radius) * rim;
      const heightRadius = radius + 21.5 * rim;
      const bead = 1 - ramp(0.23, 0.53, p);
      art.thumb.setAttribute("transform", `translate(${90 + (cx - 90) * ramp(0.29, 0.56, p)} 0)`);
      art.ceramic.setAttribute("opacity", String(1 - ramp(0.94, 1, p)));
      art.liquid.setAttribute("opacity", String(ramp(0.018, 0.14, p)));
      art.liquid.toggleAttribute("data-settled", p === 1);
      if (p === 0) return;

      art.skin.setAttribute("d", filmOutline(left, right, cy, heightRadius, spread, bead));
      art.dome.setAttribute("transform", `translate(${cx} ${cy}) scale(${radius / 66})`);
      art.ribbons.setAttribute("opacity", String(ramp(0.56, 0.88, p)));
      art.ribbons.setAttribute(
        "transform",
        `translate(${left - 2} 0) scale(${0.25 + 0.75 * spread} 1)`
      );
      art.glints.setAttribute("opacity", String(ramp(0.79, 0.96, p)));

      const threads = ramp(0.51, 0.65, p) * (1 - ramp(0.78, 0.95, p));
      art.strands.setAttribute("opacity", String(ramp(0, 0.24, threads)));
      art.strandTop.setAttribute(
        "transform",
        `translate(${left + 0.14 * heightRadius} ${cy - 0.46 * heightRadius}) scale(${threads} .8) rotate(8)`
      );
      art.strandBottom.setAttribute(
        "transform",
        `translate(${left + 0.14 * heightRadius} ${cy + 0.46 * heightRadius}) scale(${threads} -.75) rotate(-8)`
      );
      const fringe = ramp(0.83, 0.99, p);
      art.fringe.setAttribute("transform", `translate(206 ${cy + heightRadius - 2}) scale(${fringe})`);
      const foot = ramp(0.15, 0.35, p) * (1 - ramp(0.65, 0.82, p));
      art.foot.setAttribute(
        "transform",
        `translate(${cx} ${cy + heightRadius - 1}) scale(${0.88 * foot} ${0.79 * foot})`
      );
    }
  }

  customElements.define("symbiote-switch", SymbioteSwitch);
}

export interface SymbioteToggleProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  id?: string;
  name?: string;
  disabled?: boolean;
  ariaLabel?: string;
  width?: string;
  className?: string;
}

export function SymbioteToggle({
  checked,
  onChange,
  id,
  name,
  disabled = false,
  ariaLabel,
  width = "3.75rem",
  className,
}: SymbioteToggleProps) {
  const autoId = useId();
  const inputId = id ?? autoId;
  const switchRef = useRef<SymbioteSwitchElement | null>(null);
  const prevCheckedRef = useRef(checked);

  useEffect(() => {
    registerSymbioteSwitch();
    switchRef.current?.sync?.(false);
  }, []);

  useEffect(() => {
    if (prevCheckedRef.current !== checked) {
      prevCheckedRef.current = checked;
      switchRef.current?.sync?.(true);
    }
  }, [checked]);

  return React.createElement(
    "symbiote-switch",
    {
      ref: switchRef,
      className,
      style: { "--symbiote-width": width } as React.CSSProperties,
    },
    <input
      id={inputId}
      name={name}
      type="checkbox"
      role="switch"
      aria-label={ariaLabel}
      checked={checked}
      disabled={disabled}
      onChange={(e) => {
        prevCheckedRef.current = e.target.checked;
        onChange(e.target.checked);
      }}
    />
  );
}

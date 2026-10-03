import type { Config } from "tailwindcss";

/**
 * Design tokens — "Calibrated Academic".
 *
 * The authoritative contract is DESIGN.md. Its frontmatter is normative; the
 * token names below are reproduced verbatim, including `brand-*`. They are NOT
 * renamed to `primary-*` or any other convention, because the document names
 * them and renaming them would fork the contract.
 *
 * Rules enforced here:
 *  - No colour exists that DESIGN.md does not list. Adding one is a contract
 *    change, not a local decision, so there is no `extend.colors` catch-all.
 *  - Status families are bg/fg/border triples, so a status presentation is
 *    internally consistent by construction and its text contrast is guaranteed.
 *  - Token NAMES are additive (`rounded-panel`, `text-title`, `shadow-overlay`,
 *    `h-13`). Tailwind's own defaults are left intact, because ~40 existing
 *    screens consume them; removing them would be a cross-cutting rewrite, not a
 *    design-system change. New code uses the names; old code keeps rendering.
 *  - Motion exposes only opacity/transform/background-color/border-color. A
 *    duration that animated `height`, `top`, or `width` would be a layout
 *    thrash, which DESIGN.md section 8 forbids.
 */
const config: Config = {
  content: [
    "./pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./components/**/*.{js,ts,jsx,tsx,mdx}",
    "./app/**/*.{js,ts,jsx,tsx,mdx}",
    "./lib/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        // The sole interactive accent: primary actions, links, focus rings, the
        // active navigation item, and selected states. Nowhere else.
        // Deliberately NOT renamed to `primary-*` — DESIGN.md names it `brand`.
        brand: {
          50: "#eef2ff",
          100: "#e0e7ff",
          200: "#c7d2fe",
          500: "#6366f1",
          600: "#4f46e5",
          700: "#4338ca",
          950: "#1e1b4b",
        },

        // Neutral scale for all text, borders, and muted fills.
        // ink-400 is disabled/decorative content ONLY — never text a user must
        // read (it fails contrast on the light surfaces by design).
        ink: {
          50: "#f8fafc",
          100: "#f1f5f9",
          200: "#e2e8f0",
          300: "#cbd5e1",
          400: "#94a3b8",
          500: "#64748b",
          700: "#334155",
          900: "#0f172a",
        },

        // Four explicit layers defining the page's physical structure.
        surface: {
          page: "#f8fafc",
          raised: "#ffffff",
          sunken: "#f1f5f9",
          inverse: "#0f172a",
        },

        // Semantic families. Each is a bg/fg/border triple: a status
        // presentation always reads text as `<family>-fg` on `<family>-bg`, never
        // as an ink colour, so contrast is correct without per-screen thought.
        success: { bg: "#ecfdf5", fg: "#065f46", border: "#a7f3d0" },
        warning: { bg: "#fffbeb", fg: "#92400e", border: "#fde68a" },
        danger: { bg: "#fff1f2", fg: "#9f1239", border: "#fecdd3" },
        info: { bg: "#eef2ff", fg: "#3730a3", border: "#c7d2fe" },
      },

      fontFamily: {
        sans: ["var(--font-plus-jakarta)", "Plus Jakarta Sans", "system-ui", "sans-serif"],
        // Any figure a user compares against another figure — marks,
        // percentages, timers, ranks, roll numbers. Tabular so digits align in
        // a column and do not shift as a value updates.
        numeric: ["ui-monospace", "SFMono-Regular", "Menlo", "monospace"],
      },

      // The ten-step scale, used by role. Sizes are normative: if no step fits a
      // need, the scale is wrong and should be raised here, not worked around
      // with an arbitrary pixel value in a screen.
      fontSize: {
        label: ["12px", { lineHeight: "16px" }],
        "body-sm": ["13px", { lineHeight: "1.5" }],
        body: ["14px", { lineHeight: "1.5" }],
        "body-md": ["16px", { lineHeight: "1.5" }],
        "title-sm": ["18px", { lineHeight: "1.25" }],
        title: ["20px", { lineHeight: "1.25" }],
        "title-lg": ["24px", { lineHeight: "1.25" }],
        display: ["30px", { lineHeight: "36px", fontWeight: "800" }],
        "display-lg": ["36px", { lineHeight: "1.2", fontWeight: "800" }],
        "display-xl": ["48px", { lineHeight: "1.2", fontWeight: "800" }],
      },

      // Named by the thing they apply to, chosen by size and role. A card and
      // its inner control never share a radius; the control is one step tighter.
      borderRadius: {
        base: "8px",
        control: "12px",
        panel: "16px",
        pill: "9999px",
      },

      // Depth signals a change of physical layer and nothing else. A shadow is
      // never decorative, and two shadows are never stacked on one element to
      // invent depth.
      boxShadow: {
        flat: "none",
        // Resting cards and dropdowns sitting on the page.
        raised: "0 1px 3px 0 rgb(15 23 42 / 0.07), 0 1px 2px -1px rgb(15 23 42 / 0.05)",
        // Pressed/active state, and the resting state of a primary button.
        lifted: "0 2px 6px -1px rgb(15 23 42 / 0.12), 0 1px 2px -1px rgb(15 23 42 / 0.06)",
        // Modals and drawers only.
        overlay: "0 25px 50px -12px rgb(15 23 42 / 0.28)",
      },

      // DESIGN.md section 7: Tailwind's 4px rhythm is unchanged, and exactly two
      // steps are added because the interface needs them and they are missing
      // from the default scale. Adding them here is what makes `h-13` and `h-15`
      // real; as Tailwind v4-only classes they previously emitted no CSS and
      // those elements silently collapsed to auto height.
      spacing: {
        13: "3.25rem",
        15: "3.75rem",
      },

      transitionDuration: {
        fast: "120ms",
        base: "180ms",
      },

      transitionTimingFunction: {
        // The single ease-out curve DESIGN.md specifies.
        base: "cubic-bezier(0.16, 1, 0.3, 1)",
      },

      // DESIGN.md section 10: focus is always visible, on every focusable
      // element, in the brand accent. This is the one place the accent is
      // allowed to appear on its own.
      ringColor: {
        DEFAULT: "#4f46e5",
      },
      ringOffsetColor: {
        DEFAULT: "#ffffff",
      },

      keyframes: {
        // Opacity + transform only. Both terminate at the same visual state, so
        // dropping them under prefers-reduced-motion (see globals.css) removes
        // the motion without changing the result.
        "fade-in": {
          from: { opacity: "0" },
          to: { opacity: "1" },
        },
        "fade-out": {
          from: { opacity: "1" },
          to: { opacity: "0" },
        },
        "overlay-in": {
          from: { opacity: "0" },
          to: { opacity: "1" },
        },
        "overlay-out": {
          from: { opacity: "1" },
          to: { opacity: "0" },
        },
        "scale-in": {
          from: { opacity: "0", transform: "scale(0.97)" },
          to: { opacity: "1", transform: "scale(1)" },
        },
        "scale-out": {
          from: { opacity: "1", transform: "scale(1)" },
          to: { opacity: "0", transform: "scale(0.97)" },
        },
        "drawer-in": {
          from: { opacity: "0", transform: "translateX(-100%)" },
          to: { opacity: "1", transform: "translateX(0)" },
        },
        "drawer-out": {
          from: { opacity: "1", transform: "translateX(0)" },
          to: { opacity: "0", transform: "translateX(-100%)" },
        },
      },
      animation: {
        // Durations come from the contract: `base` for enter/exit, dropdowns,
        // drawers and modals; `fast` is reserved for hover/focus/colour.
        "fade-in": "fade-in var(--motion-base) var(--ease-base) both",
        "fade-out": "fade-out var(--motion-base) var(--ease-base) both",
        "overlay-in": "overlay-in var(--motion-base) var(--ease-base) both",
        "overlay-out": "overlay-out var(--motion-base) var(--ease-base) both",
        "scale-in": "scale-in var(--motion-base) var(--ease-base) both",
        "scale-out": "scale-out var(--motion-base) var(--ease-base) both",
        "drawer-in": "drawer-in var(--motion-base) var(--ease-base) both",
        "drawer-out": "drawer-out var(--motion-base) var(--ease-base) both",
        "spin-slow": "spin 1s linear infinite",
      },
    },
  },
  plugins: [],
};

export default config;
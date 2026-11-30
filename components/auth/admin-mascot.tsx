"use client";

import React from "react";

interface AdminMascotProps {
  step: "identifier" | "password";
  isLoading?: boolean;
  hasError?: boolean;
  textProgress?: number; // 0..1 when typing identifier
}

/**
 * Glossy 3D-styled iOS Animoji Educator / Admin mascot on a transparent background.
 * - Watches input subtly while entering username/email
 * - Raises hands gently over glasses in privacy mode during password entry
 * - Smiles & gives a warm nod while authenticating
 */
export function AdminMascot({
  step,
  isLoading = false,
  hasError = false,
  textProgress = 0,
}: AdminMascotProps) {
  const isPasswordMode = step === "password" && !isLoading;
  const lookOffsetX =
    step === "identifier" ? (Math.min(Math.max(textProgress, 0), 1) - 0.5) * 4.4 : 0;
  const lookOffsetY = step === "identifier" ? 1.1 : 0;

  return (
    <div
      className="relative mx-auto mb-3 flex h-28 w-28 items-center justify-center select-none bg-transparent"
      aria-hidden="true"
    >
      <div
        className={`relative flex h-28 w-28 items-center justify-center bg-transparent transition-transform duration-500 ease-out ${
          isLoading
            ? "scale-105"
            : hasError
            ? "-rotate-3"
            : "hover:scale-[1.03]"
        }`}
      >
        <svg
          viewBox="0 0 120 120"
          className="relative z-10 h-28 w-28 overflow-visible drop-shadow-[0_12px_20px_rgba(15,23,42,0.3)]"
        >
          <defs>
            <radialGradient id="mlAdminSkin" cx="42%" cy="32%" r="68%">
              <stop offset="0%" stopColor="#fde3c8" />
              <stop offset="55%" stopColor="#f5c095" />
              <stop offset="100%" stopColor="#de9667" />
            </radialGradient>
            <linearGradient id="mlAdminHair" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#334155" />
              <stop offset="55%" stopColor="#1e293b" />
              <stop offset="100%" stopColor="#0f172a" />
            </linearGradient>
            <linearGradient id="mlAdminBlazer" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#1e293b" />
              <stop offset="60%" stopColor="#0f172a" />
              <stop offset="100%" stopColor="#020617" />
            </linearGradient>
            <linearGradient id="mlAdminTie" x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#6366f1" />
              <stop offset="100%" stopColor="#3b82f6" />
            </linearGradient>
            <linearGradient id="mlAdminGlasses" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.32" />
              <stop offset="100%" stopColor="#818cf8" stopOpacity="0.16" />
            </linearGradient>
            <linearGradient id="mlAdminFrame" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#cbd5e1" />
              <stop offset="50%" stopColor="#64748b" />
              <stop offset="100%" stopColor="#1e293b" />
            </linearGradient>
            <linearGradient id="mlAdminBadge" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#facc15" />
              <stop offset="100%" stopColor="#eab308" />
            </linearGradient>
          </defs>

          <g className="ml-animoji-float" style={{ transformOrigin: "60px 62px" }}>
            {/* Shoulders & crisp collared blazer */}
            <path
              d="M22 114 C23 91, 38 82, 60 82 C82 82, 97 91, 98 114 Z"
              fill="url(#mlAdminBlazer)"
            />
            {/* Crisp white shirt V-neck */}
            <path d="M47 83 L60 107 L73 83 Z" fill="#f8fafc" />
            {/* Collar lapels */}
            <path d="M44 83 L54 96 L48 83 Z" fill="#e2e8f0" />
            <path d="M76 83 L66 96 L72 83 Z" fill="#e2e8f0" />
            {/* Silk tie */}
            <path d="M57 86 L63 86 L64 93 L60 112 L56 93 Z" fill="url(#mlAdminTie)" />
            {/* Subtle lapel shield pin */}
            <circle cx="77" cy="99" r="3.4" fill="url(#mlAdminBadge)" />
            <path
              d="M75.5 99 L76.7 100.3 L78.8 97.9"
              stroke="#0f172a"
              strokeWidth="1.2"
              strokeLinecap="round"
              strokeLinejoin="round"
              fill="none"
            />

            {/* Neck */}
            <rect x="52" y="73" width="16" height="14" rx="7" fill="#e3a273" />

            {/* Ears */}
            <circle cx="29.5" cy="56" r="6.8" fill="#efa87a" />
            <circle cx="90.5" cy="56" r="6.8" fill="#efa87a" />

            {/* Head */}
            <ellipse cx="60" cy="54" rx="29.5" ry="30" fill="url(#mlAdminSkin)" />
            {/* Soft blush */}
            <ellipse cx="38.5" cy="62" rx="5.2" ry="2.8" fill="#f43f5e" opacity="0.2" />
            <ellipse cx="81.5" cy="62" rx="5.2" ry="2.8" fill="#f43f5e" opacity="0.2" />

            {/* Styled neat educator hair */}
            <path
              d="M30 50 C29 27, 45 18, 61 18 C79 18, 91 29, 90 50 C86 38, 76 31, 61 31 C45 31, 35 38, 30 50 Z"
              fill="url(#mlAdminHair)"
            />
            <path
              d="M37 31 C45 22, 66 21, 78 28 C70 25, 51 26, 37 31 Z"
              fill="#64748b"
              opacity="0.35"
            />

            {/* Eyebrows */}
            <path
              d="M40 43.5 Q46 40.5 52 43"
              stroke="#1e293b"
              strokeWidth="2.3"
              strokeLinecap="round"
              fill="none"
              transform={hasError ? "rotate(8 46 43)" : undefined}
            />
            <path
              d="M68 43 Q74 40.5 80 43.5"
              stroke="#1e293b"
              strokeWidth="2.3"
              strokeLinecap="round"
              fill="none"
              transform={hasError ? "rotate(-8 74 43)" : undefined}
            />

            {/* Eyes */}
            <g className="ml-animoji-blink" style={{ transformOrigin: "60px 53px" }}>
              <circle cx="46" cy="53" r="5.6" fill="#ffffff" />
              <circle cx="74" cy="53" r="5.6" fill="#ffffff" />
              <circle
                cx={46 + lookOffsetX}
                cy={53 + lookOffsetY}
                r="3.2"
                fill="#0f172a"
                style={{ transition: "cx 180ms ease, cy 180ms ease" }}
              />
              <circle
                cx={74 + lookOffsetX}
                cy={53 + lookOffsetY}
                r="3.2"
                fill="#0f172a"
                style={{ transition: "cx 180ms ease, cy 180ms ease" }}
              />
              <circle cx={47 + lookOffsetX} cy={51.7 + lookOffsetY} r="1.2" fill="#ffffff" />
              <circle cx={75 + lookOffsetX} cy={51.7 + lookOffsetY} r="1.2" fill="#ffffff" />
            </g>

            {/* Nose */}
            <path
              d="M59.5 53 Q61.5 59 58 61.5"
              stroke="#cf8558"
              strokeWidth="2"
              strokeLinecap="round"
              fill="none"
            />

            {/* Sleek modern metal/glass frames */}
            <g opacity="0.96">
              <rect
                x="35.5"
                y="46.5"
                width="20.5"
                height="13.5"
                rx="5.5"
                fill="url(#mlAdminGlasses)"
                stroke="url(#mlAdminFrame)"
                strokeWidth="2.1"
              />
              <rect
                x="64"
                y="46.5"
                width="20.5"
                height="13.5"
                rx="5.5"
                fill="url(#mlAdminGlasses)"
                stroke="url(#mlAdminFrame)"
                strokeWidth="2.1"
              />
              <path
                d="M56 52.5 Q60 50.5 64 52.5"
                stroke="url(#mlAdminFrame)"
                strokeWidth="2"
                fill="none"
              />
              {/* Lens glare */}
              <path
                d="M38.5 50 L43 48.5"
                stroke="#ffffff"
                strokeWidth="1.4"
                strokeLinecap="round"
                opacity="0.7"
              />
              <path
                d="M67 50 L71.5 48.5"
                stroke="#ffffff"
                strokeWidth="1.4"
                strokeLinecap="round"
                opacity="0.7"
              />
            </g>

            {/* Mouth: confident smile / focused / error */}
            {isLoading ? (
              <path
                d="M51 67.5 Q60 75 69 67.5 Z"
                fill="#991b1b"
                stroke="#7f1d1d"
                strokeWidth="1.2"
              />
            ) : hasError ? (
              <path
                d="M53 71 Q60 66.5 67 71"
                stroke="#7c2d12"
                strokeWidth="2.4"
                strokeLinecap="round"
                fill="none"
              />
            ) : isPasswordMode ? (
              <path
                d="M54 68.5 Q60 71.5 66 68.5"
                stroke="#7c2d12"
                strokeWidth="2.3"
                strokeLinecap="round"
                fill="none"
              />
            ) : (
              <path
                d="M51.5 67.5 Q60 73.5 68.5 67.5"
                stroke="#7c2d12"
                strokeWidth="2.5"
                strokeLinecap="round"
                fill="none"
              />
            )}

            {/* Privacy hands raising smoothly over glasses during password entry */}
            <g
              style={{
                transform: isPasswordMode
                  ? "translateY(-19px) scale(1)"
                  : "translateY(28px) scale(0.9)",
                opacity: isPasswordMode ? 1 : 0,
                transformOrigin: "60px 65px",
                transition:
                  "transform 340ms cubic-bezier(0.22, 1, 0.36, 1), opacity 220ms ease",
              }}
            >
              <g transform="rotate(-8 43 72)">
                <rect
                  x="33"
                  y="63"
                  width="21"
                  height="16"
                  rx="7.5"
                  fill="url(#mlAdminSkin)"
                  stroke="#d99062"
                  strokeWidth="1.2"
                />
                <line x1="39.5" y1="64" x2="39.5" y2="71" stroke="#d99062" strokeWidth="1.1" strokeLinecap="round" />
                <line x1="44" y1="63.5" x2="44" y2="71" stroke="#d99062" strokeWidth="1.1" strokeLinecap="round" />
                <line x1="48.5" y1="64" x2="48.5" y2="71" stroke="#d99062" strokeWidth="1.1" strokeLinecap="round" />
              </g>
              <g transform="rotate(8 77 72)">
                <rect
                  x="66"
                  y="63"
                  width="21"
                  height="16"
                  rx="7.5"
                  fill="url(#mlAdminSkin)"
                  stroke="#d99062"
                  strokeWidth="1.2"
                />
                <line x1="71.5" y1="64" x2="71.5" y2="71" stroke="#d99062" strokeWidth="1.1" strokeLinecap="round" />
                <line x1="76" y1="63.5" x2="76" y2="71" stroke="#d99062" strokeWidth="1.1" strokeLinecap="round" />
                <line x1="80.5" y1="64" x2="80.5" y2="71" stroke="#d99062" strokeWidth="1.1" strokeLinecap="round" />
              </g>
            </g>
          </g>
        </svg>
      </div>
    </div>
  );
}

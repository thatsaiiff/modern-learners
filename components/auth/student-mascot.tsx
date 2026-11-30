"use client";

import React from "react";

interface StudentMascotProps {
  step: "roll" | "pin";
  isLoading: boolean;
  hasError: boolean;
  rollProgress?: number; // 0..1 as roll number is typed
}

/**
 * Glossy iOS-Animoji inspired interactive Student Mascot.
 * - Watches gently & tracks eyes as Roll Number is entered.
 * - Raises hands to cover its eyes while entering the 4-Digit PIN.
 * - Shows subtle celebratory bounce while signing in or tilted surprise on error.
 */
export function StudentMascot({
  step,
  isLoading,
  hasError,
  rollProgress = 0,
}: StudentMascotProps) {
  const coverEyes = step === "pin" && !isLoading;
  const eyeOffsetX = step === "roll" ? (rollProgress - 0.5) * 4.5 : 0;
  const eyeOffsetY = step === "roll" ? 2.4 : 0;

  return (
    <div
      className="relative mx-auto mb-4 flex h-24 w-24 items-center justify-center select-none"
      aria-hidden="true"
    >
      {/* Glossy Liquid Glass Medallion */}
      <div
        className={`relative flex h-24 w-24 items-center justify-center rounded-[28px] border border-white/40 shadow-[0_18px_38px_-12px_rgba(37,99,235,0.55),inset_0_1.5px_1px_rgba(255,255,255,0.6)] transition-transform duration-500 ease-out ${
          isLoading
            ? "scale-105"
            : hasError
            ? "-rotate-3"
            : "hover:scale-[1.03]"
        }`}
        style={{
          background:
            "radial-gradient(circle at 28% 20%, #60a5fa 0%, #3b82f6 38%, #4f46e5 82%, #312e81 100%)",
        }}
      >
        {/* Top specular glass highlight */}
        <div
          className="pointer-events-none absolute inset-x-2 top-1.5 h-8 rounded-t-[20px] opacity-60"
          style={{
            background:
              "linear-gradient(180deg, rgba(255,255,255,0.55) 0%, rgba(255,255,255,0) 100%)",
          }}
        />

        <svg
          viewBox="0 0 120 120"
          className="relative z-10 h-[86px] w-[86px] overflow-visible drop-shadow-[0_6px_12px_rgba(15,23,42,0.28)]"
        >
          <defs>
            <radialGradient id="animoji-skin" cx="42%" cy="34%" r="68%">
              <stop offset="0%" stopColor="#ffe4c9" />
              <stop offset="65%" stopColor="#f8c89c" />
              <stop offset="100%" stopColor="#e5a370" />
            </radialGradient>
            <linearGradient id="animoji-hair" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#312e81" />
              <stop offset="50%" stopColor="#1e1b4b" />
              <stop offset="100%" stopColor="#090a1a" />
            </linearGradient>
            <linearGradient id="animoji-hoodie" x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#ffffff" stopOpacity="0.95" />
              <stop offset="100%" stopColor="#c7d2fe" stopOpacity="0.95" />
            </linearGradient>
            <linearGradient id="animoji-cap" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#fde047" />
              <stop offset="100%" stopColor="#f59e0b" />
            </linearGradient>
          </defs>

          <g className="ml-animoji-float">
            {/* Shoulders / collar */}
            <path
              d="M 26 112 C 28 92, 42 86, 60 86 C 78 86, 92 92, 94 112 Z"
              fill="url(#animoji-hoodie)"
            />

            {/* Ears */}
            <circle cx="26" cy="60" r="8" fill="#f0b685" />
            <circle cx="94" cy="60" r="8" fill="#f0b685" />

            {/* Headphones band & glossy earcups */}
            <path
              d="M 24 58 C 24 27, 96 27, 96 58"
              fill="none"
              stroke="#38bdf8"
              strokeWidth="4.5"
              strokeLinecap="round"
            />
            <rect x="17" y="49" width="10" height="20" rx="5" fill="#0f172a" stroke="#38bdf8" strokeWidth="2" />
            <rect x="93" y="49" width="10" height="20" rx="5" fill="#0f172a" stroke="#38bdf8" strokeWidth="2" />

            {/* 3D Sculpted Head */}
            <rect x="28" y="28" width="64" height="62" rx="30" fill="url(#animoji-skin)" />

            {/* Styled Hair Swoosh */}
            <path
              d="M 27 49 C 26 24, 46 16, 63 18 C 82 20, 94 31, 93 49 C 87 38, 76 34, 62 35 C 47 36, 37 32, 33 42 Z"
              fill="url(#animoji-hair)"
            />
            <path
              d="M 45 20 C 56 12, 74 14, 79 25 C 68 23, 55 24, 45 20 Z"
              fill="#4338ca"
              opacity="0.7"
            />

            {/* Golden spark badge on hair/temple */}
            <circle cx="82" cy="27" r="3.5" fill="url(#animoji-cap)" />

            {/* Rosy Cheeks */}
            <ellipse cx="40" cy="65" rx="6" ry="3.2" fill="#fb7185" opacity="0.32" />
            <ellipse cx="80" cy="65" rx="6" ry="3.2" fill="#fb7185" opacity="0.32" />

            {/* Eyebrows */}
            <path
              d={hasError ? "M 39 46 Q 45 43 50 47" : "M 39 46 Q 45 42 51 45"}
              fill="none"
              stroke="#1e1b4b"
              strokeWidth="2.6"
              strokeLinecap="round"
            />
            <path
              d={hasError ? "M 70 47 Q 75 43 81 46" : "M 69 45 Q 75 42 81 46"}
              fill="none"
              stroke="#1e1b4b"
              strokeWidth="2.6"
              strokeLinecap="round"
            />

            {/* Glossy Scholar Glasses + Interactive Eyes */}
            <g className="ml-animoji-blink">
              <circle cx="45" cy="56" r="8.2" fill="#ffffff" stroke="#1e293b" strokeWidth="2.2" />
              <circle cx="75" cy="56" r="8.2" fill="#ffffff" stroke="#1e293b" strokeWidth="2.2" />
              <line x1="53.2" y1="56" x2="66.8" y2="56" stroke="#1e293b" strokeWidth="2.2" />

              {/* Left Pupil */}
              <circle
                cx={45 + eyeOffsetX}
                cy={56 + eyeOffsetY}
                r="4"
                fill="#0f172a"
                className="transition-all duration-200"
              />
              <circle
                cx={43.6 + eyeOffsetX}
                cy={54.4 + eyeOffsetY}
                r="1.4"
                fill="#ffffff"
              />

              {/* Right Pupil */}
              <circle
                cx={75 + eyeOffsetX}
                cy={56 + eyeOffsetY}
                r="4"
                fill="#0f172a"
                className="transition-all duration-200"
              />
              <circle
                cx={73.6 + eyeOffsetX}
                cy={54.4 + eyeOffsetY}
                r="1.4"
                fill="#ffffff"
              />
            </g>

            {/* Nose & Expressive Smile */}
            <path
              d="M 58 63 Q 60 66 62 63"
              fill="none"
              stroke="#d98a55"
              strokeWidth="2"
              strokeLinecap="round"
            />
            {isLoading ? (
              <path
                d="M 50 73 Q 60 83 70 73 Z"
                fill="#e11d48"
                stroke="#9f1239"
                strokeWidth="1.5"
              />
            ) : hasError ? (
              <path
                d="M 52 76 Q 60 71 68 76"
                fill="none"
                stroke="#9f1239"
                strokeWidth="2.5"
                strokeLinecap="round"
              />
            ) : (
              <path
                d="M 51 72 Q 60 79 69 72"
                fill="none"
                stroke="#7c2d12"
                strokeWidth="2.6"
                strokeLinecap="round"
              />
            )}

            {/* Animated Privacy Hands covering eyes during 4-Digit PIN entry */}
            <g
              style={{
                transform: coverEyes
                  ? "translateY(0px) scale(1)"
                  : "translateY(42px) scale(0.9)",
                opacity: coverEyes ? 1 : 0,
                transition:
                  "transform 380ms cubic-bezier(0.22, 1.15, 0.36, 1), opacity 220ms ease",
                transformOrigin: "60px 80px",
              }}
            >
              {/* Left raised hand */}
              <path
                d="M 28 74 C 24 60, 32 45, 44 47 C 52 48, 55 58, 51 67 C 46 74, 34 78, 28 74 Z"
                fill="url(#animoji-skin)"
                stroke="#e09f6c"
                strokeWidth="1.5"
              />
              <path d="M 35 52 L 38 61 M 41 49 L 43 60 M 47 50 L 47 61" stroke="#e09f6c" strokeWidth="1.2" strokeLinecap="round" />

              {/* Right raised hand */}
              <path
                d="M 92 74 C 96 60, 88 45, 76 47 C 68 48, 65 58, 69 67 C 74 74, 86 78, 92 74 Z"
                fill="url(#animoji-skin)"
                stroke="#e09f6c"
                strokeWidth="1.5"
              />
              <path d="M 85 52 L 82 61 M 79 49 L 77 60 M 73 50 L 73 61" stroke="#e09f6c" strokeWidth="1.2" strokeLinecap="round" />
            </g>
          </g>
        </svg>
      </div>
    </div>
  );
}

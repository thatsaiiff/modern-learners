"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  AlertCircle,
  Pencil,
  Loader2,
} from "lucide-react";
import { Button, buttonClasses } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ThemeToggle } from "@/components/ui/theme-toggle";
import { StudentMascot } from "@/components/auth/student-mascot";
import { encryptCredentialsPayload } from "@/lib/auth/client-crypto";

const ROLL_COMPLETE_REGEX = /^\d{2}-\d{4}-\d{3}$/;

export default function StudentLoginPage() {
  const router = useRouter();
  const [step, setStep] = useState<"roll" | "pin">("roll");
  const [rollNumber, setRollNumber] = useState("");
  const [pin, setPin] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const rollInputRef = useRef<HTMLInputElement>(null);
  const pinInputRef = useRef<HTMLInputElement>(null);
  const submittingPinRef = useRef<string | null>(null);

  useEffect(() => {
    if (step === "pin") {
      const id = window.setTimeout(() => {
        pinInputRef.current?.focus();
      }, 60);
      return () => window.clearTimeout(id);
    } else {
      rollInputRef.current?.focus();
    }
  }, [step]);

  const attemptLogin = useCallback(
    async (roll: string, digits: string) => {
      const trimmedRoll = roll.trim();
      const trimmedPin = digits.trim();

      if (!trimmedRoll) {
        setError("Please enter your academic roll number.");
        setStep("roll");
        return;
      }

      if (!/^\d{4}$/.test(trimmedPin)) {
        setError("PIN must be exactly 4 digits.");
        return;
      }

      if (submittingPinRef.current === `${trimmedRoll}:${trimmedPin}`) return;
      submittingPinRef.current = `${trimmedRoll}:${trimmedPin}`;

      try {
        setError(null);
        setIsLoading(true);
        const encryptedBody = await encryptCredentialsPayload(
          {
            rollNumber: trimmedRoll,
            pin: trimmedPin,
          },
          "/api/auth/student/login"
        );
        const res = await fetch("/api/auth/student/login", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(encryptedBody),
        });

        const data = await res.json();

        if (!res.ok || !data.success) {
          setError(data.error || "Login failed. Please check your roll number and PIN.");
          setPin("");
          submittingPinRef.current = null;
          setIsLoading(false);
          window.setTimeout(() => pinInputRef.current?.focus(), 40);
          return;
        }

        router.push("/student");
        router.refresh();
      } catch {
        setError("Network error. Please check your connection and try again.");
        setPin("");
        submittingPinRef.current = null;
        setIsLoading(false);
      }
    },
    [router]
  );

  const handleRollChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    setRollNumber(val);
    setError(null);
    if (ROLL_COMPLETE_REGEX.test(val.trim())) {
      setStep("pin");
    }
  };

  const handleRollSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = rollNumber.trim();
    if (!trimmed) {
      setError("Please enter your academic roll number.");
      return;
    }
    setError(null);
    setStep("pin");
  };

  const handlePinChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (isLoading) return;
    const digits = e.target.value.replace(/\D/g, "").slice(0, 4);
    setPin(digits);
    setError(null);
    if (digits.length === 4) {
      void attemptLogin(rollNumber, digits);
    }
  };

  const handleEditRoll = () => {
    if (isLoading) return;
    setPin("");
    setError(null);
    submittingPinRef.current = null;
    setStep("roll");
  };

  return (
    <div className="min-h-screen flex flex-col justify-between p-4 sm:p-6">
      <div className="max-w-md w-full mx-auto pt-6 sm:pt-12">
        <div className="mb-6 flex items-center justify-between gap-2">
          <Link
            href="/"
            className={buttonClasses({
              variant: "outline",
              size: "sm",
              className: "rounded-pill px-4 gap-1.5 backdrop-blur-2xl",
            })}
          >
            <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Back to Home</span>
          </Link>
          <ThemeToggle compact />
        </div>

        <div className="ml-glass-card rounded-panel p-6 sm:p-8 shadow-elevated animate-scale-in">
          <div className="text-center mb-6">
            <StudentMascot
              step={step}
              isLoading={isLoading}
              hasError={Boolean(error)}
              rollProgress={Math.min(1, rollNumber.length / 11)}
            />
            <h1 className="text-title font-extrabold text-ink-900 tracking-tight">
              {step === "roll" ? "Roll Number" : "4 Digit PIN"}
            </h1>
            <p className="text-body-sm text-ink-500 mt-1">
              {step === "roll"
                ? "Enter your academic roll number"
                : "Enter your PIN to continue"}
            </p>
          </div>

          {error && (
            <div className="mb-5 rounded-control bg-danger-bg border border-danger-border p-3.5 flex items-start space-x-2.5 text-body-sm text-danger-fg font-medium">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {step === "roll" ? (
            <form onSubmit={handleRollSubmit} className="space-y-4">
              <Input
                ref={rollInputRef}
                label="Roll Number"
                placeholder="e.g. 08-2627-001"
                value={rollNumber}
                onChange={handleRollChange}
                disabled={isLoading}
                autoComplete="username"
                enterKeyHint="next"
                required
              />

              <Button
                type="submit"
                className="w-full mt-2 h-12 text-body font-bold gap-2"
                disabled={!rollNumber.trim()}
              >
                <span>Continue</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Button>
            </form>
          ) : (
            <div className="space-y-5">
              {/* Confirmed roll number chip */}
              <div className="ml-glass-card-flat flex items-center justify-between rounded-control px-3.5 py-2.5 border border-ink-200">
                <div>
                  <p className="text-label font-semibold uppercase tracking-wider text-ink-500">
                    Roll Number
                  </p>
                  <p className="text-body font-bold tabular-nums text-ink-900">{rollNumber.trim()}</p>
                </div>
                <button
                  type="button"
                  onClick={handleEditRoll}
                  disabled={isLoading}
                  className="inline-btn inline-flex items-center gap-1 rounded-base px-2.5 py-1.5 text-body-sm font-semibold text-brand-600 hover:bg-brand-50 transition"
                >
                  <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                  Change
                </button>
              </div>

              {/* 4-Digit Numeric PIN Pad (opens numeric keypad on all mobile devices) */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (pin.length === 4) void attemptLogin(rollNumber, pin);
                }}
                className="space-y-4"
              >
                <div>
                  <label htmlFor="student-pin-input" className="sr-only">
                    4 Digit PIN
                  </label>

                  <div
                    className="relative mx-auto flex max-w-[260px] items-center justify-center gap-3 cursor-text"
                    onClick={() => pinInputRef.current?.focus()}
                  >
                    <input
                      id="student-pin-input"
                      ref={pinInputRef}
                      type="tel"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      maxLength={4}
                      value={pin}
                      onChange={handlePinChange}
                      disabled={isLoading}
                      autoComplete="one-time-code"
                      enterKeyHint="go"
                      aria-label="4 Digit PIN"
                      className="absolute inset-0 z-10 h-full w-full opacity-0 text-[16px] cursor-pointer"
                    />
                    {[0, 1, 2, 3].map((slot) => {
                      const filled = slot < pin.length;
                      const active = !isLoading && slot === Math.min(pin.length, 3);
                      return (
                        <div
                          key={slot}
                          aria-hidden="true"
                          className={`ml-glass-card-flat flex h-14 w-13 items-center justify-center rounded-control border text-title font-extrabold transition-all ${
                            active
                              ? "border-brand-500 ring-2 ring-brand-500/30"
                              : filled
                              ? "border-brand-200"
                              : "border-ink-200"
                          }`}
                        >
                          {filled ? (
                            <span className="h-3 w-3 rounded-full bg-brand-500 shadow-lifted" />
                          ) : (
                            <span className="h-1.5 w-1.5 rounded-full bg-ink-300/60" />
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {isLoading && (
                    <p className="text-body-sm text-ink-500 mt-3 flex items-center justify-center gap-1.5 font-medium text-center">
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-brand-500" />
                      <span>Signing in…</span>
                    </p>
                  )}
                </div>
              </form>
            </div>
          )}
          <div className="mt-5 text-center">
            <Link href="/enroll" className={buttonClasses({ variant: "link" })}>New student? Request enrollment</Link>
          </div>
        </div>
      </div>

      <div className="text-center text-body-sm text-ink-400 py-4">
        Mindora
      </div>
    </div>
  );
}

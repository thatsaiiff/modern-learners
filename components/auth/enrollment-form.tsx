"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import {
  ArrowRight,
  BookOpen,
  Check,
  ChevronDown,
  MessageCircle,
  Search,
  Sparkles,
  Volume2,
  VolumeX,
} from "lucide-react";
import { Button, buttonClasses } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { StudentMascot } from "@/components/auth/student-mascot";
import { playSoothingChime, setAmbientSoundEnabled, unlockIosAudio } from "@/lib/ui-sound";

type Status = { status: "PENDING" | "APPROVED" | "REJECTED"; rollNumber?: string | null };

export function EnrollmentForm({
  classes,
  reference,
}: {
  classes: { classNumber: number; name: string }[];
  reference: string;
}) {
  const [tracking, setTracking] = useState(Boolean(reference));
  const [id, setId] = useState(reference);
  const [result, setResult] = useState<Status | null>(null);
  const [busy, setBusy] = useState(false);
  const [pinFocused, setPinFocused] = useState(false);
  const [error, setError] = useState("");

  // Animated Liquid Glass Class Dropdown
  const [selectedClass, setSelectedClass] = useState<string>("");
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  // Interactive Animated WhatsApp Checkbox & Confirmation
  const [whatsappOptIn, setWhatsappOptIn] = useState(false);
  const [whatsappPop, setWhatsappPop] = useState(false);

  // Soothing theme sound toggle
  const [soundOn, setSoundOn] = useState(false);

  useEffect(() => {
    function handleOutside(e: MouseEvent | TouchEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setDropdownOpen(false);
      }
    }
    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("touchstart", handleOutside, { passive: true });
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("touchstart", handleOutside);
      setAmbientSoundEnabled(false);
    };
  }, []);

  function toggleAmbient() {
    const next = !soundOn;
    setSoundOn(next);
    if (next) {
      unlockIosAudio();
      setAmbientSoundEnabled(true);
      playSoothingChime("success");
    } else {
      setAmbientSoundEnabled(false);
    }
  }

  function changeMode() {
    playSoothingChime("toggle");
    setTracking(!tracking);
    setResult(null);
    setError("");
    setDropdownOpen(false);
  }

  function handleSelectClass(val: string) {
    setSelectedClass(val);
    setDropdownOpen(false);
    setError("");
    playSoothingChime("success");
  }

  function handleToggleWhatsapp() {
    const next = !whatsappOptIn;
    setWhatsappOptIn(next);
    if (next) {
      setWhatsappPop(true);
      playSoothingChime("success");
      setTimeout(() => setWhatsappPop(false), 650);
    } else {
      playSoothingChime("tap");
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!tracking && !selectedClass) {
      setError("Please choose your class before submitting.");
      setDropdownOpen(true);
      playSoothingChime("tap");
      return;
    }

    const data = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    try {
      const body = tracking
        ? { id: data.get("id"), pin: data.get("pin") }
        : {
            name: data.get("name"),
            email: data.get("email"),
            phone: data.get("phone"),
            whatsappOptIn,
            classNumber: Number(selectedClass),
            pin: data.get("pin"),
          };
      const response = await fetch(tracking ? "/api/enrollment-requests/status" : "/api/enrollment-requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "Please try again.");
      playSoothingChime("success");
      if (tracking) {
        setResult(payload);
      } else {
        setId(payload.id);
        setTracking(true);
        setResult({ status: "PENDING" });
        window.history.replaceState(null, "", `/enroll?request=${encodeURIComponent(payload.id)}`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not connect. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  const activeClassObj = classes.find((c) => String(c.classNumber) === selectedClass);

  const heading = result
    ? {
        PENDING: "Awaiting approval",
        APPROVED: "Welcome to class!",
        REJECTED: "Application declined",
      }[result.status]
    : tracking
      ? "Track your application"
      : "Join Mindora";

  return (
    <section className="ml-glass-card rounded-card p-6 sm:p-8 shadow-elevated backdrop-blur-2xl">
      <div className="mb-4 flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 rounded-full border border-ink-400/30 bg-ink-500/10 px-3 py-1 text-[11px] font-bold uppercase tracking-[0.16em] text-ink-600">
          <Sparkles size={12} aria-hidden="true" />
          Mindora · Enrollment
        </span>
        <button
          type="button"
          onClick={toggleAmbient}
          aria-pressed={soundOn}
          className="ml-enroll-sound-btn inline-flex min-h-[36px] items-center gap-1.5 rounded-full px-3 text-xs font-semibold backdrop-blur-md transition-transform active:scale-95"
        >
          {soundOn ? <Volume2 size={14} /> : <VolumeX size={14} />}
          <span>{soundOn ? "Ambient On" : "Ambient Off"}</span>
        </button>
      </div>

      <StudentMascot
        step={pinFocused ? "pin" : "roll"}
        isLoading={busy || result?.status === "APPROVED"}
        hasError={Boolean(error)}
      />
      <h1 className="text-center text-h1 text-ink-900">{heading}</h1>
      <p className="mt-1 text-center text-body-sm text-ink-500">
        {result?.status === "APPROVED"
          ? `Your Roll Number is ${result.rollNumber}. Sign in with your roll number and PIN.`
          : result?.status === "PENDING"
            ? `Reference ID: ${id}. Keep this and your 4-digit PIN until an administrator approves it.`
            : result?.status === "REJECTED"
              ? "Please contact Mindora support before applying again."
              : tracking
                ? "Enter your Reference ID and the 4-digit PIN you chose."
                : "Your enrollment opens only after administrator approval."}
      </p>

      {result ? (
        <div className="mt-6 flex flex-col gap-3">
          {result.status === "APPROVED" ? (
            <Link href="/login" className={buttonClasses({ variant: "primary", size: "lg", className: "w-full" })}>
              Go to Student Sign In <ArrowRight size={18} />
            </Link>
          ) : (
            <Button onClick={() => setResult(null)} variant="outline" className="w-full">
              Check again
            </Button>
          )}
        </div>
      ) : (
        <form onSubmit={submit} className="mt-6 space-y-4">
          {error ? (
            <p className="rounded-lg border border-red-400/30 bg-red-500/10 px-3 py-2 text-body-sm font-medium text-red-600 dark:text-red-400">
              {error}
            </p>
          ) : null}

          {tracking ? (
            <Input
              name="id"
              label="Reference ID"
              value={id}
              onChange={(e) => setId(e.target.value)}
              placeholder="REQ-..."
              required
            />
          ) : (
            <>
              <Input
                name="name"
                label="Student’s full name"
                autoComplete="name"
                minLength={2}
                maxLength={100}
                required
              />

              {/* Animated Liquid Glass Custom Class Dropdown */}
              <div ref={dropdownRef} className="relative flex flex-col gap-1.5">
                <label className="text-label font-medium text-ink-700" htmlFor="enroll-class-trigger">
                  Class <span className="text-red-500 ml-0.5">*</span>
                </label>
                <input type="hidden" name="classNumber" value={selectedClass} />
                <button
                  id="enroll-class-trigger"
                  type="button"
                  aria-haspopup="listbox"
                  aria-expanded={dropdownOpen}
                  onClick={() => {
                    playSoothingChime("toggle");
                    setDropdownOpen((prev) => !prev);
                  }}
                  className={`ml-enroll-trigger flex min-h-[44px] w-full items-center justify-between rounded-input border px-3.5 py-2 text-left text-body font-medium backdrop-blur-xl transition-all duration-200 ${
                    dropdownOpen ? "ml-enroll-trigger-open" : ""
                  }`}
                >
                  <span className={activeClassObj ? "font-semibold" : "opacity-60"}>
                    {activeClassObj ? activeClassObj.name : "Choose your class"}
                  </span>
                  <ChevronDown
                    size={18}
                    className={`opacity-70 transition-transform duration-300 ease-out ${
                      dropdownOpen ? "rotate-180 opacity-100" : "rotate-0"
                    }`}
                  />
                </button>

                <div
                  role="listbox"
                  aria-label="Choose your class"
                  className={`ml-enroll-menu absolute left-0 right-0 top-full z-40 mt-2 origin-top overflow-hidden rounded-2xl p-1.5 backdrop-blur-2xl transition-all duration-250 ease-out ${
                    dropdownOpen
                      ? "pointer-events-auto translate-y-0 scale-100 opacity-100"
                      : "pointer-events-none -translate-y-2 scale-95 opacity-0"
                  }`}
                >
                  {classes.map((row, idx) => {
                    const isSelected = String(row.classNumber) === selectedClass;
                    return (
                      <button
                        key={row.classNumber}
                        type="button"
                        role="option"
                        aria-selected={isSelected}
                        onClick={() => handleSelectClass(String(row.classNumber))}
                        style={{ transitionDelay: dropdownOpen ? `${idx * 22}ms` : "0ms" }}
                        className={`flex min-h-[42px] w-full items-center justify-between rounded-xl px-3 py-2 text-left text-sm font-medium transition-all duration-150 ${
                          isSelected ? "ml-enroll-option-active" : "ml-enroll-option"
                        }`}
                      >
                        <span>{row.name}</span>
                        {isSelected ? <Check size={16} strokeWidth={2.6} /> : null}
                      </button>
                    );
                  })}
                </div>
              </div>

              <Input
                name="email"
                type="email"
                label="Email address"
                autoComplete="email"
                maxLength={254}
                required
                helperText="Student or parent’s email for enrollment and fee updates."
              />
              <Input
                name="phone"
                type="tel"
                label="Mobile number"
                autoComplete="tel"
                placeholder="+91"
                maxLength={35}
                required
              />

              {/* Animated Glossy WhatsApp Opt-In Toggle Card */}
              <button
                type="button"
                role="checkbox"
                aria-checked={whatsappOptIn}
                onClick={handleToggleWhatsapp}
                className={`group relative flex w-full items-start gap-3.5 rounded-2xl border p-3.5 text-left backdrop-blur-xl transition-all duration-300 active:scale-[0.99] ${
                  whatsappOptIn ? "ml-enroll-whatsapp-active" : "ml-enroll-whatsapp"
                }`}
              >
                <span
                  className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition-all duration-300 ${
                    whatsappOptIn
                      ? "scale-110 border-emerald-500 bg-emerald-500 text-white shadow-sm"
                      : "ml-enroll-checkbox-box"
                  }`}
                >
                  <Check
                    size={13}
                    strokeWidth={3}
                    className={`transition-transform duration-200 ${whatsappOptIn ? "scale-100" : "scale-0"}`}
                  />
                </span>

                <span className="flex-1">
                  <span className="block text-body-sm font-semibold text-ink-800">
                    Send enrollment and fee updates to this number on WhatsApp
                  </span>
                  <span
                    className={`mt-1 flex items-center gap-1.5 text-xs font-semibold transition-all duration-300 ${
                      whatsappOptIn
                        ? "translate-y-0 text-emerald-600 opacity-100 dark:text-emerald-400"
                        : "h-0 overflow-hidden -translate-y-1 opacity-0"
                    }`}
                  >
                    <MessageCircle size={13} className={whatsappPop ? "animate-bounce" : ""} />
                    WhatsApp admission alerts &amp; fee receipts enabled
                  </span>
                </span>
              </button>
            </>
          )}

          <Input
            name="pin"
            type="password"
            inputMode="numeric"
            pattern="\d{4}"
            maxLength={4}
            label="4-digit PIN"
            required
            onFocus={() => setPinFocused(true)}
            onBlur={() => setPinFocused(false)}
          />
          <Button type="submit" size="lg" className="w-full" isLoading={busy}>
            {tracking ? "Check status" : "Submit enrollment request"}
          </Button>
        </form>
      )}

      <div className="mt-5 border-t border-ink-100 pt-4 text-center">
        <button
          type="button"
          onClick={changeMode}
          className="inline-flex min-h-[44px] items-center gap-2 text-body-sm font-semibold text-amber-600 hover:text-amber-700 dark:text-amber-400 dark:hover:text-amber-300"
        >
          {tracking ? (
            <>
              <BookOpen size={16} /> Need to enroll a new student?
            </>
          ) : (
            <>
              <Search size={16} /> Already applied? Track status
            </>
          )}
        </button>
      </div>
    </section>
  );
}

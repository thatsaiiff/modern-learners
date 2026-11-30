"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, AlertCircle } from "lucide-react";
import { Button, buttonClasses } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ThemeToggle } from "@/components/ui/theme-toggle";
import { AdminMascot } from "@/components/auth/admin-mascot";
import { encryptCredentialsPayload } from "@/lib/auth/client-crypto";

export default function AdminLoginPage() {
  const router = useRouter();
  const [identifier, setIdentifier] = useState("admin");
  const [password, setPassword] = useState("");
  const [passwordFocused, setPasswordFocused] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!identifier.trim() || !password) {
      setError("Please provide username/email and password.");
      return;
    }

    try {
      setIsLoading(true);
      const encryptedBody = await encryptCredentialsPayload(
        {
          identifier: identifier.trim(),
          password,
        },
        "/api/auth/admin/login"
      );
      const res = await fetch("/api/auth/admin/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(encryptedBody),
      });

      const data = await res.json();

      if (!res.ok || !data.success) {
        setError(data.error || "Invalid username or password.");
        setIsLoading(false);
        return;
      }

      router.push("/admin");
      router.refresh();
    } catch {
      setError("Network error. Please try again.");
      setIsLoading(false);
    }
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
            <AdminMascot
              step={passwordFocused || password.length > 0 ? "password" : "identifier"}
              isLoading={isLoading}
              hasError={Boolean(error)}
              textProgress={Math.min(1, identifier.length / 16)}
            />
            <h1 className="text-title font-extrabold text-ink-900 tracking-tight">
              Admin &amp; Staff Login
            </h1>
            <p className="text-body-sm text-ink-500 mt-1">
              Saif Classes encrypted educator sign-in
            </p>
          </div>

          {error && (
            <div className="mb-5 rounded-control bg-danger-bg border border-danger-border p-3.5 flex items-start space-x-2.5 text-body-sm text-danger-fg font-medium">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <Input
              label="Username or Email"
              placeholder="e.g. admin"
              value={identifier}
              onChange={(e) => {
                setIdentifier(e.target.value);
                setError(null);
              }}
              onFocus={() => setPasswordFocused(false)}
              disabled={isLoading}
              autoComplete="username"
              required
            />

            <Input
              label="Password"
              type="password"
              placeholder="Enter admin password"
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                setError(null);
              }}
              onFocus={() => setPasswordFocused(true)}
              onBlur={() => setPasswordFocused(false)}
              disabled={isLoading}
              autoComplete="current-password"
              required
            />

            <Button
              type="submit"
              variant="secondary"
              className="w-full mt-2 h-12 text-body font-bold bg-surface-inverse text-white hover:bg-surface-inverse shadow-lifted"
              isLoading={isLoading}
              disabled={isLoading || !identifier.trim() || !password}
            >
              {isLoading ? "Decrypting & Signing In..." : "Sign In"}
            </Button>
          </form>
        </div>
      </div>

      <div className="text-center text-body-sm text-ink-400 py-4">
        Modern Learners — Saif Classes
      </div>
    </div>
  );
}

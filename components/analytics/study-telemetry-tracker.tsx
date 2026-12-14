"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";

declare global {
  interface Window {
    dataLayer?: Array<Record<string, unknown>>;
    gtag?: (...args: unknown[]) => void;
  }
}

function sectionFromPath(pathname: string): string {
  if (pathname === "/student") return "home";
  if (pathname.startsWith("/student/learn")) return "shorts";
  if (pathname.startsWith("/student/homework")) return "homework";
  if (pathname.startsWith("/student/syllabus")) return "syllabus";
  if (pathname.startsWith("/student/tutor")) return "tutor";
  if (pathname.startsWith("/student/exams")) return "exams";
  if (pathname.startsWith("/practice")) return "practice";
  if (pathname.startsWith("/student/leaderboard")) return "leaderboard";
  if (pathname.startsWith("/student/performance")) return "performance";
  if (pathname.startsWith("/student/results")) return "results";
  if (pathname.startsWith("/student/attendance")) return "attendance";
  if (pathname.startsWith("/student/fees")) return "fees";
  return "other";
}

export function trackStudyEvent(
  eventName: string,
  params: Record<string, unknown>,
) {
  if (typeof window === "undefined") return;
  try {
    window.dataLayer = window.dataLayer || [];
    window.dataLayer.push({ event: eventName, ...params });
    if (typeof window.gtag === "function") {
      window.gtag("event", eventName, params);
    }
  } catch {
    // Analytics must never interrupt UX
  }
}

export function StudyTelemetryTracker() {
  const pathname = usePathname();
  const enteredAtRef = useRef<number>(Date.now());
  const activeRouteRef = useRef<string>(pathname);

  useEffect(() => {
    const prevRoute = activeRouteRef.current;
    const prevEntered = enteredAtRef.current;
    if (prevRoute && prevRoute !== pathname) {
      const elapsedSec = Math.max(1, Math.round((Date.now() - prevEntered) / 1000));
      const prevSection = sectionFromPath(prevRoute);
      trackStudyEvent("section_close", {
        section: prevSection,
        route: prevRoute,
        duration_seconds: elapsedSec,
      });
      if (typeof navigator !== "undefined" && navigator.sendBeacon) {
        navigator.sendBeacon(
          "/api/student/telemetry",
          JSON.stringify({
            route: prevRoute,
            section: prevSection,
            eventType: "CLOSE",
            durationSeconds: elapsedSec,
          }),
        );
      }
    }

    activeRouteRef.current = pathname;
    enteredAtRef.current = Date.now();
    const section = sectionFromPath(pathname);

    trackStudyEvent("page_view", {
      page_path: pathname,
      section,
    });

    fetch("/api/student/telemetry", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        route: pathname,
        section,
        eventType: "OPEN",
        durationSeconds: 0,
      }),
    }).catch(() => {});

    // Periodic 30s active dwell heartbeat when tab is visible
    const interval = window.setInterval(() => {
      if (document.visibilityState !== "visible") return;
      trackStudyEvent("study_heartbeat", {
        section,
        route: pathname,
        duration_seconds: 30,
      });
      fetch("/api/student/telemetry", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          route: pathname,
          section,
          eventType: "HEARTBEAT",
          durationSeconds: 30,
        }),
      }).catch(() => {});
    }, 30000);

    const handleVisibilityOrUnload = () => {
      if (document.visibilityState === "hidden") {
        const elapsed = Math.max(
          1,
          Math.min(120, Math.round((Date.now() - enteredAtRef.current) / 1000)),
        );
        enteredAtRef.current = Date.now();
        trackStudyEvent("section_close", {
          section,
          route: pathname,
          duration_seconds: elapsed,
        });
        if (typeof navigator !== "undefined" && navigator.sendBeacon) {
          navigator.sendBeacon(
            "/api/student/telemetry",
            JSON.stringify({
              route: pathname,
              section,
              eventType: "CLOSE",
              durationSeconds: elapsed,
            }),
          );
        }
      } else {
        enteredAtRef.current = Date.now();
      }
    };

    document.addEventListener("visibilitychange", handleVisibilityOrUnload);
    window.addEventListener("pagehide", handleVisibilityOrUnload);

    return () => {
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", handleVisibilityOrUnload);
      window.removeEventListener("pagehide", handleVisibilityOrUnload);
    };
  }, [pathname]);

  return null;
}

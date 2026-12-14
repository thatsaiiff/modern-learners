"use client";

import { useCallback, useSyncExternalStore } from "react";

let globalMuted = true;
let hydrated = false;
const listeners = new Set<() => void>();

function readInitial(): boolean {
  if (typeof window === "undefined") return true;
  if (!hydrated) {
    hydrated = true;
    try {
      const saved = window.localStorage.getItem("ml_video_muted");
      if (saved === "false") globalMuted = false;
      else if (saved === "true") globalMuted = true;
    } catch {
      // Ignore storage access errors
    }
  }
  return globalMuted;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot(): boolean {
  return readInitial();
}

function getServerSnapshot(): boolean {
  return true;
}

export function setGlobalVideoMuted(nextMuted: boolean) {
  globalMuted = nextMuted;
  hydrated = true;
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem("ml_video_muted", String(nextMuted));
    } catch {
      // Ignore
    }
  }
  for (const listener of listeners) {
    listener();
  }
}

export function usePersistentVideoMute() {
  const muted = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  const toggleMuted = useCallback(() => {
    setGlobalVideoMuted(!muted);
  }, [muted]);
  return { muted, setMuted: setGlobalVideoMuted, toggleMuted };
}

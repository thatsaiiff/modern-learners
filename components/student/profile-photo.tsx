"use client";
import { useEffect, useState } from "react";
import { Camera, Trash2 } from "lucide-react";
import { playSoothingChime } from "@/lib/ui-sound";

const STUDENT_EMOTICONS = ["🦊", "🐼", "🦁", "🐨", "🦉", "🐯", "🐰", "🐻"];

function pickEmoticon(seed?: string): string {
  if (!seed) return "🦊";
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) | 0;
  }
  return STUDENT_EMOTICONS[Math.abs(hash) % STUDENT_EMOTICONS.length];
}

export function ProfilePhoto({
  editable = false,
  size = "sm",
  fallbackSeed,
}: {
  editable?: boolean;
  size?: "sm" | "lg";
  fallbackSeed?: string;
}) {
  const [version, setVersion] = useState(0);
  const [missing, setMissing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    function refresh() {
      setMissing(false);
      setVersion(Date.now());
    }
    window.addEventListener("profile-photo-changed", refresh);
    return () => window.removeEventListener("profile-photo-changed", refresh);
  }, []);

  const hasPhoto = !missing;

  return (
    <div className="profile-photo">
      <span className={`profile-portrait ${size === "lg" ? "profile-portrait-lg" : ""}`}>
        {missing ? (
          <span
            aria-hidden="true"
            className={size === "lg" ? "text-3xl leading-none select-none" : "text-lg leading-none select-none"}
            title="Default student avatar"
          >
            {pickEmoticon(fallbackSeed)}
          </span>
        ) : (
          <img
            src={`/api/student/profile/photo?v=${version}`}
            onError={() => setMissing(true)}
            alt="Your profile"
          />
        )}
      </span>

      {editable && (
        <div className="flex flex-wrap items-center gap-2">
          <label className="photo-picker">
            <Camera size={15} aria-hidden="true" />
            <span>{busy ? "Saving…" : hasPhoto ? "Change photo" : "Upload photo"}</span>
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              disabled={busy}
              onChange={async (e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (!file) return;
                if (file.size > 3_000_000) {
                  setMessage("Choose an image under 3 MB.");
                  return;
                }
                setBusy(true);
                setMessage("");
                try {
                  const res = await fetch("/api/student/profile/photo", {
                    method: "PUT",
                    body: file,
                  });
                  if (!res.ok) {
                    throw new Error(
                      res.status === 413
                        ? "Choose an image under 3 MB."
                        : res.status === 400
                        ? "Choose a JPEG, PNG or WebP photo."
                        : "Could not save your photo."
                    );
                  }
                  playSoothingChime("success");
                  window.dispatchEvent(new Event("profile-photo-changed"));
                  setMessage("Photo saved");
                } catch (err) {
                  setMessage(err instanceof Error ? err.message : "Upload failed.");
                } finally {
                  setBusy(false);
                }
              }}
            />
          </label>

          {hasPhoto && (
            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                try {
                  await fetch("/api/student/profile/photo", { method: "DELETE" });
                  playSoothingChime("tap");
                  window.dispatchEvent(new Event("profile-photo-changed"));
                  setMissing(true);
                  setMessage("Removed");
                } finally {
                  setBusy(false);
                }
              }}
              className="inline-flex min-h-11 items-center gap-1 rounded-control border border-ink-200 px-3 text-caption font-semibold text-ink-500 hover:text-danger-fg"
              title="Remove photo"
            >
              <Trash2 size={14} aria-hidden="true" />
              <span>Remove</span>
            </button>
          )}

          {message && (
            <small role="status" className="text-caption font-semibold text-brand-600">
              {message}
            </small>
          )}
        </div>
      )}
    </div>
  );
}

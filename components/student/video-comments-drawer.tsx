"use client";

import React, { useCallback, useEffect, useState } from "react";
import { MessageCircle, Reply, Send, X } from "lucide-react";
import type { PublicVideoComment } from "@/app/api/student/learn/comments/route";
import { ViewportPortal } from "@/components/ui/viewport-portal";

export function VideoCommentsDrawer({
  contentId,
  videoTitle,
  open,
  onClose,
  onCommentAdded,
}: {
  contentId: string | null;
  videoTitle?: string;
  open: boolean;
  onClose: () => void;
  onCommentAdded?: (contentId: string) => void;
}) {
  const [comments, setComments] = useState<PublicVideoComment[]>([]);
  const [loading, setLoading] = useState(false);
  const [draft, setDraft] = useState("");
  const [replyTo, setReplyTo] = useState<{ id: string; authorName: string } | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const loadComments = useCallback(async () => {
    if (!contentId) return;
    try {
      setLoading(true);
      const res = await fetch(
        `/api/student/learn/comments?contentId=${encodeURIComponent(contentId)}`,
        { cache: "no-store" },
      );
      if (!res.ok) return;
      const data = await res.json();
      setComments(data.comments || []);
    } finally {
      setLoading(false);
    }
  }, [contentId]);

  useEffect(() => {
    if (open && contentId) {
      void loadComments();
    }
  }, [open, contentId, loadComments]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!contentId || !draft.trim() || submitting) return;
    try {
      setSubmitting(true);
      const res = await fetch("/api/student/learn/comments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contentId,
          body: draft.trim(),
          parentId: replyTo?.id ?? null,
        }),
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.comment) {
        setDraft("");
        setReplyTo(null);
        await loadComments();
        onCommentAdded?.(contentId);
      }
    } finally {
      setSubmitting(false);
    }
  };

  if (!open || !contentId) return null;

  return (
    <ViewportPortal>
      <div
        className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-sm sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Student comments"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="ml-sh-card ml-sh-sheet-anim w-full max-w-lg rounded-b-none sm:rounded-2xl rounded-t-[24px] p-5 pb-[calc(5.2rem+env(safe-area-inset-bottom))] sm:pb-5 flex flex-col max-h-[82vh] space-y-3.5"
      >
        <div className="mx-auto h-1 w-10 rounded-full bg-[var(--sh-border)] sm:hidden" />

        <div className="flex items-center justify-between gap-3 border-b border-[var(--sh-divider)] pb-3">
          <div className="flex items-center gap-2 min-w-0">
            <MessageCircle className="h-4 w-4 text-[var(--sh-gold)] shrink-0" />
            <div className="min-w-0">
              <h2 className="text-sm font-bold text-[var(--sh-ink)]">Comments</h2>
              {videoTitle && (
                <p className="text-[11px] text-[var(--sh-muted)] truncate">{videoTitle}</p>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close comments"
            className="rounded-full border border-[var(--sh-border)] p-1.5 text-[var(--sh-muted)] hover:text-[var(--sh-ink)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto space-y-3.5 pr-1">
          {loading ? (
            <p className="py-6 text-center text-xs text-[var(--sh-muted)]">
              Loading peer discussion...
            </p>
          ) : comments.length === 0 ? (
            <p className="py-8 text-center text-xs text-[var(--sh-muted)]">
              No comments yet — ask a doubt or share a quick tip with classmates!
            </p>
          ) : (
            comments.map((c) => (
              <div key={c.id} className="space-y-2">
                <div className="flex items-start gap-2.5">
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[var(--sh-nav-active-bg)] text-[10px] font-bold text-[var(--sh-gold)]">
                    {c.authorName.slice(0, 2).toUpperCase()}
                  </span>
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center gap-1.5 text-xs">
                      <span className="font-bold text-[var(--sh-ink)]">
                        {c.authorName}
                      </span>
                      <span className="text-[10px] text-[var(--sh-muted)]">
                        Class {c.classNumber} ·{" "}
                        {new Date(c.createdAt).toLocaleDateString("en-IN", {
                          day: "2-digit",
                          month: "short",
                        })}
                      </span>
                    </div>
                    <p className="text-xs leading-relaxed text-[var(--sh-ink)]">
                      {c.body}
                    </p>
                    <button
                      type="button"
                      onClick={() => setReplyTo({ id: c.id, authorName: c.authorName })}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--sh-muted)] hover:text-[var(--sh-gold)]"
                    >
                      <Reply className="h-3 w-3" />
                      Reply
                    </button>
                  </div>
                </div>

                {c.replies.length > 0 && (
                  <div className="ml-8 space-y-2 border-l border-[var(--sh-border)] pl-3">
                    {c.replies.map((rep) => (
                      <div key={rep.id} className="flex items-start gap-2">
                        <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[var(--sh-surface)] text-[9px] font-bold text-[var(--sh-gold)] border border-[var(--sh-border)]">
                          {rep.authorName.slice(0, 1).toUpperCase()}
                        </span>
                        <div className="min-w-0 space-y-0.5">
                          <span className="text-[11px] font-bold text-[var(--sh-ink)] mr-1.5">
                            {rep.authorName}
                          </span>
                          <span className="text-xs text-[var(--sh-ink)]">{rep.body}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))
          )}
        </div>

        <form onSubmit={handleSubmit} className="space-y-2 border-t border-[var(--sh-divider)] pt-3">
          {replyTo && (
            <div className="flex items-center justify-between rounded-lg bg-[var(--sh-canvas)] px-3 py-1 text-[11px] text-[var(--sh-muted)]">
              <span>Replying to {replyTo.authorName}</span>
              <button
                type="button"
                onClick={() => setReplyTo(null)}
                className="font-semibold text-[var(--sh-gold)]"
              >
                Cancel
              </button>
            </div>
          )}

          <div className="flex items-center gap-2">
            <input
              type="text"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder={
                replyTo ? `Reply to ${replyTo.authorName}...` : "Add a comment or doubt for classmates..."
              }
              maxLength={400}
              className="ml-sh-input h-10 flex-1 rounded-full px-4 text-xs focus:outline-none"
            />
            <button
              type="submit"
              disabled={!draft.trim() || submitting}
              className="ml-sh-gold-btn flex h-10 w-10 shrink-0 items-center justify-center rounded-full disabled:opacity-40"
              aria-label="Send comment"
            >
              <Send className="h-4 w-4" />
            </button>
          </div>
        </form>
      </div>
    </div>
    </ViewportPortal>
  );
}

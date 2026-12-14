"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Heart, Volume2, VolumeX } from "lucide-react";
import { usePersistentVideoMute } from "@/lib/video-mute-store";

export interface DistractionFreeVideoPlayerProps {
  title: string;
  sourceType: string;
  embedUrl?: string | null;
  mediaUrl?: string | null;
  mediaImageUrl?: string | null;
  thumbnailUrl?: string | null;
  aspectRatio?: "16:9" | "9:16" | "1:1";
  durationSeconds?: number;
  autoPlay?: boolean;
  muted?: boolean;
  inlineHero?: boolean;
  loop?: boolean;
  edgeToEdge?: boolean;
  activeInViewport?: boolean;
  className?: string;
  onPlayStateChange?: (playing: boolean) => void;
  onDoubleTapLike?: () => void;
}

function buildSanitizedYoutubeEmbed(rawEmbedUrl: string, autoplay: boolean, muted: boolean): string {
  try {
    const url = new URL(rawEmbedUrl);
    url.searchParams.set("controls", "0");
    url.searchParams.set("enablejsapi", "1");
    url.searchParams.set("rel", "0");
    url.searchParams.set("modestbranding", "1");
    url.searchParams.set("playsinline", "1");
    url.searchParams.set("iv_load_policy", "3");
    url.searchParams.set("disablekb", "1");
    url.searchParams.set("fs", "0");
    url.searchParams.set("loop", "1");
    url.searchParams.set("autoplay", autoplay ? "1" : "0");
    url.searchParams.set("mute", muted ? "1" : "0");
    if (typeof window !== "undefined" && window.location.origin) {
      url.searchParams.set("origin", window.location.origin);
    }
    return url.toString();
  } catch {
    return rawEmbedUrl;
  }
}

export function DistractionFreeVideoPlayer({
  title,
  sourceType,
  embedUrl,
  mediaUrl,
  mediaImageUrl,
  thumbnailUrl,
  aspectRatio = "9:16",
  inlineHero = false,
  loop = true,
  edgeToEdge = false,
  activeInViewport = false,
  className = "",
  onPlayStateChange,
  onDoubleTapLike,
}: DistractionFreeVideoPlayerProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const lastTapRef = useRef<number>(0);

  const { muted, toggleMuted } = usePersistentVideoMute();
  const [playing, setPlaying] = useState(false);
  const [iframeMounted, setIframeMounted] = useState(false);
  const [heartBurst, setHeartBurst] = useState(false);

  const hasMp4 = Boolean(
    mediaUrl?.trim() ||
      (mediaImageUrl && /\.(mp4|webm|mov)(\?|$)/i.test(mediaImageUrl)),
  );
  const resolvedMp4 = mediaUrl?.trim() || (hasMp4 ? mediaImageUrl?.trim() : null);
  const hasYoutube = !hasMp4 && Boolean(embedUrl && embedUrl.includes("youtube"));
  const hasInstagram =
    !hasMp4 && !hasYoutube && (sourceType === "INSTAGRAM_REEL" || Boolean(embedUrl?.includes("instagram")));

  // Initial sanitized embed builds with persistent muted preference so autoplay never fails
  const initialYoutubeSrc = useMemo(() => {
    if (!embedUrl || !hasYoutube) return undefined;
    return buildSanitizedYoutubeEmbed(embedUrl, true, muted);
    // Keep iframe src stable after mount so muting/unmuting uses instant postMessage without reload
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [embedUrl, hasYoutube]);

  const sendYtCommand = useCallback((func: string, args: unknown[] = []) => {
    const win = iframeRef.current?.contentWindow;
    if (!win) return;
    win.postMessage(
      JSON.stringify({
        event: "command",
        func,
        args,
      }),
      "*",
    );
  }, []);

  useEffect(() => {
    onPlayStateChange?.(playing);
  }, [playing, onPlayStateChange]);

  // Auto-play when >50% visible in viewport, stop cleanly when scrolled out
  useEffect(() => {
    if (activeInViewport) {
      if (hasMp4 && videoRef.current) {
        videoRef.current.muted = muted;
        videoRef.current.play().catch(() => {});
        setPlaying(true);
      } else if (hasYoutube) {
        if (!iframeMounted) setIframeMounted(true);
        sendYtCommand(muted ? "mute" : "unMute");
        sendYtCommand("playVideo");
        setPlaying(true);
      }
    } else {
      if (hasMp4 && videoRef.current && !videoRef.current.paused) {
        videoRef.current.pause();
      }
      if (hasYoutube && iframeMounted) {
        sendYtCommand("pauseVideo");
      }
      setPlaying(false);
    }
  }, [activeInViewport, hasMp4, hasYoutube, iframeMounted, muted, sendYtCommand]);

  // Keep mute state synchronized live across all mounted players when user toggles mute/unmute
  useEffect(() => {
    if (hasMp4 && videoRef.current) {
      videoRef.current.muted = muted;
    }
    if (hasYoutube && iframeMounted) {
      sendYtCommand(muted ? "mute" : "unMute");
    }
  }, [muted, hasMp4, hasYoutube, iframeMounted, sendYtCommand]);

  const handleStageTap = useCallback(() => {
    const now = Date.now();
    if (onDoubleTapLike && now - lastTapRef.current < 280) {
      lastTapRef.current = 0;
      setHeartBurst(true);
      onDoubleTapLike();
      window.setTimeout(() => setHeartBurst(false), 680);
      return;
    }
    lastTapRef.current = now;

    // Single tap toggles mute cleanly just like Instagram feed reels
    toggleMuted();
  }, [onDoubleTapLike, toggleMuted]);

  const aspectClass =
    aspectRatio === "16:9"
      ? "aspect-video w-full"
      : aspectRatio === "1:1"
        ? "aspect-square w-full max-w-[440px] mx-auto"
        : inlineHero
          ? "aspect-video w-full"
          : edgeToEdge
            ? "aspect-[4/5] w-full"
            : "aspect-[9/16] w-full max-w-[380px] mx-auto";

  const inferredYtThumb = useMemo(() => {
    if (!embedUrl || !hasYoutube) return undefined;
    const m = embedUrl.match(/\/embed\/([a-zA-Z0-9_-]{11})/);
    return m?.[1] ? `https://i.ytimg.com/vi/${m[1]}/hqdefault.jpg` : undefined;
  }, [embedUrl, hasYoutube]);

  const posterSrc = thumbnailUrl || mediaImageUrl || inferredYtThumb || undefined;
  const radiusClass = edgeToEdge ? "rounded-none sm:rounded-2xl border-y sm:border" : "rounded-2xl border";

  return (
    <div
      className={`group relative overflow-hidden ${radiusClass} border-[var(--sh-border)] bg-black select-none ${aspectClass} ${className}`}
    >
      {/* 1. Native MP4 Stream */}
      {resolvedMp4 && (
        <video
          ref={videoRef}
          src={resolvedMp4}
          poster={posterSrc}
          autoPlay={activeInViewport}
          muted={muted}
          loop={loop}
          playsInline
          preload="metadata"
          onClick={handleStageTap}
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          className="h-full w-full cursor-pointer object-cover"
        />
      )}

      {/* 2. Auto-playing Sanitized YouTube IFrame behind Instagram Tap Shield */}
      {hasYoutube && initialYoutubeSrc && (
        <>
          {iframeMounted ? (
            <iframe
              ref={iframeRef}
              src={initialYoutubeSrc}
              title={title}
              allow="autoplay; encrypted-media; picture-in-picture"
              referrerPolicy="strict-origin-when-cross-origin"
              onLoad={() => {
                if (activeInViewport) {
                  sendYtCommand(muted ? "mute" : "unMute");
                  sendYtCommand("playVideo");
                }
              }}
              className="pointer-events-none h-full w-full border-0"
            />
          ) : (
            posterSrc && (
              <img
                src={posterSrc}
                alt={title}
                className="pointer-events-none h-full w-full object-cover"
              />
            )
          )}
          <button
            type="button"
            aria-label={muted ? `Unmute ${title}` : `Mute ${title}`}
            onClick={handleStageTap}
            className="absolute inset-0 z-10 cursor-pointer bg-transparent focus:outline-none"
          />
        </>
      )}

      {/* 3. Instagram Reel Embed */}
      {hasInstagram && embedUrl && (
        <iframe
          src={embedUrl}
          title={title}
          allow="autoplay; encrypted-media"
          className="h-full w-full border-0 bg-black"
        />
      )}

      {/* Double-tap 60fps Heart Burst */}
      {heartBurst && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center"
        >
          <Heart className="h-20 w-20 fill-rose-500 text-rose-500 drop-shadow-2xl ml-ig-heart-burst" />
        </div>
      )}

      {/* ONLY Instagram-tiny Mute/Unmute Pill in Bottom-Right (ZERO seekbar or extra buttons) */}
      {(hasMp4 || hasYoutube) && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            toggleMuted();
          }}
          aria-label={muted ? "Unmute sound" : "Mute sound"}
          className="absolute right-2.5 bottom-2.5 z-20 flex h-7 w-7 items-center justify-center rounded-full bg-black/60 text-white backdrop-blur-md transition-transform duration-150 active:scale-90"
        >
          {muted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
        </button>
      )}
    </div>
  );
}

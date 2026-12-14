"use client";

import { useEffect, useRef, useState } from "react";
import type { LearnFeedCard } from "@/lib/services/learn-feed.service";
import { DistractionFreeVideoPlayer } from "./distraction-free-video-player";

export function FeedLessonMedia({
  card,
  edgeToEdge = true,
  portraitFull = false,
  onView,
  onDoubleTapLike,
}: {
  card: LearnFeedCard;
  edgeToEdge?: boolean;
  portraitFull?: boolean;
  onView: (card: LearnFeedCard) => void;
  onDoubleTapLike?: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  const [centerActive, setCenterActive] = useState(false);

  useEffect(() => {
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setVisible(true);
        }
        // Starts playing once >= 50% of the video sits in the center viewport; pauses immediately when scrolled away
        const moreThanHalfInCenter = entry.intersectionRatio >= 0.5;
        setCenterActive(moreThanHalfInCenter);
        if (moreThanHalfInCenter) {
          onView(card);
        }
      },
      {
        rootMargin: "-10% 0px -10% 0px",
        threshold: [0, 0.25, 0.5, 0.75],
      },
    );
    if (ref.current) observer.observe(ref.current);
    return () => observer.disconnect();
  }, [card, onView]);

  return (
    <div
      ref={ref}
      className={
        portraitFull
          ? "feed-media-frame w-full max-w-[390px] mx-auto bg-black rounded-2xl overflow-hidden"
          : "feed-media-frame w-full bg-black"
      }
      style={{
        aspectRatio: portraitFull
          ? "9 / 16"
          : card.aspectRatio === "9:16" && edgeToEdge
            ? "4 / 5"
            : card.aspectRatio.replace(":", " / "),
      }}
    >
      {visible && (
        <DistractionFreeVideoPlayer
          title={card.title}
          sourceType={card.sourceType}
          embedUrl={card.embedUrl}
          mediaUrl={card.mediaUrl}
          mediaImageUrl={card.mediaImageUrl}
          thumbnailUrl={card.thumbnailUrl}
          aspectRatio={card.aspectRatio}
          durationSeconds={card.durationSeconds}
          edgeToEdge={portraitFull ? false : edgeToEdge}
          activeInViewport={centerActive}
          onDoubleTapLike={onDoubleTapLike}
        />
      )}
    </div>
  );
}

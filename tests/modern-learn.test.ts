import { describe, expect, it } from "vitest";
import { LearnContentSource, LearnContentStatus } from "@prisma/client";
import {
  buildInstagramEmbedUrl,
  buildYouTubeSafeEmbedUrl,
  computeWeightedRubricScore,
  detectContentAspectRatio,
  detectContentLanguage,
  evaluateAutoPublishGate,
  parseInstagramReelCode,
  parseIsoDurationSeconds,
  parseYouTubeId,
} from "@/lib/services/learn-content.service";
import { computeRecommendedSubjectWeights } from "@/lib/services/learn-feed.service";

describe("Modern Learn — URL parsers, safe embeds & AI auto-publish gate", () => {
  it("parses standard YouTube, Shorts, and youtu.be URLs cleanly", () => {
    expect(parseYouTubeId("https://www.youtube.com/shorts/dQw4w9WgXcQ")).toBe("dQw4w9WgXcQ");
    expect(parseYouTubeId("https://youtu.be/sjkrrmBnpGE?t=10")).toBe("sjkrrmBnpGE");
    expect(parseYouTubeId("https://www.youtube.com/watch?v=abcDEF12345")).toBe("abcDEF12345");
    expect(parseYouTubeId("https://evil.example.com/watch?v=abcDEF12345")).toBeNull();
  });

  it("constructs privacy-enhanced YouTube nocookie embed URLs with controls=0 & enablejsapi=1", () => {
    const embed = buildYouTubeSafeEmbedUrl("dQw4w9WgXcQ");
    expect(embed).toContain("https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ");
    expect(embed).toContain("rel=0");
    expect(embed).toContain("controls=0");
    expect(embed).toContain("enablejsapi=1");
  });

  it("detects English, Hindi/Hinglish bilingual content and 9:16 vs 16:9 aspect ratios", () => {
    expect(detectContentLanguage("Newton Second Law ICSE", "Physics revision", "Lido")).toBe("EN");
    expect(detectContentLanguage("Heat Energy in Hindi", "Samjho Hinglish concept", "PW")).toBe("HI");
    expect(detectContentLanguage("ICSE Class 9 Physics in Hindi", "Board prep", "Ch")).toBe("MIXED");

    expect(
      detectContentAspectRatio({
        sourceType: LearnContentSource.YOUTUBE_SHORT,
        url: "https://www.youtube.com/shorts/dQw4w9WgXcQ",
      }),
    ).toBe("9:16");
    expect(
      detectContentAspectRatio({
        sourceType: LearnContentSource.YOUTUBE_SHORT,
        url: "https://www.youtube.com/watch?v=abcDEF12345",
      }),
    ).toBe("16:9");
  });

  it("parses public Instagram Reel URLs into embed URLs without personal login", () => {
    expect(parseInstagramReelCode("https://www.instagram.com/reel/C8xYz9AbCdE/")).toBe("C8xYz9AbCdE");
    expect(parseInstagramReelCode("https://instagram.com/reels/XYZ_123-ab/")).toBe("XYZ_123-ab");
    expect(parseInstagramReelCode("https://example.com/reel/C8xYz9AbCdE")).toBeNull();
    expect(buildInstagramEmbedUrl("C8xYz9AbCdE")).toBe(
      "https://www.instagram.com/reel/C8xYz9AbCdE/embed/captioned/",
    );
  });

  it("parses ISO 8601 YouTube durations accurately", () => {
    expect(parseIsoDurationSeconds("PT45S")).toBe(45);
    expect(parseIsoDurationSeconds("PT1M15S")).toBe(75);
    expect(parseIsoDurationSeconds(undefined)).toBe(45);
  });

  it("computes the weighted rubric score and enforces mandatory AI auto-publish gates", () => {
    // 96*0.4 + 95*0.25 + 100*0.2 + 85*0.1 + 100*0.05 = 38.4 + 23.75 + 20 + 8.5 + 5 = 95.65 -> 95.7
    const passing = evaluateAutoPublishGate({
      relevanceScore: 96,
      accuracyScore: 95,
      safetyScore: 100,
      qualityScore: 85,
      ageScore: 100,
    });
    expect(passing.totalScore).toBe(95.7);
    expect(passing.status).toBe(LearnContentStatus.PUBLISHED);

    // Score > 85 with relevance >= 85 & accuracy >= 80 auto-publishes
    const autoPublished = evaluateAutoPublishGate({
      relevanceScore: 90,
      accuracyScore: 92,
      safetyScore: 100,
      qualityScore: 90,
      ageScore: 100,
    });
    expect(computeWeightedRubricScore({
      relevanceScore: 90,
      accuracyScore: 92,
      safetyScore: 100,
      qualityScore: 90,
      ageScore: 100,
    })).toBe(93);
    expect(autoPublished.status).toBe(LearnContentStatus.PUBLISHED);

    // Borderline score <= 85 must stay in PENDING_REVIEW for manual check
    const needsTeacherCheck = evaluateAutoPublishGate({
      relevanceScore: 80,
      accuracyScore: 82,
      safetyScore: 95,
      qualityScore: 80,
      ageScore: 95,
    });
    expect(needsTeacherCheck.totalScore).toBeLessThanOrEqual(85);
    expect(needsTeacherCheck.status).toBe(LearnContentStatus.PENDING_REVIEW);

    // Unsafe content rejected immediately
    const rejected = evaluateAutoPublishGate({
      relevanceScore: 98,
      accuracyScore: 95,
      safetyScore: 50,
      qualityScore: 90,
      ageScore: 100,
    });
    expect(rejected.status).toBe(LearnContentStatus.REJECTED);
  });

  it("weights weaker test subjects highest while normalizing distribution to 100%", () => {
    const weights = computeRecommendedSubjectWeights([
      { subjectName: "Java", averagePercentage: 35 },
      { subjectName: "Physics", averagePercentage: 45 },
      { subjectName: "Chemistry", averagePercentage: 60 },
      { subjectName: "Biology", averagePercentage: 75 },
      { subjectName: "Mathematics", averagePercentage: 85 },
    ]);

    expect(weights[0].subject).toBe("Java");
    expect(weights[weights.length - 1].subject).toBe("Mathematics");
    const total = weights.reduce((acc, w) => acc + w.weightPercent, 0);
    expect(total).toBe(100);
  });
});

import {
  starterTopics,
  addStudyVideos,
  subjectKey,
  matchesLesson,
  topicKey,
  preferenceKey,
  rotateSubjects,
  getProbableIcseTopicsForClass,
  type FeedSetup,
  type StudyPost,
} from "./feed-curation";
import prisma from "@/lib/prisma";
import { LearnContentSource, LearnContentStatus, SyllabusTopicStatus } from "@prisma/client";
import { getStudentDashboardAnalytics } from "./analytics.service";
import { getStudentSyllabusOverview } from "./syllabus.service";
import * as learnContentService from "./learn-content.service";
import type { LearnQuizQuestion } from "./learn-content.service";

export function getIstDayKey(date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

export interface SubjectWeightRecommendation {
  subject: string;
  weightPercent: number;
  averageScore: number | null;
}

export function computeRecommendedSubjectWeights(
  subjectMastery: Array<{ subjectName: string; averagePercentage: number }>,
): SubjectWeightRecommendation[] {
  if (subjectMastery.length === 0) return [];

  const raw = subjectMastery.map((s) => ({
    subject: s.subjectName,
    averageScore: s.averagePercentage,
    rawNeed: Math.max(10, 105 - Math.max(0, Math.min(100, s.averagePercentage))),
  }));

  const sumNeed = raw.reduce((acc, r) => acc + r.rawNeed, 0);
  const normalized = raw.map((r) => ({
    subject: r.subject,
    averageScore: r.averageScore,
    weightPercent: Math.round((r.rawNeed / sumNeed) * 100),
  }));

  const totalPct = normalized.reduce((acc, n) => acc + n.weightPercent, 0);
  if (normalized.length > 0 && totalPct !== 100) {
    normalized[0].weightPercent += 100 - totalPct;
  }

  return normalized.sort((a, b) => b.weightPercent - a.weightPercent);
}

export interface LearnFeedCard {
  id: string;
  title: string;
  description: string | null;
  sourceType: LearnContentSource;
  sourceUrl: string | null;
  embedUrl: string | null;
  mediaUrl: string | null;
  mediaImageUrl: string | null;
  thumbnailUrl: string | null;
  channelTitle: string | null;
  durationSeconds: number;
  aspectRatio: "16:9" | "9:16" | "1:1";
  language: "EN" | "HI" | "MIXED";
  classNumber: number;
  subjectName: string;
  chapterName: string;
  topicTitle: string | null;
  learningObjective: string | null;
  notesSummary: string | null;
  totalScore: number;
  likesCount: number;
  savesCount: number;
  commentCount?: number;
  liked: boolean;
  saved: boolean;
  completedQuiz: boolean;
  quizCorrect: boolean | null;
  matchReason: string;
  quiz: LearnQuizQuestion | null;
}

export async function getStudentLearnFeed(input: {
  studentId: string;
  classNumber: number;
  tab?: "for_you" | "my_syllabus" | "revision";
  subjectFilter?: string;
  languageFilter?: "all" | "EN" | "HI";
}) {
  const tab = input.tab || "for_you";
  const subjectFilter = input.subjectFilter?.trim() || "all";
  const languageFilter = input.languageFilter || "all";
  const dayKey = getIstDayKey();

  await learnContentService.ensureInitialCurriculumFeedSeed(input.classNumber).catch(() => {});

  const [student, items, interactions, learnSession, badges, analytics, syllabusOverview, preferences, chapters, commentCounts] =
    await Promise.all([
      prisma.student.findUnique({
        where: { id: input.studentId },
        select: { learnFeedEnabled: true },
      }),
      prisma.learnContentItem.findMany({
        where: {
          status: LearnContentStatus.PUBLISHED,
          isAvailable: true,
          sourceType: { not: LearnContentSource.CONCEPT_IMAGE },
        },
        orderBy: [{ totalScore: "desc" }, { publishedAt: "desc" }],
      }),
      prisma.studentLearnInteraction.findMany({
        where: { studentId: input.studentId },
      }),
      prisma.studentLearnSession.upsert({
        where: { studentId_dayKey: { studentId: input.studentId, dayKey } },
        create: { studentId: input.studentId, dayKey },
        update: {},
      }),
      prisma.studentLearnBadge.findMany({
        where: { studentId: input.studentId },
        orderBy: { earnedAt: "desc" },
      }),
      getStudentDashboardAnalytics(input.studentId).catch(() => ({
        recentTrend: [],
        subjectMastery: [],
        attendance: { present: 0, absent: 0, late: 0, total: 0, rate: 0 },
        pendingFeeCycle: null,
      })),
      getStudentSyllabusOverview(input.studentId),
      prisma.systemSetting.findUnique({where:{key:preferenceKey(input.studentId,input.classNumber)},select:{value:true}}),
      prisma.chapter.findMany({where:{class:{classNumber:input.classNumber},isActive:true},select:{name:true,subject:{select:{name:true}}},orderBy:{orderNumber:"asc"}}),
      typeof (prisma as unknown as { learnContentComment?: { groupBy?: (...args: never[]) => Promise<unknown> } }).learnContentComment?.groupBy === "function"
        ? prisma.learnContentComment.groupBy({
            by: ["contentId"],
            where: { parentId: null },
            _count: { _all: true },
          }).catch(() => [])
        : Promise.resolve([]),
    ]);

  const commentCountMap = new Map<string, number>();
  for (const row of commentCounts as Array<{ contentId: string; _count: { _all: number } }>) {
    commentCountMap.set(row.contentId, row._count._all);
  }

  if (student && !student.learnFeedEnabled) {
    return {
      enabled: false, setup:null, studyPosts:[] as StudyPost[], suggestions: [] as Array<{ subject: string; title: string; key: string }>,
      feed: [] as LearnFeedCard[],
      discoveryFeed: [] as LearnFeedCard[],
      availableSubjects: [] as string[],
      recommendedWeights: [] as SubjectWeightRecommendation[],
      session: {
        dayKey,
        cardsViewedToday: learnSession.cardsViewed,
        unlockedBatches: learnSession.unlockedBatches,
        dailyLimit: 999,
        cardsRemaining: 0,
        quizzesAnswered: learnSession.quizzesAnswered,
        quizzesCorrect: learnSession.quizzesCorrect,
      },
      badges,
      unlockQuiz: [] as Array<{ contentId: string; title: string; quiz: LearnQuizQuestion }>,
    };
  }

  const interactionMap = new Map(interactions.map((i) => [i.contentId, i]));
  const recommendedWeights = computeRecommendedSubjectWeights(analytics.subjectMastery);
  const weightBySubject = new Map(
    recommendedWeights.map((w) => [w.subject.toLowerCase(), w]),
  );

  const syllabusTopics = syllabusOverview.plans.flatMap((p) =>
    p.topics.map((t) => ({
      subject: p.subjectName, id:t.id, prompt:t.socraticPrompt,
      title: t.title,
      status: t.status,
    })),
  );

  const probableTopics =
    typeof getProbableIcseTopicsForClass === "function"
      ? getProbableIcseTopicsForClass(input.classNumber)
      : [];
  const gradeItems = items.filter(
    (i) => i.classNumber == null || i.classNumber === input.classNumber,
  );
  const candidates = [
    ...gradeItems.map((i) => ({ subject: i.subjectName, title: i.chapterName })),
    ...chapters.map((c) => ({ subject: c.subject.name, title: c.name })),
    ...probableTopics,
  ];
  const storedKeys = Array.isArray(preferences?.value) ? preferences.value : [];
  const showStarters = new Set(candidates.map(topicKey)).size < 3;
  candidates.push(...starterTopics.filter(topic => showStarters || storedKeys.includes(topicKey(topic))));
  const choices = [...new Map(candidates.map(t=>[topicKey(t),t])).values()];
  const selected = Array.isArray(preferences?.value) ? preferences.value.filter((x):x is string=>typeof x==="string") : [];
  const interests = choices.filter(t=>selected.includes(topicKey(t)));
  const hasSyllabus = syllabusTopics.length > 0;
  const setup: FeedSetup = {
    choices,
    selected: interests.map(topicKey),
    hasSyllabus,
    needsTopics: !hasSyllabus && interests.length < 3,
  };
  const covered = new Set<string>();
  const topicPool = hasSyllabus ? syllabusTopics : interests;
  const activeTopicSet = new Set(topicPool.map((t) => topicKey(t)));
  const suggestions = choices
    .filter((c) => !activeTopicSet.has(topicKey(c)))
    .slice(0, 10)
    .map((c) => ({ ...c, key: topicKey(c) }));

  // Auto-discover real YouTube study videos in the background if configured and scarce
  if (!setup.needsTopics && topicPool.length > 0 && "ensureTopicVideosAvailable" in learnContentService && typeof learnContentService.ensureTopicVideosAvailable === "function") {
    void learnContentService.ensureTopicVideosAvailable(
      input.classNumber,
      topicPool.map((t) => ({ subject: t.subject, title: t.title })),
    ).catch(() => {});
  }

  const subjectNames = tab === "revision" ? items.map(item => item.subjectName) : topicPool.map(topic => topic.subject);
  const availableSubjects = [...new Map(subjectNames.map(name => [subjectKey(name), name])).values()]
    .sort((a, b) => a.localeCompare(b));

  const dailyLimit = Math.max(15, learnSession.cardsViewed + 15);
  const cardsRemaining = 15; // Continuous study scroll with random quiz challenges!

  const scored: Array<{ card: LearnFeedCard; priority: number }> = [];
  const discoveryScored: Array<{ card: LearnFeedCard; priority: number }> = [];
  const studentSubjectSet = new Set(topicPool.map((t) => subjectKey(t.subject)));

  for (const item of items) {
    // Only YouTube, Instagram, and Video lessons — no static cards
    if (item.sourceType === LearnContentSource.CONCEPT_IMAGE) continue;

    const itemLang = (item.language === "HI" || item.language === "MIXED" ? item.language : "EN") as
      | "EN"
      | "HI"
      | "MIXED";

    if (languageFilter === "EN" && itemLang === "HI") continue;
    if (languageFilter === "HI" && itemLang === "EN") continue;

    const subjectMatchesFilter =
      subjectFilter === "all" ||
      subjectKey(item.subjectName) === subjectKey(subjectFilter);

    const inter = interactionMap.get(item.id);
    const subjLower = item.subjectName.toLowerCase();
    const exactTopics = syllabusTopics.filter(topic => matchesLesson(topic, item));
    const matchedTopic = exactTopics[0];
    const interest = interests.find(t=>matchesLesson(t,item));
    const subjectWeightInfo = weightBySubject.get(subjLower);

    const mediaUrl =
      item.sourceType === LearnContentSource.TEACHER_UPLOAD && item.mediaBlobKey
        ? `/api/learn/media/${item.id}`
        : item.sourceType === LearnContentSource.TEACHER_UPLOAD && item.mediaImageUrl
          ? item.mediaImageUrl
          : null;

    const aspectRatio =
      item.aspectRatio === "9:16" || item.aspectRatio === "1:1" ? item.aspectRatio : "16:9";
    const ytThumbMatch = item.embedUrl?.match(/embed\/([a-zA-Z0-9_-]{11})/);
    const resolvedThumbnail =
      item.thumbnailUrl ||
      (ytThumbMatch?.[1] ? `https://i.ytimg.com/vi/${ytThumbMatch[1]}/hqdefault.jpg` : null);

    const isWeakTopic =
      matchedTopic &&
      (matchedTopic.status === SyllabusTopicStatus.HIGHLY_DOUBTFUL ||
        matchedTopic.status === SyllabusTopicStatus.NEEDS_IMPROVEMENT ||
        matchedTopic.status === SyllabusTopicStatus.NOT_UNDERSTOOD);

    const buildCard = (matchReason: string): LearnFeedCard => ({
      id: item.id,
      title: item.title,
      description: item.description,
      sourceType: item.sourceType,
      sourceUrl: item.sourceUrl,
      embedUrl: item.embedUrl,
      mediaUrl,
      mediaImageUrl: item.mediaImageUrl,
      thumbnailUrl: resolvedThumbnail,
      channelTitle: item.channelTitle,
      durationSeconds: item.durationSeconds,
      aspectRatio,
      language: itemLang,
      classNumber: item.classNumber,
      subjectName: item.subjectName,
      chapterName: item.chapterName,
      topicTitle: item.topicTitle,
      learningObjective: item.learningObjective,
      notesSummary: item.notesSummary,
      totalScore: item.totalScore,
      likesCount: item.likesCount,
      savesCount: item.savesCount,
      commentCount: commentCountMap.get(item.id) ?? 0,
      liked: Boolean(inter?.liked),
      saved: Boolean(inter?.saved),
      completedQuiz: Boolean(inter?.completedQuiz),
      quizCorrect: inter?.quizCorrect ?? null,
      matchReason,
      quiz: (item.quizJson as LearnQuizQuestion | null) ?? null,
    });

    const passesTabPrimaryMatch =
      tab === "revision"
        ? Boolean(inter?.saved) || inter?.quizCorrect === false || Boolean(isWeakTopic)
        : tab === "my_syllabus"
          ? Boolean(matchedTopic)
          : hasSyllabus
            ? Boolean(matchedTopic)
            : !setup.needsTopics && Boolean(interest);

    if (subjectMatchesFilter && passesTabPrimaryMatch) {
      for (const topic of exactTopics) covered.add(topic.id);
      for (const topic of interests.filter(topic => matchesLesson(topic, item))) covered.add(topicKey(topic));

      let priority = item.totalScore;
      let matchReason = interest ? "Your topic · " + interest.title : "Your revision";
      if (item.classNumber == null || item.classNumber === input.classNumber) priority += 20;
      if (matchedTopic) {
        priority += 30;
        matchReason = `Matches syllabus: ${item.chapterName}`;
      }
      if (isWeakTopic) {
        priority += 25;
        matchReason = `Revision priority · ${item.chapterName}`;
      }
      if (subjectWeightInfo) {
        priority += subjectWeightInfo.weightPercent * 0.6;
        if (subjectWeightInfo.averageScore !== null && subjectWeightInfo.averageScore < 70) {
          matchReason = `Boost ${item.subjectName} (${subjectWeightInfo.averageScore}% avg)`;
        }
      }
      if (inter?.viewedCount && inter.viewedCount > 0 && tab !== "revision") {
        priority -= 35;
      }
      if (inter?.saved && tab === "revision") {
        priority += 20;
        matchReason = "Saved in your revision vault";
      }

      scored.push({ priority, card: buildCard(matchReason) });
      continue;
    }

    // Populate endless discoveryFeed for continuous scrolling (related subjects first, then broader STEM Shorts & explainers)
    if (tab !== "revision") {
      let discPriority = item.totalScore;
      if (item.classNumber == null || item.classNumber === input.classNumber) discPriority += 60;
      else if (Math.abs((item.classNumber ?? input.classNumber) - input.classNumber) === 1) discPriority += 25;

      const sameStudentSubject = studentSubjectSet.has(subjectKey(item.subjectName));
      if (subjectMatchesFilter && subjectFilter !== "all") discPriority += 80;
      else if (sameStudentSubject) discPriority += 40;
      else if (!subjectMatchesFilter) discPriority -= 40;

      if (subjectWeightInfo) discPriority += subjectWeightInfo.weightPercent * 0.4;
      if (inter?.viewedCount && inter.viewedCount > 0) discPriority -= 25;

      const discReason = sameStudentSubject
        ? `Curated ${item.subjectName} · Class ${item.classNumber ?? input.classNumber}`
        : `Explore STEM · ${item.subjectName}`;
      discoveryScored.push({ priority: discPriority, card: buildCard(discReason) });
    }
  }

  scored.sort((a, b) => b.priority - a.priority);
  discoveryScored.sort((a, b) => b.priority - a.priority);
  const rawFeed = scored.map((s) => s.card);
  const feed = rotateSubjects(rawFeed,c=>c.subjectName);
  const discoveryFeed = rotateSubjects(
    discoveryScored.map((s) => s.card),
    (c) => c.subjectName,
  );
  const discoveryPool = hasSyllabus
    ? syllabusTopics
    : interests.length >= 3 && tab === "for_you"
      ? interests.map((t) => ({ ...t, id: topicKey(t), prompt: null, status: "NOT_STARTED" as const }))
      : [];
  const studyPosts = tab==="revision" || languageFilter!=="all" ? [] : rotateSubjects(
    discoveryPool.filter(t=>!covered.has(t.id) && (subjectFilter==="all" || subjectKey(t.subject)===subjectKey(subjectFilter)))
      .sort((a,b)=>Number(a.status==="COMPLETED")-Number(b.status==="COMPLETED"))
      .map(({id,subject,title,prompt})=>({id,subject,title,prompt})),t=>t.subject);

  const unlockQuiz = feed
    .filter((c) => Boolean(c.quiz))
    .slice(0, 3)
    .map((c) => ({
      contentId: c.id,
      title: c.title,
      quiz: c.quiz!,
    }));

  return {
    enabled: true, setup, studyPosts: addStudyVideos(studyPosts), suggestions,
    feed,
    discoveryFeed,
    availableSubjects,
    recommendedWeights,
    session: {
      dayKey,
      cardsViewedToday: learnSession.cardsViewed,
      unlockedBatches: learnSession.unlockedBatches,
      dailyLimit,
      cardsRemaining,
      quizzesAnswered: learnSession.quizzesAnswered,
      quizzesCorrect: learnSession.quizzesCorrect,
    },
    badges,
    unlockQuiz,
  };
}

async function grantBadgeIfEarned(
  studentId: string,
  badgeKey: string,
  title: string,
  description: string,
) {
  return prisma.studentLearnBadge.upsert({
    where: { studentId_badgeKey: { studentId, badgeKey } },
    create: { studentId, badgeKey, title, description },
    update: {},
  });
}

export async function recordLearnInteraction(input: {
  studentId: string;
  action: "like" | "save" | "view" | "quiz" | "unlock_batch" | "report";
  contentId?: string;
  optionId?: "A" | "B" | "C" | "D";
  unlockAnswers?: Array<{ contentId: string; optionId: "A" | "B" | "C" | "D" }>;
  reason?: string;
  details?: string;
}) {
  const dayKey = getIstDayKey();
  const newlyEarnedBadges: Array<{ badgeKey: string; title: string; description: string }> = [];

  if (input.action === "unlock_batch") {
    const answers = input.unlockAnswers ?? [];
    if (answers.length === 0) {
      throw new Error("Please answer the concept quiz questions to claim your badge.");
    }

    const contentItems = await prisma.learnContentItem.findMany({
      where: { id: { in: answers.map((a) => a.contentId) } },
      select: { id: true, quizJson: true },
    });
    const byId = new Map(contentItems.map((c) => [c.id, c.quizJson as LearnQuizQuestion | null]));

    let correctCount = 0;
    for (const ans of answers) {
      const quiz = byId.get(ans.contentId);
      const isRight = quiz?.options?.some((o) => o.id === ans.optionId && o.isCorrect) ?? false;
      if (isRight) correctCount += 1;
    }

    const requiredCorrect = Math.max(1, Math.ceil(answers.length * 0.5));
    const passed = correctCount >= requiredCorrect;

    const updatedSession = await prisma.studentLearnSession.upsert({
      where: { studentId_dayKey: { studentId: input.studentId, dayKey } },
      create: {
        studentId: input.studentId,
        dayKey,
        unlockedBatches: passed ? 2 : 1,
        quizzesAnswered: answers.length,
        quizzesCorrect: correctCount,
      },
      update: {
        unlockedBatches: passed ? { increment: 1 } : undefined,
        quizzesAnswered: { increment: answers.length },
        quizzesCorrect: { increment: correctCount },
      },
    });

    if (passed) {
      const existing = await prisma.studentLearnBadge.findUnique({
        where: { studentId_badgeKey: { studentId: input.studentId, badgeKey: "BATCH_UNLOCKED" } },
      });
      if (!existing) {
        newlyEarnedBadges.push(
          await grantBadgeIfEarned(
            input.studentId,
            "BATCH_UNLOCKED",
            "Portal Breaker",
            "Solved a pop-up Challenge Quiz to keep leveling up.",
          ),
        );
      }
    }

    return {
      passed,
      correctCount,
      totalCount: answers.length,
      unlockedBatches: updatedSession.unlockedBatches,
      dailyLimit: updatedSession.cardsViewed + 15,
      cardsRemaining: 15,
      newlyEarnedBadges,
    };
  }

  if (!input.contentId) {
    throw new Error("contentId is required.");
  }

  const item = await prisma.learnContentItem.findUnique({
    where: { id: input.contentId },
  });
  if (!item) {
    throw new Error("Reel content not found.");
  }

  if (input.action === "report") {
    const report = await prisma.learnContentReport.create({
      data: {
        contentId: item.id,
        studentId: input.studentId,
        reason: input.reason?.trim() || "Inaccurate or off-syllabus content",
        details: input.details?.trim() || null,
      },
    });
    return { reported: true, reportId: report.id, newlyEarnedBadges };
  }

  const existingInteraction = await prisma.studentLearnInteraction.findUnique({
    where: {
      studentId_contentId: { studentId: input.studentId, contentId: item.id },
    },
  });

  if (input.action === "like") {
    const nextLiked = !existingInteraction?.liked;
    await prisma.$transaction([
      prisma.studentLearnInteraction.upsert({
        where: {
          studentId_contentId: { studentId: input.studentId, contentId: item.id },
        },
        create: { studentId: input.studentId, contentId: item.id, liked: nextLiked },
        update: { liked: nextLiked },
      }),
      prisma.learnContentItem.update({
        where: { id: item.id },
        data: {
          likesCount: nextLiked
            ? { increment: 1 }
            : { decrement: item.likesCount > 0 ? 1 : 0 },
        },
      }),
    ]);
    return { liked: nextLiked, newlyEarnedBadges };
  }

  if (input.action === "save") {
    const nextSaved = !existingInteraction?.saved;
    await prisma.$transaction([
      prisma.studentLearnInteraction.upsert({
        where: {
          studentId_contentId: { studentId: input.studentId, contentId: item.id },
        },
        create: { studentId: input.studentId, contentId: item.id, saved: nextSaved },
        update: { saved: nextSaved },
      }),
      prisma.learnContentItem.update({
        where: { id: item.id },
        data: {
          savesCount: nextSaved
            ? { increment: 1 }
            : { decrement: item.savesCount > 0 ? 1 : 0 },
        },
      }),
    ]);

    if (nextSaved) {
      const savedTotal = await prisma.studentLearnInteraction.count({
        where: { studentId: input.studentId, saved: true },
      });
      if (savedTotal >= 5) {
        const already = await prisma.studentLearnBadge.findUnique({
          where: { studentId_badgeKey: { studentId: input.studentId, badgeKey: "CURATED_SAVER_5" } },
        });
        if (!already) {
          newlyEarnedBadges.push(
            await grantBadgeIfEarned(
              input.studentId,
              "CURATED_SAVER_5",
              "Knowledge Vault",
              "Saved 5 high-yield lessons into your personal Revision vault.",
            ),
          );
        }
      }
    }

    return { saved: nextSaved, newlyEarnedBadges };
  }

  if (input.action === "view") {
    const isNewViewToday =
      !existingInteraction?.lastViewedAt ||
      getIstDayKey(existingInteraction.lastViewedAt) !== dayKey;

    await prisma.studentLearnInteraction.upsert({
      where: {
        studentId_contentId: { studentId: input.studentId, contentId: item.id },
      },
      create: {
        studentId: input.studentId,
        contentId: item.id,
        viewedCount: 1,
        lastViewedAt: new Date(),
      },
      update: {
        viewedCount: { increment: 1 },
        lastViewedAt: new Date(),
      },
    });

    await prisma.learnContentItem.update({
      where: { id: item.id },
      data: { viewsCount: { increment: 1 } },
    });

    const session = await prisma.studentLearnSession.upsert({
      where: { studentId_dayKey: { studentId: input.studentId, dayKey } },
      create: { studentId: input.studentId, dayKey, cardsViewed: 1 },
      update: isNewViewToday ? { cardsViewed: { increment: 1 } } : {},
    });

    const firstBadge = await prisma.studentLearnBadge.findUnique({
      where: { studentId_badgeKey: { studentId: input.studentId, badgeKey: "FIRST_REEL" } },
    });
    if (!firstBadge) {
      newlyEarnedBadges.push(
        await grantBadgeIfEarned(
          input.studentId,
          "FIRST_REEL",
          "First Spark",
          "Watched your very first syllabus-matched lesson.",
        ),
      );
    }

    if (session.cardsViewed >= 15) {
      const capBadge = await prisma.studentLearnBadge.findUnique({
        where: { studentId_badgeKey: { studentId: input.studentId, badgeKey: "DAILY_FINISHER_15" } },
      });
      if (!capBadge) {
        newlyEarnedBadges.push(
          await grantBadgeIfEarned(
            input.studentId,
            "DAILY_FINISHER_15",
            "Victory Sprint",
            "Cleared 15 syllabus cards in one focused study streak.",
          ),
        );
      }
    }

    // Check bilingual exploration (watched at least 1 EN and 1 HI/MIXED item)
    const viewedItems = await prisma.studentLearnInteraction.findMany({
      where: { studentId: input.studentId, viewedCount: { gt: 0 } },
      select: { content: { select: { language: true } } },
    });
    const langs = new Set(viewedItems.map((v) => v.content.language));
    if (langs.has("EN") && (langs.has("HI") || langs.has("MIXED"))) {
      const biBadge = await prisma.studentLearnBadge.findUnique({
        where: { studentId_badgeKey: { studentId: input.studentId, badgeKey: "BILINGUAL_EXPLORER" } },
      });
      if (!biBadge) {
        newlyEarnedBadges.push(
          await grantBadgeIfEarned(
            input.studentId,
            "BILINGUAL_EXPLORER",
            "Polyglot Scholar",
            "Mastered concepts across both English ICSE & Hindi/Hinglish reels.",
          ),
        );
      }
    }

    return {
      cardsViewedToday: session.cardsViewed,
      dailyLimit: session.cardsViewed + 15,
      cardsRemaining: 15,
      newlyEarnedBadges,
    };
  }

  // action === "quiz"
  const quiz = item.quizJson as LearnQuizQuestion | null;
  if (!quiz) {
    throw new Error("No quiz attached to this learning card.");
  }
  const isCorrect = quiz.options.some((o) => o.id === input.optionId && o.isCorrect);

  await prisma.studentLearnInteraction.upsert({
    where: {
      studentId_contentId: { studentId: input.studentId, contentId: item.id },
    },
    create: {
      studentId: input.studentId,
      contentId: item.id,
      completedQuiz: true,
      quizCorrect: isCorrect,
    },
    update: {
      completedQuiz: true,
      quizCorrect: isCorrect,
    },
  });

  const session = await prisma.studentLearnSession.upsert({
    where: { studentId_dayKey: { studentId: input.studentId, dayKey } },
    create: {
      studentId: input.studentId,
      dayKey,
      quizzesAnswered: 1,
      quizzesCorrect: isCorrect ? 1 : 0,
    },
    update: {
      quizzesAnswered: { increment: 1 },
      quizzesCorrect: isCorrect ? { increment: 1 } : undefined,
    },
  });

  if (isCorrect && session.quizzesCorrect >= 3) {
    const existing = await prisma.studentLearnBadge.findUnique({
      where: { studentId_badgeKey: { studentId: input.studentId, badgeKey: "QUIZ_ACE_3" } },
    });
    if (!existing) {
      newlyEarnedBadges.push(
        await grantBadgeIfEarned(
          input.studentId,
          "QUIZ_ACE_3",
          "Sharp Shooter",
          "Nailed 3 Shorts concept quizzes accurately in a single day.",
        ),
      );
    }
  }

  if (isCorrect) {
    const totalCorrectQuizzes = await prisma.studentLearnInteraction.count({
      where: { studentId: input.studentId, quizCorrect: true },
    });
    if (totalCorrectQuizzes >= 10) {
      const masterBadge = await prisma.studentLearnBadge.findUnique({
        where: { studentId_badgeKey: { studentId: input.studentId, badgeKey: "QUIZ_STREAK_10" } },
      });
      if (!masterBadge) {
        newlyEarnedBadges.push(
          await grantBadgeIfEarned(
            input.studentId,
            "QUIZ_STREAK_10",
            "Grandmaster Mind",
            "Cleared 10 interactive Shorts quizzes with precision.",
          ),
        );
      }
    }
  }

  return {
    isCorrect,
    explanation: quiz.explanation,
    quizzesCorrect: session.quizzesCorrect,
    quizzesAnswered: session.quizzesAnswered,
    newlyEarnedBadges,
  };
}

export type BadgeRarity = "Common" | "Rare" | "Epic" | "Legendary" | "Mythic";

export interface BadgeCatalogItem {
  badgeKey: string;
  title: string;
  emoji: string;
  rarity: BadgeRarity;
  description: string;
  unlockHint: string;
  category: "Shorts" | "Quizzes" | "Mastery" | "BSC Elite";
}

export const ACHIEVEMENTS_CATALOG: BadgeCatalogItem[] = [
  {
    badgeKey: "FIRST_REEL",
    title: "First Spark",
    emoji: "⚡",
    rarity: "Common",
    description: "Watched your very first syllabus-matched lesson.",
    unlockHint: "Open & watch 1 syllabus Short or inline lesson.",
    category: "Shorts",
  },
  {
    badgeKey: "QUIZ_ACE_3",
    title: "Sharp Shooter",
    emoji: "🎯",
    rarity: "Rare",
    description: "Nailed 3 Shorts concept quizzes accurately in a single day.",
    unlockHint: "Answer 3 concept checks correctly today.",
    category: "Quizzes",
  },
  {
    badgeKey: "CURATED_SAVER_5",
    title: "Knowledge Vault",
    emoji: "📚",
    rarity: "Rare",
    description: "Saved 5 high-yield lessons into your personal Revision Vault.",
    unlockHint: "Bookmark 5 Shorts for quick exam revision.",
    category: "Shorts",
  },
  {
    badgeKey: "BILINGUAL_EXPLORER",
    title: "Polyglot Scholar",
    emoji: "🌐",
    rarity: "Rare",
    description: "Mastered concepts across both English ICSE & Hindi/Hinglish reels.",
    unlockHint: "Watch or solve quizzes in both English and Hindi/Hinglish.",
    category: "Mastery",
  },
  {
    badgeKey: "DAILY_FINISHER_15",
    title: "Victory Sprint",
    emoji: "👑",
    rarity: "Epic",
    description: "Cleared 15 syllabus cards in one focused study streak.",
    unlockHint: "Watch 15 syllabus lessons in a day.",
    category: "Shorts",
  },
  {
    badgeKey: "BATCH_UNLOCKED",
    title: "Portal Breaker",
    emoji: "🔓",
    rarity: "Epic",
    description: "Solved a pop-up Challenge Quiz to keep leveling up.",
    unlockHint: "Pass any Challenge Quiz popup while scrolling Shorts.",
    category: "Quizzes",
  },
  {
    badgeKey: "PRACTICE_COMMANDER",
    title: "Drill Commander",
    emoji: "🛡️",
    rarity: "Epic",
    description: "Completed 5 self-paced Practice Studio papers.",
    unlockHint: "Finish 5 Practice Studio sets.",
    category: "Mastery",
  },
  {
    badgeKey: "STREAK_ARCHITECT",
    title: "Obsidian Streak",
    emoji: "🔥",
    rarity: "Legendary",
    description: "Logged active learning across 5 separate study days.",
    unlockHint: "Study on 5 different days inside Mindora.",
    category: "Mastery",
  },
  {
    badgeKey: "QUIZ_STREAK_10",
    title: "Grandmaster Mind",
    emoji: "🧠",
    rarity: "Legendary",
    description: "Cleared 10 interactive Shorts quizzes with precision.",
    unlockHint: "Answer 10 total Shorts quizzes.",
    category: "Quizzes",
  },
  {
    badgeKey: "DEEP_LEARNER_120",
    title: "Hyper-Focus Pro",
    emoji: "⏱️",
    rarity: "Legendary",
    description: "Invested 120+ active minutes mastering syllabus topics.",
    unlockHint: "Accumulate 120+ verified study minutes in the app.",
    category: "BSC Elite",
  },
  {
    badgeKey: "BSC_ELITE_CONTENDER",
    title: "Balance Titan",
    emoji: "🏆",
    rarity: "Mythic",
    description: "Achieved Top 3 standing on the overall Balance Score Card (BSC).",
    unlockHint: "Rank Top 3 in BSC (Exams + Homework + Attendance + Practice + Time).",
    category: "BSC Elite",
  },
  {
    badgeKey: "ALL_STAR_SCHOLAR",
    title: "Apex Academic",
    emoji: "💎",
    rarity: "Mythic",
    description: "Collected at least 6 achievement badges across Mindora.",
    unlockHint: "Unlock 6 other achievements to claim the Diamond crown.",
    category: "BSC Elite",
  },
];

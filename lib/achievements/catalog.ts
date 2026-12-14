export type TrophyTier = "Bronze" | "Silver" | "Gold" | "Platinum" | "Crystal";

export type TrophyCollectionCode = "A" | "B" | "C" | "D" | "E" | "F" | "G" | "H" | "I" | "J";

export interface TrophyDefinition {
  id: string;
  ordinal: number;
  name: string;
  collection: TrophyCollectionCode;
  collectionName: string;
  criterion: string;
  motif: string;
  tier: TrophyTier;
  assetPath: string;
  ruleKey: string;
  threshold?: number;
  unit?: string;
  subjectScope?: string;
  actionHref: string;
}

export const TROPHY_COLLECTIONS: Record<TrophyCollectionCode, { name: string; subtitle: string }> = {
  A: { name: "The Explorer Collection", subtitle: "Beginning your academic journey" },
  B: { name: "The Discipline Collection", subtitle: "Consistency & daily study streaks" },
  C: { name: "The Scholar Collection", subtitle: "Official examination mastery" },
  D: { name: "The Responsibility Collection", subtitle: "Homework completion & timeliness" },
  E: { name: "The Academic Guild", subtitle: "Subject syllabus & exam distinction" },
  F: { name: "The Mastery Collection", subtitle: "Practice Studio precision" },
  G: { name: "The Curious Minds Collection", subtitle: "AI Tutor & Socratic depth" },
  H: { name: "The Knowledge Collection", subtitle: "Curated Shorts & syllabus chapters" },
  I: { name: "The Phoenix Collection", subtitle: "Academic growth & comebacks" },
  J: { name: "The Hall of Honour", subtitle: "Prestige & milestone collections" },
};

type RawSpec = [
  ordinal: number,
  id: string,
  name: string,
  collection: TrophyCollectionCode,
  criterion: string,
  motif: string,
  tierCode: "B" | "S" | "G" | "P" | "L",
  ruleKey: string,
  threshold?: number,
  unit?: string,
  subjectScope?: string,
];

const TIER_MAP: Record<"B" | "S" | "G" | "P" | "L", TrophyTier> = {
  B: "Bronze",
  S: "Silver",
  G: "Gold",
  P: "Platinum",
  L: "Crystal",
};

const ACTION_BY_COLLECTION: Record<TrophyCollectionCode, string> = {
  A: "/student",
  B: "/student/homework",
  C: "/student#open-exams",
  D: "/student/homework",
  E: "/student/syllabus",
  F: "/practice",
  G: "/student/tutor",
  H: "/student/learn",
  I: "/student/performance",
  J: "/student/leaderboard",
};

const RAW_SPECS: RawSpec[] = [
  // A — Explorer
  [1, "first_steps", "First Steps", "A", "Complete first verified learning activity", "footprints", "B", "verified_activities", 1, "activities"],
  [2, "the_explorer", "The Explorer", "A", "Use 5 distinct learning features meaningfully", "compass", "B", "distinct_features", 5, "features"],
  [3, "knowledge_seeker", "Knowledge Seeker", "A", "Complete first syllabus topic", "open_book", "B", "syllabus_completed", 1, "topics"],
  [4, "first_challenge", "First Challenge", "A", "Submit first eligible examination", "flag", "B", "exams_submitted", 1, "exams"],
  [5, "getting_started", "Getting Started", "A", "Complete first homework assignment", "clipboard_check", "B", "homework_completed", 1, "assignments"],
  [6, "curious_mind", "Curious Mind", "A", "Ask first meaningful AI Tutor question", "question_bubble", "B", "tutor_questions", 1, "sessions"],
  [7, "first_victory", "First Victory", "A", "Pass first official examination", "medal", "B", "exams_passed", 1, "exams"],
  [8, "ready_to_learn", "Ready to Learn", "A", "Complete feed topic onboarding or syllabus setup", "key", "B", "onboarding_completed", 1, "setup"],
  [9, "the_observer", "The Observer", "A", "Complete first educational Short check", "eye", "B", "shorts_checked", 1, "shorts"],
  [10, "new_horizons", "New Horizons", "A", "Study 3 distinct subjects", "binoculars", "S", "distinct_subjects", 3, "subjects"],

  // B — Discipline / Streaks
  [11, "momentum", "Momentum", "B", "Maintain a 3-day consecutive study streak", "flame", "B", "study_streak", 3, "days"],
  [12, "weekly_warrior", "Weekly Warrior", "B", "Maintain a 7-day consecutive study streak", "calendar_seven", "S", "study_streak", 7, "days"],
  [13, "the_consistent", "The Consistent", "B", "Maintain a 14-day consecutive study streak", "linked_rings", "S", "study_streak", 14, "days"],
  [14, "monthly_master", "Monthly Master", "B", "Maintain a 30-day consecutive study streak", "calendar_star", "G", "study_streak", 30, "days"],
  [15, "unwavering", "Unwavering", "B", "Log 50 distinct verified study days", "mountain", "G", "distinct_study_days", 50, "days"],
  [16, "century_of_learning", "Century of Learning", "B", "Log 100 distinct verified study days", "centenary_medallion", "P", "distinct_study_days", 100, "days"],
  [17, "habit_builder", "Habit Builder", "B", "Study at least 3 days/week across 4 weeks", "checklist", "S", "active_weeks", 4, "weeks"],
  [18, "the_dedicated", "The Dedicated", "B", "Study at least 3 days/week across 12 weeks", "laurel_clock", "G", "active_weeks", 12, "weeks"],
  [19, "year_of_growth", "Year of Growth", "B", "Log 200 distinct verified study days", "tree", "P", "distinct_study_days", 200, "days"],
  [20, "back_on_track", "Back on Track", "B", "Resume verified study after a 7-day break", "return_arrow", "B", "comeback_study", 1, "return"],

  // C — Scholar / Exams
  [21, "rising_scholar", "Rising Scholar", "C", "Score at least 60% in an official exam", "rising_star", "B", "exam_min_pct", 60, "%"],
  [22, "merit_holder", "Merit Holder", "C", "Score at least 75% in an official exam", "merit_ribbon", "S", "exam_min_pct", 75, "%"],
  [23, "distinction", "Distinction", "C", "Score at least 85% in an official exam", "rosette", "S", "exam_min_pct", 85, "%"],
  [24, "academic_elite", "Academic Elite", "C", "Score at least 90% in an official exam", "trophy", "G", "exam_min_pct", 90, "%"],
  [25, "exceptional_mind", "Exceptional Mind", "C", "Score at least 95% in an official exam", "brain_star", "G", "exam_min_pct", 95, "%"],
  [26, "the_perfectionist", "The Perfectionist", "C", "Score 100% in an official exam", "bullseye", "G", "exam_min_pct", 100, "%"],
  [27, "triple_crown", "Triple Crown", "C", "Score at least 90% in 3 distinct subjects", "three_crowns", "G", "subjects_above_90", 3, "subjects"],
  [28, "golden_standard", "Golden Standard", "C", "Score 90%+ in 5 consecutive official exams", "gold_seal", "P", "consecutive_exams_90", 5, "exams"],
  [29, "exam_veteran", "Exam Veteran", "C", "Complete 25 distinct eligible examinations", "exam_scroll", "G", "exams_submitted", 25, "exams"],
  [30, "hall_of_excellence", "Hall of Excellence", "C", "Average 90%+ across 20 official examinations", "academic_columns", "L", "window_20_avg_90", 20, "exams"],

  // D — Responsibility / Homework
  [31, "task_finisher", "Task Finisher", "D", "Complete 5 homework assignments", "check_mark", "B", "homework_completed", 5, "assignments"],
  [32, "on_time", "On Time", "D", "Submit 5 homework assignments before deadline", "clock_check", "B", "homework_on_time", 5, "assignments"],
  [33, "early_bird", "Early Bird", "D", "Submit 5 assignments at least 24h early", "sunrise", "S", "homework_early", 5, "assignments"],
  [34, "homework_hero", "Homework Hero", "D", "Complete 25 homework assignments", "shield_check", "S", "homework_completed", 25, "assignments"],
  [35, "deadline_master", "Deadline Master", "D", "Submit 20 consecutive assignments on time", "hourglass", "G", "homework_on_time_streak", 20, "assignments"],
  [36, "clean_slate", "Clean Slate", "D", "Clear all pending homework down to zero", "swept_slate", "B", "homework_clean_slate", 1, "clear"],
  [37, "quality_work", "Quality Work", "D", "Score at least 90% in 5 homework assignments", "quality_seal", "S", "homework_high_score_90", 5, "assignments"],
  [38, "assignment_ace", "Assignment Ace", "D", "Score 100% in 5 homework assignments", "ace_star", "G", "homework_high_score_100", 5, "assignments"],
  [39, "the_reliable", "The Reliable", "D", "Complete 50 homework assignments", "anchor", "G", "homework_completed", 50, "assignments"],
  [40, "century_club", "Century Club", "D", "Complete 100 homework assignments", "centenary_shield", "P", "homework_completed", 100, "assignments"],

  // E — Academic Guild / Subject Mastery
  [41, "mathematical_mind", "Mathematical Mind", "E", "Complete Mathematics syllabus & avg 85%+ (3+ exams)", "geometry_compass", "G", "subject_mastery", 3, "exams", "Mathematics"],
  [42, "newtons_apprentice", "Newton's Apprentice", "E", "Complete Physics syllabus & avg 85%+ (3+ exams)", "atom", "G", "subject_mastery", 3, "exams", "Physics"],
  [43, "the_alchemist", "The Alchemist", "E", "Complete Chemistry syllabus & avg 85%+ (3+ exams)", "flask", "G", "subject_mastery", 3, "exams", "Chemistry"],
  [44, "life_scientist", "Life Scientist", "E", "Complete Biology syllabus & avg 85%+ (3+ exams)", "dna", "G", "subject_mastery", 3, "exams", "Biology"],
  [45, "code_architect", "Code Architect", "E", "Complete Computer syllabus & avg 85%+ (3+ exams)", "code_brackets", "G", "subject_mastery", 3, "exams", "Computer Applications"],
  [46, "wordsmith", "Wordsmith", "E", "Complete English syllabus & avg 85%+ (3+ exams)", "quill", "G", "subject_mastery", 3, "exams", "English"],
  [47, "the_historian", "The Historian", "E", "Complete History syllabus & avg 85%+ (3+ exams)", "scroll", "G", "subject_mastery", 3, "exams", "History"],
  [48, "world_explorer", "World Explorer", "E", "Complete Geography syllabus & avg 85%+ (3+ exams)", "globe", "G", "subject_mastery", 3, "exams", "Geography"],
  [49, "literary_scholar", "Literary Scholar", "E", "Complete Literature syllabus & avg 85%+ (3+ exams)", "open_manuscript", "G", "subject_mastery", 3, "exams", "Literature"],
  [50, "the_polymath", "The Polymath", "E", "Achieve mastery across 5 distinct subjects", "connected_stars", "L", "mastered_subjects", 5, "subjects"],

  // F — Mastery / Practice Studio
  [51, "practice_makes_progress", "Practice Makes Progress", "F", "Correctly solve 25 practice questions", "pencil", "B", "practice_correct", 25, "questions"],
  [52, "problem_solver", "Problem Solver", "F", "Correctly solve 100 practice questions", "puzzle", "S", "practice_correct", 100, "questions"],
  [53, "the_analyst", "The Analyst", "F", "Correctly solve 250 practice questions", "magnifier", "S", "practice_correct", 250, "questions"],
  [54, "question_conqueror", "Question Conqueror", "F", "Correctly solve 500 practice questions", "flag_summit", "G", "practice_correct", 500, "questions"],
  [55, "millennium_mind", "Millennium Mind", "F", "Correctly solve 1,000 practice questions", "thousand_seal", "P", "practice_correct", 1000, "questions"],
  [56, "sharp_shooter", "Sharp Shooter", "F", "20 consecutive first-attempt correct answers", "target_arrow", "S", "practice_streak", 20, "questions"],
  [57, "precision_master", "Precision Master", "F", "95%+ accuracy over 100 first-attempt questions", "crosshair", "G", "practice_precision_100", 100, "questions"],
  [58, "the_strategist", "The Strategist", "F", "Complete 5 full Practice Studio papers at 80%+", "chess_knight", "G", "practice_papers_80", 5, "papers"],
  [59, "revision_expert", "Revision Expert", "F", "Re-solve 25 previously missed questions correctly", "circular_arrows", "S", "practice_revised", 25, "questions"],
  [60, "practice_grandmaster", "Practice Grandmaster", "F", "Correctly solve 2,500 practice questions", "chess_king", "L", "practice_correct", 2500, "questions"],

  // G — Curious Minds / AI Tutor
  [61, "the_inquirer", "The Inquirer", "G", "Complete 5 meaningful AI Tutor exchanges", "dialogue", "B", "tutor_questions", 5, "exchanges"],
  [62, "why_and_how", "Why & How", "G", "Explore 10 conceptual doubts in AI Tutor", "interlocking_q", "S", "tutor_questions", 10, "exchanges"],
  [63, "deep_thinker", "Deep Thinker", "G", "Complete 20 Socratic AI Tutor sessions", "brain", "S", "tutor_socratic", 20, "sessions"],
  [64, "feynman_apprentice", "Feynman Apprentice", "G", "Record 5 syllabus topic revision notes", "notebook", "S", "syllabus_notes", 5, "topics"],
  [65, "explain_it_simply", "Explain It Simply", "G", "Record 10 validated syllabus notes & explanations", "speech_rays", "S", "syllabus_notes", 10, "topics"],
  [66, "independent_thinker", "Independent Thinker", "G", "Solve 10 Socratic prompts with guided hints", "lantern", "G", "tutor_socratic", 10, "sessions"],
  [67, "concept_connector", "Concept Connector", "G", "Use AI Tutor across 5 distinct syllabus topics", "network", "G", "tutor_distinct_topics", 5, "topics"],
  [68, "doubt_destroyer", "Doubt Destroyer", "G", "Resolve 25 conceptual questions in AI Tutor", "check_bubble", "G", "tutor_questions", 25, "questions"],
  [69, "critical_mind", "Critical Mind", "G", "Complete 20 Socratic & Feynman study reviews", "scales", "G", "tutor_socratic_plus_notes", 20, "reviews"],
  [70, "intellectual_explorer", "Intellectual Explorer", "G", "Engage with 50 verified AI Tutor insights", "telescope", "P", "tutor_questions", 50, "insights"],

  // H — Knowledge / Shorts & Syllabus
  [71, "micro_learner", "Micro Learner", "H", "Complete 5 Shorts concept checks", "play_square", "B", "shorts_checked", 5, "shorts"],
  [72, "concept_collector", "Concept Collector", "H", "Complete 25 Shorts concept checks", "film_stack", "S", "shorts_checked", 25, "shorts"],
  [73, "visual_scholar", "Visual Scholar", "H", "Engage with 50 curated video lessons", "film_award", "G", "shorts_viewed", 50, "videos"],
  [74, "watch_and_learn", "Watch & Learn", "H", "Pass 10 post-video concept quizzes", "play_check", "S", "shorts_quiz_correct", 10, "quizzes"],
  [75, "beyond_the_screen", "Beyond the Screen", "H", "Bookmark 10 curated videos for revision", "book_play", "S", "shorts_saved", 10, "saved"],
  [76, "chapter_champion", "Chapter Champion", "H", "Mark 5 assigned syllabus chapters complete", "bookmark_star", "S", "syllabus_completed", 5, "chapters"],
  [77, "halfway_there", "Halfway There", "H", "Reach 50% completion on any subject syllabus", "half_circle", "S", "syllabus_half_subject", 1, "subject"],
  [78, "syllabus_finisher", "Syllabus Finisher", "H", "Complete 100% of a subject syllabus", "book_check", "G", "syllabus_full_subject", 1, "subject"],
  [79, "revision_scholar", "Revision Scholar", "H", "Watch lessons in both English & Hindi/Hinglish", "book_repeat", "G", "bilingual_shorts", 2, "languages"],
  [80, "knowledge_architect", "Knowledge Architect", "H", "Complete 3 distinct subject syllabi", "library", "P", "syllabus_full_subject", 3, "subjects"],

  // I — Phoenix / Growth
  [81, "better_than_yesterday", "Better Than Yesterday", "I", "Improve score between comparable official exams", "up_arrow", "B", "exam_improve_any", 1, "points"],
  [82, "rising_above", "Rising Above", "I", "Improve official exam score by 10+ percentage points", "ascending_bars", "S", "exam_improve_pts", 10, "% pts"],
  [83, "the_comeback", "The Comeback", "I", "Pass an exam after failing an earlier one", "rebound_arrow", "S", "exam_comeback", 1, "comeback"],
  [84, "breakthrough", "Breakthrough", "I", "Improve official exam score by 20+ percentage points", "broken_barrier", "G", "exam_improve_pts", 20, "% pts"],
  [85, "phoenix_rising", "Phoenix Rising", "I", "Improve official exam score by 30+ percentage points", "phoenix", "P", "exam_improve_pts", 30, "% pts"],
  [86, "never_give_up", "Never Give Up", "I", "Complete 5 topics previously flagged as doubtful", "mountain_path", "G", "weak_topics_recovered", 5, "topics"],
  [87, "personal_best", "Personal Best", "I", "Set a new personal exam record after 3+ tests", "personal_flag", "S", "personal_best_after_3", 1, "record"],
  [88, "upward_journey", "Upward Journey", "I", "Improve strictly across 3 consecutive official exams", "rising_staircase", "G", "exam_consecutive_up", 3, "exams"],
  [89, "transformation", "Transformation", "I", "Raise official average from below 50% to 75%+", "butterfly", "P", "exam_transformation", 1, "milestone"],
  [90, "the_unstoppable", "The Unstoppable", "I", "Demonstrate upward exam progress across 3 months", "rising_comet", "P", "exam_3_months_up", 3, "months"],

  // J — Hall of Honour / Prestige
  [91, "attendance_star", "Attendance Star", "J", "Attend 20 consecutive recorded classes", "calendar_medal", "S", "attendance_streak", 20, "classes"],
  [92, "the_punctual", "The Punctual", "J", "Record 30 punctual Present check-ins", "watch", "S", "attendance_present", 30, "classes"],
  [93, "distinguished_scholar", "Distinguished Scholar", "J", "Reach Top 3 in class/school BSC rankings", "laurel", "G", "leaderboard_top3", 1, "standing"],
  [94, "class_laureate", "Class Laureate", "J", "Achieve Rank #1 on an official class assessment", "laurel_crown", "G", "exam_rank_1", 1, "exam"],
  [95, "defending_champion", "Defending Champion", "J", "Achieve Rank #1 on 3 official class assessments", "double_trophy", "P", "exam_rank_1", 3, "exams"],
  [96, "all_rounder", "All-Rounder", "J", "Earn at least one trophy in Collections A through I", "nine_star", "P", "meta_all_collections", 9, "collections"],
  [97, "order_of_merit", "Order of Merit", "J", "Earn 25 distinct trophies across collections", "order_medallion", "G", "meta_total_earned", 25, "trophies"],
  [98, "order_of_excellence", "Order of Excellence", "J", "Earn 50 distinct trophies across collections", "academic_order", "P", "meta_total_earned", 50, "trophies"],
  [99, "the_luminary", "The Luminary", "J", "Earn 75 distinct trophies across collections", "radiant_gem", "L", "meta_total_earned", 75, "trophies"],
  [100, "modern_learners_legend", "Mindora Legend", "J", "Earn all 99 preceding Mindora trophies", "signature_crest", "L", "meta_all_99", 99, "trophies"],
];

export const ACHIEVEMENT_CATALOG: TrophyDefinition[] = RAW_SPECS.map(
  ([ordinal, id, name, collection, criterion, motif, tierCode, ruleKey, threshold, unit, subjectScope]) => ({
    id,
    ordinal,
    name,
    collection,
    collectionName: TROPHY_COLLECTIONS[collection].name,
    criterion,
    motif,
    tier: TIER_MAP[tierCode],
    assetPath: `/achievements/v1/${id}.svg`,
    ruleKey,
    threshold,
    unit,
    subjectScope,
    actionHref: ACTION_BY_COLLECTION[collection],
  }),
);

export const LEGACY_BADGE_MAP: Record<string, string> = {
  FIRST_REEL: "the_observer",
  QUIZ_ACE_3: "watch_and_learn",
  CURATED_SAVER_5: "beyond_the_screen",
  BILINGUAL_EXPLORER: "revision_scholar",
  DAILY_FINISHER_15: "concept_collector",
  BATCH_UNLOCKED: "micro_learner",
  PRACTICE_COMMANDER: "the_strategist",
  STREAK_ARCHITECT: "momentum",
  QUIZ_STREAK_10: "watch_and_learn",
  DEEP_LEARNER_120: "habit_builder",
  BSC_ELITE_CONTENDER: "distinguished_scholar",
  ALL_STAR_SCHOLAR: "order_of_merit",
};

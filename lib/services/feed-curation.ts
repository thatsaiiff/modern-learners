export type FeedTopic = { subject: string; title: string };
export type StudyVideo = { title: string; embedUrl: string };
export type StudyPost = FeedTopic & {
  id: string;
  prompt: string | null;
  video?: StudyVideo;
};
export type FeedSetup = {
  choices: FeedTopic[];
  selected: string[];
  needsTopics: boolean;
  hasSyllabus: boolean;
};

const normalize = (value: string) =>
  value
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

export function subjectKey(value: string) {
  const key = normalize(value);
  if (["math", "maths", "mathematics"].includes(key)) return "mathematics";
  if (
    /^(computer(\s*\(?java\)?|\s+applications?|\s+science|\s+studies)?|computing|java)$/.test(key)
  )
    return "computing";
  return key;
}

export function getSubjectsForClass(classNumber: number): string[] {
  const isUpper = classNumber >= 9;
  return [
    "Mathematics",
    "Physics",
    "Chemistry",
    "Biology",
    isUpper ? "Computer (Java)" : "Computer",
  ];
}

export function getProbableIcseTopicsForClass(classNumber: number): FeedTopic[] {
  const safe = Math.max(6, Math.min(10, classNumber || 9));
  const computerLabel = safe >= 9 ? "Computer (Java)" : "Computer";

  if (safe === 6) {
    return [
      { subject: "Mathematics", title: "Number System, Fractions & Decimals" },
      { subject: "Mathematics", title: "Ratio, Proportion & Percentage" },
      { subject: "Mathematics", title: "Perimeter & Area of Plane Figures" },
      { subject: "Physics", title: "Measurement & Matter" },
      { subject: "Physics", title: "Force, Pressure & Magnetism" },
      { subject: "Chemistry", title: "Elements, Compounds & Mixtures" },
      { subject: "Biology", title: "The Cell & Plant Life" },
      { subject: computerLabel, title: "Scratch, Flowcharts & Computing Basics" },
    ];
  }
  if (safe === 7) {
    return [
      { subject: "Mathematics", title: "Algebraic Expressions & Linear Equations" },
      { subject: "Mathematics", title: "Lines, Angles & Triangles" },
      { subject: "Mathematics", title: "Profit, Loss & Simple Interest" },
      { subject: "Physics", title: "Heat Transfer & Temperature Scales" },
      { subject: "Physics", title: "Light Reflection & Sound" },
      { subject: "Chemistry", title: "Atomic Structure, Metals & Non-Metals" },
      { subject: "Biology", title: "Photosynthesis & Respiration in Plants" },
      { subject: computerLabel, title: "HTML Forms, Number Systems & Algorithms" },
    ];
  }
  if (safe === 8) {
    return [
      { subject: "Mathematics", title: "Perimeter and Area of Plane Figures" },
      { subject: "Mathematics", title: "Linear Equations & Factorisation" },
      { subject: "Mathematics", title: "Compound Interest & Algebraic Identities" },
      { subject: "Physics", title: "Force, Pressure, Refraction & Heat Transfer" },
      { subject: "Physics", title: "Light — Curved Mirrors & Dispersion" },
      { subject: "Chemistry", title: "Hydrogen, Carbon & Chemical Reactions" },
      { subject: "Biology", title: "Inside a Cell & Transport in Plants" },
      { subject: computerLabel, title: "Operating Systems, App Dev & Java Intro" },
    ];
  }
  if (safe === 9) {
    return [
      { subject: "Mathematics", title: "Compound Interest, Expansions & Factorisation" },
      { subject: "Mathematics", title: "Rectilinear Figures & Mensuration" },
      { subject: "Mathematics", title: "Trigonometry & Co-ordinate Geometry" },
      { subject: "Physics", title: "Laws of Motion & Sound Waves" },
      { subject: "Physics", title: "Heat Transfer, Energy & Light Refraction" },
      { subject: "Chemistry", title: "Atomic Structure, Chemical Bonding & Balancing" },
      { subject: "Biology", title: "Cell Structure, Flowers & Photosynthesis" },
      { subject: computerLabel, title: "Object-Oriented Java, Loops & Conditional Logic" },
    ];
  }
  return [
    { subject: "Mathematics", title: "Quadratic Equations, GST & Banking" },
    { subject: "Mathematics", title: "Trigonometric Identities, Circles & Mensuration" },
    { subject: "Physics", title: "Refraction of Light, Lenses, Force & Work" },
    { subject: "Physics", title: "Current Electricity, Calorimetry & Sound" },
    { subject: "Chemistry", title: "Periodic Table, Bonding & Acids-Bases-Salts" },
    { subject: "Chemistry", title: "Mole Concept & Balancing Equations" },
    { subject: "Biology", title: "Cell Division, Genetics & Photosynthesis" },
    { subject: computerLabel, title: "BlueJ Java Classes, Arrays, Strings & User Functions" },
  ];
}

export const topicKey = (topic: FeedTopic) =>
  subjectKey(topic.subject) + "/" + normalize(topic.title);
export const preferenceKey = (id: string, grade: number) =>
  `learn:topics:${grade}:${id}`;

const stopWords = new Set([
  "and",
  "of",
  "the",
  "in",
  "to",
  "a",
  "chapter",
  "introduction",
]);
function phrase(value: string) {
  return normalize(value)
    .split(" ")
    .filter((word) => word && !stopWords.has(word))
    .join(" ");
}

export function matchesLesson(
  topic: FeedTopic,
  item: {
    subjectName: string;
    chapterName: string;
    topicTitle: string | null;
    title: string;
  },
) {
  if (subjectKey(topic.subject) !== subjectKey(item.subjectName)) return false;
  const target = phrase(topic.title);
  return (
    !!target &&
    [item.chapterName, item.topicTitle, item.title].some((text) => {
      const name = phrase(text ?? "");
      return (
        !!name &&
        (` ${name} `.includes(` ${target} `) ||
          ` ${target} `.includes(` ${name} `))
      );
    })
  );
}

export function rotateSubjects<T>(
  items: T[],
  subject: (item: T) => string,
): T[] {
  const buckets = new Map<string, T[]>();
  for (const item of items) {
    const key = subjectKey(subject(item));
    const bucket = buckets.get(key);
    if (bucket) bucket.push(item);
    else buckets.set(key, [item]);
  }
  const result: T[] = [];
  for (let round = 0; result.length < items.length; round++) {
    for (const bucket of buckets.values())
      if (round < bucket.length) result.push(bucket[round]);
  }
  return result;
}

// Small, playable reserve for schools without live YouTube search. Prefer a topic match,
// then a neighbouring lesson from the same subject. Each video appears once per response.
const library: Array<[string, string, string, RegExp, "EN" | "HI" | "MIXED"]> = [
  ["Physics", "How light bends — Refraction & Optics", "UUc44Vg5pCI", /light|optic|wave|refract/, "EN"],
  [
    "Physics",
    "Heat Transfer: Conduction, Convection & Radiation",
    "rUnABMRPzvg",
    /heat|thermal|conduction|energy|water|density/,
    "MIXED",
  ],
  [
    "Mathematics",
    "Solving equations with variables on both sides",
    "f15zA0PhSek",
    /equation|algebra|linear|quadrat|factor/,
    "EN",
  ],
  [
    "Mathematics",
    "Finding Perimeter & Area of Plane Figures",
    "eBavqDX5QSc",
    /perimeter|area|boundar|mensuration|rectilinear/,
    "MIXED",
  ],
  [
    "Biology",
    "How photosynthesis works inside leaves",
    "X81OIkeuHJw",
    /photo|plant|nutrition/,
    "EN",
  ],
  ["Biology", "Inside a cell — Structure & Organelles", "qHkUOlC8Nbo", /cell|tissue|organ/, "MIXED"],
  [
    "Chemistry",
    "Balancing chemical equations step-by-step",
    "oQalH_mfOfg",
    /reaction|balanc|equation/,
    "EN",
  ],
  [
    "Chemistry",
    "Compounds, molecules and mixtures (Hindi / English)",
    "E15yF8dNGr8",
    /atom|element|molecul|compound|mixture|matter/,
    "MIXED",
  ],
  [
    "Computer Applications",
    "Getting started with Java & BlueJ Loops",
    "23HFxAPyJ9U",
    /java|program|bluej|loop|variable|nested|array/,
    "MIXED",
  ],
];

export const starterTopics = library.map(([subject, title]) => ({
  subject,
  title,
}));

export function addStudyVideos(
  posts: StudyPost[],
  random = Math.random,
): StudyPost[] {
  const remaining = new Set(library);
  const videos = new Map<string, StudyVideo>();
  for (const exact of [true, false]) {
    for (const post of posts) {
      if (videos.has(post.id)) continue;
      const options = [...remaining].filter(
        ([subject, , , keywords]) =>
          subjectKey(subject) === subjectKey(post.subject) &&
          (!exact || keywords.test(normalize(post.title))),
      );
      if (!options.length) continue;
      const option = options[Math.floor(random() * options.length)];
      remaining.delete(option);
      videos.set(post.id, {
        title: option[1],
        embedUrl:
          "https://www.youtube-nocookie.com/embed/" +
          option[2] +
          "?controls=0&enablejsapi=1&rel=0&modestbranding=1&playsinline=1&iv_load_policy=3",
      });
    }
  }
  return posts.map((post) => ({ ...post, video: videos.get(post.id) }));
}

export function mixStudyStream<T extends { subjectName: string }>(
  lessons: T[],
  suggestions: StudyPost[],
) {
  type Entry =
    | { lesson: T; index: number; study?: undefined }
    | { study: StudyPost; lesson?: undefined };
  const entries: Entry[] = [
    ...lessons.map((lesson, index) => ({ lesson, index })),
    ...suggestions.map((study) => ({ study })),
  ];
  return rotateSubjects(entries, (entry) =>
    entry.study ? entry.study.subject : entry.lesson.subjectName,
  );
}

/**
 * youtube-study.service.ts
 *
 * Provides topic-matched YouTube study & revision resources for Classes 6–10
 * across Mathematics, Physics, Chemistry, Biology, and Computer Applications (BlueJ/Java).
 * Uses live YouTube Data API v3 when YOUTUBE_API_KEY is configured, and falls
 * back deterministically to curated playlists/high-precision YouTube revision links.
 */

export interface StudyVideoResource {
  id: string;
  title: string;
  channelTitle: string;
  subject: string;
  topicTag: string;
  description: string;
  watchUrl: string;
  embedUrl: string | null;
  revisionChecklist: string[];
}

const CURATED_RESOURCES: Array<Omit<StudyVideoResource, "embedUrl"> & { keywords: string[] }> = [
  {
    id: "vid-math-quad",
    title: "Quadratic Equations & Factorization — Complete Concept + Exam Revision",
    channelTitle: "Mathematics Class 8–10 Hub",
    subject: "Mathematics",
    topicTag: "Quadratic Equations",
    description: "Derivation of the quadratic formula, discriminant nature of roots, and board-style word problems.",
    watchUrl: "https://www.youtube.com/results?search_query=Quadratic+Equations+Class+10+One+Shot+Revision",
    keywords: ["quadratic", "algebra", "roots", "equation", "polynomial", "factorization", "maths"],
    revisionChecklist: [
      "Identify discriminant D = b² - 4ac before solving",
      "Check sum and product of roots",
      "Verify answers against constraints in word problems",
    ],
  },
  {
    id: "vid-math-trig",
    title: "Trigonometry Identities & Heights and Distances — Visual Derivation",
    channelTitle: "Mathematics Class 9–10 Hub",
    subject: "Mathematics",
    topicTag: "Trigonometry",
    description: "Right-triangle ratios, standard angle table tricks, and proof strategies for trigonometric identities.",
    watchUrl: "https://www.youtube.com/results?search_query=Trigonometry+Class+10+Identities+One+Shot",
    keywords: ["trigonometry", "sin", "cos", "tan", "angle", "triangle", "pythagoras", "geometry"],
    revisionChecklist: [
      "Convert tan/cot/sec/cosec into sin & cos during proofs",
      "Memorize 0°, 30°, 45°, 60°, 90° table",
      "Draw labeled elevation/depression diagram first",
    ],
  },
  {
    id: "vid-phys-laws",
    title: "Newton's Laws of Motion, Momentum & Force — Deep Intuitive Breakdown",
    channelTitle: "Physics Visual Lab",
    subject: "Physics",
    topicTag: "Laws of Motion",
    description: "Free-body diagrams, inertia, F = ma numericals, conservation of momentum, and impulse.",
    watchUrl: "https://www.youtube.com/results?search_query=Force+and+Laws+of+Motion+Class+9+One+Shot",
    keywords: ["force", "newton", "motion", "momentum", "inertia", "velocity", "acceleration", "physics", "kinematics"],
    revisionChecklist: [
      "Draw free-body diagram with units in SI (kg, m/s², N)",
      "Check sign convention for initial vs final velocity",
      "State conservation of momentum clearly in collision sums",
    ],
  },
  {
    id: "vid-phys-optics",
    title: "Light, Reflection, Refraction & Prism Dispersion — Ray Diagrams",
    channelTitle: "Physics Visual Lab",
    subject: "Physics",
    topicTag: "Optics & Light",
    description: "Mirror and lens formulas, sign conventions, refractive index, and dispersion through a prism.",
    watchUrl: "https://www.youtube.com/results?search_query=Light+Reflection+and+Refraction+Class+10+Ray+Diagrams",
    keywords: ["light", "optics", "mirror", "lens", "refraction", "reflection", "prism", "electricity", "magnet"],
    revisionChecklist: [
      "Apply New Cartesian Sign Convention strictly",
      "Draw at least 2 principal rays cleanly with arrows",
      "Verify real vs virtual magnification sign",
    ],
  },
  {
    id: "vid-chem-reactions",
    title: "Chemical Equations, Acids, Bases & Periodic Patterns",
    channelTitle: "Chemistry Concept Studio",
    subject: "Chemistry",
    topicTag: "Chemical Reactions & Acids",
    description: "Balancing redox/displacement reactions, pH scale intuition, and ionic vs covalent bonding.",
    watchUrl: "https://www.youtube.com/results?search_query=Chemical+Reactions+and+Equations+Class+10+Revision",
    keywords: ["chemical", "reaction", "acid", "base", "salt", "periodic", "atom", "mole", "carbon", "chemistry"],
    revisionChecklist: [
      "Balance atoms and physical states (s, l, g, aq)",
      "Trace oxidation vs reduction electron transfer",
      "Link pH color shifts cleanly to H+ concentration",
    ],
  },
  {
    id: "vid-bio-cell",
    title: "Cell Structure, Genetics, DNA & Life Processes — Diagram Mastery",
    channelTitle: "Biology Visual Academy",
    subject: "Biology",
    topicTag: "Cell Biology & Life Processes",
    description: "Organelle functions, mitosis vs meiosis, photosynthesis steps, and human respiration/circulation.",
    watchUrl: "https://www.youtube.com/results?search_query=Life+Processes+and+Cell+Biology+Class+9+10+Revision",
    keywords: ["cell", "dna", "biology", "mitosis", "photosynthesis", "respiration", "heart", "genetics", "plant"],
    revisionChecklist: [
      "Practice neatly labeled diagrams (mitochondria, nephron, heart)",
      "Compare aerobic vs anaerobic respiration equations",
      "Connect structure to function for every organelle",
    ],
  },
  {
    id: "vid-comp-java",
    title: "BlueJ & Java Classes, Loops, Arrays & String Programs (ICSE Class 9–10)",
    channelTitle: "Computer Applications Lab",
    subject: "Computer Applications",
    topicTag: "Java & BlueJ Programming",
    description: "Class design, constructors, for/while loops, array sorting, and pattern/number dry-runs.",
    watchUrl: "https://www.youtube.com/results?search_query=ICSE+Class+10+Computer+Applications+Java+BlueJ+Revision",
    keywords: ["java", "bluej", "loop", "array", "class", "string", "program", "computer", "binary", "code"],
    revisionChecklist: [
      "Dry-run loop trace tables step by step before final output",
      "Remember return types, constructor names, and variable scope",
      "Check array bounds (0 to length - 1)",
    ],
  },
];

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");
}

export async function searchStudyVideos(params: {
  query?: string;
  subject?: string;
  classNumber?: number | null;
}): Promise<StudyVideoResource[]> {
  const q = (params.query || "").trim();
  const subject = (params.subject || "").trim();
  const classPrefix = params.classNumber ? `Class ${params.classNumber}` : "Class 6-10";

  // 1. Optional live YouTube Data API lookup when YOUTUBE_API_KEY is present
  const ytKey = process.env.YOUTUBE_API_KEY;
  if (ytKey && q) {
    try {
      const searchQ = encodeURIComponent(`${q} ${subject} ${classPrefix} concept revision`);
      const url = `https://www.googleapis.com/youtube/v3/search?part=snippet&type=video&maxResults=4&safeSearch=strict&videoEmbeddable=true&q=${searchQ}&key=${ytKey}`;
      const res = await fetch(url, { signal: AbortSignal.timeout(5000), next: { revalidate: 86400 } });
      if (res.ok) {
        const json = (await res.json()) as {
          items?: Array<{
            id?: { videoId?: string };
            snippet?: { title?: string; description?: string; channelTitle?: string };
          }>;
        };
        const liveItems = (json.items ?? [])
          .filter((item) => item.id?.videoId)
          .map((item) => ({
            id: `yt-${item.id!.videoId}`,
            title: decodeHtmlEntities(item.snippet?.title ?? q),
            channelTitle: decodeHtmlEntities(item.snippet?.channelTitle ?? "YouTube Study Video"),
            subject: subject || "Study Revision",
            topicTag: q,
            description: decodeHtmlEntities(
              item.snippet?.description ?? "Recommended study & revision video."
            ),
            watchUrl: `https://www.youtube.com/watch?v=${item.id!.videoId}`,
            embedUrl: `https://www.youtube-nocookie.com/embed/${item.id!.videoId}`,
            revisionChecklist: [
              "Watch actively with a notebook and pause to predict formulas",
              "Summarize 3 key takeaways in your own words (Feynman check)",
              "Attempt 5 practice questions immediately after watching",
            ],
          }));
        if (liveItems.length > 0) return liveItems;
      }
    } catch {
      // Fall through cleanly to curated resources
    }
  }

  const combined = `${q} ${subject}`.toLowerCase();
  const tokens = combined.split(/\s+/).filter((t) => t.length > 2);

  // Build a high-precision direct search card for the exact topic requested
  const results: StudyVideoResource[] = [];
  if (q) {
    const exactQuery = encodeURIComponent(`${q} ${subject} ${classPrefix} explanation revision`.trim());
    results.push({
      id: `yt-search-${q.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 32)}`,
      title: `${q} (${classPrefix}) — Focused Concept & Revision Videos`,
      channelTitle: "YouTube Study Search",
      subject: subject || "All Subjects",
      topicTag: q,
      description: `Open curated YouTube lessons and solved examples for "${q}" tailored for ${classPrefix}.`,
      watchUrl: `https://www.youtube.com/results?search_query=${exactQuery}`,
      embedUrl: null,
      revisionChecklist: [
        "1. Inquire: Note what still feels unclear before starting",
        "2. Understand: Watch a visual derivation at 1x–1.25x speed",
        "3. Learn & Test: Solve 3 problems with closed notes right after",
      ],
    });
  }

  // Score and append curated topic resources
  const scored = CURATED_RESOURCES.map((item) => {
    let score = 0;
    if (subject && item.subject.toLowerCase().includes(subject.toLowerCase())) {
      score += 5;
    }
    for (const tok of tokens) {
      if (item.keywords.some((k) => k.includes(tok) || tok.includes(k))) {
        score += 3;
      }
      if (item.title.toLowerCase().includes(tok) || item.topicTag.toLowerCase().includes(tok)) {
        score += 2;
      }
    }
    return { item, score };
  })
    .sort((a, b) => b.score - a.score)
    .slice(0, 4)
    .map(({ item }) => ({
      id: item.id,
      title: item.title,
      channelTitle: item.channelTitle,
      subject: item.subject,
      topicTag: item.topicTag,
      description: item.description,
      watchUrl: item.watchUrl,
      embedUrl: null,
      revisionChecklist: item.revisionChecklist,
    }));

  return [...results, ...scored].slice(0, 5);
}

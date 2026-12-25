/** First Study Room: a labeled sample, then optional corrections. No required blanks. */

export const FIRST_RUN_STEPS = ["material", "correction", "goal", "lesson", "optional"] as const;

export type FirstRunStep = (typeof FIRST_RUN_STEPS)[number];

export const SAMPLE_LABEL = "Sample";

/**
 * Short civics sample. Facts only: the executive enforces laws, the legislative
 * makes laws, and the judicial checks that laws are fair.
 * Goal ids are understand / prepare / practice. No test date is invented.
 */
export const SAMPLE = {
  labeled: true,
  subject: "Community government",
  topic: "Three branches",
  goalChoices: ["understand", "prepare", "practice"],
  question: "Who enforces the laws?",
  acceptable: "The executive branch.",
  mastery: 0,
  facts: [
    "The executive branch enforces laws.",
    "The legislative branch makes laws.",
    "The judicial branch checks that laws are fair."
  ]
} as const;

/** The page in the sample class. It is added the way a student's own file is, so the lesson has something to teach from. */
export const SAMPLE_PAGE = {
  name: "Sample page.txt",
  text: [
    "Three branches of government",
    "Our government is split into three branches. Each branch has its own job.",
    ...SAMPLE.facts,
    "Congress is the legislative branch. It has two parts, the Senate and the House of Representatives.",
    "The President leads the executive branch.",
    "The Supreme Court is the highest court in the judicial branch.",
    "Each branch can check the other two. That keeps one branch from having too much power."
  ].join("\n\n")
} as const;

const onlyWords = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/** What the sample page is about is already known, so reading it asks no model. Null for every other page. */
export function samplePageTopics(text: string) {
  if (onlyWords(text) !== onlyWords(SAMPLE_PAGE.text)) return null;
  return [{ title: SAMPLE.topic, objective: `Understand ${SAMPLE.topic}.`, keyTerms: ["legislative", "executive", "judicial"], priority: 90 }];
}

export type SampleGoal = (typeof SAMPLE.goalChoices)[number];

/** A title is never required to leave the material step. */
export function canLeaveMaterial(title: string): boolean {
  const named = title.trim();
  return named.length === 0 || named.length > 0;
}

export function nextFirstRunStep(step: FirstRunStep): FirstRunStep | null {
  const index = FIRST_RUN_STEPS.indexOf(step);
  if (index < 0 || index >= FIRST_RUN_STEPS.length - 1) return null;
  return FIRST_RUN_STEPS[index + 1] ?? null;
}

export function resumeFirstRun(saved: string | null): FirstRunStep {
  if (saved && (FIRST_RUN_STEPS as readonly string[]).includes(saved)) return saved as FirstRunStep;
  return "material";
}

/** Subject, else topic, else a fixed name. Never a made-up test date. */
export function roomTitleFromGuess(subject: string, topic: string): string {
  const fromSubject = subject.trim();
  if (fromSubject) return fromSubject;
  const fromTopic = topic.trim();
  if (fromTopic) return fromTopic;
  return "My first Study Room";
}

export function sampleMastery(): 0 {
  return SAMPLE.mastery;
}

/** Sample practice opens the room; an unuploaded private source starts at Materials. */
export function roomEntryForFirstRun(roomId: string, path: "sample" | "own"): string {
  const base = `/app/rooms/${encodeURIComponent(roomId)}`;
  return path === "own" ? `${base}?mode=materials` : base;
}

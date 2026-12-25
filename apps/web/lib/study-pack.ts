import type { StudyGuideContent } from "@studigo/ai";
import { MAX_ZONE, type familyPlan } from "./family-plan";
import { DEFAULT_CHOICES, MINUTE_CHOICES } from "../components/grown-ups/plan-choices";

export type PackSession = ReturnType<typeof familyPlan>["sessions"][number];
export type PackMiss = ReturnType<typeof familyPlan>["misses"][number];

export const PACK_QUESTIONS_PER_TOPIC = 8;

export type PackEvidence = { blockKey: string; pageNumber: number };

export type PackFact = { text: string; page: number | null };
export type PackTerm = { term: string; definition: string; page: number | null };

export type PackQuestion = {
  id: string;
  kind: string;
  prompt: string;
  choices: string[];
  correctIndex: number | null;
  answer: string;
  explanation: string | null;
  pages: number[];
};

export type PackTopic = {
  id: string;
  title: string;
  objective: string | null;
  status: "ready" | "not_ready";
  facts: PackFact[];
  terms: PackTerm[];
  questions: PackQuestion[];
};

export type StudyPack = {
  version: 1;
  roomId: string;
  classTitle: string;
  subject: string | null;
  testDate: string | null;
  days: number[];
  minutes: number;
  createdAt: string;
  sessions: PackSession[];
  misses: PackMiss[];
  topics: PackTopic[];
};

export type PackTopicInput = {
  id: string;
  title: string;
  objective: string | null;
  keyTerms: string[];
};

export type PackQuestionSource = {
  id: string;
  topicId: string | null;
  kind: string;
  prompt: unknown;
  choices: unknown;
  correctChoice: number | null;
  expectedAnswer: string | null;
  explanation: string | null;
  citations: unknown;
};

/** The sources that are still current: guide blocks and chunks at their active revision. */
export type PackSourceState = {
  blockKeys: ReadonlySet<string>;
  chunkIds: ReadonlySet<string>;
};

export type BuildStudyPackInput = {
  roomId: string;
  classTitle: string;
  subject: string | null;
  testDate: string | null;
  days: number[];
  minutes: number;
  createdAt: string;
  topics: PackTopicInput[];
  guide: unknown;
  questions: PackQuestionSource[];
  source: PackSourceState;
  plan: { sessions: PackSession[]; misses: PackMiss[] };
};

type GuideChapter = StudyGuideContent["chapters"][number];
type Citation = { chunkId: string; pageNumber: number | null };

const KIND_LABELS: Record<string, string> = {
  multiple_choice: "Choose one",
  short_answer: "Short answer",
  true_false: "True or false",
  fill_blank: "Fill the gap"
};

export function kindLabel(kind: string): string {
  return KIND_LABELS[kind] ?? "Practice";
}

export function cleanText(value: unknown): string {
  return typeof value === "string" ? value.replace(/\s+/g, " ").trim() : "";
}

function matchKey(value: unknown): string {
  return cleanText(value).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

function pageOf(evidence: unknown): number | null {
  if (!Array.isArray(evidence)) return null;
  const ref = evidence.find((item) => Number.isInteger(item?.pageNumber) && item.pageNumber > 0);
  return ref ? ref.pageNumber : null;
}

function evidenceIsCurrent(evidence: unknown, blockKeys: ReadonlySet<string>): boolean {
  if (!Array.isArray(evidence) || evidence.length === 0) return false;
  return evidence.every((ref) => typeof ref?.blockKey === "string" && blockKeys.has(ref.blockKey));
}

function guideChapters(guide: unknown): GuideChapter[] {
  const chapters = (guide as { chapters?: unknown } | null)?.chapters;
  if (!Array.isArray(chapters)) return [];
  return chapters.filter((chapter): chapter is GuideChapter => Boolean(chapter) && typeof chapter === "object");
}

function chapterBelongsTo(chapter: GuideChapter, topic: PackTopicInput): boolean {
  const title = matchKey(topic.title);
  if (title && matchKey(chapter.title) === title) return true;
  const objective = matchKey(topic.objective);
  return Boolean(objective) && matchKey(chapter.objective) === objective;
}

function uniqueBy<T>(items: T[], key: (item: T) => string): T[] {
  const seen = new Set<string>();
  return items.filter((item) => {
    const id = key(item);
    if (seen.has(id)) return false;
    seen.add(id);
    return true;
  });
}

function guideFacts(chapters: GuideChapter[], blockKeys: ReadonlySet<string>): PackFact[] {
  return chapters.flatMap((chapter) => (chapter.facts ?? []).flatMap((fact) => {
    const text = cleanText(fact.text);
    if (!text || !evidenceIsCurrent(fact.evidence, blockKeys)) return [];
    return [{ text, page: pageOf(fact.evidence) }];
  }));
}

function guideTerms(chapters: GuideChapter[], topic: PackTopicInput, blockKeys: ReadonlySet<string>): PackTerm[] {
  const keyTerms = new Set(topic.keyTerms.map(matchKey).filter(Boolean));
  const terms = chapters.flatMap((chapter) => {
    const ownChapter = chapterBelongsTo(chapter, topic);
    return (chapter.terms ?? []).flatMap((item) => {
      const term = cleanText(item.term);
      const definition = cleanText(item.definition);
      if (!term || !definition || !evidenceIsCurrent(item.evidence, blockKeys)) return [];
      if (!ownChapter && !keyTerms.has(matchKey(term))) return [];
      return [{ term, definition, page: pageOf(item.evidence) }];
    });
  });
  return uniqueBy(terms, (item) => matchKey(item.term));
}

function citationsOf(value: unknown): Citation[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    const { chunkId, pageNumber } = (item ?? {}) as { chunkId?: unknown; pageNumber?: unknown };
    if (typeof chunkId !== "string" || !chunkId) return [];
    const page = Number.isInteger(pageNumber) && (pageNumber as number) > 0 ? (pageNumber as number) : null;
    return [{ chunkId, pageNumber: page }];
  });
}

/** A saved question becomes a practice item only when it has a real answer and a current source. */
function practiceQuestion(source: PackQuestionSource, chunkIds: ReadonlySet<string>): PackQuestion | null {
  const prompt = cleanText(source.prompt);
  const citations = citationsOf(source.citations);
  if (!prompt || citations.length === 0 || !citations.every((citation) => chunkIds.has(citation.chunkId))) return null;
  const pages = [...new Set(citations.flatMap((citation) => (citation.pageNumber === null ? [] : [citation.pageNumber])))]
    .sort((a, b) => a - b);
  const explanation = cleanText(source.explanation) || null;
  const choices = Array.isArray(source.choices) ? source.choices.map(cleanText) : [];
  const correct = source.correctChoice;
  const choiceAnswer = typeof correct === "number" && Number.isInteger(correct) && correct >= 0 && correct < choices.length
    ? choices[correct]
    : undefined;
  if (choices.length >= 2 && choices.every(Boolean) && typeof correct === "number" && choiceAnswer) {
    return { id: source.id, kind: source.kind, prompt, choices, correctIndex: correct, answer: choiceAnswer, explanation, pages };
  }
  const expected = cleanText(source.expectedAnswer);
  if (!expected) return null;
  return { id: source.id, kind: source.kind, prompt, choices: [], correctIndex: null, answer: expected, explanation, pages };
}

/** Round-robin across question kinds, so one kind does not take every slot. */
export function spreadByKind<T extends { kind: string }>(items: T[], limit: number): T[] {
  const lanes = new Map<string, T[]>();
  for (const item of items) lanes.set(item.kind, [...(lanes.get(item.kind) ?? []), item]);
  const groups = [...lanes.values()];
  const picked: T[] = [];
  for (let round = 0; picked.length < limit && groups.some((group) => group.length > round); round += 1) {
    for (const group of groups) {
      const item = group[round];
      if (item && picked.length < limit) picked.push(item);
    }
  }
  return picked;
}

function topicQuestions(topicId: string, questions: PackQuestionSource[], chunkIds: ReadonlySet<string>): PackQuestion[] {
  const usable = questions
    .filter((question) => question.topicId === topicId)
    .flatMap((question) => {
      const item = practiceQuestion(question, chunkIds);
      return item ? [item] : [];
    });
  return spreadByKind(usable, PACK_QUESTIONS_PER_TOPIC);
}

/** Pure. Facts and terms come from the saved guide edition; questions come from saved rows. No model is called. */
export function buildStudyPack(input: BuildStudyPackInput): StudyPack {
  const chapters = guideChapters(input.guide);
  const topics: PackTopic[] = input.topics.map((topic): PackTopic => {
    const matched = chapters.filter((chapter) => chapterBelongsTo(chapter, topic));
    const facts = uniqueBy(guideFacts(matched, input.source.blockKeys), (item) => matchKey(item.text));
    const terms = guideTerms(chapters, topic, input.source.blockKeys);
    const questions = topicQuestions(topic.id, input.questions, input.source.chunkIds);
    const ready = facts.length + terms.length + questions.length > 0;
    return {
      id: topic.id,
      title: cleanText(topic.title),
      objective: cleanText(topic.objective) || null,
      status: ready ? "ready" : "not_ready",
      facts: ready ? facts : [],
      terms: ready ? terms : [],
      questions: ready ? questions : []
    };
  });
  return {
    version: 1,
    roomId: input.roomId,
    classTitle: cleanText(input.classTitle) || "Study room",
    subject: cleanText(input.subject) || null,
    testDate: input.testDate,
    days: input.days,
    minutes: input.minutes,
    createdAt: input.createdAt,
    sessions: input.plan.sessions,
    misses: input.plan.misses,
    topics
  };
}

export function answerLetter(index: number): string {
  return String.fromCharCode(65 + index);
}

/** The answer as a student reads it, with its letter when there were choices. */
export const packAnswer = ({ correctIndex, answer }: PackQuestion): string => correctIndex === null ? answer : `${answerLetter(correctIndex)}. ${answer}`;

/** What a saved topic holds, in words. */
export function packCount(topic: PackTopic): string {
  const parts = [[topic.facts.length, "fact", "facts"], [topic.terms.length, "term", "terms"], [topic.questions.length, "question", "questions"]] as const;
  return parts.filter(([count]) => count > 0).map(([count, one, many]) => `${count} ${count === 1 ? one : many}`).join(", ");
}

export function sessionKindLabel(kind: string): string {
  if (kind === "learn") return "Learn with Studigo";
  if (kind === "remember") return "Remember";
  return "Practice on your own";
}

/** Checks a choice the child picked. Returns false for short-answer items, which are self-checked. */
export function choiceIsCorrect(question: Pick<PackQuestion, "correctIndex">, picked: number): boolean {
  return question.correctIndex !== null && question.correctIndex === picked;
}

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

/** "2026-12-28" becomes "Monday, December 28, 2026". Anything else is shown as given. */
export function formatPackDate(value: string | null | undefined, withWeekday = false): string | null {
  if (!value) return null;
  if (!DATE_ONLY.test(value)) return value;
  const parsed = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return value;
  return new Intl.DateTimeFormat("en-US", {
    weekday: withWeekday ? "long" : undefined,
    month: "long",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC"
  }).format(parsed);
}

export type PackQuery = { roomId: string; days: number[]; minutes: number; page: "letter" | "a4"; format: "pdf" | "json"; zone: number };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DAYS_MESSAGE = "days must be one or more weekdays from 0 (Sunday) to 6 (Saturday), separated by commas.";
const MINUTES_MESSAGE = "minutes must be 10, 15, 20 or 30.";

function parseDays(raw: string | null): number[] | string {
  if (raw === null) return [...DEFAULT_CHOICES.days];
  const parts = raw.split(",").map((part) => part.trim());
  if (!parts.every((part) => /^[0-6]$/.test(part))) return DAYS_MESSAGE;
  return [...new Set(parts.map(Number))].sort((a, b) => a - b);
}

function parseMinutes(raw: string | null): number | string {
  if (raw === null) return DEFAULT_CHOICES.minutes;
  const value = Number(raw.trim());
  return (MINUTE_CHOICES as readonly number[]).includes(value) ? value : MINUTES_MESSAGE;
}

export function parsePackQuery(params: URLSearchParams): { ok: true; value: PackQuery } | { ok: false; message: string } {
  const roomId = params.get("roomId")?.trim() ?? "";
  if (!roomId) return { ok: false, message: "roomId is required." };
  if (!UUID.test(roomId)) return { ok: false, message: "roomId must be a study room id." };
  const days = parseDays(params.get("days"));
  if (typeof days === "string") return { ok: false, message: days };
  const minutes = parseMinutes(params.get("minutes"));
  if (typeof minutes === "string") return { ok: false, message: minutes };
  const pageParam = params.get("page");
  if (pageParam !== null && pageParam !== "letter" && pageParam !== "a4") return { ok: false, message: "page must be letter or a4." };
  const formatParam = params.get("format");
  if (formatParam !== null && formatParam !== "pdf" && formatParam !== "json") return { ok: false, message: "format must be pdf or json." };
  const zone = Number(params.get("zone") ?? 0);
  if (!Number.isInteger(zone) || Math.abs(zone) > MAX_ZONE) return { ok: false, message: "zone must be minutes east of UTC." };
  return {
    ok: true,
    value: { roomId, days, minutes, zone, page: pageParam === "a4" ? "a4" : "letter", format: formatParam === "json" ? "json" : "pdf" }
  };
}

/** Shape check for a pack read back from the network or from this device's storage. */
export function isStudyPack(value: unknown): value is StudyPack {
  if (!value || typeof value !== "object") return false;
  const pack = value as Partial<StudyPack>;
  return pack.version === 1
    && typeof pack.roomId === "string"
    && typeof pack.classTitle === "string"
    && typeof pack.createdAt === "string"
    && Array.isArray(pack.days)
    && typeof pack.minutes === "number"
    && Array.isArray(pack.sessions)
    && Array.isArray(pack.misses)
    && Array.isArray(pack.topics)
    && pack.topics.every((topic) => topic && typeof topic.id === "string" && typeof topic.title === "string"
      && Array.isArray(topic.facts) && Array.isArray(topic.terms) && Array.isArray(topic.questions)
      && (topic.status === "ready" || topic.status === "not_ready"));
}

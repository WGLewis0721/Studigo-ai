/**
 * Guided Learn as one journey through a guide: which topic comes next, where the
 * student stopped, and which passage a lesson teaches from. No model decides any of it.
 */
import { missionBeats, tapCheck } from "./learn-tap";

export type JourneyTopic = { id: string; title: string; order_index: number };
export type Journey = { done: string[]; question: number };

/** A passage can carry at most ten questions, so no saved place is ever past this. */
const LAST_QUESTION = 9;

export function journeyProgress<T extends JourneyTopic>(topics: readonly T[], done: readonly string[], currentId: string | null) {
  const ordered = [...topics].sort((a, b) => a.order_index - b.order_index || a.id.localeCompare(b.id));
  const finished = new Set(done);
  const at = ordered.findIndex((topic) => topic.id === currentId);
  const ahead = [...ordered.slice(at + 1), ...ordered.slice(0, at + 1)];
  return {
    next: ahead.find((topic) => !finished.has(topic.id)) ?? null,
    covered: ordered.filter((topic) => finished.has(topic.id)).map((topic) => topic.id),
    total: ordered.length
  };
}

/** The student's place inside a step, from the newest move on record. Any move to another step starts it over. */
export function savedQuestion(move: Record<string, unknown> | null | undefined, mission: { topic_id: string; phase: string } | null): number {
  if (!move || !mission || move.action !== "question" || move.topic !== mission.topic_id || move.phase !== mission.phase) return 0;
  return isQuestionNumber(move.question) ? move.question : 0;
}

export function isQuestionNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= LAST_QUESTION;
}

/** `read_learn_mission` hands the lesson this much of a passage. */
const LESSON_CHARS = 1200;
const COMMON = new Set(["about", "after", "also", "describe", "does", "each", "every", "explain", "from", "have", "identify", "into", "list", "name", "show", "tell", "that", "their", "them", "then", "they", "this", "understand", "what", "when", "where", "which", "with", "your"]);

export type LessonTopic = { title: string; objective: string | null; keyTerms: readonly string[] };
export type LessonPassage = { id: string; documentId: string; pageNumber: number | null; chunkIndex: number; content: string };

const wordsIn = (text: string) => text.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
const topicWords = (topic: LessonTopic) => [...new Set(wordsIn([topic.title, topic.objective ?? "", ...topic.keyTerms].join(" ")).filter((word) => word.length > 3 && !COMMON.has(word)))];
const stem = (word: string) => word.replace(/(?:es|s)$/, "");

/** Plain words to look for in the material, title first. Letters and digits only. */
export function topicSearchWords(topic: LessonTopic): string[] {
  return topicWords(topic).slice(0, 8);
}

/**
 * The passage a lesson teaches from: the one that says the most about the topic. Counting how many of
 * its lines are about the topic keeps a table of contents, which names every topic once, from winning.
 * Among passages that say about as much, one that can carry questions wins.
 */
export function chooseLessonPassage<T extends LessonPassage>(topic: LessonTopic, passages: readonly T[], matchedPages: ReadonlyArray<{ documentId: string; pageNumber: number | null }>): T | null {
  const wanted = topicWords(topic).map(stem);
  const ranked = passages.flatMap((passage) => {
    const excerpt = passage.content.slice(0, LESSON_CHARS);
    const check = tapCheck(topic.objective || topic.title, excerpt);
    const lines = (check?.sentences ?? excerpt.split(/\n+/)).map((line) => new Set(wordsIn(line).map(stem)));
    const found = wanted.filter((word) => lines.some((line) => line.has(word))).length;
    const about = lines.filter((line) => wanted.some((word) => line.has(word))).length;
    const matched = matchedPages.some((page) => page.documentId === passage.documentId && page.pageNumber === passage.pageNumber);
    if (!found && !matched) return [];
    return [{
      passage,
      asks: check !== null && missionBeats(topic.objective ?? "", check.sentences, check.target).length === 4,
      score: found / Math.max(1, wanted.length) + 2 * about / Math.max(1, lines.length) + (matched ? 0.25 : 0)
    }];
  });
  const enough = 0.75 * Math.max(0, ...ranked.map(({ score }) => score));
  const asks = (entry: typeof ranked[number]) => Number(entry.asks && entry.score >= enough);
  ranked.sort((a, b) => asks(b) - asks(a) || b.score - a.score || a.passage.chunkIndex - b.passage.chunkIndex);
  return ranked[0]?.passage ?? null;
}

const PLACES = [/\b(?:first|1st|number one)\b|^one$/, /\b(?:second|2nd|number two)\b|^two$/, /\b(?:third|3rd|number three)\b|^three$/, /\b(?:fourth|4th|number four)\b|^four$/];
const FILLER = new Set(["a", "an", "and", "answer", "i", "in", "is", "it", "its", "of", "on", "one", "or", "say", "that", "the", "think", "to", "uh", "um"]);

/** The option a student said out loud, or null when the words fit none of them or more than one. */
export function spokenAnswer(said: string, options: readonly string[]): number | null {
  const meant = (text: string) => new Set(wordsIn(text).filter((word) => !FILLER.has(word)).map(stem));
  const spoken = meant(said);
  const sets = options.map(meant);
  const telling = sets.map((set, index) => [...set].filter((word) => spoken.has(word) && !sets.some((other, at) => at !== index && other.has(word))).length);
  const best = Math.max(0, ...telling);
  if (best > 0) return telling.filter((count) => count === best).length === 1 ? telling.indexOf(best) : null;
  if (spoken.size > 3) return null;
  const words = said.trim().toLowerCase().replace(/[.!?]+$/, "");
  const place = /\blast\b/.test(words) ? options.length - 1 : PLACES.findIndex((pattern) => pattern.test(words));
  return place >= 0 && place < options.length ? place : null;
}

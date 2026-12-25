import { REVIEW_DAYS } from "@studigo/learning";
import { mathShape, readMathAsk } from "./math-question";
import { rankWeakAreas, type PracticeEvidence } from "./study-planning";
import type { Topic } from "./rooms";

// ---------------------------------------------------------------------------
// What a quiz should ask. Missed questions come back after a break, and extra
// questions go where the student needs them. Plain rules, no model call.
// ---------------------------------------------------------------------------

export type AskedQuestion = {
  questionId: string;
  topicId: string | null;
  kind: string;
  prompt: string;
  isCorrect: boolean;
  confidence: number | null;
  answeredAt: string;
};

export type Comeback = { questionId: string; topicId: string; dueAt: string; missedAt: string; guessed: boolean };

type Open = { questionId: string; due: number; missedAt: string; guessed: boolean; wins: number };

const HOUR = 3_600_000;
/** A student who studies at four today and half past three tomorrow still counts as the next day. */
const after = (time: number, days: number): number => time + (days * 24 - 8) * HOUR;
/** Right twice, on different days, and the question is retired. */
const WINS_TO_RETIRE = 2;

/** A math question counts as the same one when only its numbers changed, so the student has to know how, not remember "5". */
export function sameQuestion(asked: Pick<AskedQuestion, "topicId" | "kind" | "prompt">): string {
  const ask = readMathAsk(asked.prompt);
  return JSON.stringify(ask ? [asked.topicId, "math", mathShape(ask.math)] : [asked.topicId, asked.kind, asked.prompt]);
}

/** Questions the student missed, or got right by guessing, that are due for another try. Longest overdue first. */
export function dueComebacks(history: AskedQuestion[], now: number): Comeback[] {
  const groups = new Map<string, AskedQuestion[]>();
  for (const asked of [...history].sort((a, b) => Date.parse(a.answeredAt) - Date.parse(b.answeredAt))) {
    if (!asked.topicId) continue;
    const key = sameQuestion(asked);
    groups.set(key, [...(groups.get(key) ?? []), asked]);
  }
  const due: Comeback[] = [];
  for (const attempts of groups.values()) {
    let open: Open | null = null;
    for (const attempt of attempts) {
      const at = Date.parse(attempt.answeredAt);
      const opened = { questionId: attempt.questionId, due: after(at, REVIEW_DAYS[0]), missedAt: attempt.answeredAt, wins: 0 };
      if (!attempt.isCorrect) open = { ...opened, guessed: false };
      else if (!open) {
        if (attempt.confidence === 1) open = { ...opened, guessed: true };
      } else if (at >= open.due && attempt.confidence !== 1) {
        const current: Open = open;
        open = current.wins + 1 >= WINS_TO_RETIRE ? null : { ...current, wins: current.wins + 1, due: after(at, REVIEW_DAYS[1]) };
      }
    }
    if (open && open.due <= now) {
      due.push({ questionId: open.questionId, topicId: attempts[0]!.topicId!, dueAt: new Date(open.due).toISOString(), missedAt: open.missedAt, guessed: open.guessed });
    }
  }
  return due.sort((a, b) => a.dueAt.localeCompare(b.dueAt) || a.questionId.localeCompare(b.questionId));
}

/** Most needed first. Topics that look solid come last, the longest untouched one first. */
export function topicsByNeed(topics: Topic[], evidence: PracticeEvidence[], now: number): Array<{ topic: Topic; need: number }> {
  const weak = rankWeakAreas(topics, evidence, now).map((area) => ({ topic: area.topic, need: Math.max(2, area.urgency) }));
  const solid = topics
    .filter((topic) => !weak.some((entry) => entry.topic.id === topic.id))
    .sort((a, b) => (a.last_practiced_at ?? "").localeCompare(b.last_practiced_at ?? "") || a.order_index - b.order_index);
  return [...weak, ...solid.map((topic) => ({ topic, need: 1 }))];
}

export type PracticePlan = { comebacks: Comeback[]; fresh: Array<{ topic: Topic; count: number }> };

/**
 * Up to half the set is comebacks. The rest is new questions: one for each
 * topic in order of need, then extras by need, with no topic taking them all.
 */
export function planPractice(args: { topics: Topic[]; count: number; comebacks: Comeback[]; evidence: PracticeEvidence[]; now: number }): PracticePlan {
  const inScope = args.comebacks.filter((comeback) => args.topics.some((topic) => topic.id === comeback.topicId));
  const comebacks = inScope.slice(0, Math.floor(args.count / 2));
  const wanted = args.count - comebacks.length;
  const back = (topic: Topic) => comebacks.filter((comeback) => comeback.topicId === topic.id).length;
  // A topic that already has a comeback in this set waits behind the ones that have nothing yet.
  const ranked = topicsByNeed(args.topics, args.evidence, args.now).sort((a, b) => Math.min(1, back(a.topic)) - Math.min(1, back(b.topic)));
  const fresh = ranked.slice(0, wanted).map((entry) => ({ ...entry, count: 1 }));
  for (let left = wanted - fresh.length; left > 0 && fresh.length; left -= 1) {
    const share = (entry: (typeof fresh)[number]) => entry.need / (entry.count + back(entry.topic) + 1);
    fresh.reduce((best, entry) => (share(entry) > share(best) ? entry : best)).count += 1;
  }
  return { comebacks, fresh: fresh.map(({ topic, count }) => ({ topic, count })) };
}

/** New, comeback, new, comeback. A set never opens with a question the student got wrong before. */
export function interleave<T>(fresh: T[], comebacks: T[]): T[] {
  const mixed: T[] = [];
  for (let at = 0; at < Math.max(fresh.length, comebacks.length); at += 1) {
    if (at < fresh.length) mixed.push(fresh[at]!);
    if (at < comebacks.length) mixed.push(comebacks[at]!);
  }
  return mixed;
}

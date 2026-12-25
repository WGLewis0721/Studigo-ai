import { daysLater, profileSteps } from './profile';
import type { LearningEvent } from './types';

/** Eight things that turn up when something real happens. An id is permanent once a student may have it. */
export const FIND_IDS = ['boomerang', 'fossil', 'jar', 'prism', 'map', 'compass', 'stones', 'firefly'] as const;
export type FindId = (typeof FIND_IDS)[number];
export type Found = { id: FindId; at: string };

/** One thing the student did. */
export type Deed = {
  event: LearningEvent;
  /** The same each time the same question is asked. Null when it cannot come back. */
  question: string | null;
  /** What the student said about their answer before it was marked. */
  said: 'sure' | 'guess' | null;
};
export type FindTopic = { id: string; roomId: string; createdAt: string };

const ANSWERS = new Set<LearningEvent['result']>(['correct', 'partial', 'incorrect']);

/**
 * What has turned up so far, oldest first. Every rule is "the first time this happened", so nothing found is ever
 * lost to a later slip. None of them counts time spent, visits or streaks, and none of them is chance.
 */
export function findsIn({ deeds, topics, reminders = new Map() }: {
  deeds: readonly Deed[];
  topics: readonly FindTopic[];
  /** When the student was last in each topic's lesson. Reading it again just before is not memory. */
  reminders?: ReadonlyMap<string, readonly string[]>;
}): Found[] {
  const first = new Map<FindId, number>();
  const turnsUp = (id: FindId, at: number) => { if (at < (first.get(id) ?? Infinity)) first.set(id, at); };

  const byTopic = new Map<string, Deed[]>();
  for (const deed of deeds) byTopic.set(deed.event.topicId, [...(byTopic.get(deed.event.topicId) ?? []), deed]);

  const wonAt = new Map<string, number>();
  const answers: Array<{ at: number; topicId: string; roomId: string; alone: boolean }> = [];
  for (const [topicId, mine] of byTopic) {
    const { userId, roomId } = mine[0]!.event, lessons = (reminders.get(topicId) ?? []).map((at) => Date.parse(at));
    let seen: number | null = null, dayAt: number | null = null, days = 0, slipped = false;
    for (const { event, alone, profile } of profileSteps({ userId, roomId, topicId }, mine.map((deed) => deed.event), reminders.get(topicId))) {
      if (!event) continue;
      const at = Date.parse(event.createdAt), lastSeen = Math.max(seen ?? -Infinity, ...lessons.filter((time) => time < at));
      if (alone) {
        if (days > 0 && at - lastSeen >= daysLater(7)) turnsUp('fossil', at);
        if (dayAt === null || at - dayAt >= daysLater(1)) { dayAt = at; days += 1; }
        if (days === 3) turnsUp('prism', at);
        if (slipped && !profile.needsCheck) turnsUp('firefly', at);
      }
      if (profile.independent.earned && !wonAt.has(topicId)) wonAt.set(topicId, at);
      slipped = profile.needsCheck;
      seen = at;
      if (event.evidence === 'assessed' && ANSWERS.has(event.result)) answers.push({ at, topicId, roomId, alone });
    }
  }

  // The same question on another day. Minutes later it is still fresh, so it stays open.
  const open = new Map<string, { at: number; missed: boolean; sure: boolean; guessed: boolean }>();
  for (const { event, question, said } of [...deeds].sort((a, b) => Date.parse(a.event.createdAt) - Date.parse(b.event.createdAt))) {
    if (question === null || event.evidence !== 'assessed' || !ANSWERS.has(event.result)) continue;
    const at = Date.parse(event.createdAt), was = open.get(question) ?? { at, missed: false, sure: false, guessed: false };
    if (event.result !== 'correct') open.set(question, { ...was, at, missed: true, sure: was.sure || said === 'sure' });
    else if (said === 'guess') open.set(question, { ...was, at, guessed: true });
    else if (at - was.at >= daysLater(1)) {
      if (was.missed) turnsUp('boomerang', at);
      if (was.sure) turnsUp('jar', at);
      if (was.guessed && !was.missed) turnsUp('compass', at);
      open.delete(question);
    }
  }

  answers.sort((a, b) => a.at - b.at);
  for (const roomId of new Set(answers.map((answer) => answer.roomId))) {
    const here = answers.filter((answer) => answer.roomId === roomId);
    const at = here.findIndex((_, i) => i >= 2 && here.slice(i - 2, i + 1).every((answer) => answer.alone) && new Set(here.slice(i - 2, i + 1).map((answer) => answer.topicId)).size === 3);
    if (at >= 0) turnsUp('stones', here[at]!.at);
  }

  // Every topic the class had at that moment, so pages added later take nothing away. A new guide can take a topic
  // over, answers and all, so one that was practiced was there by then, whatever its own date says.
  const there = (topic: FindTopic) => Math.min(Date.parse(topic.createdAt), ...(byTopic.get(topic.id) ?? []).map((deed) => Date.parse(deed.event.createdAt)));
  for (const roomId of new Set(topics.map((topic) => topic.roomId))) {
    const here = topics.filter((topic) => topic.roomId === roomId);
    for (const at of here.flatMap((topic) => wonAt.get(topic.id) ?? []).sort((a, b) => a - b)) {
      const then = here.filter((topic) => there(topic) <= at);
      if (then.length >= 2 && then.every((topic) => (wonAt.get(topic.id) ?? Infinity) <= at)) { turnsUp('map', at); break; }
    }
  }

  return [...first].sort((a, b) => a[1] - b[1] || FIND_IDS.indexOf(a[0]) - FIND_IDS.indexOf(b[0])).map(([id, at]) => ({ id, at: new Date(at).toISOString() }));
}

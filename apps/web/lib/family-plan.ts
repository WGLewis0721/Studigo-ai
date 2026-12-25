import { REVIEW_DAYS, type LearnerProfile } from '@studigo/learning';
import { orderCanonicalTopics } from './canonical-recommendation';
import type { Topic } from './rooms';

export type FamilyStepKind = 'learn' | 'alone' | 'remember';
export type FamilyStep = { topicId: string; title: string; kind: FamilyStepKind; minutes: number };
export type FamilySession = { date: string; label: string; minutes: number; steps: FamilyStep[] };
export type FamilyMiss = { topicId: string; title: string };
export type FamilyPlan = { sessions: FamilySession[]; misses: FamilyMiss[] };

const DAY = 86_400_000;
const TWO_WEEKS = 14;
/** A test further away than this is planned as a year of sessions, with no look-back day. */
const HORIZON_DAYS = 366;
const MAX_TOPICS = 2;
/** The furthest any clock is from UTC, in minutes. */
export const MAX_ZONE = 840;
const LIMITS = [10, 15, 20, 30];
const MINUTES: Record<FamilyStepKind, number> = { learn: 5, alone: 5, remember: 3 };

type Slot = { day: number; lookBack: boolean; topicIds: string[]; minutes: number; steps: FamilyStep[] };

const dayOf = (ms: number) => Math.floor(ms / DAY);
const dateOf = (day: number) => new Date(day * DAY).toISOString().slice(0, 10);
/** 1 January 1970 was a Thursday. Sunday is 0. */
const weekday = (day: number) => (day + 4) % 7;

/** A calendar day, or a timestamp from the database whose calendar day is taken as it stands. */
function dayOfDate(value: string): number {
  const match = /^(\d{4}-\d{2}-\d{2})(?:[T ].*)?$/.exec(value);
  if (!match) throw new Error('Invalid test date');
  const date = match[1]!;
  const day = Date.parse(`${date}T00:00:00Z`) / DAY;
  if (!Number.isFinite(day) || dateOf(day) !== date) throw new Error('Invalid test date');
  return day;
}

function weekdaysOf(days: number[]): Set<number> {
  if (days.some((day) => !Number.isInteger(day) || day < 0 || day > 6)) throw new Error('Invalid days');
  return new Set(days);
}

/** What the saved profile still says is missing. Null when it is done alone and only needs memory checks. */
function stepsNeeded(profile: LearnerProfile | undefined): FamilyStepKind[] | null {
  if (profile?.independent.earned && !profile.needsCheck) return null;
  return profile?.stage === 'assisted' && !profile.needsCheck ? ['alone'] : ['learn', 'alone'];
}

/**
 * Each check that is passed waits longer. The first comes at the profile's check
 * time, or today if that has passed. A missed check sends the topic back to its
 * lesson the next time the plan is worked out, so this assumes each one is passed.
 */
function memoryDays(profile: LearnerProfile, today: number, horizon: number, shift: number): number[] {
  if (!profile.checkAt) return [];
  const days: number[] = [];
  let day = Math.max(today, dayOf(Date.parse(profile.checkAt) + shift));
  for (let step = profile.retained.earned ? 2 : 1; day <= horizon; step++) {
    days.push(day);
    day += REVIEW_DAYS[Math.min(step, REVIEW_DAYS.length - 1)]!;
  }
  return days;
}

/** The existing study order when every topic has evidence. Unsupported topics are left out: their pages are missing. */
function orderTopics(topics: Topic[], now: number): Topic[] {
  const usable = topics.filter((topic) => topic.canonical?.supported ?? true);
  if (usable.every((topic) => topic.canonical)) return orderCanonicalTopics(usable, 'study', now);
  return [...usable].sort((a, b) => b.priority - a.priority || a.order_index - b.order_index || a.id.localeCompare(b.id));
}

const fits = (slot: Slot, topicId: string, cost: number, limit: number) =>
  slot.minutes + cost <= limit && slot.topicIds.length < MAX_TOPICS && !slot.topicIds.includes(topicId);

function place(slot: Slot, topic: Topic, kinds: FamilyStepKind[]) {
  slot.topicIds.push(topic.id);
  for (const kind of kinds) {
    slot.steps.push({ topicId: topic.id, title: topic.title, kind, minutes: MINUTES[kind] });
    slot.minutes += MINUTES[kind];
  }
}

const labelOf = (day: number, today: number) => day === today ? 'Today' : day === today + 1 ? 'Tomorrow'
  : new Date(day * DAY).toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric', timeZone: 'UTC' });

/**
 * A family's plan from saved answers only. Lessons and first tries come in the
 * study sessions, the last session before a test is a look-back, and memory
 * checks come back after a night away and then after longer gaps. Same input,
 * same plan. `zone` is the family's clock in minutes east of UTC, so an evening
 * at home is still today.
 */
export function familyPlan({ topics, testDate, days, minutes, now, zone = 0 }: {
  topics: Topic[]; testDate: string | null; days: number[]; minutes: number; now: number; zone?: number;
}): FamilyPlan {
  if (!Number.isFinite(now)) throw new Error('Invalid time');
  if (!LIMITS.includes(minutes)) throw new Error('Invalid session length');
  const chosen = weekdaysOf(days);
  if (!Number.isInteger(zone) || Math.abs(zone) > MAX_ZONE) throw new Error('Invalid time zone');
  const shift = zone * 60_000;
  const today = dayOf(now + shift);
  const testDay = testDate === null ? null : dayOfDate(testDate);
  const end = testDay === null ? today + TWO_WEEKS : Math.min(testDay, today + HORIZON_DAYS);
  const slots: Slot[] = [];
  for (let day = today; day < end; day++) {
    if (chosen.has(weekday(day))) slots.push({ day, lookBack: false, topicIds: [], minutes: 0, steps: [] });
  }
  const lastSlot = slots[slots.length - 1];
  if (testDay !== null && testDay <= today + HORIZON_DAYS && lastSlot) lastSlot.lookBack = true;

  const misses: FamilyMiss[] = [];
  const missed = new Set<string>();
  const miss = (topic: Topic) => {
    if (missed.has(topic.id)) return;
    missed.add(topic.id);
    misses.push({ topicId: topic.id, title: topic.title });
  };
  const ordered = orderTopics(topics, now);
  const study = slots.filter((slot) => !slot.lookBack);
  const met = new Set<string>();

  for (const topic of ordered) {
    const kinds = stepsNeeded(topic.canonical?.profile);
    if (!kinds) continue;
    const cost = kinds.reduce((total, kind) => total + MINUTES[kind], 0);
    const slot = study.find((candidate) => fits(candidate, topic.id, cost, minutes));
    if (slot) {
      place(slot, topic, kinds);
      met.add(topic.id);
    } else {
      miss(topic);
    }
  }

  const horizon = end - 1;
  const memory = ordered.flatMap((topic) => {
    const profile = topic.canonical?.profile;
    if (!profile || stepsNeeded(profile)) return [];
    return memoryDays(profile, today, horizon, shift).map((day) => ({ day, topic }));
  }).sort((a, b) => a.day - b.day);
  for (const { day, topic } of memory) {
    const slot = slots.find((candidate) => candidate.day >= day && fits(candidate, topic.id, MINUTES.remember, minutes));
    if (slot) place(slot, topic, ['remember']);
    else miss(topic);
  }

  // The look-back is light: if nothing else reached it, it reviews what was met.
  const lookBack = slots.find((slot) => slot.lookBack);
  if (lookBack && lookBack.steps.length === 0) {
    for (const topic of ordered) {
      const independent = !stepsNeeded(topic.canonical?.profile);
      if ((met.has(topic.id) || independent) && fits(lookBack, topic.id, MINUTES.remember, minutes)) place(lookBack, topic, ['remember']);
    }
  }

  const sessions = slots.filter((slot) => slot.steps.length > 0).map((slot): FamilySession => ({
    date: dateOf(slot.day),
    label: labelOf(slot.day, today),
    minutes: slot.minutes,
    steps: [...slot.steps.filter((step) => step.kind === 'remember'), ...slot.steps.filter((step) => step.kind !== 'remember')]
  }));
  return { sessions, misses };
}

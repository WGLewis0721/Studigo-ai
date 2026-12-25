import type { LearnerProfile } from './profile';

/**
 * What Studigo remembers about a student. Two things only: what the student
 * told him on purpose, and what they did, read from saved answers every time.
 * Nothing is picked up from a chat. The rules are in docs/program/COMPANION_MEMORY.md.
 */

/** Things a student can say they like. A fixed list, so nothing private can be typed into something a model reads. */
export const LIKES = [
  { id: 'soccer', word: 'Soccer' }, { id: 'basketball', word: 'Basketball' }, { id: 'dance', word: 'Dancing' },
  { id: 'music', word: 'Music' }, { id: 'art', word: 'Drawing' }, { id: 'animals', word: 'Animals' },
  { id: 'dinosaurs', word: 'Dinosaurs' }, { id: 'space', word: 'Space' }, { id: 'games', word: 'Video games' },
  { id: 'cooking', word: 'Cooking' }, { id: 'building', word: 'Building things' }, { id: 'cars', word: 'Cars' }
] as const;
export type LikeId = (typeof LIKES)[number]['id'];
export const MOST_LIKES = 3;
export const LONGEST_NAME = 20;

export type AboutMe = {
  /** What to call the student on their own screens. Never sent to a model. */
  name: string | null;
  likes: LikeId[];
  /** Say short lines out loud in every room, unless that room says otherwise. */
  talk: boolean;
};
export const NOTHING_YET: AboutMe = { name: null, likes: [], talk: false };

/** Letters only, so a phone number, an address or a link does not fit. Null when it is not a name. */
export function cleanName(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const name = value.normalize('NFC').trim().replace(/\s+/g, ' ');
  return [...name].length <= LONGEST_NAME && /^\p{L}[\p{L}\p{M}'’ -]*$/u.test(name) ? name : null;
}

const isLike = (value: unknown): value is LikeId => LIKES.some((like) => like.id === value);

/** Reads what was saved. It sits where a student's own browser can write, so every part is checked again. */
export function readAboutMe(value: unknown): AboutMe {
  if (!value || typeof value !== 'object') return NOTHING_YET;
  const saved = value as Record<string, unknown>;
  return {
    name: cleanName(saved.name),
    likes: Array.isArray(saved.likes) ? [...new Set(saved.likes.filter(isLike))].slice(0, MOST_LIKES) : [],
    talk: saved.talk === true
  };
}

/** One change from the page. Null when any part of it is not something he can remember. */
export function changeAboutMe(about: AboutMe, change: unknown): AboutMe | null {
  if (!change || typeof change !== 'object' || Array.isArray(change)) return null;
  const next = { ...about };
  for (const [key, value] of Object.entries(change)) {
    if (key === 'name') {
      const name = value === null || value === '' ? null : cleanName(value);
      if (value && !name) return null;
      next.name = name;
    } else if (key === 'likes') {
      if (!Array.isArray(value) || value.length > MOST_LIKES || !value.every(isLike)) return null;
      next.likes = [...new Set(value)];
    } else if (key === 'talk') {
      if (typeof value !== 'boolean') return null;
      next.talk = value;
    } else return null;
  }
  return next;
}

export type RecallKind = 'own' | 'still' | 'somewhere' | 'helped' | 'tried' | 'slipped' | 'lesson';
export type Recall = { topicId: string; topic: string; kind: RecallKind; at: string; /** Rested long enough to be worth a memory check. */ checkDue: boolean };
export type RecallTopic = { id: string; title: string; supported: boolean; reviewDue: boolean; profile: LearnerProfile };

/** An answer and the fact it proved are saved together. This allows for a sitting's worth of answers after it. */
const SAME_SITTING_MS = 3_600_000;

/** The last thing the student did in a room, and how it went. Null when there is nothing true to say. */
export function recallFrom(topics: readonly RecallTopic[], lesson: { topicId: string; at: string } | null = null): Recall | null {
  const usable = topics.filter((topic) => topic.supported);
  const practiced = usable.filter((topic) => topic.profile.lastPracticedAt)
    .sort((a, b) => Date.parse(b.profile.lastPracticedAt!) - Date.parse(a.profile.lastPracticedAt!))[0];
  const reading = lesson && usable.find((topic) => topic.id === lesson.topicId);
  if (reading && (!practiced || Date.parse(lesson.at) > Date.parse(practiced.profile.lastPracticedAt!))) {
    return { topicId: reading.id, topic: reading.title, kind: 'lesson', at: lesson.at, checkDue: false };
  }
  if (!practiced) return null;
  const { profile } = practiced, last = Date.parse(profile.lastPracticedAt!);
  const justNow = (fact: LearnerProfile['independent']) => fact.earned && fact.lastAt !== null && last - Date.parse(fact.lastAt) <= SAME_SITTING_MS;
  const kind: RecallKind = profile.needsCheck ? 'slipped'
    : justNow(profile.retained) ? 'still' : justNow(profile.transfer) ? 'somewhere' : justNow(profile.independent) ? 'own'
    : justNow(profile.assisted) ? 'helped' : 'tried';
  return { topicId: practiced.id, topic: practiced.title, kind, at: profile.lastPracticedAt!, checkDue: practiced.reviewDue };
}

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
/**
 * When it was, in the student's own days. After a week it is only "last time":
 * counting how long somebody stayed away is a way of telling them off.
 */
export function whenItWas(iso: string, now: Date | null): string {
  if (!now) return 'Last time';
  const then = new Date(iso);
  const day = (date: Date) => Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
  const ago = Math.round((day(now) - day(then)) / 86_400_000);
  return ago <= 0 ? 'Earlier today' : ago === 1 ? 'Yesterday' : ago < 7 ? `On ${DAYS[then.getDay()]}` : 'Last time';
}

/** What happened, and what to do about it. `now` is null until the browser knows what day it is. */
export function recallLines({ topic, kind, at, checkDue }: Recall, now: Date | null): { happened: string; next: string } {
  const when = whenItWas(at, now);
  switch (kind) {
    case 'own': return { happened: `${when} you got ${topic} right all on your own.`, next: checkDue ? 'Let\'s see if it stuck.' : 'It\'s resting now. That\'s how it sticks.' };
    case 'still': return { happened: `${when} you still knew ${topic}, even after a break.`, next: checkDue ? 'Think you can do it again?' : 'That one\'s really yours.' };
    case 'somewhere': return { happened: `${when} you used ${topic} on a kind of question you\'d never seen.`, next: checkDue ? 'Let\'s see if it stuck.' : 'Show-off. I loved it.' };
    case 'helped': return { happened: `${when} you worked out ${topic} with a bit of help.`, next: 'Want to try one solo?' };
    case 'slipped': return { happened: `${when} ${topic} got a bit slippery.`, next: 'It happens to everybody. Let\'s go get it back.' };
    case 'lesson': return { happened: `${when} you were in the middle of the lesson on ${topic}.`, next: 'I saved your spot.' };
    case 'tried': return { happened: `${when} you were working on ${topic}.`, next: 'Want to pick it back up?' };
  }
}

/** What he answers when a student asks. Every part comes from the record, and it ends with how to change it. */
export function whatHeRemembers(about: AboutMe, recall: Recall | null, now: Date | null, change = 'open the room settings and tap "What Studigo remembers about you"'): string {
  const likes = about.likes.map((id) => LIKES.find((like) => like.id === id)!.word.toLowerCase());
  const list = likes.length > 1 ? `${likes.slice(0, -1).join(', ')} and ${likes.at(-1)}` : likes[0];
  return [
    about.name ? `You're ${about.name}.` : 'You haven\'t told me your name yet. Very mysterious.',
    list && `You're into ${list}.`,
    recall && recallLines(recall, now).happened,
    `And that's all I've got. To change it or wipe it, ${change}.`
  ].filter(Boolean).join(' ');
}

/** Is the student asking what he remembers? Answered with fixed words, so he can never make a memory up. */
export function asksWhatHeRemembers(text: string): boolean {
  const asked = text.toLowerCase().replace(/[’]/g, '\'').replace(/[^a-z' ]+/g, ' ').replace(/\s+/g, ' ').trim();
  return asked.split(' ').length <= 12 && (/\bdo you (even |still |really )?(remember|know) (me|who i am|my name)\b/.test(asked)
    || /\bwhat\b.{0,24}\b(remember|know) about me\b/.test(asked) || /\bwhat('s| is) my name\b/.test(asked));
}

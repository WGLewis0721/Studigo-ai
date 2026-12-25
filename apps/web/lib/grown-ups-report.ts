import type { LearnerProfile } from '@studigo/learning';
import type { StudyRoom, Topic } from './rooms';

export const HOW_KNOWN = 'How this is known: from questions your child answered without help, on different days.';

const FAILED = 'Could not read this class\'s history, so nothing is shown as done. Try again in a moment.';
const EMPTY = 'No topics yet. Topics appear once a class file has been read.';
const NOTHING = 'Nothing practiced yet. Nothing in this class counts as done.';

export type ReportRoom = Pick<StudyRoom, 'id' | 'title'>;
export type ReportTopic = { topicId: string; title: string };
export type ClassState = 'read' | 'empty' | 'nothing_practiced' | 'failed';
export type ClassReport = {
  roomId: string;
  title: string;
  state: ClassState;
  message: string | null;
  /** Done on their own, not yet remembered after a night away. */
  alone: ReportTopic[];
  /** Still known after a night away or more. */
  kept: ReportTopic[];
  /** Had it, then it slipped. */
  slipped: ReportTopic[];
  /** Only done with help so far. */
  withHelp: ReportTopic[];
  /** Practiced, with nothing to show for it yet. */
  tried: ReportTopic[];
  notStarted: ReportTopic[];
  /** The class file for these is missing, so Studigo cannot teach them. */
  pagesMissing: ReportTopic[];
};
export type TonightKind = 'slipped' | 'withHelp' | 'tried' | 'due' | 'notStarted';
export type Tonight = { roomId: string; topicId: string; title: string; kind: TonightKind; suggestion: string; reason: string };
export type GrownUpsReport = { classes: ClassReport[]; tonight: Tonight | null; howKnown: string };

type ClassResult = { report: ClassReport; due: ReportTopic[] };

const byTeacherOrder = (a: Topic, b: Topic) => b.priority - a.priority || a.order_index - b.order_index || a.id.localeCompare(b.id);
const lineOf = (topic: Topic): ReportTopic => ({ topicId: topic.id, title: topic.title });

const TONIGHT: Record<TonightKind, (title: string) => Pick<Tonight, 'suggestion' | 'reason'>> = {
  slipped: (title) => ({
    suggestion: `Ask your child to explain ${title} out loud, in their own words.`,
    reason: 'It was known, then it slipped. One explanation tonight shows whether it has come back.'
  }),
  withHelp: (title) => ({
    suggestion: `Ask your child to answer one question on ${title} without any help.`,
    reason: 'So far it has only been done with help. One try alone shows where it stands.'
  }),
  tried: (title) => ({
    suggestion: `Go over ${title} together, one step at a time.`,
    reason: 'It has been started, and nothing in it has been done alone yet. Another pair of eyes helps most here.'
  }),
  due: (title) => ({
    suggestion: `Ask your child to explain ${title} out loud, in their own words.`,
    reason: 'It was done alone before, and its check is due. Tonight shows whether it has stuck.'
  }),
  notStarted: (title) => ({
    suggestion: `Sit with your child while they start ${title}.`,
    reason: 'Not started yet. Studigo teaches it first, then checks it.'
  })
};

/** Which list a supported topic belongs in. Every supported topic lands in exactly one. */
function bucketOf(profile: LearnerProfile): 'alone' | 'kept' | 'slipped' | 'withHelp' | 'tried' | 'notStarted' {
  if (profile.needsCheck) return 'slipped';
  if (profile.independent.earned) return profile.retained.earned ? 'kept' : 'alone';
  if (profile.assisted.earned) return 'withHelp';
  return profile.lastPracticedAt ? 'tried' : 'notStarted';
}

/**
 * A class whose history could not be read, or where any topic has no profile, is
 * an error. It is never reported as "nothing done yet", because that would be a lie.
 */
function readClass(room: ReportRoom, topics: Topic[] | null | undefined, now: number): ClassResult {
  const report: ClassReport = {
    roomId: room.id, title: room.title, state: 'read', message: null,
    alone: [], kept: [], slipped: [], withHelp: [], tried: [], notStarted: [], pagesMissing: []
  };
  const due: ReportTopic[] = [];
  if (!topics || topics.some((topic) => !topic.canonical?.profile)) return { report: { ...report, state: 'failed', message: FAILED }, due };
  if (topics.length === 0) return { report: { ...report, state: 'empty', message: EMPTY }, due };

  const ordered = [...topics].sort(byTeacherOrder);
  for (const topic of ordered) {
    const profile = topic.canonical!.profile!;
    if (topic.canonical!.supported === false) {
      report.pagesMissing.push(lineOf(topic));
      continue;
    }
    const bucket = bucketOf(profile);
    report[bucket].push(lineOf(topic));
    if ((bucket === 'alone' || bucket === 'kept') && profile.checkAt && Date.parse(profile.checkAt) <= now) due.push(lineOf(topic));
  }
  if (ordered.every((topic) => topic.canonical!.profile!.lastPracticedAt === null)) {
    return { report: { ...report, state: 'nothing_practiced', message: NOTHING }, due };
  }
  return { report, due };
}

/**
 * The parent's view of every class. `topicsByRoom` maps a room id to its topics,
 * or to null when its history could not be read. A missing room id counts as unread.
 */
export function grownUpsReport(rooms: ReportRoom[], topicsByRoom: ReadonlyMap<string, Topic[] | null>, now: number): GrownUpsReport {
  const results = rooms.map((room) => readClass(room, topicsByRoom.get(room.id), now));
  const rank: Record<TonightKind, number> = { slipped: 0, withHelp: 1, tried: 2, due: 3, notStarted: 4 };
  const candidates = results.flatMap(({ report, due }, index) => {
    const tagged = (topics: ReportTopic[], kind: TonightKind) => topics.map((topic) => ({ index, roomId: report.roomId, topic, kind }));
    return [...tagged(report.slipped, 'slipped'), ...tagged(report.withHelp, 'withHelp'), ...tagged(report.tried, 'tried'), ...tagged(due, 'due'), ...tagged(report.notStarted, 'notStarted')];
  });
  const first = [...candidates].sort((a, b) => rank[a.kind] - rank[b.kind] || a.index - b.index)[0];
  const tonight: Tonight | null = first
    ? { roomId: first.roomId, topicId: first.topic.topicId, title: first.topic.title, kind: first.kind, ...TONIGHT[first.kind](first.topic.title) }
    : null;
  return { classes: results.map((result) => result.report), tonight, howKnown: HOW_KNOWN };
}

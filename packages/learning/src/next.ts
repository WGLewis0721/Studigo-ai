import type { TopicGraph } from './graph';
import type { LearnerProfile } from './profile';
import { POLICY } from './reducer';

export type MoveReason = 'mend' | 'build_first' | 'remember' | 'on_your_own' | 'new' | 'stretch';
export type NextMove = { topicId: string; activity: 'learn' | 'quiz'; level: 'easier' | 'steady' | 'harder'; why: MoveReason };
export type NextTopic = {
  id: string; order: number; profile: LearnerProfile;
  /** Misconceptions still open on this topic: sure and wrong, and not right since. */
  openBlindSpots: number;
  failureStreak: number;
  chance: number | null;
};
export type NextInput = { topics: readonly NextTopic[]; graph: TopicGraph; now: string; testAt: string | null };

/** Done alone at this chance or better is still known. A parent under it is not yet secure. */
const SECURE = 0.6;
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** A topic answered this recently rests. Asking again in the same sitting teaches far less than coming back to it later. */
const REST = HOUR;

type Candidate = { topicId: string; activity: NextMove['activity']; why: MoveReason };
type Group = readonly MoveReason[];

const byOrder = (a: { id: string; order: number }, b: { id: string; order: number }): number =>
  a.order - b.order || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
export const levelOf = (chance: number | null): NextMove['level'] =>
  chance === null ? 'steady' : chance > 0.8 ? 'harder' : chance < 0.35 ? 'easier' : 'steady';

/**
 * Every move the rules allow, best first. One move per topic, from its highest rule.
 * What to fix comes first, then what is due, then whatever was practiced longest ago,
 * so practice is spread over the whole guide. `scripts/fit.ts` measures these choices.
 */
export function orderMoves(input: NextInput): NextMove[] {
  const now = Date.parse(input.now);
  if (!Number.isFinite(now)) throw new Error('Invalid clock');
  const untilTest = input.testAt === null ? null : Date.parse(input.testAt) - now;
  const testSoon = untilTest !== null && untilTest >= 0 && untilTest < 2 * DAY;
  const testComing = untilTest !== null && untilTest >= 0 && untilTest <= 14 * DAY;

  const topics = [...input.topics].sort(byOrder);
  const byId = new Map(topics.map((topic) => [topic.id, topic]));
  const alone = (topic: NextTopic): boolean => topic.profile.independent.earned;
  const parentsOf = (topic: NextTopic): NextTopic[] => (input.graph.parents[topic.id] ?? [])
    .map((id) => byId.get(id)).filter((parent): parent is NextTopic => parent !== undefined);
  /** A topic that slipped is due now, whatever its calendar says. */
  const checkDue = (topic: NextTopic): boolean => topic.profile.needsCheck || (topic.profile.checkAt !== null && Date.parse(topic.profile.checkAt) <= now);

  const rules: Record<MoveReason, Candidate[]> = {
    mend: topics.filter((t) => t.openBlindSpots > 0)
      .map((t) => ({ topicId: t.id, activity: 'learn', why: 'mend' })),
    build_first: topics.filter((t) => t.failureStreak >= POLICY.failuresToSplit).flatMap((stuck) => parentsOf(stuck)
      .filter((parent) => !alone(parent) || (parent.chance !== null && parent.chance < SECURE))
      .sort((p, q) => Number(alone(p)) - Number(alone(q)) || (p.chance ?? 0) - (q.chance ?? 0) || byOrder(p, q))
      .map((parent) => ({ topicId: parent.id, activity: 'learn', why: 'build_first' }))),
    remember: topics.filter((t) => alone(t) && checkDue(t))
      .sort((a, b) => (a.chance ?? 1) - (b.chance ?? 1) || byOrder(a, b))
      .map((t) => ({ topicId: t.id, activity: 'quiz', why: 'remember' })),
    on_your_own: topics.filter((t) => !alone(t) && t.profile.lastPracticedAt !== null)
      .map((t) => ({ topicId: t.id, activity: 'quiz', why: 'on_your_own' })),
    new: topics.filter((t) => t.profile.lastPracticedAt === null)
      .sort((a, b) => Number(!parentsOf(a).every(alone)) - Number(!parentsOf(b).every(alone)) || byOrder(a, b))
      .map((t) => ({ topicId: t.id, activity: 'learn', why: 'new' })),
    stretch: topics.filter((t) => alone(t) && t.chance !== null && t.chance >= SECURE && testComing)
      .map((t) => ({ topicId: t.id, activity: 'quiz', why: 'stretch' })),
  };

  const lastAt = (id: string): number => { const at = byId.get(id)!.profile.lastPracticedAt; return at === null ? -Infinity : Date.parse(at); };
  const resting = (move: Candidate): boolean => move.why !== 'mend' && now - lastAt(move.topicId) < REST;
  const groups: Group[] = testSoon
    ? [['mend'], ['build_first'], ['new'], ['remember'], ['on_your_own'], ['stretch']]
    : [['mend'], ['build_first'], ['remember'], ['on_your_own', 'new'], ['stretch']];
  const taken = new Set<string>();
  const ready: Candidate[] = [], later: Candidate[] = [];
  for (const group of groups) {
    const candidates = group.flatMap((reason) => rules[reason]);
    // -Infinity minus itself is not a number, so equal times are compared first
    if (group.includes('on_your_own') || group.includes('stretch')) candidates.sort((a, b) => (lastAt(a.topicId) === lastAt(b.topicId) ? 0 : lastAt(a.topicId) - lastAt(b.topicId)));
    for (const candidate of candidates) {
      if (taken.has(candidate.topicId)) continue;
      taken.add(candidate.topicId);
      (resting(candidate) ? later : ready).push(candidate);
    }
  }
  return [...ready, ...later].map(({ topicId, activity, why }) => ({
    topicId, activity, level: why === 'stretch' ? 'harder' : levelOf(byId.get(topicId)!.chance), why,
  }));
}

/** Null means nothing is due and no test is near. */
export function nextMove(input: NextInput): NextMove | null {
  return orderMoves(input)[0] ?? null;
}

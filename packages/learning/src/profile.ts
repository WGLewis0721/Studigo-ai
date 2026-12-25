import { POLICY, initialLearningState, orderLearningEvents, reduceLearningEvent } from './reducer';
import type { CanonicalEvidenceName } from './semantics';
import { REVIEW_DAYS } from './session';
import type { ConceptKey, LearningEvent } from './types';

const HOUR_MS = 3_600_000;
/** A student who studies at four today and at half past three tomorrow is back the next day. */
export const daysLater = (days: number): number => (days * 24 - 8) * HOUR_MS;
/** Answers closer together than this belong to one sitting. */
const SITTING_MS = HOUR_MS;

export type EvidenceFact = {
  /** Different questions that showed it. */
  times: number;
  earned: boolean;
  lastAt: string | null;
};

/**
 * What one student has shown on one topic. Four separate facts, because doing it
 * with a hint, doing it alone, still knowing it later and using it somewhere new
 * are not the same thing. Read from saved evidence every time, never stored.
 */
export type LearnerProfile = {
  /** The strongest fact, for places with room for one word. */
  stage: CanonicalEvidenceName;
  assisted: EvidenceFact;
  independent: EvidenceFact;
  /** Could do it alone, went away for a night, and still could. A miss after a night away takes it back. */
  retained: EvidenceFact;
  transfer: EvidenceFact;
  /** The student had this, and recent answers say it slipped. */
  needsCheck: boolean;
  /** When a memory check is worth doing. Null until there is something to remember. */
  checkAt: string | null;
  lastPracticedAt: string | null;
};

/** Picking the right option can be luck, so it takes two. Working an answer out takes one. */
const weightOf = (event: LearningEvent): number => (event.challengeKind === 'recognize' && event.activity !== 'coach' ? 0.5 : 1);

const nothing = () => ({ times: 0, weight: 0, lastAt: null as string | null });
type Tally = ReturnType<typeof nothing>;
const add = (tally: Tally, event: LearningEvent, weight = 1): Tally =>
  ({ times: tally.times + 1, weight: tally.weight + weight, lastAt: new Date(event.createdAt).toISOString() });
const fact = ({ times, weight, lastAt }: Tally): EvidenceFact => ({ times, earned: weight >= 1, lastAt });

/**
 * The reducer decides what each answer proves. This only counts its decisions.
 * `reminders` are the times the student went over the topic without being asked
 * anything, such as finishing its lesson. An answer soon after one is not memory.
 */
export function learnerProfile(key: ConceptKey, events: readonly LearningEvent[], reminders: readonly string[] = []): LearnerProfile {
  let last!: LearnerProfile;
  for (const step of profileSteps(key, events, reminders)) last = step.profile;
  return last;
}

/** The profile before anything happened, then after each event, oldest first. `alone` is true when that event was a new right answer with no help. */
export function* profileSteps(key: ConceptKey, events: readonly LearningEvent[], reminders: readonly string[] = []): Generator<{ event: LearningEvent | null; alone: boolean; profile: LearnerProfile }> {
  const reminded = reminders.map((at) => Date.parse(at)).filter(Number.isFinite);
  let state = initialLearningState(key);
  let assisted = nothing(), independent = nothing(), retained = nothing(), transfer = nothing();
  let forgot = false;
  // In a sitting that began after a night away, with every answer right so far.
  let remembering = false;
  let sittings = 0;
  const snapshot = (): LearnerProfile => {
    const facts = { assisted: fact(assisted), independent: fact(independent), retained: fact(retained), transfer: fact(transfer) };
    const alone = facts.independent.earned;
    const needsCheck = state.masteryEvidence === 'reopened' || forgot || (alone && state.failureStreak >= POLICY.failuresToSplit);
    const stage: CanonicalEvidenceName = facts.retained.earned ? 'retained' : facts.transfer.earned ? 'transfer' : alone ? 'independent'
      : facts.assisted.earned ? 'assisted' : state.lastPracticedAt ? 'introduced' : 'unseen';
    // Each time it stuck, the next check waits longer. A slip starts again at one day.
    const wait = REVIEW_DAYS[Math.min(sittings, REVIEW_DAYS.length - 1)]!;
    const checkAt = alone ? new Date(Date.parse(facts.independent.lastAt!) + daysLater(wait)).toISOString() : null;
    return { stage, ...facts, needsCheck, checkAt, lastPracticedAt: state.lastPracticedAt };
  };
  yield { event: null, alone: false, profile: snapshot() };
  for (const event of orderLearningEvents(events)) {
    const before = state;
    state = reduceLearningEvent(before, event);
    if (state === before || event.evidence !== 'assessed') {
      yield { event, alone: false, profile: snapshot() };
      continue;
    }
    const at = Date.parse(event.createdAt);
    const lastAnswer = before.lastPracticedAt ? Date.parse(before.lastPracticedAt) : -Infinity;
    const lastSeen = Math.max(lastAnswer, ...reminded.filter((time) => time <= at));
    const rested = Number.isFinite(lastSeen) && at - lastSeen >= daysLater(REVIEW_DAYS[0]);
    const had = independent.weight >= 1;
    remembering = rested ? had : remembering && lastSeen === lastAnswer && at - lastAnswer < SITTING_MS;
    if (state.independentSuccessCount > before.independentSuccessCount) {
      independent = add(independent, event, weightOf(event));
      if (remembering) retained = add(retained, event, weightOf(event));
      if (remembering && rested) sittings += 1;
      forgot = false;
    } else {
      remembering = false;
      if (state.hintDependentSuccessCount > before.hintDependentSuccessCount) assisted = add(assisted, event);
      else if (rested && had && (event.result === 'incorrect' || event.result === 'partial')) {
        forgot = true;
        retained = nothing();
        sittings = 0;
      }
    }
    if (state.successfulTransferCount > before.successfulTransferCount) transfer = add(transfer, event);
    yield { event, alone: state.independentSuccessCount > before.independentSuccessCount, profile: snapshot() };
  }
}

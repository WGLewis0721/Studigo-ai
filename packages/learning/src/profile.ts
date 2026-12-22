import { POLICY, initialLearningState, orderLearningEvents, reduceLearningEvent } from './reducer';
import type { CanonicalEvidenceName } from './semantics';
import type { ReviewState } from './session';
import { projectConcept } from './session';
import type { ConceptKey, LearningEvent } from './types';

/** A student who studies at four today and at half past eight tomorrow morning is back the next day. */
const NEXT_DAY_MS = 16 * 3_600_000;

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
  /** Right on the first try after a night away. A miss after a night away takes it back. */
  retained: EvidenceFact;
  transfer: EvidenceFact;
  /** The student had this, and recent answers say it slipped. */
  needsCheck: boolean;
  /** When a memory check is worth doing. Null until there is something to remember. */
  checkAt: string | null;
};

/** Picking the right option can be luck, so it takes two. Producing an answer takes one. */
const weightOf = (event: LearningEvent): number => (event.challengeKind === 'recognize' ? 0.5 : 1);

const nothing = () => ({ times: 0, weight: 0, lastAt: null as string | null });
type Tally = ReturnType<typeof nothing>;
const add = (tally: Tally, event: LearningEvent, weight = 1): Tally =>
  ({ times: tally.times + 1, weight: tally.weight + weight, lastAt: new Date(event.createdAt).toISOString() });
const fact = ({ times, weight, lastAt }: Tally): EvidenceFact => ({ times, earned: weight >= 1, lastAt });

/** The reducer decides what each answer proves. This only counts its decisions. */
export function learnerProfile(key: ConceptKey, events: readonly LearningEvent[]): LearnerProfile {
  let state = initialLearningState(key);
  let assisted = nothing(), independent = nothing(), retained = nothing(), transfer = nothing();
  let forgot = false;
  for (const event of orderLearningEvents(events)) {
    const before = state;
    state = reduceLearningEvent(before, event);
    if (state === before || event.evidence !== 'assessed') continue;
    const rested = before.lastPracticedAt !== null && Date.parse(event.createdAt) - Date.parse(before.lastPracticedAt) >= NEXT_DAY_MS;
    if (state.independentSuccessCount > before.independentSuccessCount) {
      independent = add(independent, event, weightOf(event));
      if (rested) retained = add(retained, event, weightOf(event));
      forgot = false;
    } else if (state.hintDependentSuccessCount > before.hintDependentSuccessCount) {
      assisted = add(assisted, event);
    } else if (rested && (event.result === 'incorrect' || event.result === 'partial')) {
      forgot = independent.weight >= 1;
      retained = nothing();
    }
    if (state.successfulTransferCount > before.successfulTransferCount) transfer = add(transfer, event);
  }
  const review: ReviewState = projectConcept(key, events).review;
  const alone = fact(independent);
  const profile = { assisted: fact(assisted), independent: alone, retained: fact(retained), transfer: fact(transfer) };
  const needsCheck = state.masteryEvidence === 'reopened' || forgot || (alone.earned && state.failureStreak >= POLICY.failuresToSplit);
  const stage: CanonicalEvidenceName = profile.retained.earned ? 'retained' : profile.transfer.earned ? 'transfer' : alone.earned ? 'independent'
    : profile.assisted.earned ? 'assisted' : state.lastPracticedAt ? 'introduced' : 'unseen';
  const checkAt = !alone.earned ? null : review.dueAt ?? new Date(Date.parse(alone.lastAt!) + NEXT_DAY_MS).toISOString();
  return { stage, ...profile, needsCheck, checkAt };
}

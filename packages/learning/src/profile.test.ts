import { test } from 'node:test';
import assert from 'node:assert/strict';
import { learnerProfile } from './profile';
import type { LearningEvent } from './types';

const key = { userId: 'u', roomId: 'r', topicId: 'a' };
const HOUR = 3_600_000;
const at = (hour: number) => new Date(Date.parse('2026-01-05T16:00:00Z') + hour * HOUR).toISOString();
let made = 0;
const event = (hour: number, overrides: Partial<LearningEvent> = {}): LearningEvent => {
  made += 1;
  return { ...key, id: `e${made}`, encounterId: `q${made}`, activity: 'quiz', challengeKind: 'recall', result: 'correct',
    scaffoldUsed: 0, evidence: 'assessed', contextId: null, newContext: false, misconceptionId: null, createdAt: at(hour), ...overrides };
};
const stage = (...events: LearningEvent[]) => learnerProfile(key, events).stage;

test('Nothing done is unseen, and trying without a right answer is only introduced', () => {
  assert.equal(stage(), 'unseen');
  assert.equal(stage(event(0, { result: 'incorrect' })), 'introduced');
  assert.equal(stage(event(0, { result: 'help' }), event(1, { result: 'revealed' })), 'introduced');
});

test('Right with a hint is help, never "on your own"', () => {
  const profile = learnerProfile(key, [event(0, { scaffoldUsed: 2 })]);
  assert.equal(profile.stage, 'assisted');
  assert.deepEqual([profile.assisted.times, profile.independent.times, profile.checkAt], [1, 0, null]);
});

test('Seeing the answer and then typing it proves nothing alone, that day or the next', () => {
  const shown = [event(0, { encounterId: 'same', result: 'revealed', scaffoldUsed: 5 }), event(1, { encounterId: 'same' }), event(40, { encounterId: 'same' })];
  const profile = learnerProfile(key, shown);
  assert.equal(profile.independent.times, 0);
  assert.equal(profile.retained.earned, false);
  assert.equal(profile.stage, 'assisted');
});

test('A guess and a card the student rated themselves do not count', () => {
  assert.equal(stage(event(0, { scaffoldUsed: null })), 'introduced');
  assert.equal(stage(event(0, { activity: 'flashcard', evidence: 'self_reported', scaffoldUsed: null })), 'introduced');
});

test('One picked option could be luck. Two different ones, or one written answer, count', () => {
  const pick = (hour: number) => event(hour, { challengeKind: 'recognize' });
  assert.equal(stage(pick(0)), 'introduced');
  assert.equal(stage(pick(0), pick(0.1)), 'independent');
  assert.equal(stage(event(0)), 'independent');
  assert.equal(stage(event(0, { activity: 'coach', challengeKind: 'recognize' })), 'independent', 'Coach never offers options to pick from');
});

test('Remembering needs a night away and nothing to jog it first', () => {
  assert.equal(stage(event(0), event(3)), 'independent');
  assert.equal(stage(event(0), event(17)), 'retained');
  const jogged = learnerProfile(key, [event(0), event(17, { result: 'incorrect' }), event(17.1)]);
  assert.equal(jogged.retained.earned, false);
  assert.equal(jogged.needsCheck, false, 'a right answer straight after settles the doubt');
});

test('Right for the first time the day after a miss is "on your own", not yet "remembered"', () => {
  const profile = learnerProfile(key, [event(0, { result: 'incorrect' }), event(20)]);
  assert.equal(profile.stage, 'independent');
  assert.equal(profile.retained.times, 0);
});

test('Going over the lesson just before the quiz is not a night away', () => {
  assert.equal(learnerProfile(key, [event(0), event(20)], [at(19.9)]).stage, 'independent');
  assert.equal(learnerProfile(key, [event(0), event(20)], [at(-3), at(21)]).stage, 'retained', 'a lesson long before or afterwards changes nothing');
});

test('A miss after a night away takes back "remembered" but not "on your own"', () => {
  const profile = learnerProfile(key, [event(0), event(20), event(80, { result: 'incorrect' })]);
  assert.equal(profile.stage, 'independent');
  assert.equal(profile.retained.earned, false);
  assert.equal(profile.needsCheck, true);
  assert.equal(learnerProfile(key, [event(0), event(20), event(80, { result: 'incorrect' }), event(100)]).stage, 'retained');
});

test('A miss on something never done alone is practice, not a slip', () => {
  assert.equal(learnerProfile(key, [event(0, { result: 'incorrect' }), event(20, { result: 'incorrect' })]).needsCheck, false);
});

test('Two misses in a row on the same day also ask for another look', () => {
  assert.equal(learnerProfile(key, [event(0), event(1, { result: 'incorrect' })]).needsCheck, false);
  assert.equal(learnerProfile(key, [event(0), event(1, { result: 'incorrect' }), event(2, { result: 'incorrect' })]).needsCheck, true);
});

test('Only a marked new-situation task shows transfer, and a later new-situation miss reopens it', () => {
  const fresh = { challengeKind: 'transfer' as const, newContext: true };
  assert.equal(learnerProfile(key, [event(0, { challengeKind: 'transfer' })]).transfer.earned, false);
  const profile = learnerProfile(key, [event(0, { ...fresh, contextId: 'c1' })]);
  assert.equal(profile.transfer.earned, true);
  assert.equal(profile.stage, 'transfer');
  assert.equal(learnerProfile(key, [event(0, { ...fresh, contextId: 'c1' }), event(1, { ...fresh, contextId: 'c2', result: 'incorrect' })]).needsCheck, true);
});

test('A memory check is offered the next day, and not before there is something to remember', () => {
  assert.equal(learnerProfile(key, [event(0, { result: 'incorrect' })]).checkAt, null);
  const picks = [event(0, { challengeKind: 'recognize' }), event(0.1, { challengeKind: 'recognize' })];
  assert.equal(learnerProfile(key, picks).checkAt, at(16.1));
  assert.equal(learnerProfile(key, [event(0)]).checkAt, at(16));
});

test('Every time it sticks the next check waits longer, and a slip starts over', () => {
  const stuck = [event(0), event(20), event(100)];
  assert.equal(learnerProfile(key, stuck.slice(0, 2)).checkAt, at(20 + 64));
  assert.equal(learnerProfile(key, stuck).checkAt, at(100 + 160));
  const slipped = learnerProfile(key, [...stuck, event(300, { result: 'incorrect' }), event(301)]);
  assert.equal(slipped.checkAt, at(301 + 16));
});

test('A repeated delivery of the same answer changes nothing, in any order', () => {
  const events = [event(0), event(20), event(80, { result: 'incorrect' })];
  assert.deepEqual(learnerProfile(key, [events[2]!, events[0]!, events[1]!, events[0]!]), learnerProfile(key, events));
});

const picked = (hour: number, overrides: Partial<LearningEvent> = {}) => event(hour, { challengeKind: 'recognize', ...overrides });
const kept = (...events: LearningEvent[]) => { const { retained, needsCheck } = learnerProfile(key, events); return [retained.earned, needsCheck]; };

test('A whole sitting after a night away counts, not just its first question', () => {
  assert.deepEqual(kept(event(0), picked(24)), [false, false], 'One pick can be luck.');
  assert.deepEqual(kept(event(0), picked(24), picked(24.02)), [true, false]);
  assert.deepEqual(kept(event(0), picked(24), picked(24.02), event(24.04, { result: 'incorrect' })), [true, false], 'A later miss does not undo it.');
  assert.deepEqual(kept(event(0), picked(24), event(24.02, { result: 'incorrect' }), picked(24.04)), [false, false], 'After a miss they have been shown the answer.');
  assert.deepEqual(kept(event(0), event(24, { result: 'incorrect' }), event(24.02), event(24.04)), [false, false]);
  assert.deepEqual(kept(event(0), picked(24), picked(27)), [false, false], 'Hours later is a new sitting, and this one had no night before it.');
  assert.deepEqual(learnerProfile(key, [event(0), picked(24), picked(24.05)], [at(24.02)]).retained.earned, false, 'So is one with the lesson in between.');
});

test('One good sitting moves the next check on by one step, however many questions it had', () => {
  const daysToCheck = (...events: LearningEvent[]) => { const profile = learnerProfile(key, events); return Math.round((Date.parse(profile.checkAt!) - Date.parse(profile.independent.lastAt!)) / (24 * HOUR)); };
  assert.equal(daysToCheck(event(0)), 1);
  assert.equal(daysToCheck(event(0), event(24), event(24.01), event(24.02), event(24.03)), 3);
  assert.equal(daysToCheck(event(0), event(24), event(24.01), event(96), event(96.01)), 7);
});

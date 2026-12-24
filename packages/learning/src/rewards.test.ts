import { test } from 'node:test';
import assert from 'node:assert/strict';
import { learnerProfile } from './profile';
import { REWARD_ITEMS, achievementKey, achievementsFor, countStamps, itemsFor } from './rewards';
import type { LearningEvent } from './types';

const HOUR = 3_600_000;
const topic = (n: number) => `10000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
let made = 0;
const profile = (topicId: string, ...answers: [hour: number, overrides?: Partial<LearningEvent>][]) => learnerProfile({ userId: 'u', roomId: 'r', topicId }, answers.map(([hour, overrides]) => {
  made += 1;
  return { userId: 'u', roomId: 'r', topicId, id: `e${made}`, encounterId: `q${made}`, activity: 'quiz', challengeKind: 'recall', result: 'correct', scaffoldUsed: 0,
    evidence: 'assessed', contextId: null, newContext: false, misconceptionId: null, createdAt: new Date(Date.parse('2026-01-05T16:00:00Z') + hour * HOUR).toISOString(), ...overrides } as LearningEvent;
}));
const keys = (...profiles: ReturnType<typeof profile>[]) => achievementsFor(profiles.map((one, at) => [topic(at), one])).map((one) => one.key);

test('Only proof earns: a wrong answer, a hint, a shown answer and time spent earn nothing', () => {
  assert.deepEqual(keys(
    profile(topic(0), [0, { result: 'incorrect' }]), profile(topic(1), [0, { scaffoldUsed: 2 }]),
    profile(topic(2), [0, { result: 'revealed', scaffoldUsed: 5 }]), profile(topic(3), [0, { evidence: 'self_reported', activity: 'flashcard' }]), profile(topic(4))
  ), []);
});

test('Each stamp counts once for a topic, however many right answers it had', () => {
  const [first, ...rest] = achievementsFor([[topic(1), profile(topic(1), [0], [0.1], [0.2], [0.3])]]);
  assert.deepEqual([first?.key, rest.length], [achievementKey('own', topic(1)), 0]);
  assert.deepEqual(keys(profile(topic(0), [0], [24], [24.1], [96])), [achievementKey('own', topic(0)), achievementKey('still', topic(0))]);
});

test('Counting ignores repeats and anything that is not a lesson stamp', () => {
  assert.deepEqual(countStamps([achievementKey('own', topic(1)), achievementKey('own', topic(1)), achievementKey('still', topic(1)), 'play:moon-keep:first-win', 'learn:own:everything']), { own: 1, still: 1, somewhere: 0 });
});

test('Items follow from distinct topics, and nothing is out of reach or given away', () => {
  const own = (count: number) => Array.from({ length: count }, (_, at) => achievementKey('own', topic(at)));
  assert.deepEqual(itemsFor([]), []);
  assert.deepEqual(itemsFor(own(1)).map((item) => item.id), ['goggles']);
  assert.deepEqual(itemsFor(own(3)).map((item) => item.id), ['goggles', 'explorer']);
  const everything = [...own(8), ...own(8).map((key) => key.replace(':own:', ':still:')), achievementKey('somewhere', topic(1))];
  assert.deepEqual(itemsFor(everything), [...REWARD_ITEMS]);
  assert.equal(new Set(REWARD_ITEMS.map((item) => item.id)).size, REWARD_ITEMS.length);
  assert.ok(REWARD_ITEMS.every((item) => item.needs.topics >= 1));
});

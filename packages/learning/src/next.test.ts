import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { TopicGraph } from './graph';
import { nextMove, orderMoves, type NextInput, type NextTopic } from './next';
import type { LearnerProfile } from './profile';

const DAY = 86_400_000;
const NOW = '2026-06-10T09:00:00.000Z';
const LATER = new Date(Date.parse(NOW) + 20 * DAY).toISOString();
const SOON = new Date(Date.parse(NOW) + 24 * 3_600_000).toISOString();
const SEVEN_DAYS = new Date(Date.parse(NOW) + 7 * DAY).toISOString();
const YESTERDAY = new Date(Date.parse(NOW) - DAY).toISOString();

const fact = (earned: boolean) => ({ times: earned ? 1 : 0, earned, lastAt: earned ? YESTERDAY : null });
const profile = (over: Partial<LearnerProfile> = {}): LearnerProfile => ({
  stage: 'unseen', assisted: fact(false), independent: fact(false), retained: fact(false), transfer: fact(false),
  needsCheck: false, checkAt: null, lastPracticedAt: null, ...over,
});
const alone = (over: Partial<LearnerProfile> = {}): LearnerProfile => profile({
  stage: 'independent', independent: fact(true), lastPracticedAt: YESTERDAY, ...over,
});
const seen = (over: Partial<LearnerProfile> = {}): LearnerProfile => profile({
  stage: 'assisted', assisted: fact(true), lastPracticedAt: YESTERDAY, ...over,
});

const topic = (id: string, order: number, over: Partial<NextTopic> = {}): NextTopic => ({
  id, order, profile: profile(), openBlindSpots: 0, failureStreak: 0, chance: null, ...over,
});
const graph = (parents: Record<string, string[]> = {}): TopicGraph => ({ parents, children: {}, depth: {} });
const input = (topics: NextTopic[], extra: Partial<NextInput> = {}): NextInput => ({
  topics, graph: graph(), now: NOW, testAt: null, ...extra,
});

test('Mend: a sure-and-wrong topic is learned first, before anything else', () => {
  const move = nextMove(input([topic('new', 1), topic('wrong', 2, { openBlindSpots: 1, profile: seen() })]));
  assert.deepEqual(move, { topicId: 'wrong', activity: 'learn', level: 'steady', why: 'mend' });
});

test('Build first: two misses send the student to the weak parent, not the stuck topic', () => {
  const parent = topic('parent', 1);
  const stuck = topic('stuck', 2, { failureStreak: 2, profile: seen(), chance: 0.3 });
  const move = nextMove(input([parent, stuck], { graph: graph({ stuck: ['parent'] }) }));
  assert.deepEqual(move, { topicId: 'parent', activity: 'learn', level: 'steady', why: 'build_first' });
});

test('Build first: a parent done alone with a secure chance does not trigger it', () => {
  const parent = topic('parent', 1, { profile: alone(), chance: 0.8 });
  const stuck = topic('stuck', 2, { failureStreak: 2, profile: seen(), chance: 0.3 });
  const moves = orderMoves(input([parent, stuck], { graph: graph({ stuck: ['parent'] }) }));
  assert.ok(!moves.some((m) => m.why === 'build_first'));
});

test('Build first: a parent done alone but under 0.6 does trigger it', () => {
  const parent = topic('parent', 1, { profile: alone(), chance: 0.5 });
  const stuck = topic('stuck', 2, { failureStreak: 2, profile: seen(), chance: 0.3 });
  assert.equal(nextMove(input([parent, stuck], { graph: graph({ stuck: ['parent'] }) }))?.why, 'build_first');
});

test('Remember: done alone and the check is due, lowest chance first', () => {
  const due = profile({ stage: 'independent', independent: fact(true), checkAt: YESTERDAY, lastPracticedAt: YESTERDAY });
  const move = nextMove(input([topic('a', 1, { profile: due, chance: 0.7 })]));
  assert.deepEqual(move, { topicId: 'a', activity: 'quiz', level: 'steady', why: 'remember' });
});

test('Remember waits while the check is in the future', () => {
  const later = profile({ stage: 'independent', independent: fact(true), checkAt: LATER, lastPracticedAt: YESTERDAY });
  assert.equal(nextMove(input([topic('a', 1, { profile: later, chance: 0.7 })])), null);
});

test('On your own: seen or helped, not yet alone', () => {
  const move = nextMove(input([topic('a', 1, { profile: seen(), chance: 0.7 })]));
  assert.deepEqual(move, { topicId: 'a', activity: 'quiz', level: 'steady', why: 'on_your_own' });
});

test('New: an unseen topic, learned in guide order', () => {
  const move = nextMove(input([topic('b', 2), topic('a', 1)]));
  assert.deepEqual(move, { topicId: 'a', activity: 'learn', level: 'steady', why: 'new' });
});

test('New: a topic whose parents are all done alone comes before one whose parents are not', () => {
  const topics = [
    topic('p', 0, { profile: alone(), chance: 0.9 }),
    topic('q', 3),
    topic('n1', 1),
    topic('n2', 2),
  ];
  const moves = orderMoves(input(topics, { graph: graph({ n1: ['q'], n2: ['p'] }) }));
  assert.deepEqual(moves.map((m) => m.topicId), ['n2', 'q', 'n1'],
    'n2 and q have every parent done (q has none), in guide order; n1 waits on the unseen q');
});

test('Stretch: done alone, still known, nothing else left, and a test within 14 days, at harder level', () => {
  const move = nextMove(input([topic('s', 1, { profile: alone(), chance: 0.8 })], { testAt: SEVEN_DAYS }));
  assert.deepEqual(move, { topicId: 's', activity: 'quiz', level: 'harder', why: 'stretch' });
});

test('Stretch needs a test within 14 days and a chance of 0.6 or better', () => {
  const secure = topic('s', 1, { profile: alone(), chance: 0.8 });
  assert.equal(nextMove(input([secure], { testAt: LATER })), null);
  assert.equal(nextMove(input([topic('s', 1, { profile: alone(), chance: 0.5 })], { testAt: SEVEN_DAYS })), null);
});

test('Stretch is last: a new topic still comes first', () => {
  const move = nextMove(input([topic('s', 1, { profile: alone(), chance: 0.8 }), topic('n', 2)], { testAt: SEVEN_DAYS }));
  assert.equal(move?.why, 'new');
});

test('Levels follow the chance: above 0.8 harder, under 0.35 easier, otherwise steady, null steady', () => {
  const due = profile({ stage: 'independent', independent: fact(true), checkAt: YESTERDAY, lastPracticedAt: YESTERDAY });
  const levelAt = (chance: number | null) => nextMove(input([topic('a', 1, { profile: due, chance })]))?.level;
  assert.equal(levelAt(0.95), 'harder');
  assert.equal(levelAt(0.3), 'easier');
  assert.equal(levelAt(0.4), 'steady');
  assert.equal(levelAt(0.7), 'steady');
  assert.equal(levelAt(null), 'steady');
  assert.equal(levelAt(0.8), 'steady', 'exactly 0.8 is not above it');
});

test('A test under 48 hours puts new topics before remember', () => {
  const due = profile({ stage: 'independent', independent: fact(true), checkAt: YESTERDAY, lastPracticedAt: YESTERDAY });
  const topics = [topic('r', 1, { profile: due, chance: 0.7 }), topic('n', 2)];
  assert.equal(nextMove(input(topics))?.why, 'remember');
  assert.equal(nextMove(input(topics, { testAt: SOON }))?.why, 'new');
});

test('Ties in one rule go to the earlier guide order, then to the lower id', () => {
  const due = profile({ stage: 'independent', independent: fact(true), checkAt: YESTERDAY, lastPracticedAt: YESTERDAY });
  const byOrder = nextMove(input([topic('late', 2, { profile: due, chance: 0.5 }), topic('early', 1, { profile: due, chance: 0.5 })]));
  assert.equal(byOrder?.topicId, 'early');
  const byId = nextMove(input([topic('b', 1, { profile: due, chance: 0.5 }), topic('a', 1, { profile: due, chance: 0.5 })]));
  assert.equal(byId?.topicId, 'a');
});

test('Mend beats build first, even when both are open', () => {
  const parent = topic('parent', 1);
  const stuck = topic('stuck', 2, { failureStreak: 2, profile: seen(), chance: 0.3 });
  const wrong = topic('wrong', 3, { openBlindSpots: 1, profile: seen(), chance: 0.5 });
  assert.equal(nextMove(input([parent, stuck, wrong], { graph: graph({ stuck: ['parent'] }) }))?.why, 'mend');
});

const minutesAgo = (minutes: number) => new Date(Date.parse(NOW) - minutes * 60_000).toISOString();

test('A topic answered in this sitting rests while another is ready', () => {
  const justNow = topic('a', 1, { profile: seen({ lastPracticedAt: minutesAgo(5) }) });
  const moves = orderMoves(input([justNow, topic('b', 2)]));
  assert.deepEqual(moves.map((m) => m.topicId), ['b', 'a']);
  assert.equal(nextMove(input([justNow]))?.topicId, 'a', 'with nothing else to do, it is still offered');
});

test('A sure-and-wrong topic is never made to rest', () => {
  const wrong = topic('a', 2, { openBlindSpots: 1, profile: seen({ lastPracticedAt: minutesAgo(1) }) });
  assert.equal(nextMove(input([topic('b', 1), wrong]))?.why, 'mend');
});

test('Practice goes to whatever was left longest', () => {
  const topics = [topic('recent', 1, { profile: seen({ lastPracticedAt: minutesAgo(180) }) }), topic('old', 2, { profile: seen({ lastPracticedAt: minutesAgo(5000) }) })];
  assert.equal(nextMove(input(topics))?.topicId, 'old');
});

test('Everything resting gives null', () => {
  const later = profile({ stage: 'independent', independent: fact(true), checkAt: LATER, lastPracticedAt: YESTERDAY });
  assert.equal(nextMove(input([topic('a', 1, { profile: later, chance: 0.5 })])), null);
  assert.deepEqual(orderMoves(input([])), []);
});

test('orderMoves lists one move per topic and starts with nextMove', () => {
  const parent = topic('parent', 1);
  const stuck = topic('stuck', 2, { failureStreak: 2, profile: seen(), chance: 0.3 });
  const extra = topic('new', 3);
  const topics = [parent, stuck, extra];
  const moves = orderMoves(input(topics, { graph: graph({ stuck: ['parent'] }) }));
  assert.equal(new Set(moves.map((m) => m.topicId)).size, moves.length);
  assert.deepEqual(moves[0], nextMove(input(topics, { graph: graph({ stuck: ['parent'] }) })));
  assert.equal(moves.find((m) => m.topicId === 'parent')?.why, 'build_first', 'the parent is listed once, under its highest rule');
});

test('An invalid clock is refused', () => {
  assert.throws(() => nextMove({ ...input([topic('a', 1)]), now: 'not a time' }), /Invalid clock/);
});

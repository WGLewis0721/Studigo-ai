import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { LearnerProfile } from '@studigo/learning';
import type { CanonicalTopicEvidence } from './canonical-topic-view';
import { grownUpsReport, HOW_KNOWN, type ReportRoom } from './grown-ups-report';
import type { Topic } from './rooms';

const NOW = Date.parse('2027-01-04T09:00:00Z');
const PAST = '2027-01-03T10:00:00.000Z';
const FUTURE = '2027-01-09T10:00:00.000Z';
const room = (id: string, title = `Class ${id}`): ReportRoom => ({ id, title });

type Level = 'unseen' | 'introduced' | 'assisted' | 'alone' | 'kept';
type Options = { checkAt?: string | null; needsCheck?: boolean; supported?: boolean; priority?: number; order?: number; room?: string };

function topic(id: string, level: Level, options: Options = {}): Topic {
  const own = level === 'alone' || level === 'kept';
  const fact = (earned: boolean) => ({ times: earned ? 1 : 0, earned, lastAt: earned ? PAST : null });
  const profile: LearnerProfile = {
    stage: level === 'unseen' ? 'unseen' : level === 'introduced' ? 'introduced' : level === 'assisted' ? 'assisted' : level === 'alone' ? 'independent' : 'retained',
    assisted: fact(level === 'assisted'),
    independent: fact(own),
    retained: fact(level === 'kept'),
    transfer: fact(false),
    needsCheck: options.needsCheck ?? false,
    checkAt: own ? (options.checkAt === undefined ? FUTURE : options.checkAt) : null,
    lastPracticedAt: level === 'unseen' ? null : PAST
  };
  const canonical: CanonicalTopicEvidence = {
    schemaVersion: 1, revision: 1, stage: own ? 'independent' : 'not_checked', reviewDue: false, needsCheck: profile.needsCheck,
    dueAt: null, reasoningLevel: 0, scaffoldLevel: 0, rematchAt: null, supported: options.supported ?? true, profile
  };
  return {
    id, room_id: options.room ?? 'a', title: `Topic ${id}`, objective: null, key_terms: [], priority: options.priority ?? 50,
    order_index: options.order ?? 0, origin: 'study_guide', mastery_score: 0, status: 'not_started',
    last_practiced_at: level === 'unseen' ? null : PAST, learner_edited: false, canonical
  };
}

const one = (topics: Topic[] | null) => grownUpsReport([room('a')], new Map([['a', topics]]), NOW).classes[0];

test('a class with no topics says so and lists nothing', () => {
  const klass = one([]);
  assert.equal(klass.state, 'empty');
  assert.match(klass.message!, /No topics yet/);
  assert.deepEqual([klass.alone, klass.kept, klass.slipped, klass.withHelp, klass.tried, klass.notStarted], [[], [], [], [], [], []]);
});

test('a class whose history could not be read is an error, never nothing done yet', () => {
  const unread = one(null);
  assert.equal(unread.state, 'failed');
  assert.match(unread.message!, /Could not read/);
  assert.doesNotMatch(unread.message!, /nothing done yet|nothing practiced/i);
  const missing = grownUpsReport([room('a')], new Map(), NOW).classes[0];
  assert.equal(missing.state, 'failed');
});

test('a topic without saved evidence makes the whole class a failed read', () => {
  const bare = { ...topic('x', 'alone'), canonical: undefined } as Topic;
  assert.equal(one([topic('a', 'kept'), bare]).state, 'failed');
});

test('a class with nothing practiced says so and counts nothing as done', () => {
  const klass = one([topic('a', 'unseen'), topic('b', 'unseen', { order: 1 })]);
  assert.equal(klass.state, 'nothing_practiced');
  assert.match(klass.message!, /Nothing practiced yet/);
  assert.deepEqual(klass.notStarted.map((item) => item.topicId), ['a', 'b']);
  assert.deepEqual(klass.alone, []);
});

test('each supported topic lands in exactly one list, with its title', () => {
  const klass = one([
    topic('new', 'unseen', { order: 0 }), topic('started', 'introduced', { order: 1 }), topic('helped', 'assisted', { order: 2 }),
    topic('own', 'alone', { order: 3 }), topic('kept', 'kept', { order: 4 }), topic('slip', 'alone', { order: 5, needsCheck: true }),
    topic('gone', 'unseen', { order: 6, supported: false })
  ]);
  assert.equal(klass.state, 'read');
  assert.deepEqual(klass.notStarted, [{ topicId: 'new', title: 'Topic new' }]);
  assert.deepEqual(klass.tried, [{ topicId: 'started', title: 'Topic started' }]);
  assert.deepEqual(klass.withHelp, [{ topicId: 'helped', title: 'Topic helped' }]);
  assert.deepEqual(klass.alone, [{ topicId: 'own', title: 'Topic own' }]);
  assert.deepEqual(klass.kept, [{ topicId: 'kept', title: 'Topic kept' }]);
  assert.deepEqual(klass.slipped, [{ topicId: 'slip', title: 'Topic slip' }]);
  assert.deepEqual(klass.pagesMissing, [{ topicId: 'gone', title: 'Topic gone' }]);
});

test('lists follow the teacher priority, then the order in the class', () => {
  const klass = one([topic('low', 'unseen', { priority: 10, order: 0 }), topic('high', 'unseen', { priority: 90, order: 5 }), topic('mid', 'unseen', { priority: 90, order: 2 })]);
  assert.deepEqual(klass.notStarted.map((item) => item.topicId), ['mid', 'high', 'low']);
});

test('tonight is one suggestion built from a topic title, with a reason', () => {
  const result = grownUpsReport([room('a')], new Map([['a', [topic('new', 'unseen'), topic('slip', 'alone', { needsCheck: true, order: 1 })]]]), NOW);
  assert.ok(result.tonight);
  assert.equal(result.tonight.topicId, 'slip');
  assert.equal(result.tonight.kind, 'slipped');
  assert.match(result.tonight.suggestion, /Topic slip/);
  assert.match(result.tonight.reason, /slipped/);
});

test('tonight prefers a slipped topic over one only done with help, and one done with help over one not started', () => {
  const result = grownUpsReport([room('a')], new Map([['a', [topic('new', 'unseen'), topic('helped', 'assisted', { order: 1 })]]]), NOW);
  assert.equal(result.tonight?.kind, 'withHelp');
  assert.equal(result.tonight?.topicId, 'helped');
  const started = grownUpsReport([room('a')], new Map([['a', [topic('new', 'unseen')]]]), NOW);
  assert.equal(started.tonight?.kind, 'notStarted');
  assert.match(started.tonight!.suggestion, /Topic new/);
  const tried = grownUpsReport([room('a')], new Map([['a', [topic('new', 'unseen'), topic('missed', 'introduced', { order: 1 })]]]), NOW);
  assert.deepEqual([tried.tonight?.kind, tried.tonight?.topicId], ['tried', 'missed']);
});

test('tonight takes a memory check that is due over one that is still ahead', () => {
  const result = grownUpsReport([room('a')], new Map([['a', [topic('later', 'kept'), topic('due', 'alone', { checkAt: PAST, order: 1 })]]]), NOW);
  assert.equal(result.tonight?.kind, 'due');
  assert.equal(result.tonight?.topicId, 'due');
});

test('tonight takes the first class that has the strongest reason', () => {
  const rooms = [room('a'), room('b')];
  const result = grownUpsReport(rooms, new Map([['a', [topic('calm', 'unseen', { room: 'a' })]], ['b', [topic('slip', 'alone', { needsCheck: true, room: 'b' })]]]), NOW);
  assert.equal(result.tonight?.roomId, 'b');
  assert.equal(result.tonight?.topicId, 'slip');
});

test('nothing is due and nothing is slipping, so there is no suggestion for tonight', () => {
  const result = grownUpsReport([room('a')], new Map([['a', [topic('kept', 'kept', { checkAt: FUTURE })]]]), NOW);
  assert.equal(result.tonight, null);
  assert.equal(result.classes[0].kept.length, 1);
});

test('the report carries no percentages, grades or scores, and says how it is known', () => {
  const result = grownUpsReport([room('a'), room('b')], new Map([['a', [topic('x', 'kept'), topic('y', 'unseen', { order: 1 })]], ['b', null]]), NOW);
  assert.equal(result.howKnown, HOW_KNOWN);
  assert.doesNotMatch(JSON.stringify(result), /%|grade|score/i);
});

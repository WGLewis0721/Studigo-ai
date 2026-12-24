import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { LearnerProfile } from '@studigo/learning';
import type { CanonicalTopicEvidence } from './canonical-topic-view';
import { familyPlan, type FamilyPlan } from './family-plan';
import type { Topic } from './rooms';

const NOW = Date.parse('2027-01-04T09:00:00Z');
const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6];
const LAST_LEVEL_DAY = '2027-01-17';

type Level = 'unseen' | 'assisted' | 'own' | 'kept';
type Options = { checkAt?: string | null; needsCheck?: boolean; supported?: boolean; priority?: number; order?: number };

function topic(id: string, level: Level, options: Options = {}): Topic {
  const own = level === 'own' || level === 'kept';
  const fact = (earned: boolean) => ({ times: earned ? 1 : 0, earned, lastAt: earned ? '2027-01-01T10:00:00.000Z' : null });
  const profile: LearnerProfile = {
    stage: level === 'unseen' ? 'unseen' : level === 'assisted' ? 'assisted' : level === 'own' ? 'independent' : 'retained',
    assisted: fact(level === 'assisted'),
    independent: fact(own),
    retained: fact(level === 'kept'),
    transfer: fact(false),
    needsCheck: options.needsCheck ?? false,
    checkAt: own ? (options.checkAt === undefined ? '2027-01-05T10:00:00.000Z' : options.checkAt) : null,
    lastPracticedAt: level === 'unseen' ? null : '2027-01-01T10:00:00.000Z'
  };
  const canonical: CanonicalTopicEvidence = {
    schemaVersion: 1, revision: 1, stage: own ? 'independent' : 'not_checked', reviewDue: false, needsCheck: profile.needsCheck,
    dueAt: null, reasoningLevel: 0, scaffoldLevel: 0, rematchAt: null, supported: options.supported ?? true, profile
  };
  return {
    id, room_id: 'room', title: `Topic ${id}`, objective: null, key_terms: [], priority: options.priority ?? 50,
    order_index: options.order ?? 0, origin: 'study_guide', mastery_score: 0, status: 'not_started',
    last_practiced_at: level === 'unseen' ? null : '2027-01-01T10:00:00.000Z', learner_edited: false, canonical
  };
}

const plan = (args: Partial<Parameters<typeof familyPlan>[0]> & Pick<Parameters<typeof familyPlan>[0], 'topics'>): FamilyPlan =>
  familyPlan({ testDate: null, days: ALL_DAYS, minutes: 10, now: NOW, ...args });

const stepsOn = (result: FamilyPlan, date: string) => result.sessions.find((session) => session.date === date)?.steps ?? [];
const dates = (result: FamilyPlan) => result.sessions.map((session) => session.date);

test('an empty room plans nothing and misses nothing', () => {
  assert.deepEqual(plan({ topics: [] }), { sessions: [], misses: [] });
});

test('an evening at home is still today, even when it is tomorrow in London', () => {
  const evening = Date.parse('2027-01-05T01:30:00Z');
  const home = plan({ topics: [topic('a', 'unseen')], now: evening, zone: -300 });
  assert.deepEqual([home.sessions[0]!.date, home.sessions[0]!.label], ['2027-01-04', 'Today']);
  assert.equal(plan({ topics: [topic('a', 'unseen')], now: evening }).sessions[0]!.date, '2027-01-05');
  assert.throws(() => plan({ topics: [], zone: 2000 }), /time zone/);
});

test('a new topic is learned and then tried alone on the first day', () => {
  const result = plan({ topics: [topic('a', 'unseen')] });
  assert.deepEqual(result.sessions[0], {
    date: '2027-01-04', label: 'Today', minutes: 10,
    steps: [
      { topicId: 'a', title: 'Topic a', kind: 'learn', minutes: 5 },
      { topicId: 'a', title: 'Topic a', kind: 'alone', minutes: 5 }
    ]
  });
  assert.deepEqual(result.misses, []);
});

test('a session the day after today is labelled tomorrow', () => {
  const result = plan({ topics: [topic('a', 'unseen')], days: [2], minutes: 10 });
  assert.deepEqual(result.sessions.map((session) => [session.date, session.label]), [['2027-01-05', 'Tomorrow']]);
});

test('topics that do not fit on the chosen days are listed as misses', () => {
  const topics = ['a', 'b', 'c', 'd'].map((id, index) => topic(id, 'unseen', { order: index }));
  const result = plan({ topics, days: [1], minutes: 10 });
  assert.deepEqual(dates(result), ['2027-01-04', '2027-01-11']);
  assert.deepEqual(result.misses.map((miss) => miss.topicId), ['c', 'd']);
});

test('a session holds at most two topics and never more minutes than the limit', () => {
  const topics = ['a', 'b', 'c', 'd', 'e'].map((id, index) => topic(id, 'unseen', { order: index }));
  const result = plan({ topics, days: [1, 3, 5], minutes: 30 });
  assert.deepEqual(dates(result), ['2027-01-04', '2027-01-06', '2027-01-08']);
  assert.deepEqual(result.sessions.map((session) => new Set(session.steps.map((step) => step.topicId)).size), [2, 2, 1]);
  for (const session of result.sessions) {
    assert.ok(session.minutes <= 30);
    assert.equal(session.minutes, session.steps.reduce((sum, step) => sum + step.minutes, 0));
  }
  assert.deepEqual(result.misses, []);
});

test('a test date from the database, a timestamp, is read as its calendar day', () => {
  const result = plan({ topics: [topic('a', 'unseen')], testDate: '2027-01-06T00:00:00+00:00' });
  assert.deepEqual(dates(result), ['2027-01-04', '2027-01-05']);
});

test('a test date makes the last session before it a look-back with no new material', () => {
  const result = plan({ topics: [topic('a', 'unseen')], testDate: '2027-01-06' });
  assert.deepEqual(dates(result), ['2027-01-04', '2027-01-05']);
  assert.deepEqual(stepsOn(result, '2027-01-04').map((step) => step.kind), ['learn', 'alone']);
  assert.deepEqual(stepsOn(result, '2027-01-05').map((step) => step.kind), ['remember']);
  assert.deepEqual(result.misses, []);
});

test('no session falls on or after the test date', () => {
  const topics = ['a', 'b', 'c'].map((id, index) => topic(id, 'unseen', { order: index }));
  const result = plan({ topics, testDate: '2027-01-08', days: [0, 2, 4, 6], minutes: 15 });
  assert.ok(result.sessions.length > 0);
  assert.ok(result.sessions.every((session) => session.date < '2027-01-08'));
  assert.ok(result.sessions.at(-1)!.steps.every((step) => step.kind === 'remember'));
});

test('a topic done alone comes back after a night away, then after longer gaps', () => {
  const result = plan({ topics: [topic('own', 'own')] });
  const returns = result.sessions.filter((session) => session.steps.some((step) => step.kind === 'remember')).map((session) => session.date);
  assert.deepEqual(returns, ['2027-01-05', '2027-01-08', '2027-01-15']);
  assert.ok(returns.every((date) => date <= LAST_LEVEL_DAY));
});

test('a memory check that was due before today is done today', () => {
  const result = plan({ topics: [topic('own', 'own', { checkAt: '2026-12-20T10:00:00.000Z' })] });
  assert.equal(result.sessions[0].date, '2027-01-04');
  assert.equal(result.sessions[0].label, 'Today');
  assert.deepEqual(result.sessions[0].steps.map((step) => step.kind), ['remember']);
});

test('a topic that slipped is learned again and tried alone, not only remembered', () => {
  const result = plan({ topics: [topic('s', 'own', { needsCheck: true })] });
  assert.deepEqual(stepsOn(result, '2027-01-04').map((step) => step.kind), ['learn', 'alone']);
  assert.ok(result.sessions.every((session) => session.steps.every((step) => step.kind !== 'remember')));
});

test('a topic learned with help gets one try on its own and no lesson', () => {
  const result = plan({ topics: [topic('h', 'assisted')] });
  assert.deepEqual(stepsOn(result, '2027-01-04'), [{ topicId: 'h', title: 'Topic h', kind: 'alone', minutes: 5 }]);
});

test('topics whose pages are missing are left out, not listed as misses', () => {
  const result = plan({ topics: [topic('a', 'unseen'), topic('b', 'unseen', { supported: false, order: 1 })], days: [1], minutes: 10 });
  assert.deepEqual(result.sessions.flatMap((session) => session.steps.map((step) => step.topicId)), ['a', 'a']);
  assert.deepEqual(result.misses, []);
});

test('a test date that is today or past plans no sessions and misses what is new', () => {
  const result = plan({ topics: [topic('a', 'unseen')], testDate: '2027-01-04' });
  assert.deepEqual(result, { sessions: [], misses: [{ topicId: 'a', title: 'Topic a' }] });
});

test('without a test date the plan covers two weeks and stops there', () => {
  const topics = ['a', 'b', 'c'].map((id, index) => topic(id, 'unseen', { order: index }));
  const result = plan({ topics, days: [0, 1, 2, 3, 4, 5, 6], minutes: 15 });
  assert.ok(result.sessions.every((session) => session.date <= LAST_LEVEL_DAY));
  assert.deepEqual(result.misses, []);
});

test('the same input makes the same plan', () => {
  const topics = [topic('a', 'unseen'), topic('own', 'own'), topic('h', 'assisted', { order: 2 })];
  const args = { topics, testDate: '2027-01-20', days: [1, 3, 6], minutes: 20, now: NOW };
  assert.deepEqual(familyPlan(args), familyPlan(args));
});

test('the planner refuses inputs it cannot plan', () => {
  const topics = [topic('a', 'unseen')];
  assert.throws(() => familyPlan({ topics, testDate: null, days: [7], minutes: 10, now: NOW }));
  assert.throws(() => familyPlan({ topics, testDate: null, days: [1], minutes: 12, now: NOW }));
  assert.throws(() => familyPlan({ topics, testDate: '2027-02-30', days: [1], minutes: 10, now: NOW }));
  assert.throws(() => familyPlan({ topics, testDate: 'soon', days: [1], minutes: 10, now: NOW }));
  assert.throws(() => familyPlan({ topics, testDate: null, days: [1], minutes: 10, now: Number.NaN }));
});

test('a mixed room keeps every session within its limit, topic count and window', () => {
  const topics = [
    topic('a', 'unseen', { order: 0 }), topic('b', 'assisted', { order: 1 }), topic('c', 'unseen', { order: 2 }),
    topic('d', 'own', { order: 3, checkAt: '2027-01-06T10:00:00.000Z' }), topic('e', 'kept', { order: 4, checkAt: '2027-01-07T10:00:00.000Z' }),
    topic('f', 'unseen', { order: 5, needsCheck: true }), topic('g', 'unseen', { order: 6 }), topic('h', 'own', { order: 7 })
  ];
  const result = plan({ topics, testDate: '2027-01-14', days: [0, 2, 4, 6], minutes: 15 });
  for (const session of result.sessions) {
    assert.ok(session.minutes <= 15);
    assert.equal(session.minutes, session.steps.reduce((sum, step) => sum + step.minutes, 0));
    const count = new Set(session.steps.map((step) => step.topicId)).size;
    assert.ok(count >= 1 && count <= 2);
    assert.ok(session.date < '2027-01-14');
  }
  assert.deepEqual(dates(result), [...dates(result)].sort());
  assert.ok(result.sessions.at(-1)!.steps.every((step) => step.kind === 'remember'));
});

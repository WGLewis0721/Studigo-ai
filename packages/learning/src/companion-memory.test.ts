import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LIKES, NOTHING_YET, asksWhatHeRemembers, changeAboutMe, cleanName, readAboutMe, recallFrom, recallLines, whatHeRemembers, whenItWas, type RecallTopic } from './companion-memory';
import { learnerProfile } from './profile';
import type { LearningEvent } from './types';

const HOUR = 3_600_000, DAY = 24 * HOUR;
const monday = Date.parse('2026-01-05T16:00:00Z');
let made = 0;
const event = (topicId: string, time: number, overrides: Partial<LearningEvent> = {}): LearningEvent => {
  made += 1;
  return { userId: 'u', roomId: 'r', topicId, id: `e${made}`, encounterId: `q${made}`, activity: 'quiz', challengeKind: 'recall', result: 'correct',
    scaffoldUsed: 0, evidence: 'assessed', contextId: null, newContext: false, misconceptionId: null, createdAt: new Date(time).toISOString(), ...overrides };
};
const topic = (id: string, title: string, events: LearningEvent[], extra: Partial<RecallTopic> = {}): RecallTopic =>
  ({ id, title, supported: true, reviewDue: false, profile: learnerProfile({ userId: 'u', roomId: 'r', topicId: id }, events), ...extra });

test('A name is letters, so contact details do not fit', () => {
  for (const [typed, kept] of [['  Maya ', 'Maya'], ['José', 'José'], ['Anna  Lee', 'Anna Lee'], ['D’Angelo', 'D’Angelo'], ['Zoë-Mae', 'Zoë-Mae']]) assert.equal(cleanName(typed), kept);
  for (const typed of ['', '555 0100', 'maya@example.com', 'www.example.com', '12 Oak Street', '<b>', 'a'.repeat(21), '-', 7, null]) assert.equal(cleanName(typed), null, String(typed));
});

test('Whatever was saved, only things he may remember come back', () => {
  assert.deepEqual(readAboutMe(undefined), NOTHING_YET);
  assert.deepEqual(readAboutMe('Maya'), NOTHING_YET);
  assert.deepEqual(readAboutMe({ name: 'call 555 0100', likes: ['space', 'space', 'my school', 4], talk: 'yes', address: '12 Oak Street' }), { name: null, likes: ['space'], talk: false });
  assert.deepEqual(readAboutMe({ likes: LIKES.map((like) => like.id) }).likes.length, 3);
});

test('A change is taken whole or not at all', () => {
  const about = { name: 'Maya', likes: ['space' as const], talk: false };
  assert.deepEqual(changeAboutMe(about, { talk: true }), { ...about, talk: true });
  assert.deepEqual(changeAboutMe(about, { name: '' }), { ...about, name: null });
  assert.deepEqual(changeAboutMe(about, { likes: [] }), { ...about, likes: [] });
  for (const bad of [{ name: '555 0100' }, { likes: ['space', 'art', 'cars', 'music'] }, { likes: ['my school'] }, { talk: 1 }, { school: 'Oak' }, [], null, 'x']) assert.equal(changeAboutMe(about, bad), null, JSON.stringify(bad));
  assert.deepEqual(about, { name: 'Maya', likes: ['space'], talk: false });
});

test('He remembers the last thing, and says how it really went', () => {
  const fractions = (events: LearningEvent[], extra?: Partial<RecallTopic>) => recallFrom([topic('old', 'Adding decimals', [event('old', monday - DAY)]), topic('a', 'Adding fractions', events, extra)]);
  assert.equal(recallFrom([]), null);
  assert.equal(recallFrom([topic('a', 'Adding fractions', [])]), null);
  assert.deepEqual(fractions([event('a', monday)]), { topicId: 'a', topic: 'Adding fractions', kind: 'own', at: new Date(monday).toISOString(), checkDue: false });
  assert.equal(fractions([event('a', monday, { scaffoldUsed: 2 })])!.kind, 'helped');
  assert.equal(fractions([event('a', monday, { result: 'incorrect' })])!.kind, 'tried');
  assert.equal(fractions([event('a', monday), event('a', monday + DAY)])!.kind, 'still');
  assert.equal(fractions([event('a', monday), event('a', monday + DAY, { result: 'incorrect' })])!.kind, 'slipped');
  assert.equal(fractions([event('a', monday)], { reviewDue: true })!.checkDue, true);
});

test('An old win is not told as if it were the last thing that happened', () => {
  const events = [event('a', monday), event('a', monday + 5 * HOUR, { result: 'incorrect' })];
  assert.equal(recallFrom([topic('a', 'Adding fractions', events)])!.kind, 'tried');
});

test('A lesson counts when it came last, and nothing is said about pages that are gone', () => {
  const topics = [topic('a', 'Adding fractions', [event('a', monday)]), topic('b', 'Solving equations', [])];
  assert.equal(recallFrom(topics, { topicId: 'b', at: new Date(monday + HOUR).toISOString() })!.kind, 'lesson');
  assert.equal(recallFrom(topics, { topicId: 'b', at: new Date(monday - HOUR).toISOString() })!.topicId, 'a');
  assert.equal(recallFrom(topics, { topicId: 'gone', at: new Date(monday + HOUR).toISOString() })!.topicId, 'a');
  assert.equal(recallFrom([{ ...topics[0]!, supported: false }]), null);
});

test('Time is told in days a student uses, and never as how long they were gone', () => {
  const now = new Date(2026, 0, 8, 9, 0);
  const at = (day: number, hour = 16) => new Date(2026, 0, day, hour).toISOString();
  assert.deepEqual([at(8, 7), at(7, 23), at(5), at(2), at(1)].map((iso) => whenItWas(iso, now)), ['Earlier today', 'Yesterday', 'On Monday', 'On Friday', 'Last time']);
  assert.equal(whenItWas(at(5), null), 'Last time');
  assert.equal(whenItWas(new Date(2024, 5, 1).toISOString(), now), 'Last time');
});

test('Nothing he says claims a feeling about the student being away', () => {
  const kinds = ['own', 'still', 'somewhere', 'helped', 'tried', 'slipped', 'lesson'] as const;
  for (const kind of kinds) for (const checkDue of [true, false]) {
    const { happened, next } = recallLines({ topicId: 'a', topic: 'Adding fractions', kind, at: new Date(monday).toISOString(), checkDue }, null);
    assert.match(happened, /^Last time .*Adding fractions.*\.$/);
    assert.doesNotMatch(`${happened} ${next}`, /miss(ed)? you|lonely|waiting|friend|love you|days|weeks|—/i);
  }
});

test('Asked what he remembers, he says only what is on the record', () => {
  const now = new Date(2026, 0, 8, 9, 0), at = new Date(2026, 0, 7, 16).toISOString();
  assert.match(whatHeRemembers(NOTHING_YET, null, now), /^You haven't told me your name yet\. Very mysterious\. And that's all I've got\. /);
  assert.match(whatHeRemembers({ name: 'Maya', likes: ['space', 'games', 'art'], talk: false }, { topicId: 'a', topic: 'Adding fractions', kind: 'own', at, checkDue: false }, now),
    /^You're Maya\. You're into space, video games and drawing\. Yesterday you got Adding fractions right all on your own\. And that's all/);
});

test('He knows when he is being asked what he remembers', () => {
  for (const text of ['Do you remember me?', 'what do you remember about me', 'What do you know about me??', 'do you still know my name', "what's my name"]) assert.ok(asksWhatHeRemembers(text), text);
  for (const text of ['What do you know about photosynthesis?', 'I remember that x = 2', 'Do you remember the formula?', 'help me remember fractions', 'x = 2']) assert.ok(!asksWhatHeRemembers(text), text);
});

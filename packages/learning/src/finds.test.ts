import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findsIn, type Deed, type FindId, type FindTopic } from './finds';
import type { LearningEvent } from './types';

const HOUR = 3_600_000, DAY = 24;
const at = (hour: number) => new Date(Date.parse('2026-01-05T16:00:00Z') + hour * HOUR).toISOString();
let made = 0;
type Extra = Partial<LearningEvent> & { question?: string | null; said?: Deed['said'] };
const deed = (hour: number, topicId: string, right: boolean, { question = null, said = null, ...extra }: Extra = {}): Deed => {
  made += 1;
  return { question, said, event: { userId: 'u', roomId: 'r', topicId, id: `e${made}`, encounterId: `q${made}`, activity: 'quiz', challengeKind: 'recall', result: right ? 'correct' : 'incorrect',
    scaffoldUsed: right && said === 'guess' ? null : 0, evidence: 'assessed', contextId: null, newContext: false, misconceptionId: null, createdAt: at(hour), ...extra } };
};
const topic = (id: string, hour = -1, roomId = 'r'): FindTopic => ({ id, roomId, createdAt: at(hour) });
const ids = (deeds: Deed[], topics: FindTopic[] = [], reminders?: Map<string, string[]>): FindId[] => findsIn({ deeds, topics, reminders }).map((find) => find.id);

test('nothing done, and nothing but misses, turns nothing up', () => {
  assert.deepEqual(ids([]), []);
  assert.deepEqual(ids([deed(0, 'a', false), deed(1, 'a', false), deed(30, 'b', false)], [topic('a'), topic('b')]), []);
});

test('a question that got them, beaten on another day, is the boomerang', () => {
  const missed = deed(0, 'a', false, { question: 'q' }), beaten = deed(DAY, 'a', true, { question: 'q' });
  assert.deepEqual(findsIn({ deeds: [beaten, missed], topics: [] }), [{ id: 'boomerang', at: at(DAY) }]);
  assert.deepEqual(ids([missed, deed(DAY, 'a', true, { question: 'other' })]), [], 'A different question is not a rematch.');
  assert.deepEqual(ids([missed, deed(DAY, 'a', true, { question: 'q', said: 'guess' })]), [], 'A guess does not beat it.');
  assert.deepEqual(ids([missed, deed(DAY, 'a', true, { question: 'q', said: 'guess' }), deed(2 * DAY, 'a', true, { question: 'q' })]), ['boomerang']);
  const again = deed(0.1, 'a', true, { question: 'q' });
  assert.deepEqual(ids([missed, again]), [], 'Minutes later it is still fresh.');
  assert.deepEqual(ids([missed, again, beaten]), ['boomerang'], 'And it can still be beaten properly.');
});

test('sure and wrong, then fixed, is the mended jar as well', () => {
  assert.deepEqual(ids([deed(0, 'a', false, { question: 'q', said: 'sure' }), deed(DAY, 'a', true, { question: 'q' })]).sort(), ['boomerang', 'jar']);
  assert.ok(!ids([deed(0, 'a', false, { question: 'q', said: 'guess' }), deed(DAY, 'a', true, { question: 'q' })]).includes('jar'));
});

test('a lucky guess that turns into knowing is the compass, and guessing again is not', () => {
  const lucky = deed(0, 'a', true, { question: 'q', said: 'guess' });
  assert.deepEqual(ids([lucky, deed(DAY, 'a', true, { question: 'q', said: 'sure' })]), ['compass']);
  assert.deepEqual(ids([lucky, deed(DAY, 'a', true, { question: 'q', said: 'guess' })]), []);
});

test('the fossil needs a week away, with nothing in between to jog it', () => {
  const week = 7 * DAY, first = deed(0, 'a', true), later = deed(week, 'a', true);
  assert.deepEqual(ids([first, later]), ['fossil']);
  assert.deepEqual(ids([first, deed(5 * DAY, 'a', true)]), []);
  assert.ok(!ids([first, deed(3 * DAY, 'a', false), later]).includes('fossil'), 'They looked at it on the way.');
  assert.deepEqual(ids([first, later], [], new Map([['a', [at(week - 1)]]])), [], 'They read the lesson again just before.');
  assert.deepEqual(ids([deed(0, 'a', false), later]), [], 'They did not have it before.');
});

test('the prism is one topic known on three different days', () => {
  assert.deepEqual(ids([deed(0, 'a', true), deed(DAY, 'a', true), deed(2 * DAY, 'a', true)]), ['prism']);
  assert.deepEqual(ids([deed(0, 'a', true), deed(1, 'a', true), deed(2, 'a', true), deed(DAY, 'a', true)]), []);
  assert.deepEqual(ids([deed(0, 'a', true), deed(DAY, 'b', true), deed(2 * DAY, 'c', true)]).includes('prism'), false);
});

test('the stone stack is three topics right in a row, and a hint or a repeat breaks it', () => {
  const [a, b, c] = [deed(0, 'a', true), deed(0.1, 'b', true), deed(0.2, 'c', true)];
  assert.deepEqual(ids([a, b, c]), ['stones']);
  assert.deepEqual(ids([a, b, deed(0.15, 'b', false), c]), []);
  assert.deepEqual(ids([a, deed(0.1, 'b', true, { scaffoldUsed: 2 }), c]), []);
  assert.deepEqual(ids([a, b, deed(0.2, 'a', true)]), []);
  assert.deepEqual(ids([a, b, deed(0.2, 'c', true, { roomId: 'other' })]), [], 'Each class is its own trail.');
});

test('the map is every gem on one island, and a page added later takes nothing back', () => {
  const both = [deed(0, 'a', true), deed(1, 'b', true)];
  assert.deepEqual(findsIn({ deeds: both, topics: [topic('a'), topic('b')] }), [{ id: 'map', at: at(1) }]);
  assert.deepEqual(ids(both, [topic('a'), topic('b'), topic('c')]), []);
  assert.deepEqual(ids(both, [topic('a'), topic('b'), topic('c', 50)]), ['map']);
  assert.deepEqual(ids([both[0]!], [topic('a')]), [], 'One topic is not an island.');
  assert.deepEqual(ids(both, [topic('a', 90), topic('b', 90)]), ['map'], 'A new guide took both topics over.');
});

test('the firefly is a topic that slipped and came back', () => {
  const had = deed(0, 'a', true), lost = deed(3 * DAY, 'a', false), back = deed(3 * DAY + 1, 'a', true);
  assert.deepEqual(ids([had, lost, back]), ['firefly']);
  assert.deepEqual(ids([had, lost]), []);
  assert.deepEqual(ids([lost, back]), [], 'It has to have been theirs first.');
});

test('what was found stays found, whatever happens after', () => {
  const good = [deed(0, 'a', false, { question: 'q', said: 'sure' }), deed(DAY, 'a', true, { question: 'q' }), deed(2 * DAY, 'a', true), deed(3 * DAY, 'a', true), deed(3.1 * DAY, 'b', true)];
  const topics = [topic('a'), topic('b')], before = findsIn({ deeds: good, topics });
  assert.deepEqual(before.map((find) => find.id).sort(), ['boomerang', 'jar', 'map', 'prism']);
  const bad = Array.from({ length: 6 }, (_, i) => deed((20 + i * 5) * DAY, i % 2 ? 'a' : 'b', false, { question: 'q', said: 'sure' }));
  assert.deepEqual(findsIn({ deeds: [...good, ...bad], topics: [...topics, topic('c', 40 * DAY)] }).slice(0, before.length), before);
});

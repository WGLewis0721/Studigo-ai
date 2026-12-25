import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lossAndGrads } from '../scripts/fit';
import { RECALL_FEATURES, RECALL_MODEL, keepsRules, netOutput, recallChance, recallChances, recallFeatures, type Net } from './recall';
import type { LearningEvent } from './types';

const DAY = 86_400_000;
const START = Date.parse('2026-03-01T09:00:00Z');
/** Histories end here, and every clock in the tests is at or after it. */
const HISTORY_END = START + 20 * DAY;
const iso = (ms: number): string => new Date(ms).toISOString();

let made = 0;
const answer = (at: number, overrides: Partial<LearningEvent> = {}): LearningEvent => {
  made += 1;
  return { userId: 'u', roomId: 'r', topicId: 't', id: `e${made}`, encounterId: `q${made}`, activity: 'quiz',
    challengeKind: 'recall', result: 'correct', scaffoldUsed: 0, evidence: 'assessed', contextId: null,
    newContext: false, misconceptionId: null, createdAt: iso(at), ...overrides };
};

function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const pick = <T>(items: readonly T[], r: () => number): T => items[Math.floor(r() * items.length)]!;

/** Random, messy histories: every result, hints, reveals, self-reports and gaps from minutes to days. */
function randomHistory(r: () => number): LearningEvent[] {
  const events: LearningEvent[] = [];
  let at = START;
  const count = Math.floor(r() * 25);
  for (let i = 0; i < count; i++) {
    at += Math.floor(r() * (r() < 0.5 ? 6 * 3_600_000 : 2 * DAY));
    events.push(answer(at, {
      result: pick(['correct', 'correct', 'partial', 'incorrect', 'revealed', 'help', 'skipped'] as const, r),
      scaffoldUsed: pick([0, 0, 1, 3, 5, null] as const, r),
      challengeKind: pick(['recognize', 'recall', 'apply'] as const, r),
      evidence: r() < 0.85 ? 'assessed' : 'self_reported',
      encounterId: `h${Math.floor(r() * 10)}`,
    }));
  }
  return events.filter((e) => Date.parse(e.createdAt) <= HISTORY_END);
}
const randomParents = (r: () => number): number[] => Array.from({ length: Math.floor(r() * 4) }, () => r());
const latest = (events: readonly LearningEvent[]): number =>
  Math.max(START, ...events.filter((e) => e.evidence === 'assessed').map((e) => Date.parse(e.createdAt)));

test('No assessed answer means no chance at all, and self-reports never count', () => {
  assert.equal(recallChance([], iso(START), []), null);
  assert.equal(recallChance([answer(START, { evidence: 'self_reported' })], iso(START + DAY), []), null);
});

test('Features: one independent answer, a picked option counts half, and no parents gives 0.5', () => {
  const [independent, misses, assisted, lastRight, forgetting, parents] = recallFeatures([answer(START)], iso(START + DAY), [])!;
  assert.equal(RECALL_FEATURES.length, 6);
  assert.ok(Math.abs(independent! - Math.log1p(1) / Math.log1p(12)) < 1e-12);
  assert.deepEqual([misses, assisted, lastRight, parents], [0, 0, 1, 0.5]);
  assert.ok(forgetting! > 0 && forgetting! < 1);
  const picked = recallFeatures([answer(START, { challengeKind: 'recognize' })], iso(START), [])!;
  assert.ok(Math.abs(picked[0]! - Math.log1p(0.5) / Math.log1p(12)) < 1e-12);
});

test('Self-reported answers leave the features untouched', () => {
  const base = [answer(START)];
  const with_ = [...base, answer(START + DAY, { evidence: 'self_reported' })];
  assert.deepEqual(recallFeatures(with_, iso(START + 2 * DAY), [0.4]), recallFeatures(base, iso(START + 2 * DAY), [0.4]));
});

test('More time without practice never raises the chance', () => {
  const r = rng(7);
  let compared = 0;
  for (let i = 0; i < 400; i++) {
    const history = randomHistory(r);
    const parents = randomParents(r);
    const now1 = HISTORY_END + r() * 5 * DAY;
    const now2 = now1 + r() * 30 * DAY;
    const before = recallChance(history, iso(now1), parents);
    const after = recallChance(history, iso(now2), parents);
    if (before === null) {
      assert.equal(after, null);
      continue;
    }
    compared += 1;
    assert.ok(after! <= before, `chance rose from ${before} to ${after} after more idle time`);
  }
  assert.ok(compared > 100);
});

test('One more independent success never lowers the chance', () => {
  const r = rng(11);
  let compared = 0;
  for (let i = 0; i < 400; i++) {
    const history = randomHistory(r);
    const parents = randomParents(r);
    const now = HISTORY_END + r() * 10 * DAY;
    const before = recallChance(history, iso(now), parents);
    if (before === null) continue;
    const last = latest(history);
    const at = last + r() * (now - last);
    const success = answer(at, { encounterId: `s${i}`, challengeKind: r() < 0.5 ? 'recall' : 'apply' });
    const after = recallChance([...history, success], iso(now), parents);
    compared += 1;
    assert.ok(after! >= before, `chance fell from ${before} to ${after} after one more success`);
  }
  assert.ok(compared > 100);
});

test('The chance stays between 0.02 and 0.98', () => {
  const r = rng(23);
  for (let i = 0; i < 300; i++) {
    const history = randomHistory(r);
    const chance = recallChance(history, iso(START + 40 * DAY * r()), randomParents(r));
    if (chance !== null) assert.ok(chance >= 0.02 && chance <= 0.98);
  }
});

test('No feature of the shipped network can push the wrong way, and one bad weight is caught', () => {
  assert.ok(keepsRules(RECALL_MODEL));
  const forgetting = RECALL_FEATURES.indexOf('forgetting');
  const broken = structuredClone(RECALL_MODEL);
  broken.layers[0]!.weights[0]![forgetting]! *= -1;
  assert.ok(!keepsRules(broken));
});

test('The forward pass runs tanh hidden units and a logistic output', () => {
  const net: Net = { version: 't', trainedOn: 't', layers: [
    { weights: [[0.5, 0], [0, 2]], bias: [0, -1] },
    { weights: [[1, -1]], bias: [0.25] },
  ] };
  const expected = 1 / (1 + Math.exp(-(Math.tanh(0.5) + 0.25)));
  assert.ok(Math.abs(netOutput(net, [1, 0.5]) - expected) < 1e-12);
});

test('The hand-written gradient matches a numeric one', () => {
  const r = rng(3);
  const net: Net = { version: 'g', trainedOn: 'g', layers: [
    { weights: Array.from({ length: 4 }, () => Array.from({ length: 6 }, () => r() - 0.5)), bias: [0.1, -0.2, 0.05, 0] },
    { weights: [[0.3, -0.4, 0.2, 0.1]], bias: [0.2] },
  ] };
  const rows = Array.from({ length: 20 }, () => ({ x: Array.from({ length: 6 }, () => r()), y: r() < 0.5 ? 0 : 1 }));
  const l2 = 0.01;
  const { loss, grads } = lossAndGrads(net, rows, l2);
  const withWeight = (layer: number, unit: number, input: number, value: number): Net => ({
    ...net,
    layers: net.layers.map((l, li) => li !== layer ? l : {
      weights: l.weights.map((row, j) => row.map((w, k) => (j === unit && k === input ? value : w))),
      bias: l.bias,
    }),
  });
  const eps = 1e-6;
  const checks: [number, number, number][] = [[0, 0, 0], [0, 3, 5], [0, 2, 1], [1, 0, 2], [1, 0, 0]];
  for (const [layer, unit, input] of checks) {
    const w = net.layers[layer]!.weights[unit]![input]!;
    const up = lossAndGrads(withWeight(layer, unit, input, w + eps), rows, l2).loss;
    const down = lossAndGrads(withWeight(layer, unit, input, w - eps), rows, l2).loss;
    const numeric = (up - down) / (2 * eps);
    assert.ok(Math.abs(numeric - grads[layer]!.weights[unit]![input]!) < 1e-6, `weight ${layer}.${unit}.${input}`);
  }
  assert.ok(Number.isFinite(loss));
});

test('Parents are threaded through the graph, and a parent with no chance counts as 0.5', () => {
  const now = iso(START + 3 * DAY);
  const eventsByTopic = { a: [answer(START)], b: [answer(START + DAY)] };
  const chances = recallChances([{ id: 'a', order: 0 }, { id: 'b', order: 1 }], eventsByTopic,
    { parents: { a: [], b: ['a'] }, children: { a: ['b'], b: [] }, depth: { a: 0, b: 1 } }, now);
  const aChance = recallChance(eventsByTopic.a, now, []);
  assert.equal(chances.a, aChance);
  assert.equal(chances.b, recallChance(eventsByTopic.b, now, [aChance!]));
  const unseenParent = recallChances([{ id: 'a', order: 0 }, { id: 'b', order: 1 }], { b: eventsByTopic.b },
    { parents: { a: [], b: ['a'] }, children: { a: ['b'], b: [] }, depth: { a: 0, b: 1 } }, now);
  assert.equal(unseenParent.a, null);
  assert.equal(unseenParent.b, recallChance(eventsByTopic.b, now, [0.5]));
});

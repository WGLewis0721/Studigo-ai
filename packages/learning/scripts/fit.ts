/**
 * Trains the recall model on simulated students and compares ways of choosing study.
 * Run from packages/learning: node --import tsx scripts/fit.ts
 * The simulator is deliberately not the model: power-law forgetting, guessing, slips,
 * different learning speeds, and topics that are harder when a parent is weak.
 */
import { pathToFileURL } from 'node:url';
import { topicGraph, type GraphTopic, type TopicGraph } from '../src/graph';
import { RECALL_FEATURES, RECALL_MODEL, RECALL_SIGNS, keepsRules, layerOutputs, netOutput, recallChances, recallFeatures, type Layer, type Net } from '../src/recall';
import { nextMove, type NextTopic } from '../src/next';
import { learnerProfile, type LearnerProfile } from '../src/profile';
import { replayLearningEvents } from '../src/reducer';
import type { LearningEvent } from '../src/types';
import { predictCorrectness, updateMastery } from '../../mastery/src/bkt';
import { DEFAULT_BKT_PARAMS } from '../../mastery/src/types';

type Sample = { x: number[]; y: number };
type Row = Sample & { bkt: number; truth: number };

const DAY = 86_400_000;
const BASE = Date.parse('2026-12-01T08:00:00Z');
const iso = (days: number): string => new Date(BASE + days * DAY).toISOString();
const clampP = (p: number): number => Math.min(1 - 1e-12, Math.max(1e-12, p));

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
const range = (n: number): number[] => Array.from({ length: n }, (_, i) => i);

/** Gradient of log loss plus L2 for every layer, by backpropagation written out by hand. */
export function lossAndGrads(net: Net, rows: readonly Sample[], l2: number): { loss: number; grads: Layer[] } {
  const grads: Layer[] = net.layers.map((layer) => ({
    weights: layer.weights.map((row) => row.map(() => 0)),
    bias: layer.bias.map(() => 0),
  }));
  let loss = 0;
  for (const { x, y } of rows) {
    const outputs = layerOutputs(net, x);
    const p = outputs[outputs.length - 1]![0]!;
    loss -= y * Math.log(clampP(p)) + (1 - y) * Math.log(clampP(1 - p));
    let delta = [p - y];
    for (let l = net.layers.length - 1; l >= 0; l--) {
      const layer = net.layers[l]!;
      const input = outputs[l]!;
      layer.bias.forEach((_, j) => {
        grads[l]!.bias[j]! += delta[j]!;
        input.forEach((a, k) => { grads[l]!.weights[j]![k]! += delta[j]! * a; });
      });
      if (l > 0) {
        delta = input.map((a, k) => {
          let sum = 0;
          layer.bias.forEach((_, j) => { sum += layer.weights[j]![k]! * delta[j]!; });
          return sum * (1 - a * a);
        });
      }
    }
  }
  const n = rows.length;
  let penalty = 0;
  net.layers.forEach((layer, l) => {
    layer.weights.forEach((row, j) => row.forEach((w, k) => {
      grads[l]!.weights[j]![k] = grads[l]!.weights[j]![k]! / n + l2 * w;
      penalty += w * w;
    }));
    grads[l]!.bias = grads[l]!.bias.map((b) => b / n);
  });
  return { loss: loss / n + (l2 / 2) * penalty, grads };
}

/** After each step, any weight that would let a feature push the wrong way is set to zero. See `keepsRules` in recall.ts. */
function holdToRules(net: Net, signs: readonly number[]): void {
  const first = net.layers[0]!, out = net.layers[1];
  first.weights.forEach((row, j) => row.forEach((w, k) => {
    if (w * signs[k]! * (out ? Math.sign(out.weights[0]![j]!) : 1) < 0) row[k] = 0;
  }));
}

/** Mini-batch gradient descent with momentum. `signs` says which way each feature may push the answer. */
function train(start: Net, rows: readonly Sample[], o: { epochs: number; batch: number; rate: number; l2: number; seed: number; signs?: readonly number[] }): Net {
  const net = structuredClone(start);
  const r = rng(o.seed);
  const velocity: Layer[] = net.layers.map((layer) => ({ weights: layer.weights.map((row) => row.map(() => 0)), bias: layer.bias.map(() => 0) }));
  for (let epoch = 0; epoch < o.epochs; epoch++) {
    const order = range(rows.length).sort(() => r() - 0.5);
    for (let s = 0; s < rows.length; s += o.batch) {
      const { grads } = lossAndGrads(net, order.slice(s, s + o.batch).map((i) => rows[i]!), o.l2);
      net.layers.forEach((layer, l) => {
        layer.weights.forEach((row, j) => row.forEach((w, k) => {
          const v = velocity[l]!.weights[j]![k]! * 0.9 - o.rate * grads[l]!.weights[j]![k]!;
          velocity[l]!.weights[j]![k] = v;
          row[k] = w + v;
        }));
        layer.bias.forEach((b, j) => {
          const v = velocity[l]!.bias[j]! * 0.9 - o.rate * grads[l]!.bias[j]!;
          velocity[l]!.bias[j] = v;
          layer.bias[j] = b + v;
        });
      });
      if (o.signs) holdToRules(net, o.signs);
    }
  }
  return net;
}

const SIGNS = RECALL_SIGNS;
const zeroSingle = (): Net => ({ version: 'recall-1', trainedOn: 'simulated students, 2026-12', layers: [{ weights: [SIGNS.map(() => 0)], bias: [0] }] });
const wideNet = (r: () => number, inputs: number, hidden: number): Net => ({
  version: 'recall-mlp', trainedOn: 'simulated students, 2026-12',
  layers: [
    { weights: range(hidden).map(() => range(inputs).map(() => (r() * 2 - 1) / Math.sqrt(inputs))), bias: range(hidden).map(() => 0) },
    { weights: [range(hidden).map(() => (r() * 2 - 1) / Math.sqrt(hidden))], bias: [0] },
  ],
});

// ---- Simulated students -------------------------------------------------------------

const TOPIC_COUNT = 10;
const SYLLABLES = ['ka', 'lo', 'mi', 'ter', 'vus', 'ren', 'dal', 'pho', 'sim', 'quo', 'zen', 'bra', 'lix', 'nor', 'tu', 'ev'];
const TITLES = ['Patterns', 'Shapes', 'Numbers', 'Forces', 'Living things', 'Sound', 'Weather', 'Maps', 'Energy', 'Materials'];
const VERBS = ['spot', 'sort', 'explain', 'compare', 'build', 'predict'];
const EXTRAS = ['in a simple way', 'with a clear system', 'step by step', 'with an example'];

type Course = { topics: GraphTopic[]; prereqs: number[][]; difficulty: number[]; graph: TopicGraph };
function makeCourse(r: () => number): Course {
  const used = new Set<string>();
  const newWord = (): string => {
    for (;;) {
      let word = '';
      for (let i = 0, n = 2 + Math.floor(r() * 2); i < n; i++) word += pick(SYLLABLES, r);
      if (!used.has(word)) { used.add(word); return word; }
    }
  };
  const topics: GraphTopic[] = [];
  const prereqs: number[][] = [];
  const difficulty: number[] = [];
  for (let j = 0; j < TOPIC_COUNT; j++) {
    const term = newWord();
    const pre: number[] = [];
    const wanted = Math.min(j, r() < 0.7 ? 1 : 2);
    while (pre.length < wanted) {
      const p = Math.floor(r() * j);
      if (!pre.includes(p)) pre.push(p);
    }
    const lead = j === 0 ? 'Notice' : `Use ${pre.map((p) => topics[p]!.keyTerms[0]).join(' and ')}`;
    topics.push({ id: `t${j}`, order: j, title: pick(TITLES, r), objective: `${lead} to ${pick(VERBS, r)} ${term} ${pick(EXTRAS, r)}.`, keyTerms: [term] });
    prereqs.push(pre);
    difficulty.push(0.2 + 0.6 * r());
  }
  return { topics, prereqs, difficulty, graph: topicGraph(topics) };
}

type Level = 'easier' | 'steady' | 'harder';
const GUESS: Record<Level, number> = { easier: 0.25, steady: 0.1, harder: 0.05 };
const CHALLENGE: Record<Level, LearningEvent['challengeKind']> = { easier: 'recognize', steady: 'recall', harder: 'apply' };
/** Recalling teaches more than recognizing, but only when the answer was really known. A guess or a miss teaches what its explanation teaches. */
const RECALLED: Record<Level, number> = { easier: 0.8, steady: 1, harder: 1.15 };
const EXPLAINED = 0.6;
/** A harder question is harder to reach the answer to, and an easier one gives it away a little. */
const REACH: Record<Level, number> = { easier: 0.7, steady: 1, harder: 1.4 };

type Mind = { speed: number; slip: number; decay: number; halfLife: number; understanding: number[]; last: (number | null)[] };
/** Students arrive from class: they half know most topics, met them up to ten days ago, and later topics suffer from weak earlier ones. */
function makeMind(r: () => number, course: Course): Mind {
  const heard = 0.15 + 0.5 * r();
  const understanding: number[] = [];
  for (let j = 0; j < TOPIC_COUNT; j++) {
    const parents = course.prereqs[j]!;
    const footing = parents.length === 0 ? 1 : 0.5 + 0.5 * parents.reduce((sum, p) => sum + understanding[p]!, 0) / parents.length;
    understanding.push(Math.min(0.9, Math.max(0, (heard + 0.5 * (r() - 0.5) + 0.2 * (0.5 - course.difficulty[j]!)) * footing)));
  }
  return {
    speed: 0.6 + 0.8 * r(), slip: 0.02 + 0.08 * r(), decay: 0.2 + 0.25 * r(), halfLife: 2 + 8 * r(),
    understanding, last: range(TOPIC_COUNT).map(() => -10 * r()),
  };
}
/** Power-law forgetting: the share of what was learned that is still reachable. */
function retention(mind: Mind, j: number, days: number): number {
  const last = mind.last[j];
  return last === null ? 0 : Math.pow(1 + (days - last) / mind.halfLife, -mind.decay);
}
function knows(mind: Mind, j: number, days: number, level: Level, helped: boolean): number {
  const access = Math.pow(mind.understanding[j]! * retention(mind, j, days), REACH[level]);
  return (1 - mind.slip) * (helped ? Math.min(1, access + 0.35) : access);
}
function chanceAlone(mind: Mind, j: number, days: number, level: Level, helped: boolean): number {
  const known = knows(mind, j, days, level, helped);
  return known + (1 - known) * GUESS[level];
}
function practice(mind: Mind, course: Course, j: number, days: number, level: Level, helped: boolean, r: () => number): boolean {
  const known = r() < knows(mind, j, days, level, helped);
  const correct = known || r() < GUESS[level];
  const parents = course.prereqs[j]!;
  const parentStrength = parents.length === 0 ? 1 : parents.reduce((sum, p) => sum + mind.understanding[p]!, 0) / parents.length;
  const gain = mind.speed * (1 - mind.understanding[j]!) * (0.25 + 0.75 * (1 - retention(mind, j, days)))
    * (1 - 0.5 * course.difficulty[j]!) * (0.35 + 0.65 * parentStrength) * (known ? RECALLED[level] * (helped ? 0.8 : 1) : EXPLAINED);
  mind.understanding[j] = Math.min(1, mind.understanding[j]! + gain);
  mind.last[j] = days;
  return correct;
}
function eventOf(j: number, days: number, level: Level, helped: boolean, correct: boolean, id: string): LearningEvent {
  return {
    userId: 'sim', roomId: 'room', topicId: `t${j}`, id, encounterId: id,
    activity: helped ? 'learn' : 'quiz', challengeKind: CHALLENGE[level], result: correct ? 'correct' : 'incorrect',
    scaffoldUsed: helped ? 3 : 0, evidence: 'assessed', contextId: null, newContext: false, misconceptionId: null,
    createdAt: iso(days),
  };
}

type Probe = { at: number; prefix: number; y: number[]; p: number[] };
type Student = { course: Course; events: LearningEvent[]; probes: Probe[] };

/** Random practice with probes at random times. Each probe's label is a sampled answer from the truth. */
function trainingStudent(seed: number): Student {
  const r = rng(seed);
  const course = makeCourse(r);
  const mind = makeMind(r, course);
  const items = [
    ...range(60).map((k) => ({ at: 0.2 * k + 0.15 * r(), study: true })),
    ...range(8).map(() => ({ at: 0.5 + 14 * r(), study: false })),
  ].sort((a, b) => a.at - b.at);
  const events: LearningEvent[] = [];
  const probes: Probe[] = [];
  for (const item of items) {
    if (item.study) {
      const j = Math.floor(r() * TOPIC_COUNT);
      const level = pick(['easier', 'steady', 'harder'] as const, r);
      const helped = r() < 0.5;
      const correct = practice(mind, course, j, item.at, level, helped, r);
      events.push(eventOf(j, item.at, level, helped, correct, `s${seed}-${events.length}`));
    } else {
      const p = range(TOPIC_COUNT).map((j) => chanceAlone(mind, j, item.at, 'steady', false));
      probes.push({ at: item.at, prefix: events.length, p, y: p.map((pj) => (r() < pj ? 1 : 0)) });
    }
  }
  return { course, events, probes };
}

/** Beginner Knowledge Tracing from packages/mastery, with no forgetting: the honest baseline. */
function bktPrediction(events: readonly LearningEvent[]): number {
  let pLearned = DEFAULT_BKT_PARAMS.pInit;
  for (const event of events) {
    if (event.evidence === 'assessed') pLearned = updateMastery(pLearned, event.result === 'correct', DEFAULT_BKT_PARAMS);
  }
  return predictCorrectness(pLearned, DEFAULT_BKT_PARAMS);
}

function rowsOf(student: Student, parentModel: Net): Row[] {
  const rows: Row[] = [];
  for (const probe of student.probes) {
    const now = iso(probe.at);
    const byTopic: Record<string, LearningEvent[]> = {};
    for (const event of student.events.slice(0, probe.prefix)) (byTopic[event.topicId] ??= []).push(event);
    const chances = recallChances(student.course.topics, byTopic, student.course.graph, now, parentModel);
    student.course.topics.forEach((topic, j) => {
      const events = byTopic[topic.id] ?? [];
      const parentChances = (student.course.graph.parents[topic.id] ?? []).map((id) => chances[id] ?? 0.5);
      const x = recallFeatures(events, now, parentChances);
      if (x !== null) rows.push({ x, y: probe.y[j]!, bkt: bktPrediction(events), truth: probe.p[j]! });
    });
  }
  return rows;
}

// ---- Metrics ------------------------------------------------------------------------

function logLoss(ps: readonly number[], ys: readonly number[]): number {
  let sum = 0;
  ps.forEach((p, i) => { sum -= ys[i]! * Math.log(clampP(p)) + (1 - ys[i]!) * Math.log(clampP(1 - p)); });
  return sum / ps.length;
}
function auc(ps: readonly number[], ys: readonly number[]): number {
  const order = range(ps.length).sort((a, b) => ps[a]! - ps[b]!);
  const ranks = new Array<number>(ps.length);
  for (let i = 0; i < order.length;) {
    let j = i;
    while (j + 1 < order.length && ps[order[j + 1]!] === ps[order[i]!]) j++;
    for (let k = i; k <= j; k++) ranks[order[k]!] = (i + j) / 2 + 1;
    i = j + 1;
  }
  let positives = 0, positiveRanks = 0;
  ys.forEach((y, i) => { if (y === 1) { positives++; positiveRanks += ranks[i]!; } });
  const negatives = ys.length - positives;
  return (positiveRanks - positives * (positives + 1) / 2) / (positives * negatives);
}
function calibration(ps: readonly number[], ys: readonly number[]): { n: number; pred: number; obs: number }[] {
  return range(10).map((bin) => {
    const idx = range(ps.length).filter((i) => Math.min(9, Math.floor(ps[i]! * 10)) === bin);
    const n = idx.length;
    return {
      n,
      pred: n ? idx.reduce((s, i) => s + ps[i]!, 0) / n : NaN,
      obs: n ? idx.reduce((s, i) => s + ys[i]!, 0) / n : NaN,
    };
  });
}

// ---- The comparison of ways to choose -------------------------------------------------

/** Six sittings of ten questions, one every other day, then a test three days after the last. */
const SITTINGS = 6;
const PER_SITTING = Number(process.env.PER ?? 10);
const SITTING_DAYS = 2;
const TEST_AFTER_DAYS = 3;
const CAN_DO = 0.6;

type Policy = 'next' | 'least' | 'order';
type Outcome = { score: number; alone: number; quizRight: number; fallbacks: number };

/** The same seed gives every policy the same course and the same student, so runs can be compared in pairs. */
export function runStudent(seed: number, policy: Policy, model: Net, choose: typeof nextMove = nextMove): Outcome {
  const made = rng(seed);
  const course = makeCourse(made);
  const mind = makeMind(made, course);
  const r = rng(seed + 7_919);
  const keys = course.topics.map((t) => ({ userId: 'sim', roomId: 'room', topicId: t.id }));
  const byTopic: Record<string, LearningEvent[]> = Object.fromEntries(course.topics.map((t) => [t.id, []]));
  const profiles: LearnerProfile[] = keys.map((key) => learnerProfile(key, []));
  const failures = range(TOPIC_COUNT).map(() => 0);
  const counts = range(TOPIC_COUNT).map(() => 0);
  const measured = SITTING_DAYS * (SITTINGS - 1) + TEST_AFTER_DAYS;
  const testAt = iso(measured);
  let fallbacks = 0, right = 0;
  for (let k = 0; k < SITTINGS * PER_SITTING; k++) {
    const days = SITTING_DAYS * Math.floor(k / PER_SITTING) + (k % PER_SITTING) * (1.5 / 1440);
    let j = policy === 'order' ? Math.floor((k * TOPIC_COUNT) / (SITTINGS * PER_SITTING)) : counts.indexOf(Math.min(...counts));
    let level: Level = 'steady';
    let helped = counts[j] === 0;
    if (policy === 'next') {
      const now = iso(days);
      const chances = recallChances(course.topics, byTopic, course.graph, now, model);
      const move = choose({ topics: course.topics.map((t, i) => ({
        id: t.id, order: t.order, profile: profiles[i]!, openBlindSpots: 0, failureStreak: failures[i]!, chance: chances[t.id] ?? null,
      })), graph: course.graph, now, testAt });
      if (move) {
        j = Number(move.topicId.slice(1));
        level = move.level;
        helped = move.activity === 'learn';
      } else {
        fallbacks++;
      }
    }
    const correct = practice(mind, course, j, days, level, helped, r);
    if (correct) right++;
    byTopic[`t${j}`]!.push(eventOf(j, days, level, helped, correct, `c${seed}-${k}`));
    counts[j]!++;
    if (policy === 'next') {
      profiles[j] = learnerProfile(keys[j]!, byTopic[`t${j}`]!);
      failures[j] = replayLearningEvents(keys[j]!, byTopic[`t${j}`]!).failureStreak;
    }
  }
  const chances = range(TOPIC_COUNT).map((j) => chanceAlone(mind, j, measured, 'steady', false));
  return { score: meanOf(chances), alone: chances.filter((p) => p >= CAN_DO).length, quizRight: right / (SITTINGS * PER_SITTING), fallbacks };
}

export function pairedDifference(a: readonly number[], b: readonly number[]): { mean: number; low: number; high: number } {
  const diffs = a.map((x, i) => x - b[i]!);
  const mean = meanOf(diffs);
  const reach = 1.96 * Math.sqrt(varianceOf(diffs) / diffs.length);
  return { mean, low: mean - reach, high: mean + reach };
}

const meanOf = (xs: number[]): number => xs.reduce((s, x) => s + x, 0) / xs.length;
const varianceOf = (xs: number[]): number => { const m = meanOf(xs); return xs.reduce((s, x) => s + (x - m) ** 2, 0) / (xs.length - 1); };

export function compare(model: Net, students: number, choose: typeof nextMove = nextMove): void {
  console.log(`\nWays to choose, the same ${students} students each: ${SITTINGS} sittings of ${PER_SITTING} questions, test ${TEST_AFTER_DAYS} days after the last`);
  const runs = (policy: Policy) => range(students).map((i) => runStudent(300_000 + i, policy, model, choose));
  const all = { next: runs('next'), least: runs('least'), order: runs('order') };
  const label = { next: 'nextMove', least: 'least practiced', order: 'guide order' };
  for (const policy of ['next', 'least', 'order'] as const) {
    const of = (field: keyof Outcome) => meanOf(all[policy].map((run) => run[field]));
    console.log(`${label[policy].padEnd(16)} test score ${(100 * of('score')).toFixed(1)}%  topics alone ${of('alone').toFixed(2)} of ${TOPIC_COUNT}  right while studying ${(100 * of('quizRight')).toFixed(0)}%  no move on ${of('fallbacks').toFixed(1)} questions`);
  }
  for (const other of ['least', 'order'] as const) for (const field of ['score', 'alone'] as const) {
    const d = pairedDifference(all.next.map((run) => run[field]), all[other].map((run) => run[field]));
    const unit = field === 'score' ? 100 : 1;
    console.log(`nextMove minus ${label[other]}, ${field}: ${(unit * d.mean).toFixed(2)}, 95% interval ${(unit * d.low).toFixed(2)} to ${(unit * d.high).toFixed(2)}`);
  }
}

// ---- Main ----------------------------------------------------------------------------

function main(): void {
  const started = Date.now();
  const trainStudents = range(1000).map((i) => trainingStudent(1_000 + i));
  const validStudents = range(500).map((i) => trainingStudent(100_000 + i));
  const testStudents = range(500).map((i) => trainingStudent(200_000 + i));

  // The parent chances fed into the model come from the model itself, so fit to a fixed point.
  const ZERO: Net = { version: 'zero', trainedOn: '', layers: [{ weights: [SIGNS.map(() => 0)], bias: [0] }] };
  let parent: Net = ZERO;
  let single: Net = zeroSingle();
  let trainRows: Row[] = [];
  for (let iteration = 0; iteration < 3; iteration++) {
    trainRows = trainStudents.flatMap((s) => rowsOf(s, parent));
    single = train(zeroSingle(), trainRows, { epochs: 15, batch: 128, rate: 0.3, l2: 1e-4, seed: iteration, signs: SIGNS });
    console.log(`round ${iteration}: ${trainRows.length} training rows, single-layer loss ${logLoss(trainRows.map((r) => netOutput(single, r.x)), trainRows.map((r) => r.y)).toFixed(4)}`);
    if (iteration < 2) parent = single;
  }
  const validRows = validStudents.flatMap((s) => rowsOf(s, parent));
  const testRows = testStudents.flatMap((s) => rowsOf(s, parent));

  const deep = train(wideNet(rng(7), RECALL_FEATURES.length, 6), trainRows, { epochs: 15, batch: 128, rate: 0.1, l2: 1e-4, seed: 9, signs: SIGNS });
  const validLoss = (net: Net) => logLoss(validRows.map((r) => netOutput(net, r.x)), validRows.map((r) => r.y));
  const singleLoss = validLoss(single);
  const deepLoss = validLoss(deep);
  const deepEligible = keepsRules(deep);
  const chosen = deepEligible && deepLoss < singleLoss ? deep : single;
  const other = chosen === deep ? single : deep;
  console.log(`validation log loss: single ${singleLoss.toFixed(4)}, 6-unit ${deepLoss.toFixed(4)}; 6-unit keeps the rules: ${deepEligible}`);
  console.log(`shipped: ${chosen === deep ? '6-unit network' : 'single layer'}${!deepEligible && deepLoss < singleLoss ? ' (6-unit broke the rules)' : ''}`);

  const testY = testRows.map((r) => r.y);
  const names = { chosen: chosen === deep ? '6-unit' : 'single', other: chosen === deep ? 'single' : '6-unit' };
  const mean = trainRows.reduce((s, r) => s + r.y, 0) / trainRows.length;
  const predictions: Record<string, number[]> = {
    [names.chosen]: testRows.map((r) => netOutput(chosen, r.x)),
    [names.other]: testRows.map((r) => netOutput(other, r.x)),
    'always the mean': testRows.map(() => mean),
    BKT: testRows.map((r) => r.bkt),
    'truth (oracle)': testRows.map((r) => r.truth),
  };
  console.log(`\nTest students: ${testStudents.length}, rows ${testRows.length}, positive rate ${(testY.reduce((s, y) => s + y, 0) / testY.length).toFixed(3)}`);
  for (const [name, ps] of Object.entries(predictions)) {
    console.log(`${name.padEnd(16)} log loss ${logLoss(ps, testY).toFixed(4)}  AUC ${auc(ps, testY).toFixed(4)}`);
  }
  console.log('\nCalibration (test): bin  n  then mean predicted / observed for each model');
  const tables = Object.entries(predictions).map(([name, ps]) => ({ name, bins: calibration(ps, testY) }));
  range(10).forEach((bin) => {
    const cells = tables.map((t) => {
      const b = t.bins[bin]!;
      return b.n ? `${b.pred.toFixed(2)}/${b.obs.toFixed(2)}` : '   -   ';
    });
    console.log(`  ${(bin / 10).toFixed(1)}-${((bin + 1) / 10).toFixed(1)}  n=${String(tables[0]!.bins[bin]!.n).padStart(5)}  ${cells.join('  ')}`);
  });
  console.log(`  columns: ${tables.map((t) => t.name).join(' | ')}`);

  const shipped: Net = {
    version: 'recall-2',
    trainedOn: 'simulated students, 2026-12',
    layers: chosen.layers.map((layer) => ({
      weights: layer.weights.map((row) => row.map((w) => Math.round(w * 1e4) / 1e4)),
      bias: layer.bias.map((b) => Math.round(b * 1e4) / 1e4),
    })),
  };

  compare(shipped, 500);

  console.log('\nWeights for packages/learning/src/recall.ts (RECALL_MODEL):');
  console.log(JSON.stringify(shipped));
  console.log(`features in order: ${RECALL_FEATURES.join(', ')}`);
  console.log(`done in ${((Date.now() - started) / 1000).toFixed(1)} s`);
}

if (process.argv.includes('compare')) compare(RECALL_MODEL, 300);
else if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) main();

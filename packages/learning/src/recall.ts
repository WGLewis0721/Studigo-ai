import type { TopicGraph } from './graph';
import { orderLearningEvents } from './reducer';
import type { LearningEvent } from './types';

/** Plain numbers, so the model is data that can be replaced without touching code. */
export type Layer = { weights: number[][]; bias: number[] };
export type Net = { version: string; trainedOn: string; layers: Layer[] };

/** Order matters: the weights and `RECALL_SIGNS` follow it. */
export const RECALL_FEATURES = ['independent', 'misses', 'assisted', 'lastRight', 'forgetting', 'parents'] as const;
/** Which way each feature may push the chance: doing it raises it, missing and forgetting lower it. */
export const RECALL_SIGNS = [1, -1, 1, 1, -1, 1] as const;

const DAY_MS = 86_400_000;
/** A gap this long away makes the next success a memory, and stability doubles. */
const NIGHT_MS = 12 * 3_600_000;
const FORGET_SCALE = Math.log1p(30);

/** Mirrors weightOf in profile.ts, which is not exported. */
const weightOf = (event: LearningEvent): number => (event.challengeKind === 'recognize' && event.activity !== 'coach' ? 0.5 : 1);
const squash = (count: number, top: number): number => Math.min(1, Math.log1p(count) / Math.log1p(top));
const clampChance = (p: number): number => Math.min(0.98, Math.max(0.02, p));

/**
 * Returns null without assessed answers. Self-reported answers never count.
 * `parentChances` are the chances of this topic's parents at `now`; none gives 0.5.
 */
export function recallFeatures(events: readonly LearningEvent[], now: string, parentChances: readonly number[]): number[] | null {
  const nowMs = Date.parse(now);
  const ids = new Set<string>();
  const assessed: LearningEvent[] = [];
  for (const event of events) {
    if (event.evidence !== 'assessed' || Date.parse(event.createdAt) > nowMs || ids.has(event.id)) continue;
    ids.add(event.id);
    assessed.push(event);
  }
  if (assessed.length === 0) return null;

  let independent = 0, misses = 0, assisted = 0, stability = 1;
  let lastAt: number | null = null;
  let lastRight = 0;
  const encounters = new Map<string, { scaffold: number | null; revealed: boolean; credited: boolean }>();
  for (const event of orderLearningEvents(assessed)) {
    const at = Date.parse(event.createdAt);
    const encounter = encounters.get(event.encounterId) ?? { scaffold: event.scaffoldUsed, revealed: false, credited: false };
    encounter.scaffold = encounter.scaffold === null || event.scaffoldUsed === null ? null : Math.max(encounter.scaffold, event.scaffoldUsed);
    encounter.revealed ||= event.result === 'revealed';
    if (event.result === 'help' && encounter.scaffold !== null) encounter.scaffold = Math.max(1, encounter.scaffold);
    encounters.set(event.encounterId, encounter);
    if (event.result === 'correct' && !encounter.credited) {
      encounter.credited = true;
      if (encounter.scaffold === 0 && !encounter.revealed) {
        if (lastAt !== null && at - lastAt >= NIGHT_MS) stability *= 2;
        independent += weightOf(event);
      } else if (encounter.revealed || (encounter.scaffold ?? 0) > 0) {
        assisted += 1;
      }
    } else if (event.result === 'incorrect' || event.result === 'partial') {
      misses += 1;
    }
    lastAt = at;
    lastRight = event.result === 'correct' ? 1 : 0;
  }

  const idleDays = Math.max(0, nowMs - lastAt!) / DAY_MS;
  const parentMean = parentChances.length === 0 ? 0.5 : parentChances.reduce((sum, p) => sum + p, 0) / parentChances.length;
  return [
    squash(independent, 12),
    squash(misses, 8),
    squash(assisted, 8),
    lastRight,
    Math.min(1, Math.log1p(idleDays / stability) / FORGET_SCALE),
    parentMean,
  ];
}

/** Activations of every layer, input first. The generic forward pass, used by the scorer and the trainer. */
export function layerOutputs(net: Net, input: readonly number[]): number[][] {
  const outputs: number[][] = [input.slice()];
  net.layers.forEach((layer, index) => {
    const from = outputs[index]!;
    const last = index === net.layers.length - 1;
    outputs.push(layer.bias.map((bias, unit) => {
      let sum = bias;
      layer.weights[unit]!.forEach((weight, k) => { sum += weight * from[k]!; });
      return last ? 1 / (1 + Math.exp(-sum)) : Math.tanh(sum);
    }));
  });
  return outputs;
}

export function netOutput(net: Net, input: readonly number[]): number {
  const outputs = layerOutputs(net, input);
  return outputs[outputs.length - 1]![0]!;
}

/**
 * True when no feature can push the wrong way through any hidden unit. tanh and the
 * logistic function only rise, so this proves it for every input, not just tested ones.
 */
export function keepsRules(net: Net): boolean {
  if (net.layers.length > 2) return false;
  const [first, out] = net.layers;
  return first!.weights.every((row, j) => row.every((w, k) => w * RECALL_SIGNS[k]! * (out ? out.weights[0]![j]! : 1) >= 0));
}

/** Weights come from `node --import tsx scripts/fit.ts`, which only picks a network that keeps the rules. */
export const RECALL_MODEL: Net = {
  version: 'recall-2',
  trainedOn: 'simulated students, 2026-12',
  layers: [
    {
      weights: [
        [0.7642, -0.0131, 0.6763, 0.036, -0.5443, 0.5359],
        [-0.9102, 0.0141, -0.6232, -0.0411, 0.5801, -0.7822],
        [-0.7948, 0.0132, -0.6373, -0.0359, 0.5443, -0.5734],
        [-0.5944, 0.0105, -0.4132, -0.024, 0.3174, -0.5055],
        [-0.5798, 0.0098, -0.3284, -0.0205, 0.2804, -0.3669],
        [-0.8029, 0.0134, -0.5811, -0.0359, 0.5886, -0.5866],
      ],
      bias: [-0.6006, 0.7129, 0.6017, 0.446, 0.3436, 0.5745],
    },
    {
      weights: [
        [0.3798, -0.4249, -0.3809, -0.256, -0.222, -0.3825],
      ],
      bias: [0.1606],
    },
  ],
};

export function recallChance(events: readonly LearningEvent[], now: string, parentChances: readonly number[], model: Net = RECALL_MODEL): number | null {
  const features = recallFeatures(events, now, parentChances);
  return features === null ? null : clampChance(netOutput(model, features));
}

/** Threads parent chances through the graph, parents first. A parent with no chance counts as 0.5. */
export function recallChances(
  topics: readonly { id: string; order: number }[],
  eventsByTopic: Record<string, readonly LearningEvent[]>,
  graph: TopicGraph,
  now: string,
  model: Net = RECALL_MODEL,
): Record<string, number | null> {
  const chances: Record<string, number | null> = {};
  const sorted = [...topics].sort((a, b) => a.order - b.order || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  for (const topic of sorted) {
    const parentChances = (graph.parents[topic.id] ?? []).map((id) => chances[id] ?? 0.5);
    chances[topic.id] = recallChance(eventsByTopic[topic.id] ?? [], now, parentChances, model);
  }
  return chances;
}

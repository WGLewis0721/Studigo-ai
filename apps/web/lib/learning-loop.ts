import { orderMoves, recallChances, topicGraph, type LearningEvent, type MoveReason, type NextMove } from "@studigo/learning";
import type { LoopFacts } from "./canonical-topic-view";
import type { Topic } from "./rooms";

// ---------------------------------------------------------------------------
// One answer to "what should this student do next?", for every screen that asks.
// The map of topics, the estimate and the rules are in packages/learning. This
// file feeds them the student's saved answers and says the result in words.
// ---------------------------------------------------------------------------

const DAY = 86_400_000;

const graphOf = (topics: readonly Topic[]) =>
  topicGraph(topics.map((topic) => ({ id: topic.id, title: topic.title, objective: topic.objective, keyTerms: topic.key_terms ?? [], order: topic.order_index })));

/** The end of the test's day, so the last lap still counts as before the test. */
export function testMoment(testDate: string | null): string | null {
  const at = testDate ? Date.parse(testDate) : NaN;
  return Number.isFinite(at) ? new Date(at + DAY - 1).toISOString() : null;
}

/** The numbers each topic needs before the next step can be chosen. Worked out on every read and never saved. */
export function loopFacts(args: { topics: readonly Topic[]; history: ReadonlyMap<string, readonly LearningEvent[]>; streaks: Record<string, number>; testDate: string | null; now: string }): Record<string, LoopFacts> {
  const chances = recallChances(args.topics.map((topic) => ({ id: topic.id, order: topic.order_index })), Object.fromEntries(args.history), graphOf(args.topics), args.now);
  const testAt = testMoment(args.testDate);
  return Object.fromEntries(args.topics.map((topic) => [topic.id, { chance: chances[topic.id] ?? null, failureStreak: args.streaks[topic.id] ?? 0, testAt }]));
}

export type TopicMove = NextMove & {
  topic: Topic;
  /** For `build_first`: the topic that is stuck, which this one helps with. */
  helps: Topic | null;
};

/** Best first, one for each topic that has something to do. Null when a topic lacks its facts, so the older order is used. */
export function topicMoves(topics: readonly Topic[], blindSpots: (topicId: string) => number, now: number): TopicMove[] | null {
  if (!topics.length || !topics.every((topic) => topic.canonical?.profile && topic.canonical.loop)) return null;
  const byId = new Map(topics.map((topic) => [topic.id, topic]));
  const graph = graphOf(topics);
  const streak = (topic: Topic) => topic.canonical!.loop!.failureStreak;
  const moves = orderMoves({
    graph, now: new Date(now).toISOString(), testAt: topics[0]!.canonical!.loop!.testAt,
    topics: topics.map((topic) => ({
      id: topic.id, order: topic.order_index, profile: topic.canonical!.profile!, chance: topic.canonical!.loop!.chance,
      openBlindSpots: blindSpots(topic.id), failureStreak: streak(topic)
    }))
  });
  return moves.map((move) => ({
    ...move, topic: byId.get(move.topicId)!,
    helps: move.why === "build_first"
      ? (graph.children[move.topicId] ?? []).map((id) => byId.get(id)!).sort((a, b) => streak(b) - streak(a) || a.order_index - b.order_index)[0] ?? null
      : null
  }));
}

/** What Studigo says about a step, where the topic's own state does not already say it. */
export function moveWords(why: MoveReason, helps: Topic | null): [label: string, reason: string] | null {
  if (why === "build_first" && helps) return ["Builds up", `This one helps with ${helps.title}. Let's get it solid first.`];
  if (why === "stretch") return ["Go further", "You've got this one. Try a trickier question."];
  return null;
}

import assert from "node:assert/strict";
import test from "node:test";
import type { LearnerProfile } from "@studigo/learning";
import { blockBeats, nextPrize, proofOf, roundBeats, wonBy, type Block, type Proof, type TopicProof } from "./results";
import type { Topic } from "./rooms";

const gem = (finish: "gem" | "glow" | "prism" = "gem") => ({ skeleton: "round", palette: "ember", pattern: "plain", finish }) as const;
const topic = (id: string, over: Partial<TopicProof> = {}): TopicProof => ({ id, title: `Topic ${id}`, gem: gem(), alone: 0, has: false, lost: false, ...over });
const proof = (at: number, ...topics: TopicProof[]): Proof => ({ at, topics });

const kinds = (blocks: Block[]) => blocks.map((block) => block.kind);

test("a gem is won when the saved answers say so for the first time, and never twice", () => {
  const before = proof(1, topic("a"), topic("b", { has: true, alone: 3 })), after = proof(2, topic("a", { has: true, alone: 4 }), topic("b", { has: true, alone: 3 }));
  assert.deepEqual(wonBy(before, after, ["a"], 0).filter((block) => block.kind === "gem"), [{ kind: "gem", item: gem(), title: "Topic a" }]);
  assert.ok(!kinds(wonBy(after, { ...after, at: 3 }, ["a"], 0)).includes("gem"));
});

test("nothing is claimed while the server has not answered, except the rematches the child just saw", () => {
  const before = proof(1, topic("a"));
  assert.deepEqual(wonBy(before, null, ["a"], 2), [{ kind: "beaten", count: 2 }]);
  assert.deepEqual(wonBy(null, null, ["a"], 0), []);
});

test("a slipped topic that came back, a gem that got richer and a new gem are told apart, the new gem last", () => {
  const before = proof(1, topic("a", { has: true, lost: true }), topic("b", { has: true }), topic("c"));
  const after = proof(2, topic("a", { has: true }), topic("b", { has: true, gem: gem("glow") }), topic("c", { has: true }));
  assert.deepEqual(kinds(wonBy(before, after, ["a", "b", "c"], 1)), ["beaten", "back", "richer", "gem"]);
});

test("there are never more than four blocks, and new gems keep theirs", () => {
  const ids = ["a", "b", "c", "d", "e"], rest = topic("z"), after = proof(2, ...ids.map((id) => topic(id, { has: true, alone: 2 })), rest);
  assert.deepEqual(kinds(wonBy(proof(1, ...ids.map((id) => topic(id)), rest), after, ids, 3)), ["gem", "gem", "gem", "gem"]);
  assert.deepEqual(kinds(wonBy(proof(1, topic("a"), rest), proof(2, topic("a", { has: true, alone: 2 }), rest), ["a"], 1)), ["alone", "beaten", "gem", "next"]);
});

test("the count goes from what they had to what they have, over the whole class", () => {
  const before = proof(1, topic("a", { alone: 2 }), topic("b", { alone: 5, has: true })), after = proof(2, topic("a", { alone: 6, has: true }), topic("b", { alone: 5, has: true }));
  assert.deepEqual(wonBy(before, after, ["a"], 0)[0], { kind: "alone", from: 7, to: 11 });
  assert.ok(!kinds(wonBy(proof(1, topic("a")), proof(2, topic("a")), ["a"], 0)).includes("alone"));
});

test("what comes next is this gem, then its glow, then the next one on the trail, then nothing", () => {
  const rest = topic("z", { title: "The Supreme Court" }), next = (...topics: TopicProof[]) => nextPrize(proof(1, ...topics), ["a"]);
  assert.deepEqual([next(topic("a"), rest)!.name, next(topic("a"), rest)!.half], ["Next gem", false]);
  assert.deepEqual([next(topic("a", { alone: 1 }), rest)!.name, next(topic("a", { alone: 1 }), rest)!.half], ["Half a gem", true]);
  assert.equal(next(topic("a", { has: true }), rest)!.item.finish, "glow");
  assert.equal(next(topic("a", { has: true, gem: gem("glow") }), rest)!.how, "The Supreme Court");
  assert.equal(next(topic("a", { has: true, gem: gem("glow") })), null);
});

test("the proof is read from saved evidence in trail order, and is empty without it", () => {
  const fact = (times: number, earned = times > 0) => ({ times, earned, lastAt: null });
  const saved = (id: string, order_index: number, profile: Partial<LearnerProfile> | null) => ({ id, title: id, order_index, canonical: profile && { profile: { independent: fact(0), retained: fact(0), transfer: fact(0), assisted: fact(0), needsCheck: false, ...profile } } }) as unknown as Topic;
  assert.equal(proofOf([saved("a", 0, null)], 1), null);
  const read = proofOf([saved("b", 2, { independent: fact(3), retained: fact(1, false) }), saved("a", 1, {})], 9)!;
  assert.deepEqual(read.topics.map(({ id, alone, has }) => [id, alone, has]), [["a", 0, false], ["b", 3, true]]);
  assert.equal(read.topics[1]!.gem.finish, "glow");
});

test("the reveal is in order, waits before a gem, and is over in about six seconds at its longest", () => {
  const round = roundBeats(5), blocks = blockBeats([{ kind: "alone", from: 3, to: 7 }, { kind: "beaten", count: 1 }, { kind: "gem", item: gem(), title: "a" }, { kind: "next", item: gem(), name: "", how: "", half: false }]);
  for (const beats of [round, blocks, roundBeats(20), roundBeats(0)]) assert.deepEqual(beats.map((beat) => beat.at), beats.map((beat) => beat.at).sort((a, b) => a - b));
  assert.equal(blocks.at(-1)!.name, "keys");
  assert.ok(blocks[2]!.at - blocks[1]!.at > 600);
  assert.ok(round.at(-1)!.at + blocks.at(-1)!.at < 6200, `${round.at(-1)!.at + blocks.at(-1)!.at}`);
  assert.deepEqual(blockBeats([]).map((beat) => beat.name), ["keys"]);
});

test("a find arrives last, only the first time, and says the rematch it was about", () => {
  const before: Proof = { ...proof(1, topic("a"), topic("z")), finds: ["map"] }, after: Proof = { ...proof(2, topic("a", { has: true, alone: 2 }), topic("z")), finds: ["map", "boomerang"] };
  assert.deepEqual(wonBy(before, after, ["a"], 1).at(-2), { kind: "find", id: "boomerang" });
  assert.deepEqual(kinds(wonBy(before, after, ["a"], 1)), ["alone", "gem", "find", "next"]);
  assert.ok(kinds(wonBy(before, after, ["a"], 2)).includes("beaten"), "Two rematches are more than the find says.");
  assert.ok(!kinds(wonBy(after, { ...after, at: 3 }, ["a"], 0)).includes("find"));
  assert.ok(!kinds(wonBy(proof(1, topic("a")), after, ["a"], 0)).includes("find"), "Without what was there before, nothing is called new.");
  const beats = blockBeats([{ kind: "beaten", count: 1 }, { kind: "find", id: "jar" }]);
  assert.ok(beats[1]!.at - beats[0]!.at > 600);
});

test("something new in the closet is said once, after what won it", () => {
  const before: Proof = { ...proof(1, topic("a"), topic("z")), closet: { gems: 0, kept: 0, finds: 0 } }, after: Proof = { ...proof(2, topic("a", { has: true, alone: 2 }), topic("z")), closet: { gems: 1, kept: 0, finds: 0 } };
  assert.deepEqual(kinds(wonBy(before, after, ["a"], 0)), ["alone", "gem", "closet", "next"]);
  assert.deepEqual(wonBy(before, after, ["a"], 0)[2], { kind: "closet", part: { kind: "goggles" } });
  assert.ok(!kinds(wonBy(after, { ...after, at: 3 }, ["a"], 0)).includes("closet"));
});

import assert from "node:assert/strict";
import test from "node:test";
import type { LearnerProfile } from "@studigo/learning";
import { mapPath, padLine, padState } from "./play-map";
import type { PadState } from "./play-world";

const fact = (earned: boolean) => ({ times: earned ? 2 : 0, earned, lastAt: earned ? "2026-01-02T00:00:00.000Z" : null });
const profile = (over: Partial<LearnerProfile> = {}): LearnerProfile => ({
  stage: "unseen",
  assisted: fact(false),
  independent: fact(false),
  retained: fact(false),
  transfer: fact(false),
  needsCheck: false,
  checkAt: null,
  lastPracticedAt: null,
  ...over,
});

test("with no profile, a topic is awake once it was opened and is never called won", () => {
  assert.equal(padState(null), "asleep");
  assert.equal(padState(undefined, true), "awake");
});

test("a profile with nothing practiced is asleep", () => {
  assert.equal(padState(profile()), "asleep");
});

test("practiced, learned with help, or read is awake", () => {
  assert.equal(padState(profile({ lastPracticedAt: "2026-01-02T00:00:00.000Z" })), "awake");
  assert.equal(padState(profile({ assisted: fact(true) })), "awake");
  assert.equal(padState(profile(), true), "awake");
});

test("done alone is won, and still knowing it later is kept", () => {
  assert.equal(padState(profile({ independent: fact(true) })), "won");
  assert.equal(padState(profile({ independent: fact(true), retained: fact(true) })), "kept");
});

test("a slip beats everything else", () => {
  assert.equal(padState(profile({ independent: fact(true), retained: fact(true), needsCheck: true })), "slipped");
});

test("every state has its own line, true and short", () => {
  const states: PadState[] = ["asleep", "awake", "won", "kept", "slipped"];
  const lines = states.map((state) => padLine(state, "Civics"));
  assert.equal(new Set(lines).size, states.length);
  for (const line of lines) {
    assert.ok(line.length > 0 && line.length <= 40, line);
    assert.ok(!/[\u2014!]/.test(line), line);
  }
});

test("the trail has one spot for each topic and one for the gate, for 1 to 60 topics", () => {
  for (let count = 1; count <= 60; count += 1) {
    const spots = mapPath(count);
    assert.equal(spots.length, count + 1, `count ${count}`);
    for (let i = 1; i < spots.length; i += 1) assert.ok(spots[i].y > spots[i - 1].y, `count ${count}, spot ${i}`);
  }
});

test("no column is used three times in a row", () => {
  for (let count = 1; count <= 60; count += 1) {
    const xs = mapPath(count).map((spot) => spot.x);
    for (let i = 2; i < xs.length; i += 1) assert.ok(!(xs[i] === xs[i - 1] && xs[i] === xs[i - 2]), `count ${count}, spot ${i}`);
  }
});

test("the trail bends: from six topics on, it has pads on both sides", () => {
  const xs = mapPath(6).map((spot) => spot.x);
  assert.ok(xs.some((x) => x < 50) && xs.some((x) => x > 50));
  assert.ok(xs.every((x) => x >= 0 && x <= 100));
});

test("a count below one is one topic", () => {
  assert.deepEqual(mapPath(0), mapPath(1));
});

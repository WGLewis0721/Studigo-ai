import assert from "node:assert/strict";
import test from "node:test";
import type { LearnerProfile } from "@studigo/learning";
import { gemFor } from "./gems";
import { itemKey, skeletonsOf } from "./skins";

const fact = (earned: boolean, times = earned ? 1 : 0) => ({ earned, times, lastAt: null });
const profile = (over: Partial<LearnerProfile> = {}): LearnerProfile => ({
  stage: "independent", assisted: fact(false), independent: fact(true), retained: fact(false), transfer: fact(false), needsCheck: false, checkAt: null, lastPracticedAt: null, ...over
} as LearnerProfile);

test("a gem is won by doing it alone, not by opening or getting help", () => {
  assert.equal(gemFor("t", null), null);
  assert.equal(gemFor("t", profile({ independent: fact(false), assisted: fact(true) })), null);
  assert.ok(gemFor("t", profile()));
});

test("the shape and color stay the topic's own while the material gets richer", () => {
  const stages = [profile(), profile({ retained: fact(true) }), profile({ transfer: fact(true) })].map((p) => gemFor("topic-1", p)!);
  assert.deepEqual(stages.map((gem) => gem.finish), ["gem", "glow", "prism"]);
  assert.equal(new Set(stages.map((gem) => `${gem.skeleton}${gem.palette}`)).size, 1);
});

test("slipping never takes a gem away or makes it plainer", () => {
  assert.deepEqual(gemFor("a", profile({ needsCheck: true, retained: fact(false, 2) })), gemFor("a", profile({ retained: fact(true, 2) })));
});

test("topics spread over every shape and look different from each other", () => {
  const gems = Array.from({ length: 400 }, (_, i) => gemFor(`3f2a-${i}`, profile())!);
  assert.equal(new Set(gems.map((gem) => gem.skeleton)).size, skeletonsOf("gem").length);
  assert.ok(new Set(gems.slice(0, 12).map(itemKey)).size >= 9);
});

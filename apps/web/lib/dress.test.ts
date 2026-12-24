import { test } from "node:test";
import assert from "node:assert/strict";
import { MOVED, PIVOT, WORN, layers, looks, putOn, slotOf, takeOff } from "./dress";
import { SKINS_PER_SKELETON, skeletonsOf, type Item, type SkeletonId } from "./skins";

const item = (skeleton: SkeletonId): Item => ({ skeleton, palette: "ember", pattern: "plain", finish: "cloth" });

test("Everything on the wear shelf has a place on him, and nothing else does", () => {
  assert.deepEqual(Object.keys(WORN).sort(), [...skeletonsOf("wear")].sort());
  assert.equal(slotOf("lantern"), null);
});

test("A hat replaces the crown and leaves the boots on", () => {
  const outfit = putOn(putOn(putOn([], item("crown")), item("boots")), item("explorer"));
  assert.deepEqual(outfit.map((worn) => worn.skeleton).sort(), ["boots", "explorer"]);
  assert.deepEqual(takeOff(outfit, "boots").map((worn) => worn.skeleton), ["explorer"]);
  assert.deepEqual(putOn(outfit, item("lantern")), outfit, "a lantern is not clothing");
});

test("The cape is drawn first and the gloves last", () => {
  assert.deepEqual(layers([item("gloves"), item("glasses"), item("cape"), item("goggles")]).map((worn) => worn.skeleton), ["cape", "glasses", "goggles", "gloves"]);
});

test("Every place is on the picture, and a pair uses both halves", () => {
  for (const worn of Object.values(WORN)) for (const spot of worn!.spots) {
    const [x, y] = PIVOT[spot.on];
    assert.ok(x > spot.left && x < spot.left + spot.size, `${worn!.slot} is centered on its place`);
    assert.ok(y > spot.top - 10 && y < spot.top + spot.size + 25);
  }
  for (const id of ["gloves", "boots"] as const) assert.deepEqual(WORN[id]!.spots.map((spot) => spot.half), ["left", "right"]);
  for (const pose of Object.values(MOVED)) for (const move of Object.values(pose)) assert.ok(Math.abs(move.x) < 40 && Math.abs(move.y) < 40);
});

test("Mixing slots gives more looks than anyone could ever try", () => {
  assert.ok(looks(SKINS_PER_SKELETON) > 10n ** 24n);
});

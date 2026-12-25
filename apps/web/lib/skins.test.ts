import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import test from "node:test";
import { FINISHES, PALETTES, PATTERNS, SKELETONS, SKINS_PER_SKELETON, itemKey, itemName, paintSkin, readItem, skeletonsOf, type FinishId, type Item, type PaletteId, type PatternId } from "./skins";

const every: Item[] = SKELETONS.flatMap((skeleton) => (Object.keys(PALETTES) as PaletteId[]).flatMap((palette) => (Object.keys(PATTERNS) as PatternId[]).flatMap((pattern) => (Object.keys(FINISHES) as FinishId[]).map((finish) => ({ skeleton, palette, pattern, finish })))));

test("a few drawings make tens of thousands of different items, and no two share a name", () => {
  assert.ok(every.length > 60_000);
  assert.equal(every.length, SKELETONS.length * SKINS_PER_SKELETON);
  assert.equal(new Set(every.map(itemKey)).size, every.length);
  assert.equal(new Set(every.map(itemName)).size, every.length);
});

test("a saved key reads back, and an unknown one is null", () => {
  for (const item of every.slice(0, 200)) assert.deepEqual(readItem(itemKey(item)), item);
  for (const bad of ["", "goggles", "goggles:ember:plain", "sofa:ember:plain:gloss", "toString:ember:plain:gloss", "goggles:ember:plain:gloss:x", "goggles:constructor:plain:gloss", "goggles:ember:toString:gloss"]) assert.equal(readItem(bad), null, bad);
});

const flat = new Uint8ClampedArray([211, 30, 30, 255, 30, 148, 40, 255, 30, 60, 204, 255, 200, 20, 20, 0]);

test("each marker color becomes its part of the palette, and nothing else changes", () => {
  const out = paintSkin(flat, 4, 1, { palette: "ember", pattern: "plain", finish: "gloss" });
  const near = (at: number, want: number[]) => want.forEach((value, c) => assert.ok(Math.abs(out[at * 4 + c] - value) < 22, `${at}:${c} is ${out[at * 4 + c]}, wanted ${value}`));
  near(0, [255, 122, 47]); near(1, [91, 42, 134]); near(2, [25, 205, 182]);
  assert.deepEqual([out[3], out[7], out[11], out[15]], [255, 255, 255, 0]);
});

test("painting is repeatable and leaves the drawing alone", () => {
  const before = flat.slice(), skin = { palette: "reef", pattern: "zigzag", finish: "metal" } as const;
  assert.deepEqual(paintSkin(flat, 4, 1, skin), paintSkin(flat, 4, 1, skin));
  assert.deepEqual(flat, before);
});

test("every pattern stays between none and all of the second color", () => {
  for (const { at } of Object.values(PATTERNS)) for (let u = 0; u < 1; u += 0.031) for (let v = 0; v < 1; v += 0.037) { const mix = at(u, v); assert.ok(mix >= 0 && mix <= 1); }
});

test("every skeleton has its drawing and exactly one place it belongs", () => {
  for (const id of SKELETONS) assert.ok(existsSync(new URL(`../public/play/bases/${id}.webp`, import.meta.url)), id);
  assert.equal(skeletonsOf("wear").length + skeletonsOf("isle").length + skeletonsOf("gem").length, SKELETONS.length);
});

test("every finish keeps the drawing's outline and stays paintable", () => {
  for (const finish of Object.keys(FINISHES) as FinishId[]) {
    const out = paintSkin(flat, 4, 1, { palette: "galaxy", pattern: "bolts", finish });
    assert.deepEqual([out[3], out[7], out[11], out[15]], [255, 255, 255, 0]);
    assert.ok(out.slice(0, 3).some((value) => value > 20), finish);
  }
});

test("a white highlight never turns into a dark speck", () => {
  const white = new Uint8ClampedArray([255, 255, 255, 255, 250, 249, 251, 255]);
  for (const finish of Object.keys(FINISHES) as FinishId[]) {
    const out = paintSkin(white, 2, 1, { palette: "ember", pattern: "plain", finish });
    assert.ok(out[0] > 200 && out[4] > 200, `${finish}: ${out[0]}, ${out[4]}`);
  }
});

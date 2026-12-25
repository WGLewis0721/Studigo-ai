import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import test from "node:test";
import { COLORS, FIRST, MARKS, NEXT, STUFFS, WEARABLE, mayWear, newest, partItem, partWords, readWorn, shelves, type ClosetCounts } from "./closet";
import { gearSkin } from "./gear";
import { FINISHES, PALETTES, PATTERNS, itemKey } from "./skins";

const at = (gems: number, kept = 0, finds = 0): ClosetCounts => ({ gems, kept, finds });

test("the goggles come with the first gem, in one look", () => {
  assert.equal(shelves(at(0)).goggles, false);
  assert.equal(mayWear(FIRST, at(0, 9, 8)), false);
  assert.equal(mayWear(FIRST, at(1)), true);
  const { palettes, patterns, finishes, more } = shelves(at(1));
  assert.deepEqual([palettes, patterns, finishes], [["ember"], ["plain"], ["gloss"]]);
  assert.deepEqual(more, { palette: true, pattern: true, finish: true });
});

test("gems open colors, remembering opens patterns, and finds open materials", () => {
  assert.equal(shelves(at(4)).palettes.length, 4);
  assert.equal(shelves(at(1, 3)).patterns.length, 4);
  assert.equal(shelves(at(1, 0, 2)).finishes.length, 3);
  assert.ok(!mayWear({ ...FIRST, palette: "reef" }, at(1)) && mayWear({ ...FIRST, palette: "reef" }, at(2)));
  assert.ok(!mayWear({ ...FIRST, pattern: "zigzag" }, at(9)) && mayWear({ ...FIRST, pattern: "zigzag" }, at(1, 1)));
  assert.ok(!mayWear({ ...FIRST, finish: "metal" }, at(9, 9)) && mayWear({ ...FIRST, finish: "metal" }, at(1, 0, 1)));
});

test("everything can be opened, nothing twice, and the shelf then says so", () => {
  assert.deepEqual([...COLORS].sort(), Object.keys(PALETTES).sort());
  assert.deepEqual([...MARKS].sort(), Object.keys(PATTERNS).sort());
  assert.deepEqual([...STUFFS].sort(), Object.keys(FINISHES).sort());
  assert.deepEqual(shelves(at(99, 99, 8)).more, { palette: false, pattern: false, finish: false });
});

test("more never closes anything", () => {
  for (let n = 0; n < 24; n += 1) {
    const now = shelves(at(n, n, n)), then = shelves(at(n + 1, n + 1, n + 1));
    for (const key of ["palettes", "patterns", "finishes"] as const) assert.deepEqual(then[key].slice(0, now[key].length), now[key]);
  }
});

test("one new thing is shown after a round, the best one", () => {
  assert.equal(newest(at(2, 1, 1), at(2, 1, 1)), null);
  assert.deepEqual(newest(at(0), at(1)), { kind: "goggles" });
  assert.deepEqual(newest(at(1), at(2)), { kind: "palette", id: "reef" });
  assert.deepEqual(newest(at(1), at(2, 1)), { kind: "pattern", id: "zigzag" });
  assert.deepEqual(newest(at(1), at(2, 1, 1)), { kind: "finish", id: "metal" });
  assert.equal(newest(at(30), at(31)), null, "There are no more colors to open.");
  assert.equal(partItem({ kind: "pattern", id: "zigzag" }).pattern, "zigzag");
  assert.equal(partWords({ kind: "palette", id: "reef" }).name, "Reef");
});

test("a saved look is read again, and only a solid piece can be worn", () => {
  assert.deepEqual(readWorn(itemKey(FIRST)), FIRST);
  for (const bad of [null, undefined, 7, "", "crown:ember:plain:gloss", "goggles:ember:plain", "goggles:gold:plain:gloss", { skeleton: "goggles" }]) assert.equal(readWorn(bad), null);
  for (const name of WEARABLE) assert.ok(existsSync(new URL(`../public/mascot/character/gear/${name}.glb`, import.meta.url)), name);
});

test("a solid piece takes the skin's own colors and pattern, and each material is its own", () => {
  const skin = gearSkin({ palette: "reef", pattern: "stripes", finish: "metal" });
  assert.equal(skin.main, PALETTES.reef.main);
  assert.equal(skin.pattern, PATTERNS.stripes.at);
  assert.equal(gearSkin(FIRST).pattern, undefined);
  assert.equal(new Set(STUFFS.map((finish) => JSON.stringify(gearSkin({ ...FIRST, finish }).finish))).size, STUFFS.length);
});

test("what he says about the next one is short, and promises nothing by chance or by hurry", () => {
  for (const line of Object.values(NEXT)) assert.ok(line.length <= 56 && !/luck|random|hurry|today|buy|\$/i.test(line), line);
});

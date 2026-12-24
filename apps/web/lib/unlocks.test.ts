import assert from "node:assert/strict";
import test from "node:test";
import { FINISHES, PALETTES, PATTERNS, SKELETONS, itemKey, skeletonsOf, type FinishId, type Item, type PaletteId, type PatternId } from "./skins";
import { canMake, opened, shelf, unlocked, wonLine, type Counts, type Part } from "./unlocks";

const none: Counts = { own: 0, still: 0, somewhere: 0 };
const all: Counts = { own: 99, still: 99, somewhere: 99 };
const shapes = SKELETONS.filter((id) => skeletonsOf("wear").includes(id) || skeletonsOf("isle").includes(id));
const gems = skeletonsOf("gem");
const ids = (parts: Array<{ id: string }>) => parts.map((part) => part.id);

function allParts(counts: Counts): Part[] {
  const u = unlocked(counts);
  return [...u.items, ...u.palettes, ...u.patterns, ...u.finishes];
}
const openKeys = (counts: Counts) => allParts(counts).filter((part) => part.open).map((part) => `${part.kind}:${part.id}`);
const openShapes = (counts: Counts) => unlocked(counts).items.filter((item) => item.open).map((item) => item.id);

test("with no stamps, only the starting palette, pattern and material are open and no shape is", () => {
  const u = unlocked(none);
  assert.deepEqual(openShapes(none), []);
  assert.deepEqual(ids(u.palettes.filter((part) => part.open)), ["ember"]);
  assert.deepEqual(ids(u.patterns.filter((part) => part.open)), ["plain"]);
  assert.deepEqual(ids(u.finishes.filter((part) => part.open)), ["cloth"]);
});

test("every wear and island shape is listed once, in the same order, and no gem is", () => {
  const u = unlocked(none);
  assert.deepEqual(ids(u.items), shapes);
  assert.equal(u.items.length, 24);
  for (const gem of gems) assert.ok(!ids(u.items).includes(gem), gem);
  assert.deepEqual(ids(u.palettes), Object.keys(PALETTES));
  assert.deepEqual(ids(u.patterns), Object.keys(PATTERNS));
  assert.deepEqual(ids(u.finishes), Object.keys(FINISHES));
});

test("each shape opens at the count it was given", () => {
  assert.deepEqual(openShapes({ own: 1, still: 1, somewhere: 1 }), ["goggles", "scarf", "backpack"]);
  assert.deepEqual(openShapes({ own: 3, still: 3, somewhere: 3 }), ["goggles", "headphones", "explorer", "scarf", "crystal", "backpack", "gloves", "lantern", "pinwheel"]);
  assert.deepEqual(openShapes({ own: 0, still: 0, somewhere: 6 }), ["crystal", "backpack", "sash", "tailring", "gloves", "hoverboard"]);
  assert.equal(openShapes({ own: 20, still: 0, somewhere: 0 }).includes("jetpack"), true);
  assert.equal(openShapes({ own: 19, still: 0, somewhere: 0 }).includes("jetpack"), false);
});

test("each own stamp opens the next palette, each still the next pattern, each somewhere the next material", () => {
  const openCount = (counts: Counts) => {
    const u = unlocked(counts);
    return { palettes: u.palettes.filter((part) => part.open).length, patterns: u.patterns.filter((part) => part.open).length, finishes: u.finishes.filter((part) => part.open).length };
  };
  assert.deepEqual(openCount(none), { palettes: 1, patterns: 1, finishes: 1 });
  assert.deepEqual(openCount({ own: 2, still: 3, somewhere: 1 }), { palettes: 3, patterns: 4, finishes: 2 });
  assert.deepEqual(openCount({ own: 19, still: 13, somewhere: 6 }), { palettes: 20, patterns: 14, finishes: 7 });
});

test("a closed part says how to win it, and how many it has and needs", () => {
  const goggles = unlocked(none).items.find((item) => item.id === "goggles")!;
  assert.deepEqual({ open: goggles.open, have: goggles.have, need: goggles.need, how: goggles.how }, { open: false, have: 0, need: 1, how: "Get 1 topic right on your own." });
  const visor = unlocked({ own: 5, still: 0, somewhere: 0 }).items.find((item) => item.id === "visor")!;
  assert.deepEqual({ have: visor.have, need: visor.need, how: visor.how }, { have: 5, need: 8, how: "Get 8 topics right on your own." });
  const cape = unlocked({ own: 0, still: 1, somewhere: 0 }).items.find((item) => item.id === "cape")!;
  assert.equal(cape.how, "Still know 8 topics after a night away.");
  const crystal = unlocked({ own: 0, still: 0, somewhere: 2 }).items.find((item) => item.id === "crystal")!;
  assert.equal(crystal.how, "Use 3 topics on a kind of question you have not seen.");
});

test("shape names read in plain words with a capital letter", () => {
  const names = Object.fromEntries(unlocked(all).items.map((item) => [item.id, item.name]));
  assert.equal(names.goggles, "Goggles");
  assert.equal(names.explorer, "Explorer hat");
  assert.equal(names.visor, "Helmet");
});

test("an open part has no how-to line, and its count never shows past what it needs", () => {
  for (const part of allParts({ own: 40, still: 0, somewhere: 0 })) {
    if (part.open) assert.equal(part.how, null, part.id);
    assert.ok(part.have <= part.need, part.id);
  }
});

test("every closed part's line names the number it takes", () => {
  for (const counts of [none, { own: 2, still: 2, somewhere: 2 }, { own: 7, still: 6, somewhere: 3 }]) {
    for (const part of allParts(counts)) {
      if (!part.open) assert.ok(part.how?.includes(`${part.need} `), `${part.id}: ${part.how}`);
    }
  }
});

test("more stamps never close something that was open", () => {
  const steps: Counts[] = [none, { own: 1, still: 0, somewhere: 0 }, { own: 3, still: 1, somewhere: 0 }, { own: 8, still: 8, somewhere: 3 }, { own: 12, still: 12, somewhere: 6 }, all];
  for (let i = 1; i < steps.length; i += 1) {
    const now = new Set(openKeys(steps[i]));
    for (const key of openKeys(steps[i - 1])) assert.ok(now.has(key), `${key} closed again at step ${i}`);
  }
});

test("counts beyond the end are fine, and every part is open at the top", () => {
  assert.ok(allParts(all).every((part) => part.open));
  assert.equal(unlocked(all).palettes.length, 20);
  assert.equal(unlocked(all).patterns.length, 14);
  assert.equal(unlocked(all).finishes.length, 7);
});

test("negative and missing counts are read as none", () => {
  assert.deepEqual(openKeys({ own: -4, still: Number.NaN, somewhere: 0 }), openKeys(none));
});

test("what opens between two counts comes in one steady order", () => {
  const found = opened(none, { own: 3, still: 3, somewhere: 0 }).map((part) => `${part.kind}:${part.id}`);
  assert.deepEqual(found, [
    "item:goggles", "item:headphones", "item:explorer", "item:scarf", "item:lantern", "item:pinwheel",
    "palette:reef", "palette:midnight", "palette:berry",
    "pattern:zigzag", "pattern:stripes", "pattern:dots"
  ]);
  assert.deepEqual(opened(all, all), []);
  assert.deepEqual(opened(none, none), []);
});

test("what opens was closed before, and the same counts always give the same answer", () => {
  const before: Counts = { own: 2, still: 1, somewhere: 0 }, after: Counts = { own: 5, still: 4, somewhere: 2 };
  const first = opened(before, after);
  assert.deepEqual(first, opened(before, after));
  const wasOpen = new Set(openKeys(before));
  for (const part of first) {
    assert.ok(part.open);
    assert.ok(!wasOpen.has(`${part.kind}:${part.id}`), part.id);
  }
});

test("the line for a part that just opened is true for the count it took", () => {
  const reef = opened(none, { own: 1, still: 0, somewhere: 0 }).find((part) => part.kind === "palette")!;
  assert.equal(wonLine(reef), "You got 1 topic right on your own.");
  const gloss = opened(none, { own: 0, still: 0, somewhere: 1 }).find((part) => part.kind === "finish")!;
  assert.equal(wonLine(gloss), "You used 1 topic on a kind of question you had not seen.");
  assert.equal(wonLine(unlocked(none).palettes[0]), "It was open from the start.");
});

test("a shelf shows what is open, then only the next two closed shapes with the fewest topics to go", () => {
  const ids2 = (which: "wear" | "isle", counts: Counts) => shelf(which, counts).map((part) => part.id);
  assert.deepEqual(ids2("wear", none), ["goggles", "scarf"]);
  assert.deepEqual(ids2("isle", none), ["lantern", "pinwheel"]);
  assert.deepEqual(ids2("wear", { own: 1, still: 0, somewhere: 0 }), ["goggles", "scarf", "backpack"]);
  const closedOnShelf = shelf("wear", { own: 5, still: 0, somewhere: 0 }).filter((part) => !part.open);
  assert.equal(closedOnShelf.length, 2);
  assert.ok(shelf("isle", all).every((part) => part.open));
  assert.ok(shelf("wear", all).every((part) => part.open));
});

test("a shelf only holds shapes of its own kind", () => {
  const wear = new Set(skeletonsOf("wear")), isle = new Set(skeletonsOf("isle"));
  assert.ok(shelf("wear", all).every((part) => wear.has(part.id)));
  assert.ok(shelf("isle", all).every((part) => isle.has(part.id)));
  assert.equal(shelf("wear", all).length + shelf("isle", all).length, 24);
});

test("a look can be made only from open parts, and never from a gem", () => {
  const goggles = { skeleton: "goggles", palette: "ember", pattern: "plain", finish: "cloth" } as const;
  assert.equal(canMake(goggles, none), false);
  assert.equal(canMake(goggles, { own: 1, still: 0, somewhere: 0 }), true);
  assert.equal(canMake({ ...goggles, palette: "reef" }, none), false);
  assert.equal(canMake({ ...goggles, palette: "reef" }, { own: 1, still: 0, somewhere: 0 }), true);
  assert.equal(canMake({ ...goggles, pattern: "stripes" }, { own: 9, still: 1, somewhere: 0 }), false);
  assert.equal(canMake({ ...goggles, finish: "gloss" }, { own: 9, still: 0, somewhere: 0 }), false);
  assert.equal(canMake({ ...goggles, skeleton: "visor" }, { own: 7, still: 0, somewhere: 0 }), false);
  assert.equal(canMake({ ...goggles, skeleton: "visor" }, { own: 8, still: 0, somewhere: 0 }), true);
  for (const gem of gems) assert.equal(canMake({ ...goggles, skeleton: gem }, all), false, gem);
});

test("every look is makeable once everything is open, and none is before anything is", () => {
  const looks: Item[] = shapes.flatMap((skeleton) => (Object.keys(PALETTES) as PaletteId[]).flatMap((palette) => (Object.keys(PATTERNS) as PatternId[]).flatMap((pattern) => (Object.keys(FINISHES) as FinishId[]).map((finish) => ({ skeleton, palette, pattern, finish })))));
  assert.equal(looks.length, 24 * 20 * 14 * 7);
  assert.ok(looks.every((look) => canMake(look, all)));
  assert.ok(looks.every((look) => !canMake(look, none)));
  assert.equal(new Set(looks.map(itemKey)).size, looks.length);
});

test("a made-up id is never a look", () => {
  assert.equal(canMake({ skeleton: "dragon", palette: "ember", pattern: "plain", finish: "cloth" } as unknown as Item, all), false);
  assert.equal(canMake({ skeleton: "goggles", palette: "constructor", pattern: "plain", finish: "cloth" } as unknown as Item, all), false);
  assert.equal(canMake({ skeleton: "goggles", palette: "ember", pattern: "toString", finish: "cloth" } as unknown as Item, all), false);
  assert.equal(canMake({ skeleton: "__proto__", palette: "ember", pattern: "plain", finish: "cloth" } as unknown as Item, all), false);
});

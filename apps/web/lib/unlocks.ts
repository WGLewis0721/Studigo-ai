import { FINISHES, PALETTES, PATTERNS, SKELETONS, skeletonName, skeletonsOf, type FinishId, type Item, type PaletteId, type PatternId, type SkeletonId } from "./skins";

/** The same three stamps as `STAMPS` in packages/learning/src/rewards.ts, which the package index does not export. */
export type Stamp = "own" | "still" | "somewhere";
export type Counts = Record<Stamp, number>;
export type Shelf = "wear" | "isle";

type Rule = { stamp: Stamp; need: number };
export type Gate<K extends string, I extends string> = Rule & {
  kind: K;
  id: I;
  name: string;
  have: number;
  open: boolean;
  /** One true sentence on how to win it. Null once it is open. */
  how: string | null;
};
export type Part = Gate<"item", ShapeId> | Gate<"palette", PaletteId> | Gate<"pattern", PatternId> | Gate<"finish", FinishId>;
export type Unlocks = {
  items: Gate<"item", ShapeId>[];
  palettes: Gate<"palette", PaletteId>[];
  patterns: Gate<"pattern", PatternId>[];
  finishes: Gate<"finish", FinishId>[];
};

/** Shapes a topic wins: what he wears and what stands on his island. Gems are won another way, so they are not here. */
const SHAPE_RULE = {
  goggles: { stamp: "own", need: 1 },
  pinwheel: { stamp: "own", need: 2 },
  explorer: { stamp: "own", need: 3 },
  banner: { stamp: "own", need: 4 },
  glasses: { stamp: "own", need: 5 },
  kite: { stamp: "own", need: 6 },
  visor: { stamp: "own", need: 8 },
  balloon: { stamp: "own", need: 10 },
  boots: { stamp: "own", need: 12 },
  jetpack: { stamp: "own", need: 20 },
  scarf: { stamp: "still", need: 1 },
  lantern: { stamp: "still", need: 2 },
  headphones: { stamp: "still", need: 3 },
  shield: { stamp: "still", need: 4 },
  beret: { stamp: "still", need: 5 },
  chest: { stamp: "still", need: 6 },
  cape: { stamp: "still", need: 8 },
  crown: { stamp: "still", need: 12 },
  backpack: { stamp: "somewhere", need: 1 },
  gloves: { stamp: "somewhere", need: 2 },
  crystal: { stamp: "somewhere", need: 3 },
  sash: { stamp: "somewhere", need: 4 },
  hoverboard: { stamp: "somewhere", need: 5 },
  tailring: { stamp: "somewhere", need: 6 }
} as const satisfies Partial<Record<SkeletonId, Rule>>;
type ShapeId = keyof typeof SHAPE_RULE;

const SHAPE_IDS = SKELETONS.filter((id): id is ShapeId => Object.hasOwn(SHAPE_RULE, id));
const SHELF: Record<Shelf, Set<string>> = { wear: new Set(skeletonsOf("wear")), isle: new Set(skeletonsOf("isle")) };

/** The first of each table is open from the start. Each next one needs one more stamp of its kind. */
function inOrder<T extends string>(ids: T[], stamp: Stamp): Record<T, Rule> {
  return Object.fromEntries(ids.map((id, need) => [id, { stamp, need }])) as Record<T, Rule>;
}
const PALETTE_IDS = Object.keys(PALETTES) as PaletteId[];
const PATTERN_IDS = Object.keys(PATTERNS) as PatternId[];
const FINISH_IDS = Object.keys(FINISHES) as FinishId[];
const PALETTE_RULE = inOrder(PALETTE_IDS, "own");
const PATTERN_RULE = inOrder(PATTERN_IDS, "still");
const FINISH_RULE = inOrder(FINISH_IDS, "somewhere");

const topics = (n: number) => (n === 1 ? "topic" : "topics");
const HOW: Record<Stamp, (n: number) => string> = {
  own: (n) => `Get ${n} ${topics(n)} right on your own.`,
  still: (n) => `Still know ${n} ${topics(n)} after a night away.`,
  somewhere: (n) => `Use ${n} ${topics(n)} on a kind of question you have not seen.`
};
const WON: Record<Stamp, (n: number) => string> = {
  own: (n) => `You got ${n} ${topics(n)} right on your own.`,
  still: (n) => `You still knew ${n} ${topics(n)} after a night away.`,
  somewhere: (n) => `You used ${n} ${topics(n)} on a kind of question you had not seen.`
};

const count = (counts: Counts, stamp: Stamp) => Math.max(0, counts[stamp] || 0);
const isOpen = (rule: Rule, counts: Counts) => count(counts, rule.stamp) >= rule.need;
const ruleOf = (table: object, id: string): Rule | undefined => (Object.hasOwn(table, id) ? (table as Record<string, Rule>)[id] : undefined);
const title = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

function gate<K extends string, I extends string>(kind: K, id: I, name: string, rule: Rule, counts: Counts): Gate<K, I> {
  const have = count(counts, rule.stamp), open = have >= rule.need;
  return { kind, id, name, stamp: rule.stamp, need: rule.need, have: Math.min(have, rule.need), open, how: open ? null : HOW[rule.stamp](rule.need) };
}

/** Every part of the closet, open or not, in the same order every time. */
export function unlocked(counts: Counts): Unlocks {
  return {
    items: SHAPE_IDS.map((id) => gate("item", id, title(skeletonName(id)), SHAPE_RULE[id], counts)),
    palettes: PALETTE_IDS.map((id) => gate("palette", id, PALETTES[id].name, PALETTE_RULE[id], counts)),
    patterns: PATTERN_IDS.map((id) => gate("pattern", id, PATTERNS[id].name, PATTERN_RULE[id], counts)),
    finishes: FINISH_IDS.map((id) => gate("finish", id, FINISHES[id].name, FINISH_RULE[id], counts))
  };
}

/** One shelf as the closet shows it: every open shape in order, then the next `next` closed ones with fewest topics to go. */
export function shelf(which: Shelf, counts: Counts, next = 2): Gate<"item", ShapeId>[] {
  const parts = unlocked(counts).items.filter((part) => SHELF[which].has(part.id));
  const open = parts.filter((part) => part.open);
  const closed = parts.filter((part) => !part.open).sort((a, b) => a.need - a.have - (b.need - b.have)).slice(0, next);
  return [...open, ...closed];
}

const flatten = (unlocks: Unlocks): Part[] => [...unlocks.items, ...unlocks.palettes, ...unlocks.patterns, ...unlocks.finishes];
const partKey = (part: Part) => `${part.kind}:${part.id}`;

/** What is open after `after` that was not open with `before`: shapes, then colors, patterns and materials. */
export function opened(before: Counts, after: Counts): Part[] {
  const was = new Set(flatten(unlocked(before)).filter((part) => part.open).map(partKey));
  return flatten(unlocked(after)).filter((part) => part.open && !was.has(partKey(part)));
}

/** A gem is never a look here, and neither is anything the closet does not list. */
export function canMake({ skeleton, palette, pattern, finish }: Item, counts: Counts): boolean {
  const rules = [ruleOf(SHAPE_RULE, skeleton), ruleOf(PALETTE_RULE, palette), ruleOf(PATTERN_RULE, pattern), ruleOf(FINISH_RULE, finish)];
  return rules.every((rule) => rule !== undefined && isOpen(rule, counts));
}

/** One true line on how a part was won, for the moment it opens. */
export function wonLine(part: Part): string {
  return part.need === 0 ? "It was open from the start." : WON[part.stamp](part.need);
}

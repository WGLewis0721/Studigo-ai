// What a child can put on Studigo, and how each part opens. Worked out from saved answers. No React and no clock in here.
import { FINISHES, PALETTES, PATTERNS, readItem, type FinishId, type Item, type PaletteId, type PatternId } from "./skins";

/** Pieces that are solid and fitted to his own body, in public/mascot/character/gear/. A drawing can't be worn. */
export const WEARABLE = ["goggles"] as const;
export type Wearable = (typeof WEARABLE)[number];
export type Worn = Item & { skeleton: Wearable };

/** What opens things: topics done alone, topics still known on another day, and what has turned up on the wall. */
export type ClosetCounts = { gems: number; kept: number; finds: number };

export const COLORS = Object.keys(PALETTES) as PaletteId[];
export const MARKS = Object.keys(PATTERNS) as PatternId[];
export const STUFFS = ["gloss", "metal", "stone", "glow", "gem", "prism", "cloth"] as const satisfies readonly FinishId[];
export const FIRST: Worn = { skeleton: "goggles", palette: "ember", pattern: "plain", finish: "gloss" };

export type Shelves = {
  /** The goggles come with the first gem. */
  goggles: boolean;
  palettes: PaletteId[]; patterns: PatternId[]; finishes: FinishId[];
  /** Whether there is another one to open. */
  more: Record<Choice, boolean>;
};
export type Choice = "palette" | "pattern" | "finish";

const first = <T,>(all: readonly T[], open: number): T[] => all.slice(0, Math.max(1, open));

/** One more color for each gem, one more pattern for each topic that lasted, one more material for each find. */
export function shelves({ gems, kept, finds }: ClosetCounts): Shelves {
  const palettes = first(COLORS, gems), patterns = first(MARKS, kept + 1), finishes = first(STUFFS, finds + 1);
  return { goggles: gems > 0, palettes, patterns, finishes, more: { palette: palettes.length < COLORS.length, pattern: patterns.length < MARKS.length, finish: finishes.length < STUFFS.length } };
}

/** How the next one opens, in his words. */
export const NEXT: Record<Choice, string> = {
  palette: "A new color comes with your next gem.",
  pattern: "New pattern? Still know a topic on another day.",
  finish: "That one comes when something turns up on your wall."
};

export function readWorn(value: unknown): Worn | null {
  const item = typeof value === "string" ? readItem(value) : null;
  return item && (WEARABLE as readonly string[]).includes(item.skeleton) ? item as Worn : null;
}

export function mayWear(item: Worn, counts: ClosetCounts): boolean {
  const open = shelves(counts);
  return open.goggles && open.palettes.includes(item.palette) && open.patterns.includes(item.pattern) && open.finishes.includes(item.finish);
}

export type Opened = { kind: "goggles" } | { kind: "palette"; id: PaletteId } | { kind: "pattern"; id: PatternId } | { kind: "finish"; id: FinishId };

/** The best thing that opened between two moments. One is enough to go and look. */
export function newest(before: ClosetCounts, after: ClosetCounts): Opened | null {
  const was = shelves(before), now = shelves(after);
  if (now.goggles && !was.goggles) return { kind: "goggles" };
  if (now.finishes.length > was.finishes.length) return { kind: "finish", id: now.finishes.at(-1)! };
  if (now.patterns.length > was.patterns.length) return { kind: "pattern", id: now.patterns.at(-1)! };
  if (now.palettes.length > was.palettes.length) return { kind: "palette", id: now.palettes.at(-1)! };
  return null;
}

/** An opened part as a thing he can have on, to paint its picture from. */
export const partItem = (part: Opened): Worn => part.kind === "goggles" ? FIRST : { ...FIRST, [part.kind]: part.id };

export function partWords(part: Opened): { name: string; note: string } {
  if (part.kind === "goggles") return { name: "Goggles", note: "In your closet now" };
  if (part.kind === "palette") return { name: PALETTES[part.id].name, note: "New goggles color" };
  if (part.kind === "pattern") return { name: PATTERNS[part.id].name, note: "New goggles pattern" };
  return { name: FINISHES[part.id].name, note: "New goggles material" };
}

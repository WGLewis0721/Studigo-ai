import { skeletonsOf, type Item, type SkeletonId } from "./skins";

/**
 * How he wears things. Every place is in percent of the square his standing picture fills.
 * `half` uses one side of a drawing that holds a pair, so each glove finds its own hand.
 */
export type Place = "head" | "eyes" | "torso" | "handL" | "handR" | "footL" | "footR" | "tail";
export type Spot = { on: Place; left: number; top: number; size: number; /** Height, when it is not as tall as it is wide. */ tall?: number; turn?: number; half?: "left" | "right" };
export type WornSlot = "head" | "eyes" | "neck" | "back" | "chest" | "hands" | "feet" | "tail";
/** `cut` hides the part of a drawing that would cover his eyes: thin lenses, or the pads inside the headphones. */
type Worn = { slot: WornSlot; behind?: true; cut?: "lenses" | "pads"; spots: readonly Spot[] };

export const WORN: Partial<Record<SkeletonId, Worn>> = {
  goggles: { slot: "head", spots: [{ on: "head", left: 32, top: -0.5, size: 36 }] },
  headphones: { slot: "head", cut: "pads", spots: [{ on: "head", left: 20.6, top: -1, size: 60, tall: 47 }] },
  explorer: { slot: "head", spots: [{ on: "head", left: 27.5, top: -14, size: 45 }] },
  visor: { slot: "head", spots: [{ on: "head", left: 31, top: -7, size: 38 }] },
  beret: { slot: "head", spots: [{ on: "head", left: 32, top: -3, size: 37, turn: -6 }] },
  crown: { slot: "head", spots: [{ on: "head", left: 34.5, top: 0.5, size: 31 }] },
  glasses: { slot: "eyes", cut: "lenses", spots: [{ on: "eyes", left: 34, top: 20.5, size: 32 }] },
  scarf: { slot: "neck", spots: [{ on: "torso", left: 34, top: 42.5, size: 32 }] },
  sash: { slot: "chest", spots: [{ on: "torso", left: 31, top: 44.5, size: 39 }] },
  cape: { slot: "back", behind: true, spots: [{ on: "torso", left: 19, top: 38, size: 62 }] },
  backpack: { slot: "back", behind: true, spots: [{ on: "torso", left: 22, top: 37, size: 56 }] },
  jetpack: { slot: "back", behind: true, spots: [{ on: "torso", left: 19, top: 38, size: 62 }] },
  gloves: { slot: "hands", spots: [{ on: "handL", left: 26.5, top: 60, size: 27, half: "left" }, { on: "handR", left: 49, top: 60, size: 27, half: "right" }] },
  boots: { slot: "feet", spots: [{ on: "footL", left: 28.8, top: 70.5, size: 33, half: "left" }, { on: "footR", left: 38.4, top: 70.5, size: 33, half: "right" }] },
  tailring: { slot: "tail", spots: [{ on: "tail", left: 16.6, top: 53, size: 15, turn: -30 }] }
};

/** The point each place turns around, in his standing picture. */
export const PIVOT: Record<Place, readonly [number, number]> = {
  head: [50, 30], eyes: [50, 35.4], torso: [50, 62], handL: [33.5, 74], handR: [69, 74], footL: [36.5, 93], footR: [63.5, 93], tail: [24, 60]
};

export type FigurePose = "center" | "celebrate" | "read" | "wave";
type Move = { x: number; y: number; turn?: number; scale?: number };
/** Where each place went in his other pictures. */
export const MOVED: Record<Exclude<FigurePose, "center">, Partial<Record<Place, Move>>> = {
  celebrate: {
    head: { x: -3.8, y: 1.2, turn: -8, scale: 0.97 }, eyes: { x: -3, y: 0.9, turn: -8, scale: 0.97 }, torso: { x: 2, y: -1, turn: -3 },
    handL: { x: -6, y: -31, turn: 135 }, handR: { x: 0, y: -35, turn: -135 }, footL: { x: 2.5, y: -4, turn: 5 }, footR: { x: -10, y: 0, turn: 12 }, tail: { x: 0.5, y: 4 }
  },
  read: { head: { x: 0.5, y: 2, scale: 0.98 }, eyes: { x: 0.5, y: 4.8, scale: 0.9 }, handL: { x: 6, y: -13, turn: -90 }, handR: { x: -6, y: -13, turn: 90 }, tail: { x: 3, y: -1.5 } },
  wave: {
    head: { x: 4.2, y: 3.2, turn: 16, scale: 0.94 }, eyes: { x: 2.7, y: 3, turn: 16, scale: 0.94 }, torso: { x: 0.8, y: 0.5 },
    handL: { x: 0, y: -31, turn: 170 }, handR: { x: -1.5, y: 0 }, footL: { x: 1, y: 0 }, footR: { x: 0.5, y: 0 }, tail: { x: 0.5, y: 1 }
  }
};

export const slotOf = (skeleton: SkeletonId): WornSlot | null => WORN[skeleton]?.slot ?? null;

/** One thing for each slot, so putting on a hat takes off the crown and leaves the boots. */
export function putOn(outfit: readonly Item[], item: Item): Item[] {
  const slot = slotOf(item.skeleton);
  return slot ? [...outfit.filter((worn) => slotOf(worn.skeleton) !== slot), item] : [...outfit];
}
export const takeOff = (outfit: readonly Item[], skeleton: SkeletonId): Item[] => outfit.filter((worn) => worn.skeleton !== skeleton);

/** Drawn from the back of him to the front. */
const ORDER: readonly WornSlot[] = ["back", "tail", "feet", "chest", "neck", "eyes", "head", "hands"];
export const layers = (outfit: readonly Item[]): Item[] =>
  outfit.filter((item) => slotOf(item.skeleton) !== null).sort((a, b) => ORDER.indexOf(slotOf(a.skeleton)!) - ORDER.indexOf(slotOf(b.skeleton)!));

/** Every look he can have: one choice or nothing in each slot, in any skin. */
export function looks(skins: number): bigint {
  const slots = new Map<WornSlot, number>();
  for (const id of skeletonsOf("wear")) { const slot = slotOf(id); if (slot) slots.set(slot, (slots.get(slot) ?? 0) + 1); }
  return [...slots.values()].reduce((all, shapes) => all * BigInt(shapes * skins + 1), 1n);
}

import type { LearnerProfile } from "@studigo/learning";
import { PALETTES, skeletonsOf, type Item, type PaletteId } from "./skins";

const CUTS = skeletonsOf("gem");
const COLORS = Object.keys(PALETTES) as PaletteId[];

const seedOf = (text: string): number => {
  let seed = 2166136261;
  for (const letter of text) seed = Math.imul(seed ^ letter.codePointAt(0)!, 16777619);
  return seed >>> 0;
};

/**
 * The gem a topic wins the first time it is done alone. The shape and color belong to the
 * topic and never change. The material does: it gets richer when the topic is still known
 * later, and again when it is used somewhere new. Forgetting never takes a gem away.
 */
export function gemFor(topicId: string, profile: LearnerProfile | null | undefined): Item | null {
  return profile?.independent.earned ? gemOf(topicId, profile) : null;
}

/** The gem that belongs to a topic, won or not. For showing the shape of one that is still to be won. */
export function gemOf(topicId: string, profile?: LearnerProfile | null): Item {
  const seed = seedOf(topicId);
  return {
    skeleton: CUTS[seed % CUTS.length], palette: COLORS[Math.floor(seed / 64) % COLORS.length], pattern: "plain",
    finish: profile?.transfer.earned ? "prism" : profile?.retained.times ? "glow" : "gem"
  };
}

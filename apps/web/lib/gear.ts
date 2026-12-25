import type { GearSkin } from "@studigo/character";
import { PALETTES, PATTERNS, type FinishId, type Skin } from "./skins";

/** What each material is to the light. The drawn items have their own numbers in skins.ts, for paint. */
const MADE_OF: Record<FinishId, NonNullable<GearSkin["finish"]>> = {
  cloth: { rough: 0.88, grain: 0.7 },
  gloss: { rough: 0.2 },
  metal: { rough: 0.3, metal: 1 },
  gem: { rough: 0.1, glow: 0.14, rainbow: 0.22 },
  glow: { rough: 0.5, glow: 0.75 },
  stone: { rough: 0.95, grain: 1 },
  prism: { rough: 0.16, metal: 0.35, rainbow: 1 }
};

/** The same skin a drawn item wears, for a solid one. */
export function gearSkin({ palette, pattern, finish }: Skin): GearSkin {
  const { main, second, trim, detail } = PALETTES[palette];
  return { main, second, trim, detail, pattern: pattern === "plain" ? undefined : PATTERNS[pattern].at, finish: MADE_OF[finish] };
}

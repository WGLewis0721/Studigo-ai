import type { FindId } from "@studigo/learning";
import type { IslandName, PadState } from "@/lib/play-world";

/** The game's pictures, straight from the website's folder. */
export const ART = {
  homeTall: require("../../../web/public/play/home-tall.webp"), homeWide: require("../../../web/public/play/home-wide.webp"),
  sky: require("../../../web/public/play/sky.webp"),
  boomerang: require("../../../web/public/play/finds/boomerang.webp"), firefly: require("../../../web/public/play/finds/firefly.webp")
};
export const ISLES: Record<IslandName, number> = {
  observatory: require("../../../web/public/play/islands/observatory.webp"), books: require("../../../web/public/play/islands/books.webp"), falls: require("../../../web/public/play/islands/falls.webp"),
  crystals: require("../../../web/public/play/islands/crystals.webp"), windmill: require("../../../web/public/play/islands/windmill.webp"), temple: require("../../../web/public/play/islands/temple.webp"),
  tree: require("../../../web/public/play/islands/tree.webp"), forge: require("../../../web/public/play/islands/forge.webp")
};
export const PADS: Record<PadState | "gate", number> = {
  asleep: require("../../../web/public/play/pads/asleep.webp"), awake: require("../../../web/public/play/pads/awake.webp"), won: require("../../../web/public/play/pads/won.webp"),
  kept: require("../../../web/public/play/pads/kept.webp"), slipped: require("../../../web/public/play/pads/slipped.webp"), gate: require("../../../web/public/play/pads/gate.webp")
};
export const FOUND: Record<FindId, number> = {
  boomerang: ART.boomerang, firefly: ART.firefly, fossil: require("../../../web/public/play/finds/fossil.webp"), jar: require("../../../web/public/play/finds/jar.webp"),
  prism: require("../../../web/public/play/finds/prism.webp"), map: require("../../../web/public/play/finds/map.webp"), compass: require("../../../web/public/play/finds/compass.webp"), stones: require("../../../web/public/play/finds/stones.webp")
};
export const ALCOVE = require("../../../web/public/play/finds/alcove.webp"), TOWER = require("../../../web/public/play/tower.webp");
export const SHOW = { plate: require("../../../web/public/play/results/plate.webp"), rays: require("../../../web/public/play/results/rays.webp") };

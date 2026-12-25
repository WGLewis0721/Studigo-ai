/**
 * Skeletons and skins. An item is drawn once, in three marker colors: red for the
 * main part, green for the trim, blue for the details. A skin says what those three
 * become, which pattern covers the main part, and what it is made of. A new skin is a
 * line of data, never a new drawing.
 */
const DRAWINGS = {
  goggles: { name: "goggles", kind: "wear" }, headphones: { name: "headphones", kind: "wear" }, explorer: { name: "explorer hat", kind: "wear" },
  scarf: { name: "scarf", kind: "wear" }, visor: { name: "helmet", kind: "wear" }, cape: { name: "cape", kind: "wear" },
  crystal: { name: "crystal", kind: "isle" }, backpack: { name: "backpack", kind: "wear" },
  beret: { name: "beret", kind: "wear" }, glasses: { name: "glasses", kind: "wear" }, boots: { name: "boots", kind: "wear" }, crown: { name: "crown", kind: "wear" },
  sash: { name: "sash", kind: "wear" }, tailring: { name: "tail ring", kind: "wear" }, gloves: { name: "gloves", kind: "wear" }, jetpack: { name: "jet-pack", kind: "wear" },
  banner: { name: "banner", kind: "isle" }, lantern: { name: "lantern", kind: "isle" }, balloon: { name: "balloon", kind: "isle" }, kite: { name: "kite", kind: "isle" },
  shield: { name: "shield", kind: "isle" }, hoverboard: { name: "hoverboard", kind: "isle" }, chest: { name: "chest", kind: "isle" }, pinwheel: { name: "pinwheel", kind: "isle" },
  round: { name: "round gem", kind: "gem" }, teardrop: { name: "teardrop gem", kind: "gem" }, hexagon: { name: "hexagon gem", kind: "gem" }, star: { name: "star gem", kind: "gem" },
  emerald: { name: "tall gem", kind: "gem" }, flame: { name: "flame gem", kind: "gem" }, shards: { name: "shard gem", kind: "gem" }, geode: { name: "geode", kind: "gem" }
} as const satisfies Record<string, { name: string; kind: SkeletonKind }>;
/** He wears it, it stands on his island, or a topic wins it. */
export type SkeletonKind = "wear" | "isle" | "gem";
export type SkeletonId = keyof typeof DRAWINGS;
export const SKELETONS = Object.keys(DRAWINGS) as SkeletonId[];
export const skeletonName = (id: SkeletonId): string => DRAWINGS[id].name;
export const skeletonsOf = (kind: SkeletonKind): SkeletonId[] => SKELETONS.filter((id) => DRAWINGS[id].kind === kind);

type Rgb = readonly [number, number, number];
const hex = (value: string): Rgb => [parseInt(value.slice(1, 3), 16), parseInt(value.slice(3, 5), 16), parseInt(value.slice(5, 7), 16)];

/** `second` is the other color in a pattern. */
export const PALETTES = {
  ember: { name: "Ember", main: "#ff7a2f", second: "#ffd9a0", trim: "#5b2a86", detail: "#19cdb6" },
  reef: { name: "Reef", main: "#12b5a5", second: "#bff3e4", trim: "#ff6f61", detail: "#ffd23f" },
  midnight: { name: "Midnight", main: "#3a3fb0", second: "#8fa2ff", trim: "#ffc83d", detail: "#ff5fa2" },
  berry: { name: "Berry", main: "#e8377a", second: "#ffc2d9", trim: "#4a2c80", detail: "#8be04e" },
  jungle: { name: "Jungle", main: "#3f9b3a", second: "#c9ec8b", trim: "#8a4f24", detail: "#ffb02e" },
  storm: { name: "Storm", main: "#4a5a78", second: "#b9cbe6", trim: "#ffd23f", detail: "#3cc8ff" },
  sand: { name: "Sandstone", main: "#e0b070", second: "#fff0cf", trim: "#c8512a", detail: "#12b5a5" },
  frost: { name: "Frost", main: "#8fd8ff", second: "#ffffff", trim: "#3c6fe0", detail: "#b18cff" },
  royal: { name: "Royal", main: "#7a3fe0", second: "#d9c2ff", trim: "#ffc83d", detail: "#19cdb6" },
  lava: { name: "Lava", main: "#7c1f24", second: "#ff9a2e", trim: "#2b2038", detail: "#ffd23f" },
  meadow: { name: "Meadow", main: "#ffd23f", second: "#fff6c9", trim: "#3f9b3a", detail: "#ff6f91" },
  shadow: { name: "Shadow", main: "#2c2447", second: "#6d5aa8", trim: "#19cdb6", detail: "#ff8b3a" },
  candy: { name: "Candy", main: "#ff5fa2", second: "#ffffff", trim: "#3cc8ff", detail: "#ffd23f" },
  slime: { name: "Slime", main: "#8be04e", second: "#e9ffc4", trim: "#34195c", detail: "#ff5fa2" },
  ocean: { name: "Ocean", main: "#1f5fd6", second: "#7fd6ff", trim: "#fff0cf", detail: "#ff8b3a" },
  sunset: { name: "Sunset", main: "#ff5a4a", second: "#ffc23f", trim: "#7a2f8f", detail: "#ffe9a8" },
  copper: { name: "Copper", main: "#b5562c", second: "#f2b07a", trim: "#1f7f78", detail: "#ffe08a" },
  galaxy: { name: "Galaxy", main: "#4b1f8f", second: "#ff7ad9", trim: "#101a5c", detail: "#7ffcff" },
  bone: { name: "Bone", main: "#f3e6c8", second: "#c9a877", trim: "#4a2c80", detail: "#e8377a" },
  sky: { name: "Sky", main: "#45b7ff", second: "#e4f6ff", trim: "#ff8b3a", detail: "#ffffff" }
} as const satisfies Record<string, { name: string; main: string; second: string; trim: string; detail: string }>;
export type PaletteId = keyof typeof PALETTES;

const wave = (x: number) => Math.abs((((x % 1) + 1) % 1) * 2 - 1);
const edge = (x: number, at: number, soft = 0.09) => Math.min(1, Math.max(0, (x - at) / soft + 0.5));

/** How much of the second color shows at a point, 0 to 1. `u` and `v` run 0 to 1 across the item. */
export const PATTERNS = {
  plain: { name: "Plain", at: () => 0 },
  zigzag: { name: "Zigzag", at: (u: number, v: number) => edge(wave(v * 6 + wave(u * 5) * 0.75), 0.55, 0.16) },
  stripes: { name: "Racing stripes", at: (u: number, v: number) => edge(wave((u + v * 0.45) * 5), 0.6, 0.12) },
  dots: { name: "Dots", at: (u: number, v: number) => { const y = v * 9, x = u * 9 + (Math.floor(y) % 2) * 0.5; return 1 - edge(Math.hypot((x % 1) - 0.5, (y % 1) - 0.5), 0.27, 0.1); } },
  checks: { name: "Checks", at: (u: number, v: number) => (Math.floor(u * 9) + Math.floor(v * 9)) % 2 },
  swirl: { name: "Flame swirl", at: (u: number, v: number) => { const x = u - 0.5, y = v - 0.5, r = Math.hypot(x, y); return edge(wave(Math.atan2(y, x) / (Math.PI * 2) + r * 3.2), 0.55, 0.14); } },
  stars: { name: "Stars", at: (u: number, v: number) => { const y = v * 6, x = u * 6 + (Math.floor(y) % 2) * 0.5, a = (x % 1) - 0.5, b = (y % 1) - 0.5; return 1 - edge(Math.sqrt(Math.abs(a)) + Math.sqrt(Math.abs(b)), 0.62, 0.1); } },
  waves: { name: "Waves", at: (u: number, v: number) => edge(wave(v * 6 + Math.sin(u * 13) * 0.16), 0.58, 0.14) },
  bolts: { name: "Lightning", at: (u: number, v: number) => { const x = u * 4 + Math.floor(v * 3) * 0.5, y = (v * 3) % 1, lean = y < 0.5 ? 0.62 - y * 0.5 : 0.88 - y * 0.75; return 1 - edge(Math.abs((x % 1) - lean), 0.1 * (1.5 - y), 0.06); } },
  rings: { name: "Rings", at: (u: number, v: number) => edge(wave(Math.hypot(u - 0.5, v - 0.5) * 9), 0.52, 0.16) },
  burst: { name: "Sunburst", at: (u: number, v: number) => edge(wave((Math.atan2(v - 0.5, u - 0.5) / (Math.PI * 2)) * 14), 0.5, 0.2) },
  diamonds: { name: "Diamonds", at: (u: number, v: number) => edge(Math.max(wave((u + v) * 5), wave((u - v) * 5)) * -1, -0.62, 0.1) },
  camo: { name: "Explorer camo", at: (u: number, v: number) => edge(Math.sin(u * 17 + Math.sin(v * 13) * 1.9) + Math.sin(v * 19 + Math.sin(u * 11) * 2.3), 0.35, 0.22) },
  dip: { name: "Dipped", at: (u: number, v: number) => edge(v + Math.sin(u * 21) * 0.035, 0.56, 0.05) }
} as const satisfies Record<string, { name: string; at: (u: number, v: number) => number }>;
export type PatternId = keyof typeof PATTERNS;

/**
 * `contrast` deepens the drawn shading, `shine` brightens its highlights, `glow` lights it from inside,
 * `shift` lets the detail color into the shade, `sheen` runs a rainbow over it and `grain` roughens it.
 */
export const FINISHES = {
  cloth: { name: "Cloth", contrast: 0.8, shine: 0.25, glow: 0, shift: 0, sheen: 0, grain: 0 },
  gloss: { name: "Glossy", contrast: 1, shine: 1, glow: 0, shift: 0, sheen: 0, grain: 0 },
  metal: { name: "Metal", contrast: 1.75, shine: 1.5, glow: 0, shift: 0, sheen: 0, grain: 0 },
  gem: { name: "Gem", contrast: 1.3, shine: 1.25, glow: 0.12, shift: 0.5, sheen: 0, grain: 0 },
  glow: { name: "Glowing", contrast: 0.55, shine: 0.8, glow: 0.4, shift: 0, sheen: 0, grain: 0 },
  stone: { name: "Carved", contrast: 1.5, shine: 0, glow: 0, shift: 0, sheen: 0, grain: 0.16 },
  prism: { name: "Rainbow", contrast: 1.1, shine: 1.35, glow: 0.1, shift: 0, sheen: 0.5, grain: 0 }
} as const satisfies Record<string, { name: string; contrast: number; shine: number; glow: number; shift: number; sheen: number; grain: number }>;
export type FinishId = keyof typeof FINISHES;

export type Skin = { palette: PaletteId; pattern: PatternId; finish: FinishId };
export type Item = { skeleton: SkeletonId } & Skin;

export const SKINS_PER_SKELETON = Object.keys(PALETTES).length * Object.keys(PATTERNS).length * Object.keys(FINISHES).length;
export const itemKey = (item: Item): string => `${item.skeleton}:${item.palette}:${item.pattern}:${item.finish}`;

const own = <T extends object>(table: T, key: string): key is Extract<keyof T, string> => Object.hasOwn(table, key);

/** Reads a saved key. Anything it does not know is null, never a guess. */
export function readItem(key: string): Item | null {
  const [skeleton, palette, pattern, finish, extra] = key.split(":");
  if (extra !== undefined || !own(DRAWINGS, skeleton ?? "")) return null;
  if (!own(PALETTES, palette ?? "") || !own(PATTERNS, pattern ?? "") || !own(FINISHES, finish ?? "")) return null;
  return { skeleton, palette, pattern, finish } as Item;
}

export function itemName({ skeleton, palette, pattern, finish }: Item): string {
  return [PALETTES[palette].name, finish === "cloth" ? "" : FINISHES[finish].name.toLowerCase(), pattern === "plain" ? "" : PATTERNS[pattern].name.toLowerCase(), DRAWINGS[skeleton].name].filter(Boolean).join(" ");
}

/** Brightness each marker color was drawn at, so a flat area comes out as exactly the skin's color. */
const DRAWN: Rgb = [0.83, 0.58, 0.8];
const BASE_WHITE = 0.2;

/** Paints a skeleton's pixels (RGBA) in a skin. The transparency is kept as it was drawn. */
export function paintSkin(source: Uint8ClampedArray, width: number, height: number, skin: Skin): Uint8ClampedArray<ArrayBuffer> {
  const palette = PALETTES[skin.palette], pattern = PATTERNS[skin.pattern], finish = FINISHES[skin.finish];
  const colors = [hex(palette.main), hex(palette.trim), hex(palette.detail)] as const, second = hex(palette.second);
  const out = new Uint8ClampedArray(source.length);
  for (let i = 0, p = 0; i < source.length; i += 4, p += 1) {
    const alpha = source[i + 3];
    if (!alpha) continue;
    const px: Rgb = [source[i] / 255, source[i + 1] / 255, source[i + 2] / 255];
    const low = Math.min(...px), high = Math.max(...px);
    // A white highlight has no color of its own, so it belongs to the main part.
    const sure = Math.min(1, (high - low) / 0.12);
    const share = px.map((value, c) => ((value - low) / (high - low + 1e-4)) ** 4 * sure + (c === 0 ? 1 - sure : 0));
    const total = share[0] + share[1] + share[2] + 1e-6;
    const drawn = (share[0] * DRAWN[0] + share[1] * DRAWN[1] + share[2] * DRAWN[2]) / total;
    const light = Math.max(0, 1 + (high / drawn - 1) * finish.contrast) * (1 - finish.glow) + finish.glow * 1.18;
    const white = Math.max(0, (low - BASE_WHITE) / (1 - BASE_WHITE)) * finish.shine;
    const u = (p % width) / width, v = Math.floor(p / width) / height;
    const mix = pattern.at(u, v);
    const cool = finish.shift * (1 - Math.min(1, light));
    const turn = finish.sheen && (u * 1.1 + v * 1.5 + light * 0.9) * Math.PI * 2;
    const rough = finish.grain && 1 + finish.grain * (((Math.imul((p % width >> 1) * 374761393 + (Math.floor(p / width) >> 1) * 668265263, 1274126177) >>> 24) / 255) - 0.6);
    for (let c = 0; c < 3; c += 1) {
      const main = colors[0][c] + (second[c] - colors[0][c]) * mix;
      let color = (main * share[0] + colors[1][c] * share[1] + colors[2][c] * share[2]) / total;
      color += (colors[2][c] - color) * cool;
      if (finish.sheen) color += (150 + 105 * Math.cos(turn - c * 2.094) - color) * finish.sheen * share[0] / total;
      if (finish.grain) color *= rough;
      const lit = light > 1 ? color + (255 - color) * Math.min(1, (light - 1) * 0.9) : color * light;
      out[i + c] = lit + (255 - lit) * Math.min(1, white);
    }
    out[i + 3] = alpha;
  }
  return out;
}

const rounds = new Map<number, Uint8ClampedArray<ArrayBuffer>>();
/** A plain round in the drawings' marker red, shaded a little, so a skin shows on it the way it does on a thing. */
export function plainRound(size: number): Uint8ClampedArray<ArrayBuffer> {
  const made = rounds.get(size) ?? new Uint8ClampedArray(size * size * 4);
  if (rounds.has(size)) return made;
  rounds.set(size, made);
  for (let y = 0; y < size; y += 1) for (let x = 0; x < size; x += 1) {
    const dx = ((x + 0.5) / size - 0.5) * 2, dy = ((y + 0.5) / size - 0.5) * 2, r = Math.hypot(dx, dy), shade = 1 - 0.3 * r * r;
    const shine = Math.max(0, 1 - Math.hypot(dx + 0.32, dy + 0.42) / 0.34) ** 2 * 150;
    made.set([Math.min(255, 211 * shade + shine), 30 * shade + shine, 30 * shade + shine, 255 * Math.min(1, Math.max(0, (0.985 - r) / 0.025))], (y * size + x) * 4);
  }
  return made;
}

/**
 * Skeletons and skins. An item is drawn once, in three marker colors: red for the
 * main part, green for the trim, blue for the details. A skin says what those three
 * become, which pattern covers the main part, and what it is made of. A new skin is a
 * line of data, never a new drawing.
 */
export const SKELETONS = ["goggles", "headphones", "explorer", "scarf", "visor", "cape", "crystal", "backpack"] as const;
export type SkeletonId = (typeof SKELETONS)[number];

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
  shadow: { name: "Shadow", main: "#2c2447", second: "#6d5aa8", trim: "#19cdb6", detail: "#ff8b3a" }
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
  waves: { name: "Waves", at: (u: number, v: number) => edge(wave(v * 6 + Math.sin(u * 13) * 0.16), 0.58, 0.14) }
} as const satisfies Record<string, { name: string; at: (u: number, v: number) => number }>;
export type PatternId = keyof typeof PATTERNS;

/** `contrast` deepens the drawn shading, `shine` brightens its highlights, `glow` lights it from inside. */
export const FINISHES = {
  cloth: { name: "Cloth", contrast: 0.8, shine: 0.25, glow: 0, shift: 0 },
  gloss: { name: "Glossy", contrast: 1, shine: 1, glow: 0, shift: 0 },
  metal: { name: "Metal", contrast: 1.75, shine: 1.5, glow: 0, shift: 0 },
  gem: { name: "Gem", contrast: 1.3, shine: 1.25, glow: 0.12, shift: 0.5 },
  glow: { name: "Glowing", contrast: 0.55, shine: 0.8, glow: 0.4, shift: 0 }
} as const satisfies Record<string, { name: string; contrast: number; shine: number; glow: number; shift: number }>;
export type FinishId = keyof typeof FINISHES;

export type Skin = { palette: PaletteId; pattern: PatternId; finish: FinishId };
export type Item = { skeleton: SkeletonId } & Skin;

export const SKINS_PER_SKELETON = Object.keys(PALETTES).length * Object.keys(PATTERNS).length * Object.keys(FINISHES).length;
export const itemKey = (item: Item): string => `${item.skeleton}:${item.palette}:${item.pattern}:${item.finish}`;

const own = <T extends object>(table: T, key: string): key is Extract<keyof T, string> => Object.hasOwn(table, key);

/** Reads a saved key. Anything it does not know is null, never a guess. */
export function readItem(key: string): Item | null {
  const [skeleton, palette, pattern, finish, extra] = key.split(":");
  if (extra !== undefined || !SKELETONS.includes(skeleton as SkeletonId)) return null;
  if (!own(PALETTES, palette ?? "") || !own(PATTERNS, pattern ?? "") || !own(FINISHES, finish ?? "")) return null;
  return { skeleton: skeleton as SkeletonId, palette, pattern, finish } as Item;
}

export function itemName({ skeleton, palette, pattern, finish }: Item): string {
  const thing: Record<SkeletonId, string> = { goggles: "goggles", headphones: "headphones", explorer: "explorer hat", scarf: "scarf", visor: "helmet", cape: "cape", crystal: "crystal", backpack: "backpack" };
  return [PALETTES[palette].name, finish === "cloth" ? "" : FINISHES[finish].name.toLowerCase(), pattern === "plain" ? "" : PATTERNS[pattern].name.toLowerCase(), thing[skeleton]].filter(Boolean).join(" ");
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
    const share = px.map((value) => ((value - low) / (high - low + 1e-4)) ** 4);
    const total = share[0] + share[1] + share[2] + 1e-6;
    const drawn = (share[0] * DRAWN[0] + share[1] * DRAWN[1] + share[2] * DRAWN[2]) / total;
    const light = Math.max(0, 1 + (high / drawn - 1) * finish.contrast) * (1 - finish.glow) + finish.glow * 1.18;
    const white = Math.max(0, (low - BASE_WHITE) / (1 - BASE_WHITE)) * finish.shine;
    const u = (p % width) / width, v = Math.floor(p / width) / height;
    const mix = pattern.at(u, v);
    const cool = finish.shift * (1 - Math.min(1, light));
    for (let c = 0; c < 3; c += 1) {
      const main = colors[0][c] + (second[c] - colors[0][c]) * mix;
      let color = (main * share[0] + colors[1][c] * share[1] + colors[2][c] * share[2]) / total;
      color += (colors[2][c] - color) * cool;
      const lit = light > 1 ? color + (255 - color) * Math.min(1, (light - 1) * 0.9) : color * light;
      out[i + c] = lit + (255 - lit) * Math.min(1, white);
    }
    out[i + 3] = alpha;
  }
  return out;
}

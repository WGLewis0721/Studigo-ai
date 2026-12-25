import { HEAD, type FaceData } from "./face-data.ts";

/**
 * His mouth, built from a neutral face.
 *
 * The model was sculpted with a small smile. Here that smile is taken out once, which leaves a level,
 * relaxed mouth with loose cheeks. Everything he does with his mouth is a movement away from that:
 * the jaw swings on a hinge at the back of his cheeks, the corners travel in and out and up and down,
 * and the skin slides over the form of the muzzle as they go.
 */

/** Columns and rows of the smoothed form of his lower face. */
const FORM = [33, 17] as const;
/** Where the jaw hangs from the skull, seen from the side: up and forward. */
const HINGE = { y: 1.105, z: 0.35 } as const;
/** How far the jaw swings, in radians. */
const SWING = 0.36;
/** How much of the swing the corners take. They join the lip that moves to the lip that stays. */
const CORNER = 0.46;
/** The curl in the sculpted corners, in radians round his head, and how tightly it sits at the ends. The muzzle is round, so a mouth that looks level bends a little. */
const CURL = { up: 0.108, tight: 2.6 } as const;
/** How the lift of a corner fades towards the middle of the lips. */
const ARC = 2;

const clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

export class Mouth {
  /** Azimuth, elevation and radius of every point with his mouth at rest. */
  readonly neutral: Float32Array;
  readonly rings: readonly number[][];
  /** The points a mouth can move. */
  readonly near: Uint16Array;
  /** How far each point follows a corner sideways, from -1 at the right corner to 1 at the left. */
  private readonly across: Float32Array;
  /** How far each point follows a corner up or down. */
  private readonly lift: Float32Array;
  /** The fold a smile makes beside his mouth. */
  private readonly fold: Float32Array;
  /** How much of the jaw's swing each point takes: 0 on the skull, 1 on the jaw. */
  readonly jaw: Float32Array;
  private readonly grid = new Float32Array(FORM[0] * FORM[1]);
  private readonly at = new Float64Array(3);

  private readonly d: FaceData;

  constructor(d: FaceData) {
    this.d = d;
    const { map, mid, midlow, count: n, tri } = d, half = Math.abs(map[mid[0]! * 3]!), along = (i: number) => clamp(map[i * 3]! / half, -1, 1);
    const rings: number[][] = Array.from({ length: n }, () => []);
    for (let t = 0; t < tri.length; t += 3) for (let k = 0; k < 3; k++) { const p = tri[t + k]!, q = tri[t + ((k + 1) % 3)]!; if (p < n && q < n) { rings[p]!.push(q); rings[q]!.push(p); } }
    this.rings = rings;
    this.mould();

    const lips = [...mid, ...midlow];
    const lipwise = (f: (x: number) => number) => this.settle(new Map(lips.map((i) => [i, f(along(i))])));
    const curl = lipwise((x) => Math.abs(x) ** CURL.tight);
    this.across = lipwise((x) => x);
    this.lift = lipwise((x) => Math.abs(x) ** ARC);

    // the jaw: the lower lip and chin swing whole, the upper lip stays, and the ends of the mouth are shared
    const ends = (i: number) => 1 - Math.sqrt(Math.max(0, 1 - along(i) ** 2)), swing = new Map<number, number>();
    midlow.forEach((i) => swing.set(i, 1 - (1 - CORNER) * ends(i)));
    mid.forEach((i) => swing.set(i, CORNER * ends(i)));
    this.jaw = this.settle(swing, (i) => {
      const side = Math.abs(map[i * 3]!), up = map[i * 3 + 1]!;
      return 0.5 * (1 - smooth(0.3, 0.95, side)) * smooth(-0.5, -0.42, up) * (1 - smooth(-0.3, -0.24, up));
    });

    this.neutral = Float32Array.from(map);
    this.fold = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const a = map[i * 3]!, e = map[i * 3 + 1]!, r = map[i * 3 + 2]!, side = Math.abs(a), form = this.form(a, e), low = e - curl[i]! * CURL.up;
      this.fold[i] = (r - form) * 0.85 * smooth(0.22, 0.34, side) * (1 - smooth(0.72, 0.95, side)) * (1 - smooth(-0.07, -0.01, e)) * smooth(-0.55, -0.4, e);
      this.neutral[i * 3 + 1] = low;
      this.neutral[i * 3 + 2] = r + this.form(a, low) - form - this.fold[i]!;
    }
    this.near = Uint16Array.from(Array.from({ length: n }, (_, i) => i).filter((i) => Math.abs(this.across[i]!) + this.lift[i]! + this.jaw[i]! + Math.abs(this.fold[i]!) > 0.001));
  }

  /**
   * Moves the corners. Out and up are angles round his head, left then right, and a smile folds the skin beside them.
   * The rest of the lips follow in proportion, and the pull thins out evenly towards his eyes, nose and jaw.
   */
  corners(a: Float32Array, e: Float32Array, r: Float32Array, out: readonly [number, number], up: readonly [number, number], smile: readonly [number, number]) {
    for (const i of this.near) {
      const s = this.across[i]!, side = s < 0 ? 1 : 0, x = a[i]!, y = e[i]!;
      // both sides pull a little on the middle, so there is no seam down his face
      const share = smooth(-0.25, 0.25, s), high = mix(up[1], up[0], share), fold = mix(smile[1], smile[0], share);
      const nx = x + Math.abs(s) * (side ? -1 : 1) * out[side]!, ny = y + this.lift[i]! * high;
      a[i] = nx; e[i] = ny;
      r[i]! += this.form(nx, ny) - this.form(x, y) + this.fold[i]! * fold;
    }
  }

  /** Swings the jaw open, and to the side. */
  open(a: Float32Array, e: Float32Array, r: Float32Array, jaw: number, slide: number) {
    if (!jaw && !slide) return;
    for (const i of this.near) {
      if (this.jaw[i]! < 0.001) continue;
      const at = this.hinge(a[i]!, e[i]!, r[i]!, this.jaw[i]!, jaw, slide);
      a[i] = at[0]!; e[i] = at[1]!; r[i] = at[2]!;
    }
  }

  /** Where the hinge carries one point. `share` is how much of the swing it takes: 1 for his lower teeth, which are part of the bone. The result is only good until the next call. */
  hinge(a: number, e: number, r: number, share: number, jaw: number, slide: number) {
    const ce = Math.cos(e), x = r * Math.sin(a) * ce, y = r * Math.sin(e) + HEAD[1] - HINGE.y, z = r * Math.cos(a) * ce + HEAD[2] - HINGE.z, turn = share * jaw * SWING, c = Math.cos(turn), s = Math.sin(turn);
    const ny = y * c - z * s + HINGE.y - HEAD[1], nz = z * c + y * s + HINGE.z - HEAD[2], far = Math.hypot(x, ny, nz), at = this.at;
    at[0] = Math.atan2(x, nz) + share * slide; at[1] = Math.asin(ny / far); at[2] = far;
    return at;
  }

  /** How far out the lower face sits in each direction, smoothed. Lips slide over it, so a corner never brings the depth of the cheek along and digs a crease. */
  form(a: number, e: number) {
    const x = clamp((a + 1) / 2, 0, 0.9999) * (FORM[0] - 1), y = clamp((e + 0.6) / 0.8, 0, 0.9999) * (FORM[1] - 1), i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, k = j * FORM[0] + i, G = this.grid;
    return mix(mix(G[k]!, G[k + 1]!, f), mix(G[k + FORM[0]]!, G[k + FORM[0] + 1]!, f), g);
  }

  private mould() {
    const [cols, rows] = FORM, map = this.d.map; let sum = new Float32Array(cols * rows), all = new Float32Array(cols * rows);
    for (let i = 0; i < this.d.count; i++) {
      const x = Math.round(((map[i * 3]! + 1) / 2) * (cols - 1)), y = Math.round(((map[i * 3 + 1]! + 0.6) / 0.8) * (rows - 1));
      if (x >= 0 && x < cols && y >= 0 && y < rows) { sum[y * cols + x]! += map[i * 3 + 2]!; all[y * cols + x]! += 1; }
    }
    // each pass smooths a little, and reaches one square further into places with no skin
    for (let pass = 0; pass < 8; pass++) {
      const s = new Float32Array(cols * rows), w = new Float32Array(cols * rows);
      for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) for (let v = Math.max(0, y - 1); v <= Math.min(rows - 1, y + 1); v++) for (let u = Math.max(0, x - 1); u <= Math.min(cols - 1, x + 1); u++) {
        const q = v * cols + u, k = y * cols + x; if (!all[q]) continue;
        const share = (pass < 2 ? (u === x ? 2 : 1) * (v === y ? 2 : 1) : u === x && v === y ? 1 : all[k] ? 0 : 1); s[k]! += (sum[q]! / all[q]!) * share; w[k]! += share;
      }
      sum = s; all = w;
    }
    for (let k = 0; k < sum.length; k++) this.grid[k] = all[k] ? sum[k]! / all[k]! : 0.3;
  }

  /** Fixes some points, holds the eyes, nose, ears and neck still, and lets the skin in between find its own even spread. `whole` draws a point towards 1. */
  private settle(fixed: Map<number, number>, whole?: (i: number) => number) {
    const { map, count: n, border, rimL, rimR } = this.d, rings = this.rings, eyes = new Set([...rimL, ...rimR]), out = new Float32Array(n), free: number[] = [], pull = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const to = fixed.get(i);
      if (to !== undefined) out[i] = to;
      else if (i >= border && !eyes.has(i) && Math.abs(map[i * 3]!) < 0.95 && map[i * 3 + 1]! < 0 && rings[i]!.length) { free.push(i); pull[i] = whole?.(i) ?? 0; out[i] = pull[i]!; }
    }
    for (let turn = 0; turn < 60; turn++) for (const i of free) {
      const ring = rings[i]!; let sum = 0;
      for (let j = 0; j < ring.length; j++) sum += out[ring[j]!]!;
      out[i]! += ((sum / ring.length) * (1 - pull[i]!) + pull[i]! - out[i]!) * 1.6;
    }
    return out;
  }
}

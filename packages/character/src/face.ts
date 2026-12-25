import { CONTROLS, LIMITS, type Controls } from "./controls.ts";
import { HEAD, type FaceData } from "./face-data.ts";
import { Mouth } from "./jaw.ts";

/**
 * Turns facial controls into geometry.
 *
 * Skin is moved by handles with smooth, independent influence. Lids, brows,
 * lips, teeth and tongue are rebuilt around the moved skin every frame,
 * so a lid always rides its eyeball, a brow always sits on the forehead and
 * teeth always follow the lips. Nothing here depends on a renderer.
 */

export const EYE = { x: 0.1079, y: 1.2307, z: 0.494, radius: 0.119, turn: (40 * Math.PI) / 180, iris: (35 * Math.PI) / 180 } as const;

const WALL = [[0.02, 0.3], [0.035, 0.72], [0.03, 1.03]] as const;
const LID_COLS = 33, UPPER_ROWS = 11, LOWER_ROWS = 7;
const LIP_ROWS = 9, BAG_ROWS = 11, BROW_COLS = 19, BROW_ROWS = 7, TOOTH_RING = 10, TOOTH_ROWS = 6, TONGUE_U = 19, TONGUE_V = 11;
const BALL_U = 25, BALL_V = 21;
/** Two rows of small teeth, each with a pair of fangs. `reach` is how far round his head a row goes, `fang` which tooth from either end is the long one. */
const TEETH = { up: { count: 13, reach: 0.4, fang: 2, long: 0.036, tusk: 0.07 }, low: { count: 11, reach: 0.31, fang: 1, long: 0.009, tusk: 0.03 } } as const;
/** Close to even, so his grin is a bold one. */
const UNEVEN = [0.93, 1.02, 0.96, 1.05, 1, 0.95, 1.04, 0.98, 1.04, 0.95, 1.01, 1.06, 0.95, 1.02];
/** How far a corner travels, in radians round his head: up in a full smile, down in a full frown, out, and in when his lips are fully gathered. */
const REACH = { up: 0.19, down: 0.13, out: 0.085, gather: 0.33 } as const;
/** How far forward the corners and then the middle of a round mouth sit, as shares of how far the snout sticks out. */
const FLAT = [0.25, 0.5] as const;
/** How far gathered lips push out. */
const POUT = 0.03;
/** Lips are flesh: they roll over from the face into the mouth. How far a roll reaches into the opening, in radians round his head, and how deep it goes, at rest and then gathered. */
const FLESH = { reach: [0.02, 0.034], deep: [0.012, 0.02], turn: 1.12 * Math.PI } as const;
/** How dark the skin round the eyes gets. The lids start from the same tone, so a closed eye does not stand out. */
const SOCKET = 0.24;

/** Marks the roll of a lip for the shader: skin, but too soft to mirror the room at a glance. */
const LIP_SKIN = 0.015;

type RGB = readonly [number, number, number];
/** From the outside of a lip to the inside of it. */
const LIP: readonly RGB[] = [[0.97, 0.49, 0.29], [0.86, 0.36, 0.23], [0.4, 0.11, 0.09]];
/** The edge of a lid is his own skin, a little darker, or it reads as eyeliner. A brow is dark brown, as in the film: in his own skin tone nobody saw it move. Both are shares of the skin tone. */
const RIM: RGB = [0.8, 0.66, 0.6], BROW: RGB = [0.4, 0.25, 0.22], BAG: RGB = [0.12, 0.022, 0.024], TOOTH: RGB = [0.97, 0.94, 0.88], TONGUE: RGB = [0.84, 0.31, 0.29];

const clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const smooth = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

interface Part { start: number; cols: number; rows: number }
interface Parts {
  lids: { up: Part; low: Part; wall: Part }[];
  brows: Part[];
  lipUp: Part; lipLow: Part; bag: Part; tongue: Part;
  teeth: Part[]; fangs: Part[];
}

/** With his mouth shut there is little cheek between its corner and his eye, and a corner that rises all the way folds the skin. An open jaw makes the room. */
const room = (up: number, jaw: number) => { const knee = 0.68 + 0.26 * smooth(0, 0.35, jaw); return up > knee ? knee + 0.16 * (1 - Math.exp((knee - up) / 0.16)) : up; };

export class FaceSolver {
  readonly position: Float32Array;
  readonly normal: Float32Array;
  readonly colour: Float32Array;
  /** His colours at rest, for the parts that change as he moves. */
  private plain: Float32Array;
  /** 0 for skin, towards 1 for wet or hard surfaces that take a tight highlight, -1 for the inside of the mouth */
  readonly gloss: Float32Array;
  /** Baked sky visibility of the skin, 1 where geometry is rebuilt live. */
  readonly sky: Float32Array;
  readonly index: Uint32Array;
  readonly count: number;
  readonly skinCount: number;
  /** The front of each eyeball, left then right. Shade is the shadow the lids drop on it. */
  readonly ball: { position: Float32Array; shade: Float32Array; index: Uint32Array };
  /** Unit gaze direction per eye in head space, left then right. */
  readonly gaze = new Float32Array(6);
  pupil = 0;

  private readonly d: FaceData;
  private readonly h: Record<string, number> = {};
  private readonly lips: string[];
  private readonly move: Float32Array;
  private readonly a: Float32Array;
  private readonly e: Float32Array;
  private readonly r: Float32Array;
  private readonly grid: (number[] | undefined)[] = [];
  /** The triangle each brow point sat on last time. It rarely changes, and looking there first saves a search. */
  private readonly seat = new Int32Array(BROW_COLS * BROW_ROWS * 2).fill(-1);
  private readonly upperArc: number[];
  private readonly lowerArc: number[];
  /** The skin round his lips: which vertex, where along the lip, how closely it follows it, and whether it is under the mouth. */
  private readonly muzzle: { i: number; q: number; w: number; low: boolean }[] = [];
  /** The loose skin round his lips and what each point is joined to. */
  private readonly loose: { i: number; ring: number[]; w: number }[] = [];
  private readonly rig: Mouth;
  private readonly over: Float32Array;
  /** Where each tooth is rooted: the upper row in his skull, the lower in his jaw. Lips slide over them. */
  private readonly gums: Record<"up" | "low", (readonly [number, number, number])[]>;
  /** The colour of his skin along the edge of each lip, upper then lower. */
  private readonly edge: Float32Array;
  /** The inside edge of each lip, where the mouth behind it begins. */
  private readonly inner: Float32Array;
  /** How far each corner is lifted, left then right. */
  private readonly raise = [0, 0];
  readonly parts: Parts;
  private readonly margin = [0, 1].map(() => ({ up: new Float32Array(LID_COLS), low: new Float32Array(LID_COLS), alpha: new Float32Array(LID_COLS) }));

  /** Which way the skin faces along the edge of each lip, before the lips are added. */
  private flat?: Float32Array;

  constructor(data: FaceData) {
    this.d = data;
    const n = data.count, K = data.handles.length;
    this.skinCount = n;
    data.handles.forEach((name, k) => { this.h[name] = k; });
    this.lips = data.handles.filter((k) => /^(corner|up|lo)[LRC]/.test(k));
    this.move = new Float32Array(K * 3);
    this.a = new Float32Array(n);
    this.e = new Float32Array(n);
    this.r = new Float32Array(n);
    this.over = new Float32Array(n);
    this.inner = new Float32Array(data.mid.length * 6);

    const tri: number[] = Array.from(data.tri), colour: number[] = Array.from(data.colour), gloss: number[] = new Array(n).fill(0);
    let count = n;
    const sheet = (cols: number, rows: number, shade: (c: number, r: number) => RGB, shine: number | ((r: number) => number), flip = false, wrap = false): Part => {
      const start = count;
      for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) { colour.push(...shade(c / (cols - 1), r / (rows - 1))); gloss.push(typeof shine === "number" ? shine : shine(r / (rows - 1))); }
      for (let r = 0; r < rows - 1; r++) for (let c = 0; c < cols - (wrap ? 0 : 1); c++) {
        const a = start + r * cols + c, b = start + r * cols + ((c + 1) % cols), e = a + cols, f = b + cols;
        if (flip) tri.push(a, b, e, b, f, e); else tri.push(a, e, b, b, e, f);
      }
      count += cols * rows;
      return { start, cols, rows };
    };

    const rimTone = (rim: Uint16Array): RGB => {
      const t: [number, number, number] = [0, 0, 0];
      for (const i of rim) for (let k = 0; k < 3; k++) t[k]! += data.colour[i * 3 + k]! / rim.length;
      return t;
    };
    const lids = [data.rimL, data.rimR].map((rim, side) => {
      const t = rimTone(rim), f = side === 1;
      const upper = (_: number, r: number): RGB => {
        const k = smooth(0.9, 1, r), dusk = (1 - SOCKET * 0.15) * (1 - 0.04 * smooth(0.3, 0.85, r));
        return [t[0] * 0.98 * dusk * mix(1, RIM[0], k), t[1] * 1.03 * dusk ** 1.3 * mix(1, RIM[1], k), t[2] * 1.02 * dusk ** 1.3 * mix(1, RIM[2], k)];
      };
      const lower = (_: number, r: number): RGB => {
        const k = smooth(0.72, 1, r);
        return [t[0] * mix(0.97, 0.9, k), t[1] * mix(0.95, 0.84, k), t[2] * mix(0.95, 0.84, k)];
      };
      const wall: Part = { start: count, cols: rim.length, rows: WALL.length };
      for (let r = 0; r < WALL.length; r++) for (let i = 0; i < rim.length; i++) {
        const k = [0.96, 0.84, 0.7][r]!;
        colour.push(t[0] * k, t[1] * k ** 1.5, t[2] * k ** 1.5); gloss.push(0);
      }
      const ring = (r: number, i: number) => (r < 0 ? rim[i % rim.length]! : count + r * rim.length + (i % rim.length));
      for (let r = -1; r < WALL.length - 1; r++) for (let i = 0; i < rim.length; i++) {
        const a = ring(r, i), b = ring(r, i + 1), e = ring(r + 1, i), g = ring(r + 1, i + 1);
        if (f) tri.push(a, e, b, b, e, g); else tri.push(a, b, e, b, g, e);
      }
      count += WALL.length * rim.length;
      return { wall, up: sheet(LID_COLS, UPPER_ROWS, upper, 0.05, f), low: sheet(LID_COLS, LOWER_ROWS, lower, 0.2, !f) };
    });

    const hide = rimTone(data.rimL), ridge = (_: number, r: number): RGB => { const k = smooth(0, 0.8, Math.sqrt(Math.max(0, 1 - (r * 2 - 1) ** 2))); return [hide[0] * mix(0.86, BROW[0], k), hide[1] * mix(0.78, BROW[1], k), hide[2] * mix(0.78, BROW[2], k)]; };
    const brows = [0, 1].map((s) => sheet(BROW_COLS, BROW_ROWS, ridge, 0.03, s === 1));
    const m = data.mid.length;
    const flesh = (ids: Uint16Array, flip: boolean): Part => {
      const part: Part = { start: count, cols: m, rows: LIP_ROWS }, row = (r: number, q: number) => (r < 0 ? ids[q]! : part.start + r * m + q);
      for (let r = 0; r < LIP_ROWS; r++) for (let q = 0; q < m; q++) {
        const k = ((r + 1) / LIP_ROWS) * 2, i = k < 1 ? 0 : 1, f = k - i;
        // the outside of a lip is his own skin, so no line shows where it starts
        for (let x = 0; x < 3; x++) colour.push(i ? mix(LIP[1]![x]!, LIP[2]![x]!, f) : mix(data.colour[ids[q]! * 3 + x]! * 0.95, LIP[1]![x]!, f * f));
        gloss.push(k < 1.4 ? LIP_SKIN : mix(LIP_SKIN, -1, smooth(1.4, 2, k)));
      }
      for (let r = -1; r < LIP_ROWS - 1; r++) for (let q = 0; q < m - 1; q++) {
        const a = row(r, q), b = row(r, q + 1), e = row(r + 1, q), f = row(r + 1, q + 1);
        if (flip) tri.push(a, b, e, b, f, e); else tri.push(a, e, b, b, e, f);
      }
      count += LIP_ROWS * m;
      return part;
    };
    const lipUp = flesh(data.mid, true), lipLow = flesh(data.midlow, false);
    // the two lips meet at the corners, or an open mouth shows the back of his head through a slit there
    for (const q of [0, m - 1]) for (let r = -1; r < LIP_ROWS - 1; r++) {
      const a = r < 0 ? data.mid[q]! : lipUp.start + r * m + q, b = r < 0 ? data.midlow[q]! : lipLow.start + r * m + q, e = lipUp.start + (r + 1) * m + q, f = lipLow.start + (r + 1) * m + q;
      if (q) tri.push(a, b, e, b, f, e); else tri.push(a, e, b, b, e, f);
    }
    const bag = sheet(m, BAG_ROWS, (_, r) => { const k = Math.sqrt(Math.sin(Math.PI * r) + 1e-9); return [mix(LIP[2]![0], BAG[0], k), mix(LIP[2]![1], BAG[1], k), mix(LIP[2]![2], BAG[2], k)]; }, -1, true);
    // and the space behind them is closed at its two ends
    for (const q of [0, m - 1]) for (let k = 1; k < BAG_ROWS - 1; k++) tri.push(bag.start + q, bag.start + k * m + q, bag.start + (k + 1) * m + q);
    const tooth = () => sheet(TOOTH_RING, TOOTH_ROWS, () => TOOTH, 0.7, false, true);
    const teeth = Array.from({ length: TEETH.up.count }, tooth), fangs = Array.from({ length: TEETH.low.count }, () => sheet(TOOTH_RING, TOOTH_ROWS, () => TOOTH, 0.7, true, true));
    const tongue = sheet(TONGUE_U, TONGUE_V, (u, v) => {
      const k = 1 - 0.16 * Math.exp(-(((u - 0.5) / 0.08) ** 2)) * smooth(0.1, 0.5, v), dark = smooth(0.3, 0.95, v);
      return [mix(TONGUE[0] * k, BAG[0] * 0.45, dark), mix(TONGUE[1] * k, BAG[1] * 0.45, dark), mix(TONGUE[2] * k, BAG[2] * 0.45, dark)];
    }, (r) => mix(0.5, -1, smooth(0.35, 0.8, r)), true);
    this.parts = { lids, brows, lipUp, lipLow, bag, teeth, fangs, tongue };

    this.count = count;
    this.position = new Float32Array(count * 3);
    this.normal = new Float32Array(count * 3);
    this.colour = Float32Array.from(colour);
    this.gloss = Float32Array.from(gloss);
    this.sky = new Float32Array(count).fill(1);
    this.sky.set(data.sky);
    for (const [part, ids] of [[lipUp, data.mid], [lipLow, data.midlow]] as const) for (let r = 0; r < LIP_ROWS; r++) for (let q = 0; q < m; q++) this.sky[part.start + r * m + q] = data.sky[ids[q]!]! * mix(1, 0.1, part === lipUp ? smooth(-1.6, 1.6, r) : smooth(-1, 3.5, r)); // as a lip rolls over it sees less sky, so its edge catches no pale line of light
    this.index = Uint32Array.from(tri);

    this.rig = new Mouth(data);
    const { neutral, rings } = this.rig;
    const rest = (i: number) => [neutral[i * 3]!, neutral[i * 3 + 1]!] as const, place = new Map<number, [number, boolean]>();
    data.mid.forEach((i, q) => place.set(i, [q, false]));
    data.midlow.forEach((i, q) => { if (!place.has(i)) place.set(i, [q, true]); });
    for (let i = 0; i < n; i++) {
      const [ai, ei] = rest(i), on = place.get(i);
      if (on) { this.muzzle.push({ i, q: on[0], w: 1, low: on[1] }); continue; }
      const aways = Array.from(data.mid, (v) => { const [x, y] = rest(v); return Math.hypot(x - ai, y - ei); }), far = Math.min(...aways);
      // up on the cheek two places along his smile are equally near, and choosing one of them tears the skin between two neighbours who chose differently
      let q = 0, all = 0;
      aways.forEach((away, k) => { const share = Math.exp((far * far - away * away) / (1e-4 + 0.12 * far * far)); q += k * share; all += share; });
      q /= all;
      const w = Math.exp(-((far / 0.13) ** 2));
      if (w > 0.01 && i >= data.border) this.muzzle.push({ i, q, w, low: ei < rest(data.mid[Math.round(q)]!)[1] });
      // his nostrils keep their shape
      const slack = (1 - smooth(0.3, 0.42, far)) * (1 - smooth(-0.07, 0, ei)) * Math.max(smooth(0.2, 0.28, Math.abs(ai)), 1 - smooth(-0.24, -0.18, ei));
      if (slack > 0.02 && i >= data.border) this.loose.push({ i, ring: rings[i]!, w: slack });
    }

    // a dark, soft line where the lips meet
    const line = new Set([...data.mid, ...data.midlow]);
    const near = new Set<number>();
    for (let t = 0; t < data.tri.length; t += 3) {
      const v = [data.tri[t]!, data.tri[t + 1]!, data.tri[t + 2]!];
      if (v.some((x) => line.has(x))) v.forEach((x) => near.add(x));
    }
    for (const i of near) {
      if (!line.has(i)) for (let x = 0; x < 3; x++) this.colour[i * 3 + x]! *= 0.95;
    }
    this.edge = Float32Array.from([...data.mid, ...data.midlow].flatMap((i) => [0, 1, 2].map((x) => data.colour[i * 3 + x]!)));
    const arch = (ids: Uint16Array, { count: many, reach }: { count: number; reach: number }) => Array.from({ length: many }, (_, i) => {
      const az = ((i / (many - 1)) * 2 - 1) * reach, at = this.along(ids, az, (v) => neutral[v * 3]!, (v) => neutral[v * 3 + 1]!, (v) => neutral[v * 3 + 2]!);
      return [az, at[0], at[1]] as const;
    });
    this.gums = { up: arch(data.mid, TEETH.up), low: arch(data.midlow, TEETH.low) };

    // soft shadow in the socket, deepest under the brow and at the outer corner
    for (let i = 0; i < n; i++) for (const side of [1, -1]) {
      const [yaw, pitch, far] = this.toEye(...this.mapPoint(data.map[i * 3]!, data.map[i * 3 + 1]!, data.map[i * 3 + 2]!), side);
      if (far > 1.9) continue;
      const above = smooth(-0.35, 0.55, pitch), wide = Math.hypot(yaw - 0.1, (pitch - 0.1) * 1.1);
      const k = SOCKET * (0.35 + 0.65 * above) * (1 - smooth(0.8, 1.5, wide)) * (1 - smooth(1.2, 1.9, far));
      this.colour[i * 3]! *= 1 - k * 0.8; this.colour[i * 3 + 1]! *= 1 - k * 1.1; this.colour[i * 3 + 2]! *= 1 - k * 1.1;
    }

    this.plain = this.colour.slice();

    // where the lid opening splits into an upper and a lower arc
    const bind = Array.from(data.rimL, (i) => this.toEye(...this.mapPoint(data.map[i * 3]!, data.map[i * 3 + 1]!, data.map[i * 3 + 2]!), 1));
    const inner = bind.reduce((b, p, i) => (p[0] < bind[b]![0] ? i : b), 0), outer = bind.reduce((b, p, i) => (p[0] > bind[b]![0] ? i : b), 0);
    const walk = (step: number) => {
      const o = [inner];
      for (let i = inner; i !== outer; ) { i = (i + step + bind.length) % bind.length; o.push(i); }
      return o;
    };
    const one = walk(1), two = walk(-1);
    const mean = (l: number[]) => l.reduce((t, i) => t + bind[i]![1], 0) / l.length;
    [this.upperArc, this.lowerArc] = mean(one) > mean(two) ? [one, two] : [two, one];

    const cell = (x: number, from: number) => Math.floor((x + from) / 0.05);
    for (let t = 0; t < data.tri.length; t += 3) {
      const as = [0, 1, 2].map((k) => data.map[data.tri[t + k]! * 3]!), es = [0, 1, 2].map((k) => data.map[data.tri[t + k]! * 3 + 1]!);
      if (Math.max(...es) < 0.2) continue;
      for (let i = cell(Math.min(...as), 1.4); i <= cell(Math.max(...as), 1.4); i++)
        for (let j = cell(Math.min(...es), 0.8); j <= cell(Math.max(...es), 0.8); j++) (this.grid[j * 60 + i] ??= []).push(t);
    }

    const bp = new Float32Array(BALL_U * BALL_V * 6), bi: number[] = [];
    for (let s = 0; s < 2; s++) for (let v = 0; v < BALL_V; v++) for (let u = 0; u < BALL_U; u++) {
      const o = (s * BALL_V + v) * BALL_U + u;
      this.fromEye(ballYaw(u), ballPitch(v), 1, s ? -1 : 1, bp, o * 3);
      if (u < BALL_U - 1 && v < BALL_V - 1) {
        const a = o, b = o + 1, c = o + BALL_U, e = c + 1;
        if (s) bi.push(a, c, b, b, c, e); else bi.push(a, b, c, b, e, c);
      }
    }
    this.ball = { position: bp, shade: new Float32Array(BALL_U * BALL_V * 2), index: Uint32Array.from(bi) };
  }

  solve(input: Controls) {
    const c = {} as Controls;
    for (const k of CONTROLS) {
      const v = input[k], [lo, hi] = LIMITS[k];
      c[k] = Number.isFinite(v) ? clamp(v, lo, hi) : 0;
    }
    this.skin(c);
    this.mouth(c);
    this.lids(c);
    this.brows(c);
    this.normals();
  }

  private mapPoint(a: number, e: number, r: number): [number, number, number] {
    const c = Math.cos(e);
    return [r * Math.sin(a) * c + HEAD[0], r * Math.sin(e) + HEAD[1], r * Math.cos(a) * c + HEAD[2]];
  }

  /** Head space to yaw, pitch and distance about an eyeball, mirrored so both eyes share one frame. */
  private toEye(x: number, y: number, z: number, side: number): [number, number, number] {
    const px = x * side - EYE.x, py = y - EYE.y, pz = z - EYE.z, c = Math.cos(EYE.turn), s = Math.sin(EYE.turn);
    const lx = px * c - pz * s, lz = px * s + pz * c, r = Math.hypot(lx, py, lz);
    return [Math.atan2(lx, lz), Math.asin(py / r), r / EYE.radius];
  }

  private fromEye(yaw: number, pitch: number, r: number, side: number, out: Float32Array, o: number) {
    const c = Math.cos(EYE.turn), s = Math.sin(EYE.turn), cp = Math.cos(pitch), R = EYE.radius * r;
    const lx = Math.sin(yaw) * cp * R, lz = Math.cos(yaw) * cp * R;
    out[o] = side * (EYE.x + lx * c + lz * s);
    out[o + 1] = EYE.y + Math.sin(pitch) * R;
    out[o + 2] = EYE.z - lx * s + lz * c;
  }

  private skin(c: Controls) {
    const { d, move, h } = this, n = d.count;
    move.fill(0);
    const add = (name: string, a: number, e: number, r = 0) => {
      const k = h[name]! * 3;
      move[k]! += a; move[k + 1]! += e; move[k + 2]! += r;
    };
    const jaw = c.jaw, open = Math.max(0, jaw), tuck = Math.min(0, c.lipLowC), out = [0, 0] as [number, number], up = [0, 0] as [number, number], smiles = [0, 0] as [number, number];
    for (const [q, S, s] of [[0, "L", 1], [1, "R", -1]] as const) {
      const lifted = room(c[`cornerUp${S}`], c.jaw), smile = Math.max(0, lifted), frown = Math.max(0, -lifted), wide = c[`cornerOut${S}`];
      // lips have a length. What an open jaw or a round mouth uses, the corners give back
      out[q] = wide * REACH.out + smile * 0.02 - frown * 0.02 - open * 0.05 - c.pucker * REACH.gather;
      up[q] = smile * REACH.up - frown * REACH.down - c.pucker * 0.02;
      smiles[q] = smile * 0.85 - frown * 0.15;
      this.raise[q] = up[q]!;
      const lift = c[`lipUp${S}`], drop = c[`lipLow${S}`], push = c.pucker * 0.012;
      add(`corner${S}`, 0, 0, push);
      add(`up${S}3`, 0, lift * 0.03, push);
      add(`up${S}2`, 0, lift * 0.05, push + lift * 0.004);
      add(`up${S}1`, 0, lift * 0.034 + c.lipUpC * 0.018, push);
      add(`lo${S}3`, 0, -drop * 0.03, push);
      add(`lo${S}2`, 0, -drop * 0.055, push);
      add(`lo${S}1`, 0, -drop * 0.036 - c.lipLowC * 0.02, push + tuck * 0.035);
      // lifting the corner packs flesh under the eye
      const raise = c[`cheek${S}`], cheek = raise + smile * 0.35, puff = c[`puff${S}`];
      add(`cheek${S}`, s * (cheek * 0.012 + wide * 0.01), cheek * 0.05 - frown * 0.05, cheek * 0.017 + puff * 0.034 - open * 0.008 - c.pucker * 0.01);
      add(`under${S}`, 0, raise * 0.042 + smile * 0.012 + c[`lidLow${S}`] * 0.016, raise * 0.007);
      add(`nose${S}`, s * (smile * 0.012 + lift * 0.012 - c.pucker * 0.012), lift * 0.024 + smile * 0.007 + c.nose * 0.012, lift * 0.006);
      const bi = c[`browIn${S}`], bm = c[`browMid${S}`], bo = c[`browOut${S}`];
      add(`browIn${S}`, -s * c.browPinch * 0.045, bi * 0.066 - c.browPinch * 0.012, c.browPinch * 0.01 + bi * 0.006);
      add(`browMid${S}`, -s * c.browPinch * 0.015, bm * 0.069, bm * 0.008);
      add(`browOut${S}`, 0, bo * 0.058, bo * 0.003);
    }
    const sink = Math.max(0, -c.cornerUpL) + Math.max(0, -c.cornerUpR);
    add("upC", 0, sink * 0.012 + c.lipUpC * 0.03 + (c.lipUpL + c.lipUpR) * 0.008 + open * 0.01 - c.press * 0.006, c.pucker * 0.012);
    add("loC", 0, sink * 0.012 - c.lipLowC * 0.036 - (c.lipLowL + c.lipLowR) * 0.006 + c.press * 0.01, c.pucker * 0.012 + tuck * 0.05);
    add("chin", 0, sink * 0.006 + c.press * 0.014 - c.lipLowC * 0.008, c.press * 0.006);
    add("nose", 0, c.nose * 0.016 + (c.lipUpL + c.lipUpR) * 0.005);
    add("bridge", 0, (c.browInL + c.browInR) * 0.007, c.browPinch * 0.004);
    const shift = c.mouthX * 0.06;
    for (const k of this.lips) add(k, shift, 0);
    add("nose", shift * 0.25, 0);

    const { a, e, r } = this, rest = this.rig.neutral;
    for (let i = 0; i < n; i++) { a[i] = rest[i * 3]!; e[i] = rest[i * 3 + 1]!; r[i] = rest[i * 3 + 2]!; }
    for (let k = 0; k < d.influence.length; k++) {
      const da = move[k * 3]!, de = move[k * 3 + 1]!, dr = move[k * 3 + 2]!;
      if (!da && !de && !dr) continue;
      const { index: I, weight: V } = d.influence[k]!;
      for (let q = 0; q < I.length; q++) { const i = I[q]!, w = V[q]!; a[i]! += w * da; e[i]! += w * de; r[i]! += w * dr; }
    }
    this.rig.corners(a, e, r, out, up, smiles);
    this.rig.open(a, e, r, jaw, c.jawX * 0.06);
    // lips never pass through each other, and stay sealed until something opens them
    const parted = open + Math.max(0, c.lipUpC, c.lipUpL, c.lipUpR, c.lipLowC, c.lipLowL, c.lipLowR), seal = Math.max(1 - smooth(0, 0.06, parted), smooth(0, 0.35, c.press) * (1 - smooth(0.15, 0.45, jaw)));
    for (let q = 1; q < d.mid.length - 1; q++) {
      const u = d.mid[q]!, l = d.midlow[q]!;
      for (const x of [a, e, r]) { const m = (x[u]! + x[l]!) / 2; x[u] = mix(x[u]!, m, seal); x[l] = mix(x[l]!, m, seal); }
      if (e[l]! > e[u]!) { const m = (e[l]! + e[u]!) / 2; e[l] = m; e[u] = m; }
    }
    const drawn = smooth(0.3, 0.8, open) * smooth(0.3, 0.8, -Math.max(c.cornerOutL, c.cornerOutR));
    if (drawn > 0) this.soften(drawn);
    const round = smooth(0.35, 0.75, c.pucker) * smooth(0.08, 0.35, open);
    if (round > 0) this.gather(round);
    if (c.pucker > 0.05) this.relax(smooth(0.05, 0.5, c.pucker));
    for (let i = 0; i < n; i++) this.put(i, a[i]!, e[i]!, r[i]!);
  }

  /** Lets ridges in the skin round gathered lips melt into the form underneath. */
  private relax(amount: number) {
    const { a, e, r, over, loose } = this;
    for (const { i, ring } of loose) { over[i] = r[i]! - this.rig.form(a[i]!, e[i]!); for (const j of ring) over[j] = r[j]! - this.rig.form(a[j]!, e[j]!); }
    for (const { i } of loose) r[i]! -= over[i]!;
    for (let pass = 0; pass < 10; pass++) for (const { i, ring, w } of loose) { let sum = 0; for (let j = 0; j < ring.length; j++) sum += over[ring[j]!]!; over[i]! += (sum / ring.length - over[i]!) * w * amount; }
    for (const { i } of loose) r[i]! += over[i]!;
  }

  /** A mouth stretched tall pulls its edge into one even curve. Left to the few points that move it, a yawn has six corners. */
  private soften(amount: number) {
    const { a, e, d: { mid, midlow } } = this, m = mid.length, half = (m - 1) / 2;
    const slide = [mid, midlow].map((ids) => {
      const x = Array.from(ids, (i) => a[i]!), y = Array.from(ids, (i) => e[i]!), level = (q: number) => mix(e[ids[0]!]!, e[ids[m - 1]!]!, q / (m - 1));
      for (let pass = 0; pass < 90; pass++) for (const line of [x, y]) for (let q = 1, before = line[0]!; q < m - 1; q++) { const now = line[q]!; line[q] = (before + 2 * now + line[q + 1]!) / 4; before = now; }
      // evened out, but still open as far
      const taller = (e[ids[half]!]! - level(half)) / ((y[half]! - level(half)) || 1);
      return x.map((nx, q) => [(nx - a[ids[q]!]!) * amount, (level(q) + (y[q]! - level(q)) * taller - e[ids[q]!]!) * amount] as const);
    });
    for (const { i, q, w, low } of this.muzzle) { const line = slide[low ? 1 : 0]!, k = Math.min(m - 2, Math.floor(q)), f = q - k; a[i]! += mix(line[k]![0], line[k + 1]![0], f) * w; e[i]! += mix(line[k]![1], line[k + 1]![1], f) * w; }
  }

  /**
   * The shape of "oh" and "oo". His muzzle holds the upper lip up in the middle, so the top is a soft peak and the lower lip hangs round beneath it. An even oval reads as a hole.
   * It also brings the corners forward: with those left back on the cheeks and the middle out on the snout, the mouth is a beak from the side.
   */
  private gather(amount: number) {
    const { a, e, r, d: { mid, midlow } } = this, m = mid.length, half = (m - 1) / 2, L = mid[m - 1]!, R = mid[0]!;
    const ca = (a[L]! + a[R]!) / 2, wide = (a[L]! - a[R]!) / 2, lack = Math.max(0, 0.1 * smooth(0.4, 0.9, amount) - (e[mid[half]!]! - e[midlow[half]!]!)), top = e[mid[half]!]! + lack * 0.4, bottom = e[midlow[half]!]! - lack * 0.6, narrow = clamp(mix(1, ((top - bottom) * 0.8) / Math.max(wide, 1e-4), smooth(0.3, 0.9, amount)), 0.3, 1), ce = clamp(mix((e[L]! + e[R]!) / 2, mix(bottom, top, 0.46), 0.75), Math.min(bottom, top), Math.max(bottom, top));
    const front = (i: number) => r[i]! * Math.cos(a[i]!) * Math.cos(e[i]!), side = (front(L) + front(R)) / 2;
    const slide = [mid, midlow].map((ids, low) => {
      const out = front(ids[half]!) - side;
      return Array.from(ids, (i, q) => {
        const turn = Math.PI * (1 - q / (m - 1)), x = Math.cos(turn), rise = low ? (1 - Math.abs(x) ** 2.2) ** 0.75 : (1 - Math.abs(x) ** 2.1) ** 0.92, na = ca + wide * narrow * x, ne = ce + (low ? bottom - ce : top - ce) * rise;
        return [(na - a[i]!) * amount, (ne - e[i]!) * amount, ((side + POUT + out * (FLAT[0] + FLAT[1] * rise)) / (Math.cos(na) * Math.cos(ne)) - r[i]!) * amount] as const;
      });
    });
    for (const { i, q, w, low } of this.muzzle) { const line = slide[low ? 1 : 0]!, k = Math.min(m - 2, Math.floor(q)), f = q - k, x = line[k]!, y = line[k + 1]!; a[i]! += mix(x[0], y[0], f) * w; e[i]! += mix(x[1], y[1], f) * w; r[i]! += mix(x[2], y[2], f) * w * w; }
  }

  private put(o: number, a: number, e: number, r: number) {
    const c = Math.cos(e), P = this.position;
    P[o * 3] = r * Math.sin(a) * c + HEAD[0];
    P[o * 3 + 1] = r * Math.sin(e) + HEAD[1];
    P[o * 3 + 2] = r * Math.cos(a) * c + HEAD[2];
  }

  /** Height and depth of a lip straight in front of a direction round his head, held at the corners beyond its ends. */
  private along(ids: Uint16Array, az: number, a = (i: number) => this.a[i]!, e = (i: number) => this.e[i]!, r = (i: number) => this.r[i]!): [number, number] {
    let q = 0;
    while (q < ids.length - 2 && a(ids[q + 1]!) < az) q++;
    const p = ids[q]!, n = ids[q + 1]!, f = clamp((az - a(p)) / Math.max(1e-5, a(n) - a(p)), 0, 1);
    return [mix(e(p), e(n), f), mix(r(p), r(n), f)];
  }

  private mouth(c: Controls) {
    const { d, a, e, r, parts, inner, edge, colour, rig, gums } = this, { mid, midlow } = d, m = mid.length, half = (m - 1) / 2, L = mid[m - 1]!, R = mid[0]!;
    const slide = c.jawX * 0.06, tall = e[mid[half]!]! - e[midlow[half]!]!, wide = a[L]! - a[R]!, middle = (a[L]! + a[R]!) / 2, round = smooth(0.2, 0.75, c.pucker), open = smooth(0.02, 0.09, tall);

    // the lips roll over from the skin into the mouth, always towards the opening, so they have thickness from every side
    const reach = mix(FLESH.reach[0], FLESH.reach[1], round), deep = mix(FLESH.deep[0], FLESH.deep[1], round);
    for (let q = 0; q < m; q++) {
      const gap = e[mid[q]!]! - e[midlow[q]!]!, room = mix(gap, Math.min(tall, wide) * 0.9, round * open), plump = reach * (1 - Math.exp(-room / (2 * reach)));
      // where they touch there is a dark crease. Parted, they are only skin
      const crease = 1 - smooth(0.004, 0.035, Math.max(gap, tall * 0.3)), k = mix(0.95, 0.36, crease), warm = mix(1, 0.72, crease);
      for (let low = 0; low < 2; low++) {
        const ids = low ? midlow : mid, other = low ? mid : midlow, i = ids[q]!, p = q ? ids[q - 1]! : other[1]!, n = q < m - 1 ? ids[q + 1]! : other[m - 2]!, s = low ? -1 : 1;
        const ta = a[n]! - a[p]!, te = e[n]! - e[p]!, far = Math.hypot(ta, te) || 1, da = (s * te) / far, de = (-s * ta) / far, start = (low ? parts.lipLow : parts.lipUp).start, o = (low * m + q) * 3;
        for (let k = 0; k < LIP_ROWS; k++) {
          const turn = ((k + 1) / LIP_ROWS) * FLESH.turn, over = plump * Math.sin(turn), back = deep * (1 - Math.cos(turn));
          inner[o] = a[i]! + da * over; inner[o + 1] = e[i]! + de * over; inner[o + 2] = r[i]! - back;
          this.put(start + k * m + q, inner[o]!, inner[o + 1]!, inner[o + 2]!);
        }
        for (let x = 0; x < 3; x++) colour[i * 3 + x] = edge[o + x]! * k * (x ? warm : 1);
      }
    }
    // behind them it widens into a real space, whatever shape the lips make
    for (let q = 0; q < m; q++) {
      const s = (q / half) - 1, end = Math.sqrt(Math.max(0, 1 - s * s)), u = q * 3, l = (m + q) * 3;
      for (let k = 0; k < BAG_ROWS; k++) {
        const t = k / (BAG_ROWS - 1), dome = k % (BAG_ROWS - 1) ? Math.sqrt(Math.sin(Math.PI * t)) : 0, level = smooth(0.1, 0.9, t);
        this.put(parts.bag.start + k * m + q, middle + (mix(inner[u]!, inner[l]!, t) - middle) * (1 + dome * round * 0.8), mix(inner[u + 1]!, inner[l + 1]!, level) + (0.5 - t) * dome * (0.05 * end + 0.14 * round), mix(inner[u + 2]!, inner[l + 2]!, t) - dome * (0.06 + 0.13 * end));
      }
    }

    // the upper teeth belong to the skull and the lower to the jaw. Only a smile, which lifts the whole cheek, takes them along
    const stretch = Math.max(1, wide / 0.96);
    for (const row of ["up", "low"] as const) {
      const { count: many, reach: span, fang, long, tusk } = TEETH[row], upper = row === "up", s = upper ? 1 : -1, list = upper ? parts.teeth : parts.fangs;
      list.forEach((part, i) => {
        const [az, ge, gr] = gums[row][i]!, at = az * stretch, lift = this.raise[at > 0 ? 0 : 1]! * (at / 0.47) ** 2 * 0.92, near = Math.min(i, many - 1 - i), size = (near === fang ? tusk : long * UNEVEN[(i + (upper ? 0 : 5)) % UNEVEN.length]!) * (upper ? 1 - 0.7 * round : 1);
        const [le, lr] = this.along(upper ? mid : midlow, at), lean = this.raise[at > 0 ? 0 : 1]! * at * 8.3, sunk = upper ? 0 : 0.032 * (1 - smooth(0.4, 0.85, c.jaw)) + 0.05 * round, tip = ge + lift - s * size - sunk;
        // rooted out of sight behind the lip, however far that is pulled back
        const root = upper ? Math.max(ge + lift, le) + 0.016 : ge + lift - 0.03 - sunk, width = (span / (many - 1)) * stretch * (near === fang ? 1.02 : 0.98), deepIn = (upper ? Math.min(gr, lr + 0.01) : gr) - (upper ? 0.034 : 0.044);
        for (let y = 0; y < TOOTH_ROWS; y++) for (let x = 0; x < TOOTH_RING; x++) {
          const t = Math.sin(((y / (TOOTH_ROWS - 1)) * Math.PI) / 2), th = -(x / TOOTH_RING) * Math.PI * 2, w = width * Math.sqrt(Math.max(0, 1 - t ** (near === fang ? 1.7 : 3.6))), px = Math.cos(th) * w, pe = mix(root, tip, t) + px * lean, pr = deepIn + Math.sin(th) * w * 0.14 - (1 - t) * 0.004;
          if (upper) this.put(part.start + y * TOOTH_RING + x, at + px, pe, pr);
          else { const p = rig.hinge(at + px, pe, pr, 1, c.jaw, slide); this.put(part.start + y * TOOTH_RING + x, p[0]!, p[1]!, p[2]!); }
        }
      });
    }

    // his tongue lies on the floor of the jaw and swings with it. Its tip lifts behind the teeth for "th", "d", "n" and "l"
    const [, floor, front] = gums.low[(TEETH.low.count - 1) / 2]!;
    for (let v = 0; v < TONGUE_V; v++) for (let u = 0; u < TONGUE_U; u++) {
      const x = (u / (TONGUE_U - 1)) * 2 - 1, y = (v / (TONGUE_V - 1)) ** 1.5, w = 0.21 * Math.sqrt(1 - (1 - y) ** 2), dome = Math.sqrt(1 - x * x * 0.98) * Math.sin(Math.min(1, y * 1.6 + 0.12) * Math.PI * 0.5), groove = Math.exp(-((x / 0.16) ** 2)) * smooth(0.1, 0.5, y), curl = c.tongue * (1 - y) ** 1.6;
      const p = rig.hinge(x * w, floor - 0.055 + dome * 0.05 - groove * 0.008 + curl * 0.1, front - 0.066 - y * 0.17 + curl * 0.022 - x * x * y * 0.012, 0.96, c.jaw, slide);
      this.put(parts.tongue.start + v * TONGUE_U + u, p[0]!, p[1]!, p[2]!);
    }
  }

  private lids(c: Controls) {
    const P = this.position, rims = [this.d.rimL, this.d.rimR], rimAt: [number, number, number][] = [];
    for (let q = 0; q < 2; q++) {
      const S = q ? "R" : "L", side = q ? -1 : 1, rim = rims[q]!, part = this.parts.lids[q]!, edge = this.margin[q]!;
      for (let i = 0; i < rim.length; i++) { const v = rim[i]! * 3; rimAt[i] = this.toEye(P[v]!, P[v + 1]!, P[v + 2]!, side); }
      let midYaw = 0, midPitch = 0;
      for (const p of rimAt) { midYaw += p[0] / rimAt.length; midPitch += p[1] / rimAt.length; }
      rimAt.forEach((p, i) => WALL.forEach(([into, down], r) => this.fromEye(mix(p[0], midYaw, into), mix(p[1], midPitch, into), mix(p[2], 1, down), side, P, (part.wall.start + r * rim.length + i) * 3)));
      const arc = (ids: number[], x: number) => {
        let i = 0;
        while (i < ids.length - 2 && rimAt[ids[i + 1]!]![0] < x) i++;
        const p = rimAt[ids[i]!]!, n = rimAt[ids[i + 1]!]!;
        return mix(p[1], n[1], clamp((x - p[0]) / Math.max(1e-4, n[0] - p[0]), 0, 1));
      };
      const inner = rimAt[this.upperArc[0]!]![0] - 0.06, outer = rimAt[this.upperArc.at(-1)!]![0] + 0.07;
      const shut = c[`lidUp${S}`], squint = c[`lidLow${S}`], tilt = c[`lidTilt${S}`], close = clamp(shut * 1.07, 0, 1), level = arc(this.lowerArc, (inner + outer) / 2);
      // cheeks that push up turn a closed eye into a smile, and without them it is asleep
      const glad = smooth(0.4, 0.85, squint);
      for (let j = 0; j < LID_COLS; j++) {
        const t = j / (LID_COLS - 1), x = t * 2 - 1, yaw = mix(inner, outer, t), U = arc(this.upperArc, yaw), L = arc(this.lowerArc, yaw), span = Math.max(0, U - L), bow = 1 - x * x;
        // asleep, they meet low and hang. Smiling, they meet in an arch, highest where it shows from the front
        const arch = 1 - ((x + 0.2) / (x < -0.2 ? 0.8 : 1.2)) ** 2, line = mix(L + span * 0.13 - 0.06 * bow + 0.04, level + 0.16 + 0.4 * arch, glad), rest = U - 0.055 - 0.02 * bow - 0.03 * smooth(0.2, 1, x);
        let up = shut >= 0 ? mix(rest, line, close) : rest - shut * 0.32;
        // a half-closed lid keeps its curve, or a plain blink looks sly halfway down. Only when he means it does it cut across on a slant, low by his nose
        const sly = smooth(0.05, 0.5, -tilt);
        up += (0.09 * sly * x + (1 - sly) * (0.13 * bow - 0.075 * x)) * Math.sin(Math.PI * close);
        up -= (tilt * 0.2 * x * (0.35 + 0.65 * Math.abs(x)) + Math.abs(tilt) * 0.05) * (1 - close);
        up = Math.min(up, U - 0.04);
        let low = mix(mix(L - 0.05, line, clamp(squint, 0, 1) * 0.5) + Math.max(0, squint) * 0.13 * bow + Math.min(0, squint) * 0.1, line, smooth(0.45, 1, close));
        if (low > up - 0.012) { const meet = mix(up, low, 0.35); up = meet + 0.006; low = meet - 0.006; }
        edge.alpha[j] = yaw; edge.up[j] = up; edge.low[j] = low;
        // where the lids meet there is a soft dark line with a shadow above it, or a closed eye is a bare ball
        const seam = smooth(0.7, 1, close) * (0.35 + 0.65 * bow);
        const shade = (start: number, r: number, by: number) => { const at = (start + r * LID_COLS + j) * 3; for (let x = 0; x < 3; x++) this.colour[at + x] = this.plain[at + x]! * (1 - Math.min(0.9, by * (x ? 1.12 : 0.85))); };
        for (let r = 0; r < UPPER_ROWS; r++) shade(part.up.start, r, seam * (r >= UPPER_ROWS - 2 ? 0.66 : 0.13 * smooth(0.55, 1, r / (UPPER_ROWS - 3))));
        for (let r = 0; r < LOWER_ROWS; r++) shade(part.low.start, r, seam * (r >= LOWER_ROWS - 2 ? 0.66 : 0.08 * smooth(0.6, 1, r / (LOWER_ROWS - 3))));
        const top = Math.max(U, up) + 0.16, bottom = Math.min(L, low) - 0.16, seat = 1 - 0.02 * Math.pow(Math.abs(x), 4);
        for (let r = 0; r < UPPER_ROWS; r++) {
          const v = r / (UPPER_ROWS - 1), last = r === UPPER_ROWS - 1;
          this.fromEye(yaw, last ? up - 0.006 : mix(top, up, Math.pow(v / 0.9, 0.85)), last ? 1 : (mix(1.034, 1.012, close) + 0.02 * Math.sin(Math.PI * Math.min(1, v * 1.05)) * (0.4 - 0.1 * close)) * seat, side, P, (part.up.start + r * LID_COLS + j) * 3);
        }
        for (let r = 0; r < LOWER_ROWS; r++) {
          const v = r / (LOWER_ROWS - 1), last = r === LOWER_ROWS - 1;
          this.fromEye(yaw, last ? low + 0.008 : mix(bottom, low, Math.min(1, v / 0.84)), last ? 1 : (1.03 + 0.026 * Math.sin(Math.PI * v)) * seat, side, P, (part.low.start + r * LID_COLS + j) * 3);
        }
      }
      const at = (list: Float32Array, t: number) => {
        const x = clamp(t, 0, 1) * (LID_COLS - 1), i = Math.min(LID_COLS - 2, Math.floor(x));
        return mix(list[i]!, list[i + 1]!, x - i);
      };
      for (let v = 0; v < BALL_V; v++) for (let u = 0; u < BALL_U; u++) {
        const yaw = ballYaw(u), pitch = ballPitch(v), t = (yaw - inner) / (outer - inner);
        this.ball.shade[(q * BALL_V + v) * BALL_U + u] = (0.42 + 0.58 * smooth(-0.02, 0.42, at(edge.up, t) - pitch)) * (0.72 + 0.28 * smooth(-0.02, 0.2, pitch - at(edge.low, t))) * (0.62 + 0.38 * smooth(-0.02, 0.22, Math.min(t, 1 - t)));
      }
      const gx = c.gazeX * 0.5 + side * 0.31, gy = c.gazeY * 0.4 + 0.1, cp = Math.cos(gy);
      this.gaze[q * 3] = Math.sin(gx) * cp;
      this.gaze[q * 3 + 1] = Math.sin(gy);
      this.gaze[q * 3 + 2] = Math.cos(gx) * cp;
    }
    this.pupil = c.pupil;
  }

  /** Opening between the lids along each eye, in radians. Left eye first. */
  lidGap(): number[][] {
    return this.margin.map((m) => Array.from(m.up, (up, j) => up - m.low[j]!));
  }

  /** A point on the moved skin above the eyes, with its outward direction. */
  private onSkin(a: number, e: number, out: number[], slot: number) {
    const { a: A, e: E } = this, T = this.d.tri, P = this.position, i = Math.floor((a + 1.4) / 0.05), j = Math.floor((e + 0.8) / 0.05);
    let best = 0, bu = 0, bv = 0, miss = Infinity;
    const look = (t: number) => {
      const p = T[t]!, q = T[t + 1]!, s = T[t + 2]!, x1 = A[q]! - A[p]!, y1 = E[q]! - E[p]!, x2 = A[s]! - A[p]!, y2 = E[s]! - E[p]!, x = a - A[p]!, y = e - E[p]!, det = x1 * y2 - x2 * y1;
      const u = (x * y2 - x2 * y) / det, v = (x1 * y - x * y1) / det, off = Math.max(-u, -v, u + v - 1);
      if (off < miss) { miss = off; best = t; bu = u; bv = v; }
    };
    if (this.seat[slot]! >= 0) look(this.seat[slot]!);
    for (let dj = -2; dj <= 2 && miss > 0; dj++) for (let di = -1; di <= 1 && miss > 0; di++) {
      const cell = this.grid[(j + dj) * 60 + i + di];
      if (cell) for (let n = 0; n < cell.length && miss > 0; n++) look(cell[n]!);
    }
    this.seat[slot] = best;
    const p = T[best]! * 3, q = T[best + 1]! * 3, s = T[best + 2]! * 3;
    let l = 0;
    for (let k = 0; k < 3; k++) {
      out[k] = P[p + k]! * (1 - bu - bv) + P[q + k]! * bu + P[s + k]! * bv;
      out[3 + k] = out[k]! - HEAD[k]!;
      l += out[3 + k]! ** 2;
    }
    l = Math.sqrt(l);
    for (let k = 3; k < 6; k++) out[k]! /= l;
  }

  private brows(c: Controls) {
    const P = this.position, o: number[] = [];
    for (let q = 0; q < 2; q++) {
      const S = q ? "R" : "L", side = q ? -1 : 1, part = this.parts.brows[q]!;
      // up, there is only so much forehead before a brow goes over the top of his head. Down, it has room
      const far = (v: number) => (v > 0 ? 0.74 * v : v), bi = far(c[`browIn${S}`]), bm = far(c[`browMid${S}`]), bo = far(c[`browOut${S}`]);
      const line = (t: number): [number, number] => {
        const i = (1 - t) * (1 - t), m = 2 * t * (1 - t), u = t * t;
        return [i * (0.255 - c.browPinch * 0.07) + m * (0.46 - c.browPinch * 0.02) + u * 0.715, i * (0.47 + bi * 0.125 + bm * 0.026) + m * (0.604 + bm * 0.142) + u * (0.496 + bo * 0.105 + bm * 0.014) + 0.018 * Math.max(0, 1 - Math.abs(t - 0.42) / 0.3)]; // a ridge with a clear angle in it, not an even arch
      };
      for (let j = 0; j < BROW_COLS; j++) {
        const t = j / (BROW_COLS - 1), [a, e] = line(t), [a1, e1] = line(Math.min(1, t + 0.02)), [a0, e0] = line(Math.max(0, t - 0.02));
        const tx = a1 - a0, ty = e1 - e0, tl = Math.hypot(tx, ty) || 1, half = 0.09 * Math.sqrt(Math.max(0, 1 - (1 - Math.min(1, t / 0.16)) ** 2)) * (1 - 0.8 * t) * Math.sqrt(1 - t ** 5);
        for (let r = 0; r < BROW_ROWS; r++) {
          const w = (r / (BROW_ROWS - 1)) * 2 - 1, v = (part.start + r * BROW_COLS + j) * 3;
          this.onSkin(side * (a - (ty / tl) * w * half), e + (tx / tl) * w * half, o, (q * BROW_ROWS + r) * BROW_COLS + j);
          const high = -0.002 + 0.011 * Math.sqrt(Math.max(0, 1 - w * w)) * Math.min(1, half / 0.05);
          for (let k = 0; k < 3; k++) P[v + k] = o[k]! + o[3 + k]! * high;
        }
      }
    }
  }

  private normals() {
    const { position: P, normal: N, index: I, d } = this;
    N.fill(0);
    const { mid, midlow } = d, m = mid.length, S = (this.flat ??= new Float32Array(m * 6)), skin = d.tri.length;
    for (let t = 0; t < I.length; t += 3) {
      if (t === skin) for (let q = 0; q < m; q++) for (let x = 0; x < 3; x++) { S[q * 3 + x] = N[mid[q]! * 3 + x]!; S[(m + q) * 3 + x] = N[midlow[q]! * 3 + x]!; }
      const a = I[t]! * 3, b = I[t + 1]! * 3, c = I[t + 2]! * 3;
      const ux = P[b]! - P[a]!, uy = P[b + 1]! - P[a + 1]!, uz = P[b + 2]! - P[a + 2]!, vx = P[c]! - P[a]!, vy = P[c + 1]! - P[a + 1]!, vz = P[c + 2]! - P[a + 2]!;
      const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
      N[a]! += x; N[a + 1]! += y; N[a + 2]! += z;
      N[b]! += x; N[b + 1]! += y; N[b + 2]! += z;
      N[c]! += x; N[c + 1]! += y; N[c + 2]! += z;
    }
    for (let i = 0; i < N.length; i += 3) {
      const l = 1 / (Math.sqrt(N[i]! * N[i]! + N[i + 1]! * N[i + 1]! + N[i + 2]! * N[i + 2]!) || 1);
      N[i]! *= l; N[i + 1]! *= l; N[i + 2]! *= l;
    }
    // a lip starts out facing the way the skin does and turns in gradually. Lit as the sharp fold it is, its edge catches a hard pale line
    for (let low = 0; low < 2; low++) for (let q = 0; q < m; q++) {
      const o = (low * m + q) * 3, l = 1 / (Math.hypot(S[o]!, S[o + 1]!, S[o + 2]!) || 1), i = (low ? midlow : mid)[q]! * 3, start = (low ? this.parts.lipLow : this.parts.lipUp).start;
      for (let x = 0; x < 3; x++) N[i + x] = S[o + x]! * l;
      for (let k = 0; k < 4; k++) {
        const v = (start + k * m + q) * 3, w = [0.9, 0.65, 0.35, 0.12][k]!, x = mix(N[v]!, N[i]!, w), y = mix(N[v + 1]!, N[i + 1]!, w), z = mix(N[v + 2]!, N[i + 2]!, w), n = 1 / (Math.hypot(x, y, z) || 1);
        N[v] = x * n; N[v + 1] = y * n; N[v + 2] = z * n;
      }
    }
    N.set(d.normal.subarray(0, d.border * 3), 0);
  }
}

function ballYaw(u: number) { return mix(-1.05, 1.25, u / (BALL_U - 1)); }
function ballPitch(v: number) { return mix(-0.85, 1.12, v / (BALL_V - 1)); }

import { CONTROLS, LIMITS, type Controls } from "./controls.ts";
import { HEAD, type FaceData } from "./face-data.ts";

/**
 * Turns facial controls into geometry.
 *
 * Skin is moved by handles with smooth, independent influence. Lids, lashes,
 * brows, lips, teeth and tongue are rebuilt around the moved skin every frame,
 * so a lid always rides its eyeball, a brow always sits on the forehead and
 * teeth always follow the lips. Nothing here depends on a renderer.
 */

export const EYE = { x: 0.1165, y: 1.233, z: 0.5015, radius: 0.1027, turn: (40 * Math.PI) / 180, iris: (35 * Math.PI) / 180 } as const;

const WALL = [[0.02, 0.3], [0.035, 0.72], [0.03, 1.03]] as const;
const LID_COLS = 33, UPPER_ROWS = 11, LOWER_ROWS = 7, LASHES = 24, LASH_SEG = 4;
const LIP_ROWS = 4, BAG_ROWS = 9, BROW_COLS = 19, BROW_ROWS = 7, TOOTH_RING = 10, TOOTH_ROWS = 6, TONGUE_U = 13, TONGUE_V = 9;
const BALL_U = 25, BALL_V = 21;
const UPPER_TEETH = 15, LOWER_TEETH = 7;
/** His teeth are not a matched set. */
const UNEVEN = [0.8, 1.06, 0.88, 1.14, 1, 0.82, 1.1, 0.94, 1.12, 0.84, 1.02, 1.16, 0.86, 1.04];
/** How far forward the corners and then the middle of a round mouth sit, as shares of how far the snout sticks out. */
const FLAT = [0.25, 0.4] as const;
/** How dark the skin round the eyes gets. The lids start from the same tone, so a closed eye does not stand out. */
const SOCKET = 0.24;

type RGB = readonly [number, number, number];
const INK: RGB = [0.13, 0.045, 0.03], BROW: RGB = [0.3, 0.165, 0.13], BAG: RGB = [0.27, 0.06, 0.055], TOOTH: RGB = [0.97, 0.94, 0.88], TONGUE: RGB = [0.7, 0.27, 0.25];

const clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const smooth = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

interface Part { start: number; cols: number; rows: number }
interface Parts {
  lids: { up: Part; low: Part; lash: Part; spikes: Part; wall: Part }[];
  brows: Part[];
  lipUp: Part; lipLow: Part; bag: Part; tongue: Part;
  upTeeth: Part[]; lowTeeth: Part[];
}

export class FaceSolver {
  readonly position: Float32Array;
  readonly normal: Float32Array;
  readonly colour: Float32Array;
  /** 0 for skin, towards 1 for wet or hard surfaces that take a tight highlight, -1 for the inside of the mouth */
  readonly gloss: Float32Array;
  /** Baked sky visibility of the skin, 1 where geometry is rebuilt live. */
  readonly sky: Float32Array;
  /** How far a renderer should bring a point towards the viewer when it decides what covers what. Lashes stay in front of the brow this way. */
  readonly ahead: Float32Array;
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
  private readonly parts: Parts;
  private readonly margin = [0, 1].map(() => ({ up: new Float32Array(LID_COLS), low: new Float32Array(LID_COLS), lash: new Float32Array(LID_COLS), alpha: new Float32Array(LID_COLS) }));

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
        // the lid darkens towards the lashes, as it does in the film
        const k = smooth(0.8, 1, r), dusk = (1 - SOCKET * 0.45) * (1 - 0.1 * smooth(0.3, 0.85, r));
        return [mix(t[0] * 0.98 * dusk, INK[0], k), mix(t[1] * 0.9 * dusk ** 1.4, INK[1], k), mix(t[2] * 0.86 * dusk ** 1.4, INK[2], k)];
      };
      const lower = (_: number, r: number): RGB => {
        const k = smooth(0.72, 1, r);
        return [mix(t[0], 0.7, k), mix(t[1] * 0.95, 0.3, k), mix(t[2] * 0.95, 0.18, k)];
      };
      const wall: Part = { start: count, cols: rim.length, rows: WALL.length };
      for (let r = 0; r < WALL.length; r++) for (let i = 0; i < rim.length; i++) {
        const k = [0.94, 0.76, 0.6][r]!;
        colour.push(t[0] * k, t[1] * k * k, t[2] * k * k); gloss.push(0);
      }
      const ring = (r: number, i: number) => (r < 0 ? rim[i % rim.length]! : count + r * rim.length + (i % rim.length));
      for (let r = -1; r < WALL.length - 1; r++) for (let i = 0; i < rim.length; i++) {
        const a = ring(r, i), b = ring(r, i + 1), e = ring(r + 1, i), g = ring(r + 1, i + 1);
        if (f) tri.push(a, e, b, b, e, g); else tri.push(a, b, e, b, g, e);
      }
      count += WALL.length * rim.length;
      return { wall, up: sheet(LID_COLS, UPPER_ROWS, upper, 0.12, f), low: sheet(LID_COLS, LOWER_ROWS, lower, 0.2, !f), lash: sheet(LID_COLS, 3, () => INK, 0.1, f), spikes: sheet(3, LASHES * LASH_SEG, () => INK, 0.1, f) };
    });
    // the spike sheet is one long strip: drop the triangles that would join neighbouring lashes
    const joins = (t: number) => lids.some(({ spikes: s }) => {
      const v = [tri[t]!, tri[t + 1]!, tri[t + 2]!];
      return v[0]! >= s.start && v[0]! < s.start + s.rows * 3 && new Set(v.map((x) => Math.floor((x - s.start) / 3 / LASH_SEG))).size > 1;
    });
    for (let t = tri.length - 3; t >= 0; t -= 3) if (joins(t)) tri.splice(t, 3);

    const brows = [0, 1].map((s) => sheet(BROW_COLS, BROW_ROWS, () => BROW, 0.03, s === 1));
    const m = data.mid.length;
    const lipTone = (_: number, r: number): RGB => {
      const k = smooth(0, 0.75, r);
      return [mix(0.5, BAG[0], k), mix(0.15, BAG[1], k), mix(0.09, BAG[2], k)];
    };
    const lipUp = sheet(m, LIP_ROWS, lipTone, (r) => mix(0.25, -1, r), true), lipLow = sheet(m, LIP_ROWS, lipTone, (r) => mix(0.35, -1, r));
    const bag = sheet(m, BAG_ROWS, (_, r) => { const k = 1 - 0.55 * Math.sin(Math.PI * r); return [BAG[0] * k, BAG[1] * k, BAG[2] * k]; }, -1, true);
    const tooth = () => sheet(TOOTH_RING, TOOTH_ROWS, () => TOOTH, 0.7, false, true);
    const upTeeth = Array.from({ length: UPPER_TEETH }, tooth), lowTeeth = Array.from({ length: LOWER_TEETH }, tooth);
    const tongue = sheet(TONGUE_U, TONGUE_V, (u, v) => {
      const k = (1 - 0.18 * Math.exp(-(((u - 0.5) / 0.09) ** 2))) * (1 - 0.6 * smooth(0.35, 1, v));
      return [TONGUE[0] * k, TONGUE[1] * k, TONGUE[2] * k];
    }, 0.45, true);
    this.parts = { lids, brows, lipUp, lipLow, bag, upTeeth, lowTeeth, tongue };

    this.count = count;
    this.position = new Float32Array(count * 3);
    this.normal = new Float32Array(count * 3);
    this.colour = Float32Array.from(colour);
    this.gloss = Float32Array.from(gloss);
    this.sky = new Float32Array(count).fill(1);
    this.sky.set(data.sky);
    this.ahead = new Float32Array(count);
    for (const { lash, spikes } of lids) for (const p of [lash, spikes]) this.ahead.fill(0.06, p.start, p.start + p.cols * p.rows);
    this.index = Uint32Array.from(tri);

    const rest = (i: number) => [data.map[i * 3]!, data.map[i * 3 + 1]!] as const, place = new Map<number, [number, boolean]>();
    data.mid.forEach((i, q) => place.set(i, [q, false]));
    data.midlow.forEach((i, q) => { if (!place.has(i)) place.set(i, [q, true]); });
    for (let i = 0; i < n; i++) {
      const [ai, ei] = rest(i), on = place.get(i);
      if (on) { this.muzzle.push({ i, q: on[0], w: 1, low: on[1] }); continue; }
      let q = 0, far = Infinity;
      data.mid.forEach((v, k) => { const [x, y] = rest(v), away = Math.hypot(x - ai, y - ei); if (away < far) { far = away; q = k; } });
      const w = Math.exp(-((far / 0.13) ** 2));
      if (w > 0.01) this.muzzle.push({ i, q, w, low: ei < rest(data.mid[q]!)[1] });
    }

    // a dark, soft line where the lips meet
    const line = new Set([...data.mid, ...data.midlow]);
    const near = new Set<number>();
    for (let t = 0; t < data.tri.length; t += 3) {
      const v = [data.tri[t]!, data.tri[t + 1]!, data.tri[t + 2]!];
      if (v.some((x) => line.has(x))) v.forEach((x) => near.add(x));
    }
    for (const i of near) {
      const on = line.has(i), k = on ? 0.34 : 0.93, warm = on ? 0.7 : 1;
      this.colour[i * 3]! *= k;
      this.colour[i * 3 + 1]! *= k * warm;
      this.colour[i * 3 + 2]! *= k * warm;
    }

    // soft shadow in the socket, deepest under the brow and at the outer corner
    for (let i = 0; i < n; i++) for (const side of [1, -1]) {
      const [yaw, pitch, far] = this.toEye(...this.mapPoint(data.map[i * 3]!, data.map[i * 3 + 1]!, data.map[i * 3 + 2]!), side);
      if (far > 1.9) continue;
      const above = smooth(-0.35, 0.55, pitch), wide = Math.hypot(yaw - 0.1, (pitch - 0.1) * 1.1);
      const k = SOCKET * (0.35 + 0.65 * above) * (1 - smooth(0.8, 1.5, wide)) * (1 - smooth(1.2, 1.9, far));
      this.colour[i * 3]! *= 1 - k * 0.8; this.colour[i * 3 + 1]! *= 1 - k * 1.1; this.colour[i * 3 + 2]! *= 1 - k * 1.1;
    }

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
    const jaw = c.jaw, open = Math.max(0, jaw);
    // at rest his mouth curves up at the corners. Puckered lips lose that curve, and open into an oval
    const flat = smooth(0.1, 0.7, c.pucker), o = smooth(0.15, 0.75, c.pucker) * open;
    for (const [S, s] of [["L", 1], ["R", -1]] as const) {
      const up = c[`cornerUp${S}`], out = c[`cornerOut${S}`], smile = Math.max(0, up), frown = Math.max(0, -up);
      // a narrow open mouth stays a rounded shape: the lip beside the corner comes in further than the corner does, or its end is a straight wall
      const n = open * Math.max(0, -out);
      // the corner travels on an arc: up and back when it lifts, down and in when it sinks
      const ca = s * (out * 0.075 + smile * 0.035 - frown * 0.04 - open * 0.03 - c.pucker * 0.2), ce = smile * 0.085 - open * 0.035 - c.pucker * 0.02;
      add(`corner${S}`, ca, ce - frown * 0.225 - flat * 0.115 - o * 0.045, c.pucker * 0.03 - smile * 0.006);
      const lift = c[`lipUp${S}`], drop = c[`lipLow${S}`];
      // the rest of the lip narrows and widens in proportion, so it never bunches up at the corner
      add(`up${S}3`, ca * 0.96 - s * n * 0.02, ce * 0.79 + n * 0.016 - frown * 0.205 + lift * 0.03 + open * 0.008 - flat * 0.098 - o * 0.03, c.pucker * 0.03 - smile * 0.004);
      add(`up${S}2`, ca * 0.79 - s * n * 0.024, ce * 0.45 + n * 0.02 - frown * 0.112 + lift * 0.05 + open * 0.012 - flat * 0.046 - o * 0.012, c.pucker * 0.03 + lift * 0.004);
      add(`up${S}1`, ca * 0.44 - s * n * 0.01, ce * 0.14 + n * 0.024 + frown * 0.016 + lift * 0.034 + c.lipUpC * 0.018 + open * 0.014 - flat * 0.014, c.pucker * 0.03);
      add(`lo${S}3`, ca * 0.96 + s * (open * 0.012 - n * 0.012), ce * 0.76 - frown * 0.205 - drop * 0.03 - jaw * 0.09 - flat * 0.092, c.pucker * 0.028 - open * 0.004);
      add(`lo${S}2`, ca * 0.79 + s * (open * 0.022 - n * 0.042), ce * 0.44 + n * 0.012 - frown * 0.112 - drop * 0.055 - jaw * 0.205 - flat * 0.048 + o * 0.06, c.pucker * 0.026 - open * 0.014);
      add(`lo${S}1`, ca * 0.44 + s * open * 0.008, ce * 0.16 + frown * 0.018 - drop * 0.036 - c.lipLowC * 0.02 - jaw * 0.243 - flat * 0.014 + o * 0.036, c.pucker * 0.03 - open * 0.024);
      add(`jaw${S}`, -s * o * 0.03, -frown * 0.07 - jaw * 0.13 + o * 0.06 - drop * 0.008, smile * 0.006 - open * 0.004);
      // lifting the corner packs flesh under the eye
      const raise = c[`cheek${S}`], cheek = raise + smile * 0.45, puff = c[`puff${S}`];
      add(`cheek${S}`, s * (cheek * 0.012 + out * 0.02 - n * 0.02), cheek * 0.05 - frown * 0.1 - open * 0.03 - n * 0.03, cheek * 0.017 + puff * 0.034 - open * 0.006 - c.pucker * 0.01);
      add(`under${S}`, 0, raise * 0.042 + smile * 0.012 + c[`lidLow${S}`] * 0.016, raise * 0.007);
      add(`nose${S}`, s * (smile * 0.012 + lift * 0.012), lift * 0.024 + smile * 0.007 + c.nose * 0.012, lift * 0.006);
      const bi = c[`browIn${S}`], bm = c[`browMid${S}`], bo = c[`browOut${S}`];
      add(`browIn${S}`, -s * c.browPinch * 0.045, bi * 0.06 - c.browPinch * 0.012, c.browPinch * 0.01 + bi * 0.006);
      add(`browMid${S}`, -s * c.browPinch * 0.015, bm * 0.062, bm * 0.007);
      add(`browOut${S}`, 0, bo * 0.055, bo * 0.003);
    }
    const sink = Math.max(0, -c.cornerUpL) + Math.max(0, -c.cornerUpR);
    add("upC", 0, sink * 0.018 + c.lipUpC * 0.03 + (c.lipUpL + c.lipUpR) * 0.008 + open * 0.012 - c.press * 0.006, c.pucker * 0.035);
    add("loC", 0, sink * 0.02 - c.lipLowC * 0.036 - (c.lipLowL + c.lipLowR) * 0.006 - jaw * 0.25 + o * 0.03 + c.press * 0.01, c.pucker * 0.032 - open * 0.028);
    add("chin", 0, sink * 0.006 - jaw * 0.215 + o * 0.06 + c.press * 0.014 - c.lipLowC * 0.008, -open * 0.024 + c.press * 0.006);
    add("nose", 0, c.nose * 0.016 + (c.lipUpL + c.lipUpR) * 0.005);
    add("bridge", 0, (c.browInL + c.browInR) * 0.007, c.browPinch * 0.004);
    const slide = c.jawX * 0.06, shift = c.mouthX * 0.06;
    for (const k of ["loC", "loL1", "loR1", "chin"]) add(k, slide, 0);
    for (const k of ["loL2", "loR2", "loL3", "loR3", "jawL", "jawR"]) add(k, slide * 0.5, 0);
    for (const k of this.lips) add(k, shift, 0);
    add("nose", shift * 0.25, 0);

    const { a, e, r } = this;
    for (let i = 0; i < n; i++) { a[i] = d.map[i * 3]!; e[i] = d.map[i * 3 + 1]!; r[i] = d.map[i * 3 + 2]!; }
    for (let k = 0; k < d.influence.length; k++) {
      const da = move[k * 3]!, de = move[k * 3 + 1]!, dr = move[k * 3 + 2]!;
      if (!da && !de && !dr) continue;
      const { index: I, weight: V } = d.influence[k]!;
      for (let q = 0; q < I.length; q++) { const i = I[q]!, w = V[q]!; a[i]! += w * da; e[i]! += w * de; r[i]! += w * dr; }
    }
    // lips never pass through each other, and stay sealed until something opens them
    const parted = open + Math.max(0, c.lipUpC, c.lipUpL, c.lipUpR, c.lipLowC, c.lipLowL, c.lipLowR), seal = Math.max(1 - smooth(0, 0.06, parted), smooth(0, 0.35, c.press) * (1 - smooth(0.15, 0.45, jaw)));
    for (let q = 1; q < d.mid.length - 1; q++) {
      const u = d.mid[q]!, l = d.midlow[q]!;
      for (const x of [a, e, r]) { const m = (x[u]! + x[l]!) / 2; x[u] = mix(x[u]!, m, seal); x[l] = mix(x[l]!, m, seal); }
      if (e[l]! > e[u]!) { const m = (e[l]! + e[u]!) / 2; e[l] = m; e[u] = m; }
    }
    const round = smooth(0.35, 0.75, c.pucker) * smooth(0.08, 0.35, open);
    if (round > 0) this.oval(round);
    for (let i = 0; i < n; i++) this.put(i, a[i]!, e[i]!, r[i]!);
  }

  /**
   * A few handles can only make a round mouth with corners in it. This slides the lips onto an oval of the same size, and the skin with them.
   * It also flattens them: with the corners left back on the cheeks and the middle out on the snout, the oval is a beak from the side.
   */
  private oval(amount: number) {
    const { a, e, r, d: { mid, midlow } } = this, m = mid.length, half = (m - 1) / 2, L = mid[m - 1]!, R = mid[0]!;
    const ca = (a[L]! + a[R]!) / 2, wide = (a[L]! - a[R]!) / 2, top = e[mid[half]!]!, bottom = e[midlow[half]!]!, ce = mix((e[L]! + e[R]!) / 2, (top + bottom) / 2, 0.6);
    const front = (i: number) => r[i]! * Math.cos(a[i]!) * Math.cos(e[i]!), side = (front(L) + front(R)) / 2;
    const slide = [mid, midlow].map((ids, low) => {
      const out = front(ids[half]!) - side;
      return Array.from(ids, (i, q) => {
        const turn = Math.PI * (1 - q / (m - 1)), na = ca + wide * Math.cos(turn), ne = ce + (low ? bottom - ce : top - ce) * Math.sin(turn);
        return [(na - a[i]!) * amount, (ne - e[i]!) * amount, ((side + out * (FLAT[0] + FLAT[1] * Math.sin(turn))) / (Math.cos(na) * Math.cos(ne)) - r[i]!) * amount] as const;
      });
    });
    for (const { i, q, w, low } of this.muzzle) { const [x, y, z] = slide[low ? 1 : 0]![q]!; a[i]! += x * w; e[i]! += y * w; r[i]! += z * w * w; }
  }

  private put(o: number, a: number, e: number, r: number) {
    const c = Math.cos(e), P = this.position;
    P[o * 3] = r * Math.sin(a) * c + HEAD[0];
    P[o * 3 + 1] = r * Math.sin(e) + HEAD[1];
    P[o * 3 + 2] = r * Math.cos(a) * c + HEAD[2];
  }

  /** Where a lip is at s, from -1 at the right corner to 1 at the left. */
  private lip(s: number, low: boolean): [number, number, number] {
    const ids = low ? this.d.midlow : this.d.mid, x = clamp((s + 1) / 2, 0, 1) * (ids.length - 1), i = Math.min(ids.length - 2, Math.floor(x)), f = x - i, p = ids[i]!, q = ids[i + 1]!;
    return [mix(this.a[p]!, this.a[q]!, f), mix(this.e[p]!, this.e[q]!, f), mix(this.r[p]!, this.r[q]!, f)];
  }

  private mouth(c: Controls) {
    const { d, a, e, r, parts } = this, m = d.mid.length;
    const roll = [[0, 0], [0.006, 0.004], [0.017, 0.012], [0.034, 0.034]] as const;
    const [deep, wide] = roll[LIP_ROWS - 1]!;
    for (let q = 0; q < m; q++) {
      const s = (q / (m - 1)) * 2 - 1, end = Math.sqrt(Math.max(0, 1 - s * s)), f = q % (m - 1) ? mix(0.35, 1, end) : 0, u = d.mid[q]!, l = d.midlow[q]!;
      const gap = e[u]! - e[l]!, back = 0.05 + 0.13 * end;
      for (let k = 0; k < LIP_ROWS; k++) {
        const [depth, turn] = roll[k]!;
        this.put(parts.lipUp.start + k * m + q, a[u]! * (1 - depth * 0.6), e[u]! + turn * f, r[u]! - depth * f);
        this.put(parts.lipLow.start + k * m + q, a[l]! * (1 - depth * 0.6), e[l]! - turn * f, r[l]! - depth * f);
      }
      for (let k = 0; k < BAG_ROWS; k++) {
        const t = k / (BAG_ROWS - 1), dome = q % (m - 1) ? Math.sqrt(Math.sin(Math.PI * t) + 1e-9) : 0;
        this.put(parts.bag.start + k * m + q, mix(a[u]!, a[l]!, t) * (1 - deep * 0.6 - dome * 0.2), mix(e[u]! + wide * f, e[l]! - wide * f, t) + (0.5 - t) * dome * 0.05 * end, mix(r[u]!, r[l]!, t) - deep * f - dome * back * smooth(-0.01, 0.12, gap + 0.03));
      }
    }
    // a small mouth has room for small teeth
    const round = smooth(0.35, 0.7, c.pucker), middle = Math.abs(this.lip(0, true)[1] - this.lip(0, false)[1]);
    const span = Math.min(1, (this.lip(1, false)[0] - this.lip(-1, false)[0]) / 0.94);
    const teeth = (list: Part[], low: boolean) => list.forEach((part, i) => {
      const n = list.length, s = (((i + 0.5) / n) * 2 - 1) * (low ? 0.5 : 0.82);
      const [la, le, lr] = this.lip(s, low), [, oe] = this.lip(s, !low), [na, ne] = this.lip(s + 0.05, low), gap = Math.abs(le - oe), slope = Math.atan2(ne - le, na - la);
      const k = Math.abs(i - (n - 1) / 2), odd = UNEVEN[(i * (low ? 3 : 1)) % UNEVEN.length]!, fang = (k === (low ? 3 : 4) ? 1.35 : 1) * odd, sign = low ? 1 : -1;
      const width = (low ? 0.027 : 0.032) * (0.4 + 0.6 * odd) * span * (1 - 0.3 * Math.abs(s)), long = (low ? 0.027 * fang : Math.min(0.038 * fang * span, gap * 0.52)) * (1 - 0.25 * Math.abs(s)), show = low ? smooth(0.17, 0.24, middle) : smooth(0.012, 0.05, gap), sunk = low ? (1 - show) * 0.1 : 0, full = (1 - round) * (low ? smooth(0.05, 0.13, gap) * smooth(0, 0.3, show) : show);
      for (let y = 0; y < TOOTH_ROWS; y++) for (let x = 0; x < TOOTH_RING; x++) {
        const t = Math.sin(((y / (TOOTH_ROWS - 1)) * Math.PI) / 2), th = (x / TOOTH_RING) * Math.PI * 2 * sign, w = width * full * Math.sqrt(Math.max(0, 1 - Math.pow(t, 2.1))), px = Math.cos(th) * w, py = sign * (-0.02 + t * (long + 0.02)) * full - sunk;
        this.put(part.start + y * TOOTH_RING + x, la * 0.985 + px * Math.cos(slope) - py * Math.sin(slope) * 0.5, le + py * Math.cos(slope) + px * Math.sin(slope), lr - (low ? 0.017 : 0.021) - Math.sin(th) * sign * w * 0.3 - (1 - show) * 0.05);
      }
    });
    teeth(parts.upTeeth, false);
    teeth(parts.lowTeeth, true);
    const [, ue] = this.lip(0, false), [ta, le, lr] = this.lip(0, true), rise = clamp((ue - le) * 0.3, 0, 0.06), room = Math.min(1, (this.lip(1, true)[0] - this.lip(-1, true)[0]) / 0.94) ** 1.5;
    for (let v = 0; v < TONGUE_V; v++) for (let u = 0; u < TONGUE_U; u++) {
      const x = (u / (TONGUE_U - 1)) * 2 - 1, y = v / (TONGUE_V - 1), w = 0.255 * Math.sqrt(Math.max(0.02, 1 - (1 - y) ** 2.4)), arch = Math.sqrt(Math.max(0, 1 - x * x * 0.96));
      this.put(parts.tongue.start + v * TONGUE_U + u, ta + x * w * room, le - 0.055 + arch * rise * (0.55 + 0.9 * y) + y * 0.02 - 0.07 * Math.exp(-((x / 0.2) ** 2)) * rise, lr - 0.043 - y * 0.12 - x * x * 0.01 - c.press * 0.01);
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
      const shut = c[`lidUp${S}`], squint = c[`lidLow${S}`], tilt = c[`lidTilt${S}`], close = clamp(shut, 0, 1);
      // cheeks that push up turn a closed eye into a smile, and without them it is asleep
      const glad = smooth(0.4, 0.85, squint);
      for (let j = 0; j < LID_COLS; j++) {
        const t = j / (LID_COLS - 1), x = t * 2 - 1, yaw = mix(inner, outer, t), U = arc(this.upperArc, yaw), L = arc(this.lowerArc, yaw), span = Math.max(0, U - L), bow = 1 - x * x;
        const line = L + span * (0.2 + 0.2 * glad) + (0.05 * glad - 0.06) * bow + 0.04, rest = U - 0.055 - 0.02 * bow - 0.03 * smooth(0.2, 1, x);
        let up = shut >= 0 ? mix(rest, line, close) : rest - shut * 0.32;
        up -= (tilt * 0.2 * x * (0.35 + 0.65 * Math.abs(x)) + Math.abs(tilt) * 0.05) * (1 - close);
        up = Math.min(up, U - 0.04);
        let low = mix(mix(L - 0.05, line, clamp(squint, 0, 1) * 0.5) + Math.max(0, squint) * 0.13 * bow + Math.min(0, squint) * 0.1, line, smooth(0.45, 1, close));
        if (low > up - 0.012) { const meet = mix(up, low, 0.35); up = meet + 0.006; low = meet - 0.006; }
        edge.alpha[j] = yaw; edge.up[j] = up; edge.low[j] = low;
        // a lid that slides under the brow folds its lashes a little
        const tucked = smooth(U - 0.1, U - 0.045, up);
        edge.lash[j] = mix(1, 0.8, tucked);
        const top = Math.max(U, up) + 0.16, bottom = Math.min(L, low) - 0.16, seat = 1 - 0.02 * Math.pow(Math.abs(x), 4);
        for (let r = 0; r < UPPER_ROWS; r++) {
          const v = r / (UPPER_ROWS - 1), last = r === UPPER_ROWS - 1;
          this.fromEye(yaw, last ? up - 0.006 : mix(top, up, Math.pow(v / 0.9, 0.85)), last ? 1 : (1.034 + 0.02 * Math.sin(Math.PI * Math.min(1, v * 1.05)) * (0.4 + 0.6 * close)) * seat, side, P, (part.up.start + r * LID_COLS + j) * 3);
        }
        for (let r = 0; r < LOWER_ROWS; r++) {
          const v = r / (LOWER_ROWS - 1), last = r === LOWER_ROWS - 1;
          this.fromEye(yaw, last ? low + 0.008 : mix(bottom, low, Math.min(1, v / 0.84)), last ? 1 : (1.03 + 0.026 * Math.sin(Math.PI * v)) * seat, side, P, (part.low.start + r * LID_COLS + j) * 3);
        }
        const long = (0.045 + 0.02 * close + 0.08 * smooth(-0.7, 0.9, x) * (1 - 0.5 * close)) * smooth(0.03, 0.2, t) * (1 - 0.7 * close * smooth(0.8, 1, t)) * edge.lash[j]!, lift = mix(0.75, -0.75, smooth(0.1, 0.95, close));
        for (let r = 0; r < 3; r++) this.fromEye(yaw + r * 0.012 * smooth(0, 1, x), up + 0.004 + lift * long * r * 0.42, 1.036 * seat + long * r * 0.34, side, P, (part.lash.start + r * LID_COLS + j) * 3);
      }
      const at = (list: Float32Array, t: number) => {
        const x = clamp(t, 0, 1) * (LID_COLS - 1), i = Math.min(LID_COLS - 2, Math.floor(x));
        return mix(list[i]!, list[i + 1]!, x - i);
      };
      for (let k = 0; k < LASHES; k++) {
        const t = mix(0.24, 0.95, k / (LASHES - 1)), size = (0.06 + 0.28 * smooth(0.2, 0.7, t)) * (1 - 0.55 * close * smooth(0.6, 1, t)) * [1, 0.84, 0.94, 0.78][k % 4]! * at(edge.lash, t), fan = 0.7 * (t - 0.36) * (1 - 0.6 * close), lift = mix(1, -0.8, smooth(0.1, 0.95, close));
        for (let r = 0; r < LASH_SEG; r++) {
          const f = r / (LASH_SEG - 1), wide = 0.032 * (1 - Math.pow(f, 1.4)) + 0.002;
          for (let w = 0; w < 3; w++) this.fromEye(at(edge.alpha, t) + (w - 1) * wide + fan * f, at(edge.up, t) + size * lift * (0.35 * f + 0.65 * f * f) + 0.004, 1.034 + size * f * (0.95 - 0.35 * f) + (w === 1 ? 0.012 * (1 - f) : 0), side, P, (part.spikes.start + (k * LASH_SEG + r) * 3 + w) * 3);
        }
      }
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
      const S = q ? "R" : "L", side = q ? -1 : 1, bi = c[`browIn${S}`], bm = c[`browMid${S}`], bo = c[`browOut${S}`], part = this.parts.brows[q]!;
      const line = (t: number): [number, number] => {
        const i = (1 - t) * (1 - t), m = 2 * t * (1 - t), u = t * t;
        return [i * (0.275 - c.browPinch * 0.07) + m * (0.47 - c.browPinch * 0.02) + u * 0.7, i * (0.45 + bi * 0.095 + bm * 0.02) + m * (0.56 + bm * 0.115) + u * (0.468 + bo * 0.085 + bm * 0.012)];
      };
      for (let j = 0; j < BROW_COLS; j++) {
        const t = j / (BROW_COLS - 1), [a, e] = line(t), [a1, e1] = line(Math.min(1, t + 0.02)), [a0, e0] = line(Math.max(0, t - 0.02));
        const tx = a1 - a0, ty = e1 - e0, tl = Math.hypot(tx, ty) || 1, half = 0.048 * Math.sqrt(Math.max(0, 1 - (1 - Math.min(1, t / 0.3)) ** 2)) * (1 - 0.5 * t) * Math.sqrt(1 - t ** 5);
        for (let r = 0; r < BROW_ROWS; r++) {
          const w = (r / (BROW_ROWS - 1)) * 2 - 1, v = (part.start + r * BROW_COLS + j) * 3;
          this.onSkin(side * (a - (ty / tl) * w * half), e + (tx / tl) * w * half, o, (q * BROW_ROWS + r) * BROW_COLS + j);
          const high = -0.002 + 0.0066 * Math.sqrt(Math.max(0, 1 - w * w)) * Math.min(1, half / 0.045);
          for (let k = 0; k < 3; k++) P[v + k] = o[k]! + o[3 + k]! * high;
        }
      }
    }
  }

  private normals() {
    const { position: P, normal: N, index: I, d } = this;
    N.fill(0);
    for (let t = 0; t < I.length; t += 3) {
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
    N.set(d.normal.subarray(0, d.border * 3), 0);
  }
}

function ballYaw(u: number) { return mix(-1.05, 1.25, u / (BALL_U - 1)); }
function ballPitch(v: number) { return mix(-0.85, 1.12, v / (BALL_V - 1)); }

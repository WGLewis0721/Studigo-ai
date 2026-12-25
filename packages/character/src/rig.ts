/**
 * The skeleton, and the solver that turns body controls into bone rotations.
 *
 * Bones rest unrotated, so a rotation reads the same on every engine: x tips
 * forward, y turns towards his left, z leans towards his right. Hands and feet
 * are placed by position, which keeps feet planted when he crouches.
 */

type Vec = readonly [number, number, number];

export const BONES: readonly { name: string; parent: string | null; at: Vec }[] = [
  { name: "root", parent: null, at: [0, 0, 0.28] },
  { name: "hips", parent: "root", at: [0, 0.46, 0.29] },
  { name: "belly", parent: "hips", at: [0, 0.6, 0.3] },
  { name: "chest", parent: "belly", at: [0, 0.76, 0.29] },
  { name: "neck", parent: "chest", at: [0, 0.95, 0.27] },
  { name: "head", parent: "neck", at: [0, 1.05, 0.25] },
  { name: "armL", parent: "chest", at: [0.212, 0.79, 0.29] },
  { name: "foreL", parent: "armL", at: [0.39, 0.735, 0.313] },
  { name: "handL", parent: "foreL", at: [0.56, 0.687, 0.348] },
  { name: "armR", parent: "chest", at: [-0.212, 0.79, 0.29] },
  { name: "foreR", parent: "armR", at: [-0.39, 0.735, 0.313] },
  { name: "handR", parent: "foreR", at: [-0.56, 0.687, 0.348] },
  { name: "legL", parent: "hips", at: [0.14, 0.42, 0.34] },
  { name: "shinL", parent: "legL", at: [0.29, 0.25, 0.4] },
  { name: "footL", parent: "shinL", at: [0.29, 0.085, 0.32] },
  { name: "legR", parent: "hips", at: [-0.14, 0.42, 0.34] },
  { name: "shinR", parent: "legR", at: [-0.29, 0.25, 0.4] },
  { name: "footR", parent: "shinR", at: [-0.29, 0.085, 0.32] },
  { name: "tail1", parent: "hips", at: [-0.03, 0.24, 0.04] },
  { name: "tail2", parent: "tail1", at: [-0.16, 0.15, -0.26] },
  { name: "tail3", parent: "tail2", at: [-0.36, 0.22, -0.43] },
  { name: "tail4", parent: "tail3", at: [-0.49, 0.37, -0.53] },
  { name: "tail5", parent: "tail4", at: [-0.525, 0.54, -0.56] },
  { name: "flame", parent: "tail5", at: [-0.6, 0.69, -0.625] },
  { name: "finTopL", parent: "head", at: [0.2, 1.33, 0.24] },
  { name: "finTopR", parent: "head", at: [-0.2, 1.33, 0.24] },
  { name: "finMidL", parent: "head", at: [0.235, 1.215, 0.25] },
  { name: "finMidR", parent: "head", at: [-0.235, 1.215, 0.25] },
  { name: "finLowL", parent: "head", at: [0.225, 1.09, 0.27] },
  { name: "finLowR", parent: "head", at: [-0.225, 1.09, 0.27] },
  { name: "crest", parent: "head", at: [0, 1.41, 0.33] },
  { name: "indexL", parent: "handL", at: [0.607, 0.612, 0.405] },
  { name: "indexTipL", parent: "indexL", at: [0.627, 0.58, 0.418] },
  { name: "middleL", parent: "handL", at: [0.643, 0.606, 0.361] },
  { name: "middleTipL", parent: "middleL", at: [0.658, 0.562, 0.36] },
  { name: "ringL", parent: "handL", at: [0.628, 0.61, 0.308] },
  { name: "ringTipL", parent: "ringL", at: [0.634, 0.575, 0.3] },
  { name: "thumbL", parent: "handL", at: [0.545, 0.628, 0.424] },
  { name: "thumbTipL", parent: "thumbL", at: [0.535, 0.594, 0.452] },
  { name: "indexR", parent: "handR", at: [-0.572, 0.612, 0.402] },
  { name: "indexTipR", parent: "indexR", at: [-0.596, 0.575, 0.418] },
  { name: "middleR", parent: "handR", at: [-0.614, 0.604, 0.358] },
  { name: "middleTipR", parent: "middleR", at: [-0.628, 0.562, 0.356] },
  { name: "ringR", parent: "handR", at: [-0.594, 0.61, 0.303] },
  { name: "ringTipR", parent: "ringR", at: [-0.605, 0.573, 0.297] },
  { name: "thumbR", parent: "handR", at: [-0.522, 0.627, 0.42] },
  { name: "thumbTipR", parent: "thumbR", at: [-0.51, 0.592, 0.447] },
];

const INDEX = new Map(BONES.map((b, i) => [b.name, i]));
export const boneIndex = (name: string) => {
  const i = INDEX.get(name);
  if (i === undefined) throw new Error(`No bone named ${name}`);
  return i;
};
const PARENT = BONES.map((b) => (b.parent === null ? -1 : boneIndex(b.parent)));
/** Rest position of each bone relative to its parent. */
export const REST_OFFSET: readonly Vec[] = BONES.map((b, i) => {
  const p = PARENT[i]! < 0 ? ([0, 0, 0] as const) : BONES[PARENT[i]!]!.at;
  return [b.at[0] - p[0], b.at[1] - p[1], b.at[2] - p[2]];
});

/**
 * Body controls. Angles are radians, positions are model units (he is 1.7 tall).
 * hand* is an offset from the relaxed hand, in chest space, with x mirrored so
 * a positive value always moves the hand outwards.
 * curl bends his fingers: 0 is a loose hand, 1 a fist, -1 flat and open. curl2 and
 * curl3 are his middle and outer finger, which copy curl a moment later unless a
 * pose names them. thumb is the same for the thumb, and fan spreads his fingers.
 * shrug lifts a shoulder towards his ear. The shoulder also follows its hand by itself.
 */
export const BODY = [
  "rootX", "rootY", "rootZ", "rootTurn", "rootLean", "stretch",
  "hipsX", "hipsY", "hipsZ", "hipsTurn", "hipsRoll", "hipsPitch",
  "bellyX", "bellyY", "bellyZ", "chestX", "chestY", "chestZ", "breath", "neckX", "neckY", "neckZ", "headX", "headY", "headZ",
  "handLx", "handLy", "handLz", "handRx", "handRy", "handRz", "elbowL", "elbowR", "shrugL", "shrugR", "wristLx", "wristLy", "wristLz", "wristRx", "wristRy", "wristRz",
  "curlL", "curl2L", "curl3L", "thumbL", "fanL", "curlR", "curl2R", "curl3R", "thumbR", "fanR",
  "footLy", "footLz", "footRy", "footRz", "toeL", "toeR",
  "tailCurl", "tailLift", "tail1", "tail2", "tail3", "tail4", "tail5", "flame", "blaze",
  "finTopL", "finTopR", "finMidL", "finMidR", "finLowL", "finLowR", "finSweepL", "finSweepR", "crest",
] as const;
export type BodyControl = (typeof BODY)[number];
export type BodyControls = Record<BodyControl, number>;
export const bodyNeutral = (): BodyControls => Object.fromEntries(BODY.map((c) => [c, 0])) as BodyControls;

export type Quat = [number, number, number, number];
const mul = (a: Quat, b: Quat): Quat => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
  a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
  a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
];
const inverse = (q: Quat): Quat => [-q[0], -q[1], -q[2], q[3]];
/** Turn, then tip, then lean. */
const euler = (x: number, y: number, z: number): Quat => mul(mul([0, Math.sin(y / 2), 0, Math.cos(y / 2)], [Math.sin(x / 2), 0, 0, Math.cos(x / 2)]), [0, 0, Math.sin(z / 2), Math.cos(z / 2)]);
const rotate = (q: Quat, v: Vec): [number, number, number] => {
  const [x, y, z, w] = q, tx = 2 * (y * v[2] - z * v[1]), ty = 2 * (z * v[0] - x * v[2]), tz = 2 * (x * v[1] - y * v[0]);
  return [v[0] + w * tx + y * tz - z * ty, v[1] + w * ty + z * tx - x * tz, v[2] + w * tz + x * ty - y * tx];
};
const sub = (a: Vec, b: Vec): [number, number, number] => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a: Vec, b: Vec): [number, number, number] => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const scale = (a: Vec, s: number): [number, number, number] => [a[0] * s, a[1] * s, a[2] * s];
const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const size = (a: Vec) => Math.hypot(a[0], a[1], a[2]);
const unit = (a: Vec) => scale(a, 1 / (size(a) || 1));
/** The smallest rotation that carries one direction onto another. */
const between = (from: Vec, to: Vec): Quat => {
  const a = unit(from), b = unit(to), d = dot(a, b);
  if (d < -0.9999) return [0, 0, 1, 0];
  const q: Quat = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0], 1 + d], l = Math.hypot(...q);
  return [q[0] / l, q[1] / l, q[2] / l, q[3] / l];
};

const spin = (axis: Vec, angle: number): Quat => { const s = Math.sin(angle / 2); return [axis[0] * s, axis[1] * s, axis[2] * s, Math.cos(angle / 2)]; };
/** The hinge of his left fingers, the way out of his left palm, and the hinge of his left thumb. */
const HINGE = unit([-0.26, -0.08, 0.96]), PALM_OUT = unit([-0.44, -0.89, -0.19]), THUMB_HINGE = unit([0.646, 0.334, 0.685]);
/** Finger, the control that bends it, which way it leans when they fan out, and how far it opens. */
const FINGERS = [["index", "curl", 1, 0.7], ["middle", "curl2", 0.08, 0.52], ["ring", "curl3", -1, 0.7]] as const;

const at = (name: string) => BONES[boneIndex(name)]!.at;
const ARM_LONG = size(sub(at("foreL"), at("armL"))) + size(sub(at("handL"), at("foreL"))), STRETCH = 1.16;
/** Hand poses were written for a forearm that lay at this angle, before his elbow moved into the middle of his arm. */
const SET = between([0.168, -0.091, 0.038], sub(at("handL"), at("foreL")));
/** Where a relaxed hand hangs, for his left side. */
export const HAND_REST: Vec = [0.318, 0.55, 0.385];
const ELBOW_POLE: Vec = [0.55, -0.35, -0.75];
/** Added as a hand crosses in front of him. The elbow comes forward and out, instead of back through his vest. */
const FOLDED: Vec = [0.5, -0.35, 1.05];
const KNEE_POLE: Vec = [0.75, 0.1, 0.65];
/** How far the shoulder joint travels on his chest: out, up, down and forward after its hand, and up for a shrug. */
const SHOULDER = { out: 0.05, up: 0.085, down: 0.03, forward: 0.055, shrug: 0.07 } as const;

/**
 * How far his body reaches from its axis, so a hand can rest on him and never
 * sink in. Rows go up, columns go from his front round to his back.
 */
const TORSO = { axis: 0.3, low: 0.36, step: 0.13, turn: Math.PI / 4, reach: [[0.28, 0.36, 0.37, 0.38, 0.37], [0.33, 0.335, 0.3, 0.297, 0.3], [0.32, 0.313, 0.257, 0.25, 0.24], [0.284, 0.276, 0.246, 0.22, 0.183], [0.207, 0.24, 0.22, 0.198, 0.146], [0.15, 0.2, 0.17, 0.16, 0.14]] } as const;
/** The same for his jaw and muzzle, as distance from the middle of the head by angle up and angle round. */
const JAW = { centre: [0, 1.17, 0.25] as Vec, low: -1.3, step: 0.4, turn: 0.5, reach: [[0.27, 0.26, 0.25, 0.25], [0.32, 0.31, 0.285, 0.27], [0.42, 0.37, 0.295, 0.27], [0.505, 0.411, 0.336, 0.3], [0.431, 0.394, 0.322, 0.3]] } as const;
/** The heel of the hand as a ball, and how thick his fingers are where they could touch him. */
const PALM = { along: 0.07, radius: 0.062 } as const, FINGER = { knuckle: 0.034, tip: 0.028 } as const;
/** The end of each finger at rest. */
const TIPS: Record<string, Vec> = {
  indexL: [0.643, 0.555, 0.422], middleL: [0.668, 0.531, 0.357], ringL: [0.62, 0.561, 0.292], thumbL: [0.528, 0.575, 0.465],
  indexR: [-0.583, 0.569, 0.428], middleR: [-0.639, 0.532, 0.347], ringR: [-0.599, 0.557, 0.288], thumbR: [-0.493, 0.583, 0.448],
};

/** How far his toes reach past the ankle, so tipping up on them lifts the heel and not the floor. */
const TOES = 0.148;
/** How far his hips can drop before his belly meets the floor. */
const DIP = 0.04;
/** How thick his tail is at each joint, so it can rest on the floor and never go under it. */
const TAIL = [["tail2", 0.12], ["tail3", 0.11], ["tail4", 0.1], ["tail5", 0.08], ["flame", 0.05]] as const;

/** Reads a table between its rows and columns. */
function lookup(rows: readonly (readonly number[])[], y: number, x: number): number {
  const v = Math.min(rows.length - 1.0001, Math.max(0, y)), u = Math.min(rows[0]!.length - 1.0001, Math.max(0, x)), j = Math.floor(v), i = Math.floor(u), a = rows[j]!, b = rows[j + 1]!;
  return (a[i]! * (1 - u + i) + a[i + 1]! * (u - i)) * (1 - v + j) + (b[i]! * (1 - u + i) + b[i + 1]! * (u - i)) * (v - j);
}
/** Zero while there is room, then as much as it takes, with a soft start so nothing snaps. */
const push = (depth: number, soft = 0.02) => (depth < -soft ? 0 : depth > soft ? depth : ((depth + soft) ** 2) / (4 * soft));
/** A hand sliding along him meets one finger after another. A longer start keeps each from stopping it dead. */
const GLIDE = 0.04;

/** The way out of his trunk. Thighs rise and spread as he crouches. */
function around(p: Vec, crouch: number, radius: number): [number, number, number] {
  const x = p[0], z = p[2] - TORSO.axis, flat = Math.hypot(x, z) || 1e-6;
  const wide = lookup(TORSO.reach, (p[1] - TORSO.low) / TORSO.step, Math.atan2(Math.abs(x), z) / TORSO.turn) + crouch * 0.6;
  const a = push(wide + radius - flat, GLIDE) / flat;
  return [x * a, 0, z * a];
}

export class RigPose {
  /** Local rotation of every bone, x y z w, in BONES order. */
  readonly rotation = new Float32Array(BONES.length * 4);
  /** Local position of every bone, relative to its parent. */
  readonly translation = new Float32Array(BONES.length * 3);
  /** Squash and stretch, applied to the root bone only. Keeps his volume. */
  readonly rootScale: [number, number, number] = [1, 1, 1];
  private readonly q: Quat[] = BONES.map(() => [0, 0, 0, 1]);

  solve(asked: BodyControls) {
    // his feet stay on the floor when he lands hard, and his belly hangs just above it, so past a small dip he squashes instead
    const up = Math.max(0, asked.rootY), drop = asked.hipsY + asked.rootY - up, deep = push(-drop - up - DIP);
    const c = { ...asked, rootY: up, hipsY: drop + deep, stretch: asked.stretch - deep * 0.9 };
    const { q, translation: t } = this, set = (name: string, r: Quat) => { q[boneIndex(name)] = r; };
    REST_OFFSET.forEach((o, i) => { t[i * 3] = o[0]; t[i * 3 + 1] = o[1]; t[i * 3 + 2] = o[2]; });
    t[0]! += c.rootX; t[1]! += c.rootY; t[2]! += c.rootZ;
    const hips = boneIndex("hips") * 3;
    t[hips]! += c.hipsX; t[hips + 1]! += c.hipsY; t[hips + 2]! += c.hipsZ;
    const tall = 1 + c.stretch, wide = 1 / Math.sqrt(Math.max(0.2, tall));
    this.rootScale[0] = wide; this.rootScale[1] = tall; this.rootScale[2] = wide;

    const root = euler(0, c.rootTurn, c.rootLean), hipsQ = euler(c.hipsPitch, c.hipsTurn, c.hipsRoll);
    set("root", root); set("hips", hipsQ);
    set("belly", euler(c.bellyX - c.breath * 0.35, c.bellyY, c.bellyZ));
    set("chest", euler(c.chestX - c.breath * 0.65, c.chestY, c.chestZ));
    set("neck", euler(c.neckX + c.breath * 0.5, c.neckY, c.neckZ));
    set("head", euler(c.headX + c.breath * 0.4, c.headY, c.headZ));

    for (const [S, s] of [["L", 1], ["R", -1]] as const) {
      const flip = (v: Vec): [number, number, number] => [v[0] * s, v[1], v[2]];
      const target = flip([HAND_REST[0] + c[`hand${S}x`], HAND_REST[1] + c[`hand${S}y`], HAND_REST[2] + c[`hand${S}z`]]);
      const swing = c[`elbow${S}`], fold = Math.min(1, Math.max(0, -c[`hand${S}x`] / 0.28));
      const pole = flip([ELBOW_POLE[0] + swing * 0.6 + fold * FOLDED[0], ELBOW_POLE[1] + swing * 0.9 + fold * FOLDED[1], ELBOW_POLE[2] + swing * 0.5 + fold * FOLDED[2]]);
      const wrist = euler(c[`wrist${S}x`], c[`wrist${S}y`] * s, c[`wrist${S}z`] * s);
      const bent = mul(s > 0 ? SET : ([SET[0], -SET[1], -SET[2], SET[3]] as Quat), wrist);
      const turnBy = (axis: Vec, angle: number) => { const r = spin(axis, angle); return s > 0 ? r : ([r[0], -r[1], -r[2], r[3]] as Quat); };
      const wristAt = at(`hand${S}`), feelers: [Vec, number][] = [[scale(unit(sub(wristAt, at(`fore${S}`))), PALM.along), PALM.radius]];
      const bendFinger = (name: string, first: Quat, second: Quat) => {
        set(`${name}${S}`, first); set(`${name}Tip${S}`, second);
        const base = at(`${name}${S}`), middle = at(`${name}Tip${S}`), knuckle = add(sub(base, wristAt), rotate(first, sub(middle, base)));
        feelers.push([knuckle, FINGER.knuckle], [add(knuckle, rotate(mul(first, second), sub(TIPS[`${name}${S}`]!, middle))), FINGER.tip]);
      };
      for (const [finger, control, side, opens] of FINGERS) {
        const bend = Math.min(1.15, Math.max(-1.1, c[`${control}${S}`]));
        bendFinger(finger, mul(turnBy(PALM_OUT, c[`fan${S}`] * side * 0.3), turnBy(HINGE, -bend * (bend > 0 ? 1.05 : opens))), turnBy(HINGE, -bend * (bend > 0 ? 1.3 : 0.4)));
      }
      const thumb = Math.min(1.1, Math.max(-1, c[`thumb${S}`]));
      bendFinger("thumb", turnBy(THUMB_HINGE, thumb * (thumb > 0 ? 0.95 : 0.5)), turnBy(THUMB_HINGE, thumb * (thumb > 0 ? 0.7 : 0.25)));

      // an arm starts in the body. The shoulder rises under a high hand, comes forward with a reach and drops with a low one
      const hx = c[`hand${S}x`], hy = c[`hand${S}y`], hz = c[`hand${S}z`], shrug = c[`shrug${S}`];
      const shoulder = flip([SHOULDER.out * Math.tanh(hx / 0.2) - shrug * 0.012, (hy > 0 ? SHOULDER.up * Math.tanh(hy / 0.3) : SHOULDER.down * Math.tanh(hy / 0.2)) + SHOULDER.shrug * shrug, SHOULDER.forward * Math.tanh(hz / 0.25) + fold * 0.03]);
      const joint = boneIndex(`arm${S}`) * 3;
      t[joint]! += shoulder[0]; t[joint + 1]! += shoulder[1]; t[joint + 2]! += shoulder[2];
      // a far reach stretches the arm a little, as a drawn one would, so the shoulder need not leave the vest
      const reach = (to: Vec) => Math.min(STRETCH, Math.max(1, size(sub(to, at(`arm${S}`))) / (ARM_LONG * 0.97)));
      let long = reach(sub(target, shoulder)), [upper, lower] = limb(at(`arm${S}`), at(`fore${S}`), wristAt, sub(target, shoulder), pole, long);
      // palm and every finger ask for room, and the one in deepest counts most. One after another, they would fight and jerk the hand
      for (let k = 0; k < 6; k++) {
        const held = mul(mul(upper, lower), bent);
        let moved = 0, weight = 0;
        const sum = [0, 0, 0];
        for (const [feeler, radius] of feelers) {
          const out = this.crowding(add(target, rotate(held, feeler)), Math.max(0, -c.hipsY), radius), much = size(out);
          moved = Math.max(moved, much); weight += much;
          for (let i = 0; i < 3; i++) sum[i]! += out[i]! * much;
        }
        if (weight > 1e-9) for (let i = 0; i < 3; i++) target[i]! += sum[i]! / weight;
        if (moved < 1e-4) break;
        long = reach(sub(target, shoulder));
        [upper, lower] = limb(at(`arm${S}`), at(`fore${S}`), wristAt, sub(target, shoulder), pole, long);
      }
      set(`arm${S}`, upper); set(`fore${S}`, lower);
      set(`hand${S}`, bent);
      for (const name of [`fore${S}`, `hand${S}`]) for (let k = 0, i = boneIndex(name) * 3; k < 3; k++) t[i + k]! *= long;

      // feet stay where they are planted while the hips move over them, and while he squashes
      const rest = at(`foot${S}`), pivot = at("hips"), from = at("root"), still = rest.map((v, k) => from[k]! + (v - from[k]!) / this.rootScale[k]!), planted: Vec = [still[0]!, still[1]! + c[`foot${S}y`] + Math.sin(Math.max(0, c[`toe${S}`])) * TOES, still[2]! + c[`foot${S}z`]];
      const local = add(rotate(inverse(hipsQ), sub(planted, add(pivot, [c.hipsX, c.hipsY, c.hipsZ]))), pivot);
      const [thigh, shin] = limb(at(`leg${S}`), at(`shin${S}`), rest, local, flip(KNEE_POLE));
      set(`leg${S}`, thigh); set(`shin${S}`, shin);
      set(`foot${S}`, mul(inverse(mul(mul(hipsQ, thigh), shin)), euler(c[`toe${S}`], 0, 0)));

      const sweep = c[`finSweep${S}`];
      set(`finTop${S}`, euler(sweep * 0.7, sweep * 0.5 * s, s * c[`finTop${S}`]));
      set(`finMid${S}`, euler(sweep * 0.4, sweep * 0.7 * s, s * c[`finMid${S}`]));
      set(`finLow${S}`, euler(0, sweep * 0.6 * s, s * c[`finLow${S}`]));
    }
    set("crest", euler(c.crest, 0, 0));
    for (let i = 1; i <= 5; i++) set(`tail${i}`, euler(c.tailLift * (i === 1 ? 0.5 : 0.22), c[`tail${i}` as BodyControl] + c.tailCurl * 0.2 * i, 0));
    set("flame", euler(0, 0, c.flame));
    this.restTail(c, hipsQ);
    q.forEach((r, i) => this.rotation.set(r, i * 4));
  }

  /** Lifts the tail from its base by whatever the floor would take. */
  private restTail(c: BodyControls, hipsQ: Quat) {
    const { q } = this, base = boneIndex("tail1"), hips = at("hips");
    for (let round = 0; round < 3; round++) {
      let turn = mul(hipsQ, q[base]!), more = 0;
      const from = add(add(hips, [c.hipsX, c.hipsY + c.rootY, c.hipsZ]), rotate(hipsQ, sub(at("tail1"), hips)));
      let p = from, last = at("tail1");
      for (const [name, thick] of TAIL) {
        p = add(p, rotate(turn, sub(at(name), last))); last = at(name);
        more = Math.max(more, push(thick - p[1]) / Math.max(0.15, Math.hypot(p[0] - from[0], p[2] - from[2])));
        turn = mul(turn, q[boneIndex(name)]!);
      }
      if (more < 1e-4) return;
      q[base] = mul(euler(more, 0, 0), q[base]!);
    }
  }

  /** Which way, and how far, a palm has to move to clear his chest, belly and jaw. In chest space. */
  private crowding(p: Vec, crouch: number, radius: number): [number, number, number] {
    const spine = this.q[boneIndex("chest")]!, waist = this.q[boneIndex("belly")]!, turned = mul(waist, spine);
    // the chest carries the hand, but belly and thighs stay behind when he leans
    const low = add(rotate(waist, sub(add(rotate(spine, sub(p, at("chest"))), at("chest")), at("belly"))), at("belly"));
    const upper = Math.min(1, Math.max(0, (p[1] - 0.6) / 0.15)), top = around(p, 0, radius), base = around(low, crouch, radius);
    // above the shoulders there is only neck, and the head has its own shape
    const out = add(scale(top, upper * Math.min(1, Math.max(0, (1.12 - p[1]) / 0.1))), scale(rotate(inverse(turned), base), 1 - upper));
    const moved = add(p, out);
    const neck = at("neck"), head = at("head"), turnNeck = this.q[boneIndex("neck")]!, turnHead = this.q[boneIndex("head")]!;
    const h = sub(add(rotate(inverse(turnHead), sub(add(rotate(inverse(turnNeck), sub(moved, neck)), neck), head)), head), JAW.centre);
    const r = size(h) || 1e-6, up = Math.asin(h[1] / r);
    const b = push(lookup(JAW.reach, (up - JAW.low) / JAW.step, Math.atan2(Math.abs(h[0]), h[2]) / JAW.turn) + radius - r, GLIDE) * Math.min(1, Math.max(0, (0.7 - up) / 0.2));
    return add(sub(moved, p), rotate(mul(turnNeck, turnHead), scale(h, b / r)));
  }

  /** Bone matrices in model space, three rows of four, ready to skin rest positions. */
  matrices(out: Float32Array = new Float32Array(BONES.length * 12)): Float32Array {
    const { q, translation: t, rootScale: s } = this;
    for (let i = 0; i < BONES.length; i++) {
      const [x, y, z, w] = q[i]!, k = i ? ([1, 1, 1] as const) : s;
      const r = [
        (1 - 2 * (y * y + z * z)) * k[0], 2 * (x * y - z * w) * k[1], 2 * (x * z + y * w) * k[2], t[i * 3]!,
        2 * (x * y + z * w) * k[0], (1 - 2 * (x * x + z * z)) * k[1], 2 * (y * z - x * w) * k[2], t[i * 3 + 1]!,
        2 * (x * z - y * w) * k[0], 2 * (y * z + x * w) * k[1], (1 - 2 * (x * x + y * y)) * k[2], t[i * 3 + 2]!,
      ];
      const p = PARENT[i]! * 12, o = i * 12;
      if (p < 0) { out.set(r, o); continue; }
      for (let a = 0; a < 3; a++) for (let b = 0; b < 4; b++) out[o + a * 4 + b] = out[p + a * 4]! * r[b]! + out[p + a * 4 + 1]! * r[4 + b]! + out[p + a * 4 + 2]! * r[8 + b]! + (b === 3 ? out[p + a * 4 + 3]! : 0);
    }
    for (let i = 0; i < BONES.length; i++) {
      const o = i * 12, [x, y, z] = BONES[i]!.at;
      for (let a = 0; a < 3; a++) out[o + a * 4 + 3]! -= out[o + a * 4]! * x + out[o + a * 4 + 1]! * y + out[o + a * 4 + 2]! * z;
    }
    return out;
  }
}

/** Two-bone reach. Returns the local rotations of the upper and lower bone. */
function limb(a: Vec, b: Vec, c: Vec, target: Vec, pole: Vec, long = 1): [Quat, Quat] {
  const upper = sub(b, a), lower = sub(c, b), l1 = size(upper) * long, l2 = size(lower) * long;
  let to = sub(target, a);
  const far = l1 + l2 - 1e-3, near = Math.abs(l1 - l2) + 0.02, reach = Math.min(far, Math.max(near, size(to)));
  to = scale(unit(to), reach);
  const dir = unit(to), side = unit(sub(pole, scale(dir, dot(pole, dir))));
  const along = (reach * reach + l1 * l1 - l2 * l2) / (2 * reach), out = Math.sqrt(Math.max(0, l1 * l1 - along * along));
  const elbow = add(scale(dir, along), scale(side, out));
  const first = between(upper, elbow);
  return [first, between(lower, rotate(inverse(first), sub(to, elbow)))];
}

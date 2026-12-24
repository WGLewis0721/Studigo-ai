import type { Control } from "./controls.ts";
import type { BodyControl } from "./rig.ts";

export type Channel = Control | BodyControl | "wag" | "shiver";
export type Pose = Partial<Record<Channel, number>>;

export type Emotion = "neutral" | "happiness" | "curiosity" | "excitement" | "concern" | "thoughtfulness" | "contentment" | "sleepy";

/**
 * A performance is a list of beats. The first beat is the anticipation. A beat
 * replaces the pose it follows, or with `over` changes only what it names, so
 * the face keeps thinking while it holds instead of freezing.
 */
export interface Beat { at: number; pose: Pose; over?: boolean }
export interface Performance { beats: Beat[]; /** seconds until he settles by himself */ hold: number }

const PAIRS = /^(lidUp|lidLow|lidTilt|browIn|browMid|browOut|cheek|puff|cornerUp|cornerOut|lipUp|lipLow|elbow|finTop|finMid|finLow|finSweep|toe)$/;
type Side<K extends string> = K extends `${infer B}L` ? (`${B}R` extends Channel ? B : never) : never;
type Shorthand = Pose & Partial<Record<Side<Channel>, number>>;

/** Lets a pose name both sides at once: `browIn` sets `browInL` and `browInR`. */
export function both(p: Shorthand): Pose {
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(p)) if (PAIRS.test(k)) { out[`${k}L`] = v; out[`${k}R`] = v; }
  for (const [k, v] of Object.entries(p)) if (!PAIRS.test(k)) out[k] = v;
  return out as Pose;
}

export const EMOTIONS: Record<Emotion, Performance> = {
  neutral: { hold: 0, beats: [{ at: 0, pose: {} }] },

  happiness: {
    hold: 2.1,
    beats: [
      { at: 0, over: true, pose: both({ lidUp: 0.6, lidLow: 0.2, browIn: -0.05, browMid: -0.15, browOut: -0.1, press: 0.45, cornerOut: -0.25, cornerUp: 0.12, headX: 0.08, chestX: 0.05, hipsY: -0.022, stretch: -0.02, finTop: -0.12 }) },
      { at: 0.17, pose: both({ browIn: 0.15, browMid: 0.32, browOut: 0.3, browMidL: 0.48, lidUp: 0.14, lidUpL: 0.2, lidLow: 0.72, cheek: 0.9, cornerUp: 0.95, cornerUpL: 1.02, cornerOut: 0.55, lipUp: 0.3, lipUpL: 0.4, jaw: 0.56, headX: -0.07, headZ: 0.1, headY: 0.05, neckX: -0.03, chestX: -0.05, bellyX: -0.02, stretch: 0.012, handLx: 0.05, handLy: 0.03, handRx: 0.05, handRy: 0.03, finTop: 0.1, finMid: 0.1, finLow: 0.1, wag: 0.85 }) },
      // a chuckle: the belly drives it, and the jaw and shoulders follow
      { at: 0.7, over: true, pose: both({ cheek: 1.05, lidLow: 0.9, lidUp: 0.26, jaw: 0.3, headZ: -0.05, headX: 0.0, browMidR: 0.55, browMidL: 0.28, cornerUpR: 1.05, chestZ: 0.03, hipsY: -0.014, stretch: -0.012, handLy: 0.01, handRy: 0.01 }) },
      { at: 0.88, over: true, pose: both({ jaw: 0.56, headX: -0.06, hipsY: 0.004, stretch: 0.014, handLy: 0.045, handRy: 0.045 }) },
      { at: 1.06, over: true, pose: both({ jaw: 0.28, headX: -0.01, hipsY: -0.012, stretch: -0.01, handLy: 0.01, handRy: 0.01, lidLow: 0.8 }) },
      { at: 1.24, over: true, pose: both({ jaw: 0.48, headX: -0.05, headZ: 0.04, hipsY: 0.003, stretch: 0.01, handLy: 0.035, handRy: 0.035, chestZ: -0.02 }) },
      { at: 1.5, over: true, pose: both({ cheek: 0.85, lidLow: 0.6, lidUp: 0.08, jaw: 0.34, headX: -0.02, headZ: 0.06, hipsY: 0, stretch: 0, browMid: 0.38, gazeX: -0.08 }) },
    ],
  },

  curiosity: {
    hold: 2.3,
    beats: [
      { at: 0, over: true, pose: both({ lidUp: 0.4, browIn: -0.3, browMid: -0.3, press: 0.3, headX: 0.07, headZ: -0.07, neckZ: -0.03, finTop: -0.1, gazeX: 0.45, gazeY: 0.1 }) },
      { at: 0.15, pose: { browInL: 0.9, browMidL: 1.05, browOutL: 0.75, browInR: 0.2, browMidR: 0.15, browOutR: 0.12, lidUpL: -0.45, lidUpR: -0.3, lidLowR: 0.02, cheekL: 0, cheekR: 0.05, cornerOutL: -0.1, cornerUpL: 0.34, cornerUpR: -0.06, cornerOutR: -0.3, jaw: 0.12, lipUpC: 0.12, mouthX: 0.35, pucker: 0.4, gazeX: 0.5, gazeY: 0.28, pupil: 0.35, headZ: 0.15, headY: 0.1, headX: -0.04, neckX: 0.1, neckZ: 0.06, chestX: 0.08, chestY: 0.05, hipsZ: 0.015, handRx: -0.05, handRy: 0.07, handRz: 0.05, finTopL: 0.18, finMidL: 0.18, finTopR: 0.02, finMidR: -0.12, finSweepL: 0.2, wag: 0.25 } },
      { at: 0.95, over: true, pose: { gazeX: 0.12, gazeY: 0.42, browInL: 1.1, browOutL: 0.95, browInR: 0.1, headZ: 0.19, headX: -0.08, neckX: 0.1, jaw: 0.04, pucker: 0.5, mouthX: 0.1, lidUpR: -0.35, browMidR: 0.35, finTopR: 0.2 } },
      { at: 1.6, over: true, pose: { gazeX: 0.55, gazeY: 0.2, browMidL: 0.95, headZ: 0.12, headY: 0.14, cornerUpL: 0.5, cornerUpR: 0.12, cheekL: 0.2, pucker: 0.3, mouthX: 0.3, jaw: 0.14 } },
    ],
  },

  excitement: {
    hold: 2.3,
    beats: [
      { at: 0, over: true, pose: both({ lidUp: 0.72, lidLow: 0.3, browIn: -0.45, browMid: -0.6, browOut: -0.25, press: 0.75, cornerUp: 0.35, cornerOut: -0.2, headX: 0.07, neckX: 0.02, chestX: 0.06, hipsY: -0.055, stretch: -0.04, handLx: -0.05, handLy: 0.1, handLz: 0.06, handRx: -0.05, handRy: 0.1, handRz: 0.06, finTop: -0.3, finMid: -0.2 }) },
      { at: 0.21, pose: both({ browIn: 1.0, browMid: 1.12, browOut: 0.95, lidUp: -0.55, lidLow: -0.25, cheek: 0.5, cornerUp: 0.82, cornerOut: 0.75, lipUp: 0.55, lipUpC: 0.2, jaw: 0.84, nose: 0.3, pupil: 0.4, headX: -0.03, neckX: 0.01, chestX: -0.04, bellyX: -0.02, stretch: 0.035, handLx: 0.12, handLy: 0.5, handLz: 0.05, handRx: 0.12, handRy: 0.5, handRz: 0.05, elbow: -0.8, wristLx: -0.45, wristRx: -0.45, finTop: 0.16, finMid: 0.2, finLow: 0.25, crest: -0.05, wag: 1.25, shiver: 0.6 }) },
      { at: 0.72, over: true, pose: { jaw: 0.62, headZ: 0.07, headX: 0.02, hipsY: -0.025, stretch: -0.012, cheekL: 0.7, cheekR: 0.66, lidLowL: 0.05, lidLowR: 0.02, handLy: 0.42, handRy: 0.45, wristLx: -0.2, wristRx: -0.3, browMidR: 0.85 } },
      { at: 0.98, over: true, pose: { jaw: 0.8, headZ: -0.06, headX: -0.04, hipsY: 0.008, stretch: 0.035, cheekL: 0.52, cheekR: 0.5, lidLowL: -0.22, lidLowR: -0.25, handLy: 0.52, handRy: 0.49, wristLx: -0.55, wristRx: -0.45, browMidR: 1.12, browMidL: 0.95 } },
      { at: 1.36, over: true, pose: { jaw: 0.6, headZ: 0.05, headX: 0.0, hipsY: -0.018, stretch: -0.006, cheekL: 0.72, cheekR: 0.7, lidLowL: 0.1, lidLowR: 0.08, lidUpL: -0.35, lidUpR: -0.38, handLy: 0.42, handRy: 0.4, shiver: 0.2 } },
    ],
  },

  concern: {
    hold: 2.4,
    beats: [
      { at: 0, over: true, pose: both({ lidUp: -0.22, browIn: 0.35, browMid: 0.45, browOut: 0.3, press: 0.2, cornerOut: -0.1, headX: -0.06, neckX: -0.03, chestX: -0.03, finTop: 0.14 }) },
      { at: 0.17, pose: both({ browIn: 1.12, browMid: -0.05, browOut: -0.75, browPinch: 0.85, lidUp: -0.04, lidTilt: 0.72, lidLow: 0.12, cheek: 0.12, cornerUp: -0.3, cornerOut: -0.3, lipLowC: -0.1, press: 0.4, pupil: 0.5, gazeY: 0.12, headX: -0.05, headZ: -0.09, neckX: 0.05, chestX: 0.05, bellyX: 0.02, stretch: -0.01, handLx: -0.13, handLy: 0.13, handLz: 0.05, handRx: -0.13, handRy: 0.13, handRz: 0.05, finTop: -0.5, finMid: -0.38, finLow: -0.25, finSweep: -0.2, tailLift: -0.2 }) },
      { at: 0.95, over: true, pose: { browInL: 1.2, browInR: 0.98, browPinch: 1.0, lidUpL: 0.05, lidUpR: 0.07, gazeY: -0.1, gazeX: 0.12, press: 0.7, cornerUpL: -0.36, cornerUpR: -0.2, headX: -0.01, headZ: -0.12 } },
      { at: 1.6, over: true, pose: { browInL: 1.08, browInR: 1.15, lidUpL: -0.08, lidUpR: -0.1, gazeY: 0.15, gazeX: 0, press: 0.25, headX: -0.06, headZ: -0.07, pupil: 0.7 } },
    ],
  },

  thoughtfulness: {
    hold: 2.6,
    beats: [
      { at: 0, over: true, pose: both({ lidUp: 0.6, browIn: -0.2, browMid: -0.2, gazeY: -0.45, headX: 0.08, headY: 0.07, press: 0.3 }) },
      { at: 0.19, pose: { gazeX: -0.55, gazeY: 0.75, lidUpL: 0.08, lidUpR: 0.22, lidLowL: 0.14, lidLowR: 0.36, browInL: 0.25, browMidL: 0.9, browOutL: 0.7, browInR: -0.6, browMidR: -0.42, browOutR: -0.02, browPinch: 0.5, cheekR: 0.2, mouthX: 0.8, cornerUpL: -0.28, cornerUpR: -0.5, cornerOutL: -0.3, cornerOutR: -0.35, press: 0.55, pucker: 0.3, puffL: 0.3, jawX: 0.25, headX: -0.07, headY: -0.14, headZ: -0.14, neckZ: -0.04, chestY: -0.05, handLx: -0.28, handLy: 0.29, handLz: 0.11, elbowL: 0.11, wristLx: -0.58, wristLy: 0.1, wristLz: 0.12, finTopL: 0.12, finTopR: -0.16, finMidR: -0.12, tailCurl: 0.3 } },
      { at: 1.0, over: true, pose: { gazeX: -0.35, gazeY: 0.85, mouthX: -0.55, cornerUpL: -0.45, cornerUpR: -0.1, puffL: 0, puffR: 0.32, jawX: -0.2, browMidL: 1.0, browInR: -0.45, headZ: -0.09, lidUpR: 0.16 } },
      { at: 1.75, over: true, pose: { gazeX: -0.62, gazeY: 0.68, mouthX: 0.45, cornerUpL: -0.1, cornerUpR: -0.4, puffR: 0.05, lidUpL: 0.12, lidUpR: 0.27, browInR: -0.65, headZ: -0.15, headY: -0.18 } },
    ],
  },

  contentment: {
    hold: 2.6,
    beats: [
      { at: 0, over: true, pose: both({ browMid: 0.2, headX: -0.04 }) },
      { at: 0.2, pose: both({ lidUp: 0.96, lidLow: 0.35, browIn: 0.12, browMid: 0.05, cheek: 0.6, cornerUp: 0.55, cornerOut: 0.25, press: 0.15, headX: 0.05, headZ: 0.13, neckZ: 0.04, chestX: -0.02, finTop: -0.1, finMid: -0.1, wag: 0.3 }) },
      { at: 1.2, over: true, pose: { headZ: 0.07, headX: 0.0, cheekL: 0.7, cheekR: 0.72, cornerUpL: 0.65 } },
    ],
  },

  sleepy: {
    hold: Infinity,
    beats: [
      { at: 0, over: true, pose: both({ browMid: 0.4, jaw: 0.35, lidUp: 0.3, headX: -0.1 }) },
      { at: 0.7, pose: both({ lidUp: 1, lidLow: 0.1, browIn: 0.1, browMid: -0.15, browOut: -0.2, cornerUp: 0.12, jaw: 0.05, headX: 0.24, headZ: 0.1, neckX: 0.08, chestX: 0.06, bellyX: 0.04, finTop: -0.5, finMid: -0.35, finLow: -0.25, tailCurl: 0.35 }) },
    ],
  },
};

/** How each region answers: seconds after the beat, natural speed, and damping. Under 1 overshoots and settles. */
type Response = readonly [delay: number, hz: number, damping: number];
const RESPONSE: readonly (readonly [RegExp, Response])[] = [
  [/^gaze/, [0, 7.5, 0.95]],
  [/^pupil/, [0.1, 1.6, 0.9]],
  [/^lidUp|^lidTilt/, [0.02, 5, 0.72]],
  [/^lidLow/, [0.12, 3, 0.7]],
  [/^browIn/, [0.025, 3.5, 0.5]],
  [/^browMid/, [0.05, 3.2, 0.48]],
  [/^browOut/, [0.085, 2.8, 0.48]],
  [/^browPinch/, [0.05, 3, 0.62]],
  [/^cheek|^puff/, [0.14, 2.7, 0.55]],
  [/^corner/, [0.08, 3, 0.55]],
  [/^lipUp|^nose/, [0.11, 3.1, 0.6]],
  [/^lipLow/, [0.13, 3, 0.6]],
  [/^jaw$/, [0.1, 2.9, 0.5]],
  [/^press|^pucker|^mouthX|^jawX/, [0.07, 2.8, 0.66]],
  [/^headX/, [0.03, 2.1, 0.55]],
  [/^headY/, [0.04, 1.9, 0.62]],
  [/^headZ/, [0.075, 1.75, 0.55]],
  [/^neck/, [0.02, 1.9, 0.65]],
  [/^chest/, [0, 1.7, 0.6]],
  [/^belly|^hips|^root/, [0, 1.8, 0.55]],
  [/^stretch|^breath/, [0.02, 2.6, 0.42]],
  [/^hand/, [0.09, 1.9, 0.56]],
  [/^elbow/, [0.05, 1.7, 0.6]],
  [/^wrist/, [0.17, 2, 0.45]],
  [/^foot|^toe/, [0, 3.4, 0.75]],
  [/^finTop/, [0.13, 1.9, 0.34]],
  [/^finMid/, [0.17, 1.7, 0.36]],
  [/^finLow|^finSweep/, [0.2, 1.8, 0.36]],
  [/^crest/, [0.1, 3, 0.35]],
  [/^tail1|^tailLift|^tailCurl/, [0.05, 1.1, 0.5]],
  [/^tail2/, [0.1, 1.1, 0.48]],
  [/^tail3/, [0.16, 1.05, 0.46]],
  [/^tail4/, [0.22, 1.05, 0.44]],
  [/^tail5/, [0.28, 1.1, 0.42]],
  [/^flame/, [0.1, 1.8, 0.3]],
  [/^wag|^shiver/, [0.1, 1.2, 0.95]],
];

export function response(channel: Channel): { delay: number; hz: number; damping: number } {
  const found = RESPONSE.find(([re]) => re.test(channel));
  if (!found) throw new Error(`No timing for ${channel}`);
  const [delay, hz, damping] = found[1];
  // his right side answers a touch later than his left, which keeps the face from moving like a mirror
  const late = !channel.endsWith("R") ? 0 : channel.startsWith("lid") ? 0.2 : 1;
  return { delay: delay + late * 0.03, hz: hz * (1 - late * 0.06), damping };
}

/** The face each mood rests in between reactions. It never drops below friendly. */
export const MOOD: Record<"bright" | "steady" | "cozy", Pose> = {
  bright: both({ cornerUp: 0.16, cheek: 0.1, browMid: 0.12, finTop: 0.06, wag: 0.28 }),
  steady: both({ cornerUp: 0.04, wag: 0.12 }),
  cozy: both({ cornerUp: 0.1, lidUp: 0.12, browMid: -0.05, finTop: -0.08, headZ: 0.03, wag: 0.05 }),
};

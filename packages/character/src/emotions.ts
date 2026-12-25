import type { Control } from "./controls.ts";
import type { BodyControl } from "./rig.ts";

export type Channel = Control | BodyControl | "wag" | "shiver";
export type Pose = Partial<Record<Channel, number>>;

export type Emotion = "neutral" | "happiness" | "curiosity" | "excitement" | "concern" | "thoughtfulness" | "contentment" | "sleepy" | "proud" | "surprised" | "attentive" | "encouraging" | "annoyed";

/**
 * A performance is a list of beats. The first beat is the anticipation. A beat
 * replaces the pose it follows, or with `over` changes only what it names, so
 * the face keeps thinking while it holds instead of freezing.
 */
export interface Beat { at: number; pose: Pose; over?: boolean }
export interface Performance { beats: Beat[]; /** seconds until he settles by himself */ hold: number; /** Over 1 answers faster than usual. */ pace?: number; /** Written towards his left. The Character turns all of it, or just where he looks, towards the student's work. */ toWork?: true | "look"; }

const PAIRS = /^(lidUp|lidLow|lidTilt|browIn|browMid|browOut|cheek|puff|cornerUp|cornerOut|lipUp|lipLow|elbow|shrug|finTop|finMid|finLow|finSweep|toe|curl|curl2|curl3|thumb|fan)$/;
type Side<K extends string> = K extends `${infer B}L` ? (`${B}R` extends Channel ? B : never) : never;
type Shorthand = Pose & Partial<Record<Side<Channel>, number>>;

/** Lets a pose name both sides at once: `browIn` sets `browInL` and `browInR`. */
export function both(p: Shorthand): Pose {
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(p)) if (PAIRS.test(k)) { out[`${k}L`] = v; out[`${k}R`] = v; }
  for (const [k, v] of Object.entries(p)) if (!PAIRS.test(k)) out[k] = v;
  return out as Pose;
}

/** The small smile he wears when nothing else is asked of his mouth. */
const WORN = 0.28;
/** Poses count a corner from that smile. His face counts it from a level mouth: 1 is a full smile, -1 a full frown. */
export const fromLevel = (up: number) => WORN + (up >= 0 ? 1 - WORN : 1 + WORN) * up;

export const EMOTIONS: Record<Emotion, Performance> = {
  neutral: { hold: 0, beats: [{ at: 0, pose: {} }] },

  happiness: {
    hold: 2.1,
    beats: [
      { at: 0, over: true, pose: both({ curl: 0.5, lidTilt: 0.2, lidUp: 0.92, lidLow: 0.35, browIn: 0.05, browMid: -0.15, browOut: -0.1, press: 0.45, cornerOut: -0.25, cornerUp: 0.12, headX: 0.08, chestX: 0.05, hipsY: -0.022, stretch: -0.02, finTop: -0.12 }) },
      { at: 0.17, pose: both({ curl: 0.2, thumb: 0.1, blaze: 0.45, browIn: 0.12, browInR: -0.1, browMid: 0.26, browOut: 0.3, browMidL: 0.66, browOutL: 0.55, lidUp: 0.14, lidUpL: 0.08, lidLow: 0.66, cheek: 0.9, cornerUp: 0.88, cornerUpL: 1.08, cornerOut: 0.55, lipUp: 0.3, lipUpL: 0.4, jaw: 0.56, headX: -0.09, headZ: 0.12, headY: 0.05, neckX: -0.03, chestX: -0.09, bellyX: -0.03, hipsX: 0.014, hipsRoll: 0.04, stretch: 0.016, handLx: -0.1, handLy: 0.13, handLz: 0.05, handRx: -0.09, handRy: 0.1, handRz: 0.05, finTop: 0.1, finMid: 0.1, finLow: 0.1, wag: 0.85 }) },
      // a chuckle: the belly drives it, and the jaw and shoulders follow
      { at: 0.7, over: true, pose: both({ curl: 0.7, thumb: 0.4, cheek: 1.05, lidLow: 0.95, lidUp: 1, jaw: 0.3, headZ: -0.05, headX: 0.0, browMidR: 0.55, browMidL: 0.28, cornerUpR: 1.05, chestZ: 0.03, hipsY: -0.014, stretch: -0.012, handLy: 0.09, handRy: 0.07 }) },
      { at: 0.88, over: true, pose: both({ curl: 0.15, jaw: 0.56, headX: -0.06, hipsY: 0.004, stretch: 0.014, handLy: 0.17, handRy: 0.14 }) },
      { at: 1.06, over: true, pose: both({ curl: 0.6, jaw: 0.28, headX: -0.01, hipsY: -0.012, stretch: -0.01, handLy: 0.09, handRy: 0.07, lidLow: 0.95 }) },
      { at: 1.24, over: true, pose: both({ curl: 0.1, thumb: 0, lidUp: 0.2, lidLow: 0.75, jaw: 0.48, headX: -0.05, headZ: 0.04, hipsY: 0.003, stretch: 0.01, handLy: 0.15, handRy: 0.12, chestZ: -0.02 }) },
      { at: 1.5, over: true, pose: both({ curl: 0.3, cheek: 0.85, lidLow: 0.6, lidUp: 0.08, lidUpR: 0.11, jaw: 0.3, cornerUpR: 0.72, headX: -0.06, headZ: 0.09, hipsY: 0, stretch: 0, browMid: 0.3, browMidL: 0.62, browInR: -0.15, gazeX: 0, handLy: 0.06, handRy: 0.05, handLz: 0.02, handRz: 0.02 }) },
    ],
  },

  curiosity: {
    hold: 2.4,
    beats: [
      { at: 0, over: true, pose: both({ lidUp: 0.4, browIn: -0.3, browMid: -0.3, press: 0.3, headX: 0.07, headZ: -0.07, neckZ: -0.03, finTop: -0.1, gazeX: 0.45, gazeY: 0.1 }) },
      { at: 0.15, pose: { curlL: 0.4, thumbL: 0.2, curlR: 0.25, browInL: 0.9, browMidL: 1.15, browOutL: 0.85, browInR: 0.5, browMidR: 0.65, browOutR: 0.4, lidUpL: -0.5, lidUpR: -0.42, lidLowR: -0.08, cheekL: 0, cheekR: 0.05, cornerOutL: -0.45, cornerUpL: 0.2, cornerUpR: 0.05, cornerOutR: -0.5, press: 0, mouthX: 0.12, pucker: 0.5, jaw: 0.4, gazeX: 0.5, gazeY: 0.28, pupil: 0.35, headZ: 0.21, headY: 0.1, headX: -0.05, neckX: 0.1, neckZ: 0.07, chestX: 0.08, chestY: 0.05, hipsZ: 0.015, handRx: -0.05, handRy: 0.07, handRz: 0.05, finTopL: 0.18, finMidL: 0.18, finTopR: 0.02, finMidR: -0.12, finSweepL: 0.2, wag: 0.25, blaze: 0.2 } },
      // his eyes go first to one side of it, then the other, and the tilt follows
      { at: 0.8, over: true, pose: { gazeX: -0.35, gazeY: 0.34 } },
      { at: 0.92, over: true, pose: { curlL: 0.1, curlR: 0.5, browInL: 0.45, browMidL: 0.55, browOutL: 0.4, browInR: 0.85, browMidR: 0.95, browOutR: 0.6, headZ: -0.13, headY: -0.05, headX: -0.08, neckZ: -0.04, jaw: 0.24, pucker: 0.35, press: 0, cornerUpL: 0.1, cornerUpR: 0.4, cornerOutL: -0.45, cornerOutR: -0.25, mouthX: -0.18, lidUpL: -0.32, lidUpR: -0.4, finTopR: 0.2, finMidR: 0.1, finTopL: 0.04 } },
      { at: 1.6, over: true, pose: { gazeX: 0.5, gazeY: 0.3 } },
      { at: 1.72, over: true, pose: { curlL: 0.45, curlR: 0.2, browMidL: 1.15, browOutL: 0.85, browInL: 0.8, browMidR: 0.2, browInR: 0.1, browOutR: 0.1, headZ: 0.2, headY: 0.14, headX: -0.04, neckZ: 0.05, cornerUpL: 0.62, cornerUpR: 0.05, cornerOutL: -0.1, cornerOutR: -0.5, cheekL: 0.35, pucker: 0.12, jaw: 0.2, press: 0, mouthX: 0.28 } },
    ],
  },

  excitement: {
    hold: 2.3,
    beats: [
      { at: 0, over: true, pose: both({ curl: 1, thumb: 0.8, lidTilt: 0.3, lidUp: 0.85, lidLow: 0.4, browIn: -0.1, browMid: -0.3, browOut: -0.15, press: 0.75, cornerUp: 0.35, cornerOut: -0.2, headX: 0.07, neckX: 0.02, chestX: 0.06, hipsY: -0.055, stretch: -0.04, handLx: -0.05, handLy: 0.1, handLz: 0.06, handRx: -0.05, handRy: 0.1, handRz: 0.06, finTop: -0.3, finMid: -0.2 }) },
      { at: 0.15, over: true, pose: both({ browIn: 0.95, browMid: 1.05, browOut: 0.9, lidTilt: 0, lidUp: -0.6, lidLow: -0.25, pupil: 0.4 }) },
      { at: 0.24, pose: both({ curl: -0.95, thumb: -0.9, fan: 1, browIn: 1.0, browMid: 1.12, browOut: 0.95, lidUp: -0.55, lidLow: -0.25, cheek: 0.5, cornerUp: 0.82, cornerOut: 0.75, lipUp: 0.55, lipUpC: 0.2, jaw: 0.84, nose: 0.3, pupil: 0.4, headX: -0.03, neckX: 0.01, chestX: -0.04, bellyX: -0.02, stretch: 0.035, handLx: 0.1, handLy: 0.6, handLz: 0.05, handRx: 0.03, handRy: 0.6, handRz: 0.08, elbow: -0.8, wristLx: -0.45, wristRx: -0.45, finTop: 0.16, finMid: 0.2, finLow: 0.25, crest: -0.05, tailCurl: 0.35, tailLift: -0.3, blaze: 1, wag: 1.25, shiver: 0.45 }) },
      { at: 0.72, over: true, pose: { curlL: -0.2, curlR: -0.1, fanL: 0.4, fanR: 0.4, jaw: 0.62, headZ: 0.07, headX: 0.02, hipsY: -0.025, stretch: -0.012, cheekL: 0.7, cheekR: 0.66, lidLowL: 0.45, lidLowR: 0.4, lidUpL: -0.3, lidUpR: -0.32, handLy: 0.44, handRy: 0.54, wristLx: -0.2, wristRx: -0.3, browMidR: 0.2, browMidL: 0.35, browInL: 0.3, browInR: 0.25, browOutL: 0.4, browOutR: 0.35 } },
      { at: 0.98, over: true, pose: { curlL: -1, curlR: -1, fanL: 1, fanR: 1, jaw: 0.8, headZ: -0.06, headX: -0.04, hipsY: 0.008, stretch: 0.035, cheekL: 0.52, cheekR: 0.5, lidLowL: -0.22, lidLowR: -0.25, handLy: 0.6, handRy: 0.58, wristLx: -0.55, wristRx: -0.45, lidUpL: -0.6, lidUpR: -0.6, browMidR: 1.2, browMidL: 1.1, browInL: 1, browInR: 1, browOutL: 1, browOutR: 1, gazeX: 0.12 } },
      { at: 1.36, over: true, pose: { curlL: -0.1, fanL: 0.4, thumbL: -0.3, curlR: 0, fanR: 0.4, thumbR: -0.3, jaw: 0.6, headZ: 0.05, headX: 0.0, hipsY: -0.018, stretch: -0.006, cheekL: 0.8, cheekR: 0.76, lidLowL: 0.5, lidLowR: 0.45, lidUpL: -0.2, lidUpR: -0.24, browMidR: 0.5, browMidL: 0.3, browInL: 0.4, browInR: 0.45, browOutL: 0.45, browOutR: 0.5, gazeX: 0, handLy: 0.48, handRy: 0.5, shiver: 0.2 } },
    ],
  },

  // Care for the student, not his own sadness. He feels it with them, a hand on his heart, then he is there: a nod, a warm look and an open hand.
  concern: {
    hold: 2.6,
    beats: [
      { at: 0, over: true, pose: both({ lidUp: -0.35, browIn: 0.35, browMid: 0.6, browOut: 0.35, press: 0.2, cornerOut: -0.1, headX: -0.06, chestX: -0.04, finTop: 0.16 }) },
      { at: 0.17, pose: both({ curlR: 0.2, browIn: 1.1, browInR: 0.95, browMid: 0.35, browOut: -0.45, browPinch: 0.55, lidUp: -0.1, lidUpR: -0.04, lidTilt: -0.2, lidLow: 0.2, cheek: 0, cornerUp: -0.5, cornerOut: -0.42, press: 0.4, pupil: 0.6, gazeY: 0.05, headX: 0.02, headZ: 0.15, neckX: 0.1, neckZ: 0.04, chestX: 0.1, chestY: 0.05, bellyX: 0.04, hipsZ: 0.02, handLx: -0.14, handLy: 0.16, handLz: 0.05, elbowL: 0.3, finTop: -0.12, finMid: -0.14, finLow: -0.08, blaze: 0 }) },
      { at: 0.36, over: true, pose: { cornerUpL: -0.85, cornerUpR: -0.72, mouthX: 0.04 } },
      // down to what they are stuck on, and back
      { at: 0.7, over: true, pose: { gazeX: 0.3, gazeY: -0.3, lidUpL: 0.14, lidUpR: 0.18 } },
      { at: 0.8, over: true, pose: { headX: 0.09, headZ: 0.08, browInL: 1, browMidL: 0.2, press: 0.55 } },
      { at: 1.12, over: true, pose: { gazeX: 0, gazeY: 0.06, lidUpL: -0.1, lidUpR: -0.06 } },
      { at: 1.24, over: true, pose: { headX: -0.06, headZ: 0.05, browInL: 0.85, browInR: 0.95, browMidL: 0.55, browMidR: 0.6, browOutL: 0.05, browOutR: 0.1, browPinch: 0.2, press: 0.15, cornerUpL: 0.45, cornerUpR: 0.4, cornerOutL: 0.05, cornerOutR: 0, cheekL: 0.45, cheekR: 0.42, lidLowL: 0.4, lidLowR: 0.38, blaze: 0.3 } },
      { at: 1.46, over: true, pose: { headX: 0.12, headZ: 0.1 } },
      { at: 1.66, over: true, pose: { headX: -0.02, headZ: 0.13, cornerUpL: 0.62, cornerUpR: 0.5, finTopL: 0.02, finTopR: 0.02 } },
    ],
  },

  thoughtfulness: {
    hold: 2.6,
    beats: [
      { at: 0, over: true, pose: both({ lidUp: 0.6, browIn: -0.2, browMid: -0.2, gazeY: -0.45, headX: 0.08, headY: 0.07, press: 0.3 }) },
      { at: 0.19, pose: { curlL: -0.25, curl2L: 0.95, curl3L: 1.05, thumbL: 0.25, curlR: 0.5, thumbR: 0.3, gazeX: -0.46, gazeY: 0.66, lidUpL: 0, lidUpR: 0.04, lidLowL: 0.14, lidLowR: 0.26, browInL: 0.25, browMidL: 0.9, browOutL: 0.7, browInR: -0.6, browMidR: -0.42, browOutR: -0.02, browPinch: 0.5, cheekR: 0.2, mouthX: 0.56, cornerUpL: 0, cornerUpR: -0.28, cornerOutL: -0.06, cornerOutR: -0.3, press: 0.4, pucker: 0.25, puffL: 0.12, jawX: 0.25, headX: -0.07, headY: -0.14, headZ: -0.14, neckZ: -0.04, chestY: -0.05, handLx: -0.24, handLy: 0.31, handLz: 0.2, elbowL: -0.09, wristLx: -0.75, wristLy: 0.5, wristLz: 0.25, finTopL: 0.12, finTopR: -0.16, finMidR: -0.12, tailCurl: 0.3, blaze: 0.05 } },
      { at: 0.42, over: true, pose: { handLx: -0.215, handLy: 0.385, handLz: 0.16, wristLx: -0.9, wristLz: 0.12 } }, { at: 0.64, over: true, pose: { handLx: -0.205, handLy: 0.43, handLz: 0.1 } },
      { at: 0.9, over: true, pose: { gazeX: 0.4, gazeY: 0.85 } },
      { at: 1.0, over: true, pose: { curlL: 0.35, headY: 0.03, mouthX: -0.4, cornerUpL: -0.05, cornerUpR: -0.1, puffL: 0, puffR: 0.2, jawX: -0.2, browMidL: 1.0, browInR: -0.45, headZ: -0.09, lidUpR: 0.02 } },
      { at: 1.16, over: true, pose: { curlL: -0.55, curl2L: 0.6 } }, { at: 1.32, over: true, pose: { curlL: 0.3, curl2L: 0.95 } }, { at: 1.46, over: true, pose: { curlL: -0.55, curl2L: 0.6 } }, { at: 1.6, over: true, pose: { curlL: 0.25, curl2L: 0.95 } },
      { at: 1.66, over: true, pose: { gazeX: -0.5, gazeY: 0.62 } },
      { at: 1.78, over: true, pose: { curlL: 0.3, mouthX: 0.32, cornerUpL: 0, cornerUpR: -0.24, puffR: 0.05, lidUpL: 0.02, lidUpR: 0.06, browInR: -0.65, headZ: -0.15, headY: -0.18 } },
    ],
  },

  contentment: {
    hold: 2.8,
    beats: [
      { at: 0, over: true, pose: both({ browMid: 0.35, lidUp: 0.4, headX: -0.12 }) },
      { at: 0.2, pose: both({ curl: 0.35, thumb: 0.2, lidUp: 1, lidLow: 0.95, browIn: 0.2, browMid: 0.3, cheek: 0.85, cornerUp: 0.62, cornerOut: 0.25, press: 0.15, headX: 0.05, headZ: 0.15, neckZ: 0.05, chestX: -0.02, chestZ: 0.03, finTop: -0.14, finMid: -0.12, blaze: -0.15, wag: 0.4 }) },
      { at: 0.95, over: true, pose: both({ curl: 0.1, headZ: -0.07, neckZ: -0.03, chestZ: -0.03, headX: -0.03, cheek: 1, cornerUp: 0.85, browMid: 0.5, stretch: 0.012 }) },
      { at: 1.8, over: true, pose: both({ curl: 0.4, headZ: 0.09, neckZ: 0.03, chestZ: 0.02, headX: 0.04, cheek: 0.85, cornerUp: 0.7, browMid: 0.3, stretch: 0 }) },
    ],
  },

  // A yawn he cannot stop, and then his head gets heavy.
  sleepy: {
    hold: Infinity,
    beats: [
      { at: 0, over: true, pose: both({ lidUp: 0.6, browIn: 0.5, browMid: 0.2, cornerUp: -0.3, cornerOut: -0.5, cheek: 0, headX: 0.05 }) },
      { at: 0.16, pose: both({ lidUp: 0.9, lidLow: 0.2, browIn: 0.5, browMid: 0.4, browOut: -0.1, jaw: 0.42, pucker: 0.3, cornerUp: -0.3, cornerOut: -0.95, cheek: 0, nose: 0.3, headX: -0.06, neckX: -0.04, chestX: -0.05, stretch: 0.015, finTop: -0.2, finMid: -0.2, tailLift: 0.1 }) },
      { at: 0.4, over: true, pose: both({ lidUp: 1, lidLow: 0.35, browIn: 1, browMid: 0.2, browOut: -0.3, jaw: 1.08, pucker: 0.32, cornerUp: -0.2, cornerOut: -1, lipUp: -0.1, cheek: 0.2, nose: 0.5, headX: -0.13, headZ: 0.05, neckX: -0.07, chestX: -0.1, stretch: 0.035, finTop: -0.32, finSweep: -0.3 }) },
      { at: 1.05, over: true, pose: both({ jaw: 0, pucker: 0.25, press: 0.3, cornerOut: -0.5, cheek: 0.05, browIn: 0.15, browMid: 0, browOut: -0.1, nose: 0, headX: 0.04, headZ: 0, neckX: 0, chestX: 0.02, stretch: -0.008, finTop: -0.6, finMid: -0.45 }) },
      { at: 1.45, pose: both({ lidUp: 1, lidLow: 0.05, browIn: 0.2, browMid: -0.12, browOut: -0.2, cornerOut: -0.75, headX: 0.17, headZ: 0.12, neckX: 0.07, neckZ: 0.04, chestX: 0.07, bellyX: 0.04, finTop: -0.9, finMid: -0.65, finLow: -0.4, finSweep: -0.3, blaze: -0.65, tailCurl: 0.35 }) },
      // he catches himself, nearly, and drops off again
      { at: 2.2, over: true, pose: both({ browIn: 0.6, browMid: 0.35, headX: 0.09, headZ: 0.08 }) },
      { at: 2.6, over: true, pose: both({ browIn: 0.05, browMid: -0.15, headX: 0.21, headZ: 0.15, jaw: 0.07 }) },
    ],
  },

  // Showing off, and what he shows off is the student. His eyes stay on them.
  proud: {
    hold: 2.9,
    beats: [
      { at: 0, over: true, pose: both({ curl: 0.5, lidTilt: 0.2, lidUp: 0.92, lidLow: 0.3, browMid: 0.3, browIn: 0.2, press: 0.45, cornerUp: 0.4, headX: 0.09, chestX: 0.07, hipsY: -0.04, stretch: -0.03, finTop: -0.15 }) },
      { at: 0.2, pose: both({ curl: 0.95, thumb: 0.5, gazeY: 0.05, lidUp: 0.2, lidLow: 0.5, browIn: 0.3, browMid: 0.62, browOut: 0.5, cheek: 0.8, cheekL: 0.95, cornerUp: 0.85, cornerUpL: 1.02, cornerOut: 0.5, cornerOutL: 0.65, press: 0.15, headX: 0.04, headZ: 0.09, neckX: 0.08, chestX: -0.2, bellyX: -0.07, hipsY: 0.01, stretch: 0.036, handLx: -0.06, handLy: 0.03, handLz: 0, handRx: -0.06, handRy: 0.03, handRz: 0, wristLz: -0.9, wristRz: -0.9, elbow: 0.9, finTop: 0.2, finMid: 0.16, tailLift: 0.35, blaze: 0.5, wag: 0.5 }) },
      // he shuts his eyes and basks in it, chin up and chest out, then opens one to see who is looking
      { at: 0.75, over: true, pose: both({ headX: 0.02, headZ: 0.05, lidUp: 1, lidLow: 0.6, cheek: 1, browMid: 0.85, browOut: 0.7, jaw: -0.05, lipUp: 0, press: 0.25, cornerUpR: 1, chestX: -0.24, stretch: 0.046, tailLift: 0.5, blaze: 0.8 }) },
      { at: 1.28, over: true, pose: { lidUpL: 0.05, lidLowL: 0.3, browMidL: 1.05, browOutL: 0.95, cornerUpL: 1.1, cornerUpR: 0.55, gazeX: 0, gazeY: -0.1 } },
      { at: 1.68, over: true, pose: both({ gazeY: 0.05, headX: 0.12, lidUp: 0.08, lidLow: 0.5, browMid: 0.6, cornerUp: 0.95, jaw: 0.5, lipUp: 0.25, press: 0, chestX: -0.19, stretch: 0.034 }) },
      { at: 2.0, over: true, pose: both({ headX: 0.07, headZ: -0.09, lidLow: 0.6, cornerUpR: 1.05, cheekR: 0.98, cornerUpL: 0.7, browMidL: 0.2, browMidR: 0.9, browOutR: 0.7, chestZ: 0.05, hipsX: -0.02, hipsRoll: -0.06 }) },
    ],
  },

  // No wind-up. The speed is the surprise. His hands fly in, not out, and it turns into a smile before it can look like fear.
  surprised: {
    hold: 2.1, pace: 1.25,
    beats: [
      { at: 0, pose: both({ curl: -1, thumb: -1, fan: 1.1, pupil: -0.7, lidUp: -0.62, lidLow: -0.3, browIn: 0.8, browMid: 0.78, browOut: 0.6, pucker: 0.1, cornerOut: -0.15, cornerUp: 0.4, lipUp: 0.35, cheek: 0.3, headX: -0.08, neckX: -0.09, chestX: -0.14, hipsY: 0.012, hipsZ: -0.03, stretch: 0.05, handLx: -0.05, handLy: 0.3, handLz: 0.16, handRx: -0.05, handRy: 0.3, handRz: 0.16, wristLx: -0.7, wristRx: -0.7, finTop: 0.42, finMid: 0.36, finLow: 0.25, tailLift: 0.4, blaze: 1.1 }) },
      { at: 0.05, over: true, pose: { jaw: 0.95 } },
      // he comes back in for a closer look, to be sure
      { at: 0.38, over: true, pose: both({ pupil: 0.4, jaw: 0.72, browMid: 0.6, gazeX: 0.12, headX: 0.03, headZ: -0.1, neckX: 0.05, chestX: 0.03, hipsZ: 0.01, stretch: 0.015, finTop: 0.3, fan: 0.6, curl: -0.5, blaze: 0.3 }) },
      { at: 0.82, over: true, pose: both({ curl: 0.35, thumb: 0.2, fan: 0, pucker: 0, gazeX: 0, cornerUp: 0.78, cornerOut: 0.45, cheek: 0.55, lidUp: -0.3, lidLow: 0, browIn: 0.6, browMid: 0.8, jaw: 0.5, headX: 0.05, chestX: -0.02, headZ: 0.08, hipsY: -0.022, stretch: -0.012, handLx: 0, handLy: 0.2, handLz: 0.1, handRx: 0, handRy: 0.18, handRz: 0.1, wag: 0.7 }) },
      { at: 1.02, over: true, pose: both({ curl: -0.3, fan: 0.5, headX: -0.06, headZ: 0.03, hipsY: 0.014, hipsZ: 0, stretch: 0.03, jaw: 0.62, cheek: 0.8, lidLow: 0.42, finTop: 0.45, handLy: 0.3, handRy: 0.27 }) },
      { at: 1.34, over: true, pose: both({ curl: 0.4, fan: 0, headX: 0.02, headZ: -0.06, hipsY: -0.01, stretch: 0, jaw: 0.4, lidUp: -0.12, browMid: 0.65, finTop: 0.25, handLy: 0.17, handRy: 0.2 }) },
      { at: 1.7, over: true, pose: both({ headZ: -0.02, hipsY: 0, jaw: 0.24, lidLow: 0.3, handLy: 0.1, handRy: 0.12, chestX: 0 }) },
    ],
  },

  // He notices, settles in to look, gets it, and checks back with the student.
  attentive: {
    hold: 3.4, toWork: true,
    beats: [
      { at: 0, over: true, pose: both({ gazeX: 0.6, gazeY: -0.1, lidUp: -0.2, browMid: 0.5 }) },
      { at: 0.13, pose: both({ curl: 0.1, gazeX: 0.5, gazeY: -0.12, pupil: 0.3, lidUp: -0.38, lidLow: -0.05, browIn: 0.55, browMid: 0.9, browOut: 0.6, cornerUp: 0.12, cornerOut: -0.3, press: 0.15, headY: 0.03, headX: -0.05, headZ: 0.02, neckY: 0.03, neckX: 0.03, chestX: 0.02, chestY: 0.12, bellyY: 0.05, finTop: 0.34, finMid: 0.3, finSweep: 0.2, blaze: 0.15 }) },
      { at: 0.75, over: true, pose: both({ curl: 0.45, thumb: 0.2, lidUp: -0.2, lidLow: 0.05, browIn: 0.5, browMid: 0.7, browOut: 0.45, cornerOut: -0.25, press: 0.15, cornerUp: 0.12, headX: -0.02, headZ: 0.05, neckX: 0.08, chestX: 0.1, bellyX: 0.05, hipsZ: 0.02, handLx: -0.05, handLy: 0.06, handLz: 0.11, handRx: -0.05, handRy: 0.06, handRz: 0.11, finTop: 0.18, finMid: 0.2, finSweep: 0.4 }) },
      { at: 1.0, over: true, pose: { gazeX: 0.35, gazeY: -0.16 } }, { at: 1.25, over: true, pose: { gazeX: 0.62, gazeY: -0.2 } }, { at: 1.5, over: true, pose: { gazeX: 0.36, gazeY: -0.18 } },
      { at: 1.75, over: true, pose: { headX: 0.06, browMidL: 0.85, browMidR: 0.85 } }, { at: 2.0, over: true, pose: { headX: -0.04 } },
      { at: 2.3, over: true, pose: both({ gazeX: -0.05, gazeY: 0.05, headY: 0.08, headZ: 0.06, lidUp: 0.02, browMid: 0.5, cornerUp: 0.62, cheek: 0.4 }) },
    ],
  },

  // A fist up by his shoulder, as in the film, pulled down twice with a nod: go on, you have got this. Then a long look at the question.
  encouraging: {
    hold: 3.1, toWork: "look",
    beats: [
      { at: 0, over: true, pose: both({ curlL: 0.8, thumbL: 0.6, lidUp: -0.1, browIn: 0.3, browMid: 0.35, headX: 0.12, chestX: 0.05, hipsY: -0.02, handLy: 0.1, press: 0.2 }) },
      { at: 0.18, pose: both({ curlL: 1.05, thumbL: 1, curlR: 0.4, lidUp: -0.12, lidLow: 0.3, browIn: 0.7, browMid: 0.95, browOut: 0.5, cheek: 0.7, cornerUp: 0.85, cornerOut: 0.35, jaw: 0.4, lipUp: 0.2, headX: -0.07, headZ: -0.1, neckX: 0.04, chestX: -0.02, chestY: -0.08, stretch: 0.025, handLx: 0.02, handLy: 0.34, handLz: 0.2, elbowL: 0.1, wristLx: -1.1, wristLy: 1.3, handRx: -0.05, handRy: 0.05, handRz: 0.04, finTop: 0.2, finMid: 0.15, blaze: 0.6, wag: 0.6 }) },
      { at: 0.56, over: true, pose: { handLx: 0, handLy: 0.14, handLz: 0.16, headX: 0.15, hipsY: -0.03, stretch: -0.014, jaw: 0.1, press: 0.2, cheekL: 0.9, cheekR: 0.86, lidLowL: 0.55, lidLowR: 0.52 } },
      { at: 0.8, over: true, pose: { handLx: 0.02, handLy: 0.36, handLz: 0.2, headX: -0.06, hipsY: 0.004, stretch: 0.025, jaw: 0.45, press: 0 } },
      { at: 1.06, over: true, pose: { handLx: 0, handLy: 0.14, handLz: 0.16, headX: 0.15, hipsY: -0.028, stretch: -0.012, jaw: 0.12 } },
      // a wink, and then to work
      { at: 1.14, over: true, pose: { lidUpR: 1, lidLowR: 0.75, cheekR: 1.05, browMidR: 0.1, browOutR: 0, browMidL: 1.05, cornerUpR: 1.05, headZ: 0.08, headX: 0 } },
      { at: 1.46, over: true, pose: { lidUpR: -0.08, lidLowR: 0.3, cheekR: 0.7, browMidR: 0.8, browOutR: 0.45, cornerUpR: 0.85 } },
      { at: 1.62, over: true, pose: { gazeX: 0.65, gazeY: -0.15 } },
      { at: 1.72, over: true, pose: { curlL: 0.1, thumbL: 0, headY: 0.2, neckY: 0.05, headX: 0.02, headZ: -0.03, hipsY: 0, stretch: 0, jaw: 0, press: 0.1, handLx: 0, handLy: 0.12, handLz: 0.08, wristLx: -0.4, wristLy: 0.3 } },
      { at: 2.4, over: true, pose: { gazeX: 0, gazeY: 0.08, headY: 0.02, neckY: 0, headX: 0.07 } }, { at: 2.64, over: true, pose: { headX: -0.03 } },
    ],
  },

  // He is pretending to mind: hands on hips, a hard stare from the side, a foot tapping. The smile always gets out.
  annoyed: {
    hold: 3.2,
    beats: [
      { at: 0, over: true, pose: both({ gazeX: 0.45, lidUp: 0.45, headY: 0.1, neckY: 0.03, chestY: 0.05, finTop: -0.2, finMid: -0.2, press: 0.4 }) },
      { at: 0.24, pose: both({ curl: 0.95, thumb: 0.5, gazeX: -0.75, gazeY: 0, headY: 0.12, neckY: 0.04, chestY: 0.07, headZ: 0.1, headX: 0.05, chestX: -0.08, lidUp: 0.36, lidLow: 0.3, lidTilt: -0.7, browInL: -1.05, browMidL: -0.9, browOutL: -0.1, browInR: -0.95, browMidR: -0.35, browOutR: 0.45, browPinch: 0.6, mouthX: -0.75, press: 0.8, cornerUpL: -0.75, cornerUpR: -0.6, cornerOut: -0.55, puffL: 0.7, puffR: 0.45, handLx: -0.06, handLy: 0.03, handLz: 0, handRx: -0.06, handRy: 0.03, handRz: 0, wristLz: -0.9, wristRz: -0.9, elbow: 0.9, finTop: -0.3, finMid: -0.25, finLow: -0.15, finSweep: -0.35, blaze: 0.75, tail3: 0.45, tail4: 0.5 }) },
      { at: 0.5, over: true, pose: { curlR: 0.45, toeL: -0.45, tail3: -0.35, tail4: -0.45 } }, { at: 0.64, over: true, pose: { curlR: 0.95, toeL: 0, headX: 0.07 } },
      { at: 0.8, over: true, pose: { curlR: 0.45, toeL: -0.45, headX: 0.04, tail3: 0.3, tail4: 0.35 } }, { at: 0.94, over: true, pose: { curlR: 0.95, toeL: 0, headX: 0.07, puffL: 0.9 } },
      { at: 1.3, over: true, pose: { cornerUpR: 0.75, cornerUpL: 0.2, cheekR: 0.65, puffL: 0.2, puffR: 0, browPinch: 0, browInL: -0.6, browMidR: 0.6, browOutR: 0.8, tail3: 0, tail4: 0 } },
      { at: 1.75, over: true, pose: both({ curl: 0.4, thumb: 0.2, gazeX: -0.1, headY: 0.08, neckY: 0.02, chestY: 0.03, headZ: 0.09, headX: -0.03, lidTilt: 0, cornerUp: 0.9, cornerOut: 0.4, cheek: 0.8, lidLow: 0.55, lidUp: 0.1, press: 0, puffL: 0, mouthX: -0.1, jaw: 0.3, browIn: 0.1, browMid: 0.42, browOut: 0.25, finTop: 0.08, finMid: 0.06, finLow: 0, finSweep: 0, blaze: 0.35, wag: 0.7 }) },
    ],
  },
};

const HIP = { x: -0.06, y: 0.03, z: 0 } as const;
/** A fist on his hip, for the arm that is not acting. */
const onHipL: Pose = { handLx: HIP.x, handLy: HIP.y, handLz: HIP.z, wristLz: -0.9, elbowL: 0.9, curlL: 0.95, thumbL: 0.5 }, onHipR: Pose = { handRx: HIP.x, handRy: HIP.y, handRz: HIP.z, wristRz: -0.9, elbowR: 0.9, curlR: 0.95, thumbR: 0.5 };

/** An open hand held up with the palm to whoever is looking. Without it, raised fingers curl over like claws. */
const palmL: Pose = { wristLx: -1.35, wristLy: 0.2, wristLz: 0.4, curlL: -0.9, curl2L: -0.9, curl3L: -0.9, thumbL: -0.8, fanL: 0.9 }, palmR: Pose = { wristRx: -1.35, wristRy: 0.2, wristRz: 0.4, curlR: -0.9, curl2R: -0.9, curl3R: -0.9, thumbR: -0.8, fanR: 0.9 };

/** A hand held out with the palm up: here, take it. */
const offered: Pose = { wristLx: -1.6, wristLy: 0.6, wristLz: 1.2, curlL: -0.45, curl2L: -0.35, curl3L: -0.25, thumbL: -0.6, fanL: 0.45 };

/**
 * What his body does in each feeling, written apart from the face so each can be read on its own.
 * One line through the body, weight on one foot, hips against shoulders, and arms that say it
 * without the face. No twins: one arm acts and the other does something smaller.
 * Weight on his left is hipsX and hipsRoll up and chestZ down. A positive toe lifts that heel.
 */
const BODIES: Partial<Record<Emotion, { at: number; pose: Pose }[]>> = {
  // weight on one leg, a fist on that hip, and the other arm thrown out wide. The laugh is in his shoulders
  happiness: [
    { at: 0, pose: { handLx: -0.06, handLy: 0.08, handLz: 0.06, handRx: -0.04, handRy: 0.04, shrugL: -0.2, shrugR: -0.2, hipsX: -0.01 } },
    // a hand goes to his belly as the laugh comes, and stays there until it is over
    { at: 0.17, pose: { ...onHipR, handLx: -0.16, handLy: 0.17, handLz: 0.13, elbowL: 0.45, wristLx: -0.1, wristLy: 0.3, curlL: 0.1, fanL: 0.25, thumbL: 0, shrugL: 0.5, shrugR: 0.3, hipsX: 0.034, hipsRoll: 0.09, chestX: -0.1, chestZ: -0.08, chestY: 0.08, toeR: 0.3 } },
    { at: 0.62, pose: { handLy: 0.12, chestX: 0.02, shrugL: 0.6, shrugR: 0.5, curlR: 0.95 } },
    { at: 0.88, pose: { handLy: 0.16, shrugL: 0.1, shrugR: 0, curlR: 0.95 } },
    { at: 1.06, pose: { handLy: 0.12, shrugL: 0.6, shrugR: 0.5, curlR: 0.95 } },
    { at: 1.24, pose: { handLy: 0.15, shrugL: 0.1, shrugR: 0, curlR: 0.95 } },
    { at: 1.5, pose: { handLy: 0.12, shrugL: 0.35, shrugR: 0.2, curlR: 0.95 } },
    { at: 1.8, pose: { handLx: 0.05, handLy: 0.14, handLz: 0.13, elbowL: 0.1, wristLy: -0.4, shrugL: 0, shrugR: 0, curlL: -0.3, fanL: 0.3, curlR: 0.95, toeR: 0 } },
  ],
  // bent over with his hands on his knees to look at it, first from one side and then from the other
  curiosity: [
    { at: 0, pose: { hipsX: -0.01, chestX: -0.05, hipsY: 0.004 } },
    { at: 0.15, pose: { chestX: 0.32, bellyX: 0.15, hipsZ: -0.03, hipsY: -0.02, headX: -0.3, hipsX: 0.03, hipsRoll: 0.06, chestZ: -0.06, handLx: -0.06, handLy: 0.03, handLz: 0.14, elbowL: 0.5, handRx: -0.06, handRy: 0.03, handRz: 0.14, elbowR: 0.5, curlL: 0.2, curlR: 0.2, fanL: 0.3, fanR: 0.3, shrugL: 0.4, shrugR: 0.3 } },
    { at: 0.92, pose: { chestX: 0.36, chestZ: 0.07, chestY: -0.08, headX: -0.34, hipsX: -0.02, hipsRoll: -0.04, shrugL: 0.2, shrugR: 0.45 } },
    { at: 1.72, pose: { chestX: 0.28, chestZ: -0.07, chestY: 0.08, headX: -0.28, hipsX: 0.03, hipsRoll: 0.07, shrugL: 0.5, shrugR: 0.2 } },
  ],
  // a win: both arms flung up and out, then one fist punches high while the other drops, and they swap
  excitement: [
    { at: 0, pose: { handLx: -0.06, handLy: 0.08, handLz: 0.08, handRx: -0.06, handRy: 0.12, handRz: 0.08, hipsX: -0.015, hipsRoll: -0.03 } },
    { at: 0.24, pose: { handLx: 0.22, handLy: 0.56, handLz: 0, handRx: 0.1, handRy: 0.66, handRz: 0.06, elbowL: -0.4, elbowR: -0.7, ...palmL, ...palmR, shrugL: 0.4, shrugR: 0.6, hipsX: 0.03, hipsRoll: 0.07, chestZ: -0.06, toeR: 0.45 } },
    { at: 0.72, pose: { handLx: 0.06, handLy: 0.36, handLz: 0.14, handRy: 0.6, curlL: 1, thumbL: 0.9, fanL: 0, wristLx: -0.2, wristLy: 0, wristLz: 0, wristRx: -1.2, curlR: -0.7, fanR: 0.8, hipsX: -0.03, hipsRoll: -0.07, chestZ: 0.06, toeR: 0, toeL: 0.45 } },
    { at: 0.98, pose: { handLx: 0.08, handLy: 0.7, handLz: 0.02, handRx: -0.08, handRy: 0.34, handRz: 0.18, elbowR: 0.1, curlR: 1, thumbR: 0.9, fanR: 0, curlL: 1, fanL: 0, wristLx: -0.55, wristRx: -0.45, wristRy: 0, wristRz: 0, hipsX: 0.03, hipsRoll: 0.07, chestZ: -0.06, toeL: 0, toeR: 0.45 } },
    { at: 1.36, pose: { handLx: 0.2, handLy: 0.46, handLz: 0.02, handRx: 0.09, handRy: 0.66, handRz: 0.06, elbowR: -0.7, ...palmL, ...palmR, hipsX: 0, hipsRoll: 0, chestZ: 0, toeR: 0 } },
  ],
  // a step in, a hand to his heart, then the same hand opens to you
  concern: [
    { at: 0, pose: { footLy: 0.03 } },
    { at: 0.17, pose: { handLx: -0.2, handLy: 0.24, handLz: 0.075, elbowL: 0.4, wristLx: -0.1, wristLy: 0.3, curlL: -0.1, curl2L: -0.1, curl3L: -0.1, fanL: 0.25, thumbL: -0.2, shrugL: 0.25, handRx: -0.02, handRy: 0.05, handRz: 0.09, elbowR: 0.2, chestX: 0.16, bellyX: 0.07, hipsZ: 0.04, footLy: 0, footLz: 0.05, hipsX: 0.02, hipsRoll: 0.04 } },
    { at: 0.8, pose: { handLy: 0.225, shrugL: 0.1, chestX: 0.2 } },
    { at: 1.24, pose: { handLx: 0, handLy: 0.2, handLz: 0.34, elbowL: 0, wristLx: -1.6, wristLy: 0.8, wristLz: 1.4, curlL: -0.4, curl2L: -0.3, curl3L: -0.2, thumbL: -0.6, fanL: 0.35, shrugL: 0, footLz: 0.09, hipsZ: 0.06, chestX: 0.14 } },
    { at: 1.52, pose: { handLy: 0.24, handLz: 0.36 } },
    { at: 1.8, pose: { handLy: 0.21, handLz: 0.35, chestX: 0.15 } },
  ],
  // weight back on one leg, chin on a knuckle, the other fist on his hip
  thoughtfulness: [
    { at: 0.19, pose: { handLx: -0.24, handLy: 0.31, handLz: 0.2, elbowL: -0.09, wristLx: -0.75, wristLy: 0.5, wristLz: 0.25, shrugL: 0.4, ...onHipR, hipsX: -0.034, hipsRoll: -0.09, chestZ: 0.07, toeL: 0.35 } },
    { at: 0.42, pose: { handLx: -0.215, handLy: 0.385, handLz: 0.16, wristLx: -0.9, wristLz: 0.12 } }, { at: 0.64, pose: { handLx: -0.205, handLy: 0.43, handLz: 0.1 } },
    { at: 1.0, pose: { hipsX: -0.02, hipsRoll: -0.05, chestZ: 0.03 } },
    { at: 1.78, pose: { hipsX: -0.034, hipsRoll: -0.09, chestZ: 0.07 } },
  ],
  // a thumb at his own chest, a fist on his hip, and then the arm is thrown out to present the student
  proud: [
    { at: 0.2, pose: { handRx: HIP.x, handRy: HIP.y, handRz: HIP.z, wristRz: -0.9, elbowR: 0.9, handLx: -0.17, handLy: 0.24, handLz: 0.12, elbowL: 0.4, wristLx: -0.5, curlL: 1, thumbL: -0.9, shrugL: 0.3, hipsX: -0.03, hipsRoll: -0.08, chestZ: 0.06, toeL: 0.3 } },
    { at: 0.75, pose: { handLy: 0.27, shrugL: 0.5, shrugR: 0.3 } },
    { at: 1.68, pose: { handLx: 0.27, handLy: 0.24, handLz: 0.06, elbowL: -0.1, ...offered, shrugL: 0.2, shrugR: 0, chestY: -0.08, toeL: 0 } },
    { at: 2.0, pose: { handLx: 0.22, handLy: 0.2 } },
  ],
  // arms fly up and out with his shoulders, then come in to his chest as he looks again
  surprised: [
    { at: 0, pose: { handLx: 0.22, handLy: 0.38, handLz: 0.06, handRx: 0.15, handRy: 0.46, handRz: 0.02, ...palmL, ...palmR, elbowL: -0.3, elbowR: -0.5, shrugL: 0.8, shrugR: 0.8, toeL: 0.4, hipsX: -0.02, hipsRoll: -0.04 } },
    { at: 0.38, pose: { handLx: -0.06, handLy: 0.26, handLz: 0.18, handRx: -0.08, handRy: 0.2, handRz: 0.16, wristLx: -0.7, wristLy: 0, wristLz: 0, wristRx: -0.7, wristRy: 0, wristRz: 0, shrugL: 0.2, shrugR: 0.2, toeL: 0, chestX: 0.1, hipsX: 0.02, hipsRoll: 0.04 } },
    { at: 0.82, pose: { handLx: 0.1, handLy: 0.2, handLz: 0.1, handRx: -0.02, handRy: 0.12, handRz: 0.08, shrugL: 0, shrugR: 0 } },
    { at: 1.02, pose: { handLx: 0.16, handLy: 0.3, handLz: 0.06, handRy: 0.18 } },
    { at: 1.34, pose: { handLx: 0.08, handLy: 0.17, handRy: 0.12 } },
    { at: 1.7, pose: { handLx: 0.03, handLy: 0.09, handLz: 0.03, handRy: 0.06, handRz: 0.03 } },
  ],
  // leaning over the work with his whole back, a finger on it, the other fist on his hip
  attentive: [
    { at: 0.13, pose: { hipsX: 0.02, hipsRoll: 0.04 } },
    { at: 0.75, pose: { ...onHipR, chestX: 0.17, bellyX: 0.08, hipsZ: 0.035, handLx: 0.12, handLy: 0.16, handLz: 0.22, wristLx: -0.3, curlL: -0.5, curl2L: 0.9, curl3L: 1, thumbL: 0.5, hipsX: 0.03, hipsRoll: 0.06, chestZ: -0.05, toeR: 0.3 } },
    { at: 1.75, pose: { handLx: 0.14, handLy: 0.26, shrugL: 0.3 } },
    { at: 2.0, pose: { handLy: 0.18, shrugL: 0 } },
    { at: 2.3, pose: { handLx: 0.15, handLy: 0.13, handLz: 0.12, wristLy: -0.8, curlL: -0.4, curl2L: -0.4, curl3L: -0.4, thumbL: -0.4, fanL: 0.3, chestX: 0.06, toeR: 0 } },
  ],
  // a fist pulled down from his shoulder, twice, with his weight behind it and the other fist on his hip
  encouraging: [
    { at: 0, pose: { handLy: 0.1, hipsX: -0.01 } },
    { at: 0.18, pose: { ...onHipR, handLx: 0.03, handLy: 0.4, handLz: 0.2, elbowL: 0.1, wristLx: -1.1, wristLy: 1.3, shrugL: 0.4, hipsX: 0.03, hipsRoll: 0.07, chestZ: -0.05, toeR: 0.3 } },
    { at: 0.56, pose: { handLx: 0, handLy: 0.13, handLz: 0.18, shrugL: 0 } },
    { at: 0.8, pose: { handLx: 0.03, handLy: 0.42, handLz: 0.2, shrugL: 0.4 } },
    { at: 1.06, pose: { handLx: 0, handLy: 0.13, handLz: 0.18, shrugL: 0 } },
    { at: 1.72, pose: { handLx: 0.02, handLy: 0.14, handLz: 0.1, wristLx: -0.4, wristLy: 0.3, toeR: 0 } },
  ],
  // both fists on his hips and a hip stuck out. When the smile gets out, one hand flips up: oh, all right
  annoyed: [
    { at: 0.24, pose: { handLx: HIP.x, handLy: HIP.y, handLz: HIP.z, handRx: HIP.x, handRy: HIP.y, handRz: HIP.z, wristLz: -0.9, wristRz: -0.9, elbowL: 0.9, elbowR: 0.9, shrugR: 0.3, hipsX: -0.036, hipsRoll: -0.09, chestZ: 0.08 } },
    { at: 1.3, pose: { handLx: 0.2, handLy: 0.17, handLz: 0.1, elbowL: -0.1, wristLz: 0, wristLx: -0.3, wristLy: -0.9, curlL: -0.6, fanL: 0.4, thumbL: -0.4, shrugL: 0.7, shrugR: 0.4 } },
    { at: 1.75, pose: { handLx: 0.08, handLy: 0.08, handLz: 0.04, wristLx: 0, wristLy: 0, shrugL: 0, shrugR: 0, curlL: 0.3, fanL: 0, thumbL: 0.2, hipsX: -0.015, hipsRoll: -0.04, chestZ: 0.03 } },
  ],
};
const ARMS = /^(hand|elbow|wrist|shrug)/;
for (const [name, body] of Object.entries(BODIES) as [Emotion, { at: number; pose: Pose }[]][]) {
  // the face beats keep their fingers and spine. Their old arms go, and the body above takes their place
  const beats: Beat[] = EMOTIONS[name].beats.map((b) => ({ ...b, pose: Object.fromEntries(Object.entries(b.pose).filter(([k]) => !ARMS.test(k))) as Pose }));
  for (const act of body) {
    const same = beats.find((b) => b.at === act.at);
    if (same) same.pose = { ...same.pose, ...act.pose };
    else beats.push({ at: act.at, over: true, pose: act.pose });
  }
  EMOTIONS[name] = { ...EMOTIONS[name], beats: beats.sort((a, b) => a.at - b.at) };
}

/** How each region answers: seconds after the beat, natural speed, and damping. Under 1 overshoots and settles. */
type Response = readonly [delay: number, hz: number, damping: number];
const RESPONSE: readonly (readonly [RegExp, Response])[] = [
  [/^gaze/, [0, 7.5, 0.95]],
  [/^pupil/, [0.1, 1.6, 0.9]],
  [/^lidUp|^lidTilt/, [0.02, 5, 0.72]],
  [/^lidLow/, [0.12, 3, 0.7]],
  [/^browIn/, [0.025, 4.2, 0.54]],
  [/^browMid/, [0.045, 3.9, 0.52]],
  [/^browOut/, [0.075, 3.4, 0.52]],
  [/^browPinch/, [0.05, 3, 0.62]],
  [/^cheek|^puff/, [0.12, 3.2, 0.58]],
  [/^corner/, [0.07, 3.7, 0.58]],
  [/^lipUp|^nose/, [0.095, 3.7, 0.62]],
  [/^lipLow/, [0.13, 3, 0.6]],
  [/^jaw$/, [0.08, 3.5, 0.55]],
  [/^press|^pucker|^tongue|^mouthX|^jawX/, [0.07, 2.8, 0.66]],
  [/^headX/, [0.03, 2.95, 0.58]],
  [/^headY/, [0.04, 2.7, 0.64]],
  [/^headZ/, [0.065, 2.5, 0.56]],
  [/^neck/, [0.02, 2.6, 0.66]],
  [/^chest/, [0, 2.4, 0.58]],
  [/^belly|^hips|^root/, [0, 2.4, 0.56]],
  [/^stretch|^breath/, [0.02, 3, 0.42]],
  // up, out and forward each answer in their own time, so a hand goes round a corner and never down a ruler
  [/^hand.y/, [0.05, 2.9, 0.56]],
  [/^hand.x/, [0.1, 2.35, 0.62]],
  [/^hand.z/, [0.075, 2.6, 0.5]],
  [/^shrug/, [0, 3.2, 0.5]],
  [/^elbow/, [0.04, 2.4, 0.62]],
  [/^wrist/, [0.13, 2.6, 0.46]],
  // fingers arrive after the wrist, one behind another
  [/^curl[LR]/, [0.15, 3.4, 0.52]],
  [/^curl2/, [0.185, 3.2, 0.5]],
  [/^curl3/, [0.225, 3, 0.48]],
  [/^thumb/, [0.17, 3, 0.55]],
  [/^fan/, [0.17, 2.8, 0.46]],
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
  [/^blaze/, [0.02, 2.6, 0.45]],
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
  bright: both({ cornerUpL: 0.32, cornerUpR: 0.1, cheek: 0.1, cheekL: 0.18, browMid: 0.06, browMidL: 0.24, browOutL: 0.2, browInR: -0.1, lidUpR: 0.06, headX: -0.03, chestX: -0.045, finTop: 0.08, blaze: 0.12, wag: 0.24 }),
  steady: both({ cornerUpL: 0.2, cornerUpR: 0.03, browMidL: 0.12, headX: -0.02, chestX: -0.03, wag: 0.1 }),
  cozy: both({ cornerUpL: 0.2, cornerUpR: 0.08, lidUp: 0.12, browMid: -0.05, finTop: -0.08, headZ: 0.03, blaze: -0.15, wag: 0.05 }),
};

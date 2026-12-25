import { both, type Beat } from "./emotions.ts";

export type Gesture = "nod" | "lean" | "wave" | "pump" | "hop" | "celebrate" | "bounce" | "tickle" | "flick" | "whip" | "pretend" | "flop";

/** Body acting that plays over an emotion. Values add detail to the emotion's own pose and win where they overlap. */
export const GESTURES: Record<Gesture, { hold: number; beats: Omit<Beat, "over">[] }> = {
  nod: {
    hold: 1.6,
    beats: [{ at: 0.16, pose: { headX: -0.1 } }, { at: 0.42, pose: { headX: 0.13, neckX: 0.04 } }, { at: 0.68, pose: { headX: -0.04, neckX: 0 } }, { at: 0.92, pose: { headX: 0.06 } }, { at: 1.15, pose: { headX: -0.02 } }],
  },
  lean: {
    hold: 2.4,
    beats: [{ at: 0.2, pose: { chestX: 0.15, bellyX: 0.07, neckX: 0.13, hipsZ: 0.02, handLz: 0.05, handRz: 0.05, handLy: 0.05, handRy: 0.05 } }],
  },
  // One big easy wave, and then a fist held out for them to bump.
  wave: {
    hold: 2.7,
    beats: [
      { at: 0.1, pose: { curlL: 0.6, handLy: 0.05, handLx: -0.02, chestZ: 0.03, curlR: 0.95, thumbR: 0.5, handRx: -0.06, handRy: 0.03, handRz: 0, wristRx: 0, wristRz: -0.9, elbowR: 0.9 } },
      { at: 0.25, pose: { curlL: -0.9, thumbL: -0.7, fanL: 0.8, handLx: 0.13, handLy: 0.5, handLz: 0.02, elbowL: -0.3, wristLx: 0, wristLz: 0.35, chestZ: -0.07, hipsX: -0.02, hipsRoll: -0.05, headZ: 0.13 } },
      { at: 0.6, pose: { curlL: -0.5, handLx: 0.22, wristLz: -0.4 } }, { at: 0.86, pose: { curlL: -0.95, handLx: 0.1, wristLz: 0.4 } },
      { at: 1.14, pose: { curlL: 1, thumbL: 0.9, fanL: 0, handLx: 0.02, handLy: 0.3, handLz: -0.02, elbowL: 0.4, wristLz: 0, wristLy: -0.4, chestZ: 0, chestY: 0.12, headZ: -0.04 } },
      { at: 1.34, pose: { handLx: -0.03, handLy: 0.36, handLz: 0.27, elbowL: 0.25, wristLx: -0.4, wristLy: -0.6, chestX: 0.07, chestY: -0.12, headZ: -0.11, lidUpR: 0.3, browMidL: 0.8, cornerUpL: 1.05, blaze: 0.8 } },
      { at: 2.15, pose: { curlL: 0.2, thumbL: 0, handLx: 0, handLy: 0, handLz: 0, elbowL: 0, wristLx: 0, wristLy: 0, chestX: 0, chestY: 0, hipsX: 0, hipsRoll: 0, headZ: 0, curlR: 0.2, thumbR: 0, handRx: 0, handRy: 0, wristRz: 0, elbowR: 0, lidUpR: 0.05, blaze: 0.2 } },
    ],
  },
  pump: {
    hold: 2,
    beats: [
      { at: 0.05, pose: { curlL: 1, thumbL: 0.9, handLy: 0.02, handLz: -0.05, hipsY: -0.04, chestY: 0.1 } },
      { at: 0.3, pose: { handLx: 0.0, handLy: 0.42, handLz: 0.1, elbowL: 0.2, hipsY: 0.004, chestY: -0.09, chestX: -0.07, stretch: 0.03 } },
      { at: 0.62, pose: { handLy: 0.24, handLz: 0.12, hipsY: -0.02, chestX: 0.02, stretch: -0.012 } },
      { at: 1.25, pose: { curlL: 0.2, thumbL: 0, handLy: 0.05, handLz: 0.02, elbowL: 0, chestY: 0, hipsY: 0, stretch: 0 } },
    ],
  },
  hop: {
    hold: 2.1,
    beats: [
      { at: 0, pose: both({ curl: 1, thumb: 0.8, hipsY: -0.085, stretch: -0.05, chestX: 0.13, handLy: 0.02, handRy: 0.02, handLz: -0.08, handRz: -0.08 }) },
      { at: 0.22, pose: both({ curl: -0.85, thumb: -0.6, fan: 0.9, rootY: 0.26, hipsY: 0.01, stretch: 0.07, chestX: -0.08, handLy: 0.42, handRy: 0.42, handLx: 0.08, handRx: 0.08, handLz: 0.02, handRz: 0.02, toe: 0.5, footLy: 0.015, footRy: 0.03 }) },
      { at: 0.46, pose: both({ rootY: 0, hipsY: -0.02, stretch: 0.02, toe: 0, footLy: 0, footRy: 0 }) },
      { at: 0.62, pose: both({ curl: 0.4, fan: 0.1, thumb: 0, hipsY: -0.07, stretch: -0.045, chestX: 0.07, handLy: 0.26, handRy: 0.28 }) },
      { at: 0.86, pose: both({ curl: -0.4, fan: 0.4, hipsY: 0, stretch: 0, chestX: -0.04, handLy: 0.3, handRy: 0.3 }) },
      { at: 1.4, pose: { curlL: 0.1, curlR: 0.1, fanL: 0, fanR: 0, handLy: 0.08, handRy: 0.08, handLx: 0.03, handRx: 0.03, chestX: 0 } },
    ],
  },
  bounce: {
    hold: 1.8,
    beats: [
      { at: 0, pose: both({ curl: 0.9, hipsY: -0.055, stretch: -0.035, chestX: 0.07, handLz: -0.04, handRz: -0.04 }) },
      { at: 0.19, pose: both({ curl: -0.5, fan: 0.5, rootY: 0.11, hipsY: 0.008, stretch: 0.045, chestX: -0.05, handLx: 0.07, handLy: 0.2, handRx: 0.07, handRy: 0.2, handLz: 0.02, handRz: 0.02, toe: 0.35 }) },
      { at: 0.36, pose: both({ rootY: 0, toe: 0 }) }, { at: 0.48, pose: { curlL: 0.5, curlR: 0.5, fanL: 0, fanR: 0, hipsY: -0.04, stretch: -0.025, handLy: 0.1, handRy: 0.11 } },
      { at: 0.75, pose: { hipsY: 0, stretch: 0, chestX: -0.02 } }, { at: 1.2, pose: { curlL: 0.1, curlR: 0.1, handLx: 0.02, handLy: 0.02, handRx: 0.02, handRy: 0.02, chestX: 0 } },
    ],
  },
  // Arms in to guard his belly, and he squirms.
  tickle: {
    hold: 2.3,
    beats: [
      { at: 0.05, pose: both({ curl: 0.7, thumb: 0.4, chestX: 0.13, hipsY: -0.04, handLx: -0.12, handLy: 0.09, handLz: 0.08, handRx: -0.12, handRy: 0.09, handRz: 0.08, lidUp: 0.8, lidLow: 0.85, cheek: 1, jaw: 0.66, headX: 0.05 }) },
      { at: 0.26, pose: { chestZ: 0.12, hipsRoll: -0.08, headZ: -0.11 } }, { at: 0.48, pose: { chestZ: -0.12, hipsRoll: 0.08, headZ: 0.12, jaw: 0.42 } },
      { at: 0.7, pose: { chestZ: 0.1, hipsRoll: -0.06, headZ: -0.08, jaw: 0.64 } }, { at: 0.92, pose: { chestZ: -0.08, hipsRoll: 0.05, headZ: 0.08, jaw: 0.4 } },
      { at: 1.25, pose: both({ curl: 0.2, thumb: 0, chestZ: 0, hipsRoll: 0, chestX: 0.02, hipsY: 0, headX: -0.03, headZ: 0.05, lidUp: 0.15, lidLow: 0.6, handLx: 0, handLy: 0.02, handLz: 0, handRx: 0, handRy: 0.02, handRz: 0 }) },
    ],
  },
  // Written for his right ear. The Character mirrors it for the other one.
  flick: {
    hold: 1.9,
    beats: [
      { at: 0, pose: { finTopR: -0.42, finMidR: -0.28, headZ: 0.08 } }, { at: 0.12, pose: { finTopR: 0.3, finMidR: 0.16 } }, { at: 0.27, pose: { finTopR: -0.24 } }, { at: 0.41, pose: { finTopR: 0.18, finMidR: 0.06 } },
      { at: 0.5, pose: { gazeX: -0.7, gazeY: 0.35, headY: -0.14, headZ: -0.04 } }, { at: 1.2, pose: { gazeX: 0, gazeY: 0, headY: 0, headZ: 0.05, finTopR: 0.08 } },
    ],
  },
  // Looks at his tail, whips it out of reach, looks back.
  whip: {
    hold: 2,
    beats: [
      { at: 0, pose: { gazeX: -0.9, gazeY: -0.2 } },
      { at: 0.08, pose: { headY: -0.4, neckY: -0.15, chestY: -0.1, tailLift: 0.3, tail3: 0.4, tail4: 0.45, tail5: 0.3 } },
      { at: 0.45, pose: { tail3: -0.5, tail4: -0.55, tail5: -0.4 } }, { at: 0.8, pose: { tail3: 0.15, tail4: 0.2, tail5: 0.1 } },
      { at: 1.05, pose: { gazeX: 0, gazeY: 0, headY: 0, neckY: 0, chestY: 0, tail3: 0, tail4: 0, tail5: 0, tailLift: 0.25 } },
    ],
  },
  // Bolt upright, eyes anywhere but here, whistling.
  pretend: {
    hold: 2.9,
    beats: [
      { at: 0, pose: both({ stretch: 0.03, headX: -0.06, chestX: -0.06, lidUp: -0.2, browMid: 0.8, handLz: -0.1, handRz: -0.1, elbow: 0.4 }) },
      { at: 0.3, pose: both({ gazeX: 0.8, gazeY: 0.35 }) },
      { at: 0.42, pose: both({ headY: 0.24, neckY: 0.06, pucker: 0.85, jaw: 0.04, cornerUp: 0, cheek: 0, lidUp: 0.02, browMid: 0.6, stretch: 0.01, headZ: 0.07 }) },
      { at: 1.1, pose: { gazeX: -0.75 } }, { at: 1.22, pose: { headY: -0.2, neckY: -0.05, headZ: -0.06 } },
      { at: 1.9, pose: both({ gazeX: 0, gazeY: 0, headY: 0, neckY: 0, headZ: 0.06, headX: 0, chestX: 0, stretch: 0, pucker: 0, cornerUp: 0.72, cornerUpL: 0.9, cheek: 0.55, lidLow: 0.4, browMid: 0.3, handLz: 0, handRz: 0, elbow: 0 }) },
    ],
  },
  // The end of the poke ladder: a swoon, a sit with his feet in the air, one eye open to check it worked, and up again.
  flop: {
    hold: 4.6,
    beats: [
      { at: 0, pose: both({ curlL: -0.3, curlR: -0.2, lidUp: 0.1, lidLow: 0.2, browIn: 0.9, browMid: 0.6, jaw: 0.35, cornerUp: 0.3, cheek: 0.3, press: 0, headX: -0.14, headZ: 0.12, chestX: -0.1, chestZ: 0.06, stretch: 0.03, handLx: -0.08, handLy: 0.7, handLz: 0.04, elbowL: 0.3, wristLx: -0.4, handRx: 0.1, handRy: 0.1 }) },
      { at: 0.75, pose: both({ curlL: 0.3, curlR: 0.5, lidUp: 1, lidLow: 0.6, cornerUp: 0.45, cheek: 0.6, headX: -0.24, headZ: 0.2, chestZ: 0.12, hipsX: 0.03, hipsRoll: 0.06, handRx: 0.17, handRy: 0.3 }) },
      { at: 1.05, pose: both({ curl: -1, fan: 1, thumb: -0.8, rootY: 0.09, stretch: 0.05, hipsRoll: 0, hipsX: 0, chestZ: 0, footLz: 0.12, footRz: 0.12, footLy: 0.06, footRy: 0.06, handLx: 0.2, handLy: 0.42, handRx: 0.2, handRy: 0.42, tailLift: 0.4, jaw: 0.6 }) },
      { at: 1.24, pose: both({ curl: 0.2, fan: 0.2, thumb: 0, rootY: 0, hipsY: -0.05, hipsPitch: 0.16, stretch: -0.1, chestX: -0.02, bellyX: -0.06, headX: 0.1, headZ: 0.06, lidUp: 1, lidLow: 0.3, jaw: 0.2, footLz: 0.2, footRz: 0.2, footLy: 0.09, footRy: 0.09, toe: -0.9, handLx: 0.16, handLy: 0.02, handLz: 0.02, handRx: 0.16, handRy: 0.02, handRz: 0.02, finTop: -0.3, finMid: -0.25, tailLift: 0.1 }) },
      { at: 1.42, pose: both({ stretch: -0.03, chestX: -0.2, bellyX: -0.16, headX: -0.16, headZ: 0.24, jaw: 0.4, browIn: 0.7, footLy: 0.02, footRy: 0.03, cornerUp: 0.35, cheek: 0.55, finTop: -0.45, finMid: -0.35, finSweep: -0.2 }) },
      { at: 1.95, pose: { lidUpL: 0.15, lidLowL: 0.1, browMidL: 0.9, jaw: 0.08, headZ: 0.18, headX: -0.08, gazeY: 0.05 } },
      { at: 2.4, pose: { cornerUpL: 0.9, cornerUpR: 0.45, cheekL: 0.55, lidLowL: 0.3, toeL: -1.05 } },
      { at: 3.0, pose: both({ curl: -0.2, fan: 0, rootY: 0.07, hipsY: 0.02, hipsPitch: 0, stretch: 0.05, chestX: -0.04, bellyX: 0, headX: -0.05, headZ: 0.05, lidUp: 0.06, lidLow: 0.5, browIn: 0.2, browMid: 0.42, cornerUp: 0.95, cheek: 0.8, jaw: 0.42, toe: 0, footLz: 0, footRz: 0, footLy: 0, footRy: 0, finTop: 0.15, finMid: 0.12, finSweep: 0, tailLift: 0.25, handLx: 0.09, handLy: 0.24, handLz: 0, handRx: 0.09, handRy: 0.24, handRz: 0 }) },
      { at: 3.2, pose: { rootY: 0, hipsY: -0.02, stretch: -0.02 } },
      { at: 3.5, pose: { curlL: 0.1, curlR: 0.1, hipsY: 0, stretch: 0, handLx: 0.02, handLy: 0.02, handRx: 0.02, handRy: 0.02, tailLift: 0 } },
    ],
  },
  celebrate: {
    hold: 3.4,
    beats: [
      { at: 0, pose: both({ curl: 1, thumb: 0.8, hipsY: -0.09, stretch: -0.055, chestX: 0.14, handLy: 0.02, handRy: 0.02, handLz: -0.08, handRz: -0.08 }) },
      { at: 0.22, pose: both({ curl: -0.95, thumb: -0.9, fan: 1, rootY: 0.34, hipsY: 0.01, stretch: 0.08, chestX: -0.1, handLx: 0.22, handRx: 0.2, handLy: 0.5, handRy: 0.54, handLz: 0, handRz: 0, toe: 0.55, footLy: 0.02, footRy: 0.04, rootTurn: 0.12 }) },
      { at: 0.48, pose: both({ rootY: 0, stretch: 0.02, toe: 0, footLy: 0, footRy: 0 }) },
      { at: 0.65, pose: both({ curl: 0.9, thumb: 0.8, fan: 0, hipsY: -0.08, stretch: -0.05, chestX: 0.08, handLy: 0.32, handRy: 0.34 }) },
      { at: 0.95, pose: both({ hipsY: -0.005, stretch: 0.015, chestX: -0.07, handLy: 0.48, handRy: 0.3, hipsRoll: 0.06, chestZ: -0.07, rootTurn: -0.08 }) },
      { at: 1.3, pose: { hipsY: -0.04, handLy: 0.3, handRy: 0.48, hipsRoll: -0.06, chestZ: 0.07 } },
      { at: 1.62, pose: { hipsY: -0.005, handLy: 0.48, handRy: 0.3, hipsRoll: 0.05, chestZ: -0.06 } },
      { at: 1.95, pose: { hipsY: -0.03, handLy: 0.3, handRy: 0.46, hipsRoll: -0.04, chestZ: 0.05, rootTurn: 0 } },
      { at: 2.45, pose: { curlL: 0.1, curlR: 0.1, thumbL: 0, thumbR: 0, hipsY: 0, handLx: 0.04, handRx: 0.04, handLy: 0.1, handRy: 0.1, hipsRoll: 0, chestZ: 0, chestX: -0.04, stretch: 0 } },
    ],
  },
};

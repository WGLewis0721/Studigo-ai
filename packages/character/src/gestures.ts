import { both, type Beat } from "./emotions.ts";

export type Gesture = "nod" | "lean" | "wave" | "pump" | "hop" | "proud" | "celebrate";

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
  wave: {
    hold: 2.4,
    beats: [
      { at: 0.12, pose: { handLy: 0.05, handLx: -0.02, chestZ: 0.03 } },
      { at: 0.28, pose: { handLx: 0.13, handLy: 0.5, handLz: 0.02, elbowL: -0.3, wristLz: 0.3, chestZ: -0.05, hipsRoll: 0.03, headZ: 0.12 } },
      { at: 0.68, pose: { handLx: 0.21, wristLz: -0.35 } }, { at: 0.94, pose: { handLx: 0.09, wristLz: 0.4 } }, { at: 1.2, pose: { handLx: 0.21, wristLz: -0.35 } }, { at: 1.46, pose: { handLx: 0.1, wristLz: 0.35 } },
      { at: 1.85, pose: { handLx: 0, handLy: 0, handLz: 0, wristLz: 0, chestZ: 0, elbowL: 0 } },
    ],
  },
  pump: {
    hold: 2,
    beats: [
      { at: 0.05, pose: { handLy: 0.02, handLz: -0.05, hipsY: -0.04, chestY: 0.1 } },
      { at: 0.3, pose: { handLx: 0.0, handLy: 0.42, handLz: 0.1, elbowL: 0.2, hipsY: 0.004, chestY: -0.09, chestX: -0.07, stretch: 0.03 } },
      { at: 0.62, pose: { handLy: 0.24, handLz: 0.12, hipsY: -0.02, chestX: 0.02, stretch: -0.012 } },
      { at: 1.25, pose: { handLy: 0.05, handLz: 0.02, elbowL: 0, chestY: 0, hipsY: 0, stretch: 0 } },
    ],
  },
  hop: {
    hold: 2.1,
    beats: [
      { at: 0, pose: both({ hipsY: -0.085, stretch: -0.05, chestX: 0.13, handLy: 0.02, handRy: 0.02, handLz: -0.08, handRz: -0.08 }) },
      { at: 0.22, pose: both({ rootY: 0.26, hipsY: 0.01, stretch: 0.07, chestX: -0.08, handLy: 0.42, handRy: 0.42, handLx: 0.08, handRx: 0.08, handLz: 0.02, handRz: 0.02, toe: 0.5, footLy: 0.015, footRy: 0.03 }) },
      { at: 0.46, pose: both({ rootY: 0, hipsY: -0.02, stretch: 0.02, toe: 0, footLy: 0, footRy: 0 }) },
      { at: 0.62, pose: both({ hipsY: -0.07, stretch: -0.045, chestX: 0.07, handLy: 0.26, handRy: 0.28 }) },
      { at: 0.86, pose: both({ hipsY: 0, stretch: 0, chestX: -0.04, handLy: 0.3, handRy: 0.3 }) },
      { at: 1.4, pose: { handLy: 0.08, handRy: 0.08, handLx: 0.03, handRx: 0.03, chestX: 0 } },
    ],
  },
  proud: {
    hold: 2.6,
    beats: [
      { at: 0.55, pose: { hipsY: -0.03, chestX: 0.06, handLy: 0.05, handRy: 0.05 } },
      { at: 0.85, pose: both({ jaw: 0.35, lidUp: 0.12, lidLow: 0.5, cheek: 0.95, cornerUp: 1.05, chestX: -0.15, bellyX: -0.05, neckX: 0.04, headX: -0.06, headZ: 0.09, hipsY: 0.004, stretch: 0.02, handLx: 0.02, handRx: 0.02, handLy: 0.13, handRy: 0.13, handLz: -0.03, handRz: -0.03, elbow: 0.75 }) },
      { at: 1.6, pose: { headX: 0.06, headZ: -0.05 } }, { at: 1.95, pose: { headX: -0.05 } },
    ],
  },
  celebrate: {
    hold: 3.4,
    beats: [
      { at: 0, pose: both({ hipsY: -0.09, stretch: -0.055, chestX: 0.14, handLy: 0.02, handRy: 0.02, handLz: -0.08, handRz: -0.08 }) },
      { at: 0.22, pose: both({ rootY: 0.34, hipsY: 0.01, stretch: 0.08, chestX: -0.1, handLx: 0.1, handRx: 0.1, handLy: 0.5, handRy: 0.5, handLz: 0, handRz: 0, toe: 0.55, footLy: 0.02, footRy: 0.04, rootTurn: 0.12 }) },
      { at: 0.48, pose: both({ rootY: 0, stretch: 0.02, toe: 0, footLy: 0, footRy: 0 }) },
      { at: 0.65, pose: both({ hipsY: -0.08, stretch: -0.05, chestX: 0.08, handLy: 0.32, handRy: 0.34 }) },
      { at: 0.95, pose: both({ hipsY: -0.005, stretch: 0.015, chestX: -0.07, handLy: 0.48, handRy: 0.3, hipsRoll: 0.06, chestZ: -0.07, rootTurn: -0.08 }) },
      { at: 1.3, pose: { hipsY: -0.04, handLy: 0.3, handRy: 0.48, hipsRoll: -0.06, chestZ: 0.07 } },
      { at: 1.62, pose: { hipsY: -0.005, handLy: 0.48, handRy: 0.3, hipsRoll: 0.05, chestZ: -0.06 } },
      { at: 1.95, pose: { hipsY: -0.03, handLy: 0.3, handRy: 0.46, hipsRoll: -0.04, chestZ: 0.05, rootTurn: 0 } },
      { at: 2.45, pose: { hipsY: 0, handLx: 0.04, handRx: 0.04, handLy: 0.1, handRy: 0.1, hipsRoll: 0, chestZ: 0, chestX: -0.04, stretch: 0 } },
    ],
  },
};

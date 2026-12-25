import { both, type Beat, type Pose } from "./emotions.ts";

/**
 * What he does when nobody asks anything of him. Breath, blinks, gaze and drift
 * always run underneath. These sit on top, one at a time, and any touch or
 * event cuts them short.
 */

/** Seconds without input. The app's companion uses the same two numbers for leaning and sleeping. */
export const IDLE = { habitsFrom: 8, gap: [10, 14], leanAt: 60, sleepAt: 180, /** A student can sit with one question for a long time. He stays up with them. */ sleepAtWork: 420 } as const;

/**
 * The ways he stands with nothing to do. He changes every few seconds, so he
 * never holds one pose from habit to habit.
 */
export const STANCES: Pose[] = [
  // a hand on his hip, weight on that leg, chin up
  { headX: -0.05, lidUpR: 0.12, browOutL: 0.3, curlL: 0.9, thumbL: 0.4, curlR: 0.2, handLx: -0.06, handLy: 0.03, wristLz: -0.9, elbowL: 0.9, hipsX: 0.034, hipsRoll: 0.09, chestZ: -0.09, chestY: 0.1, headY: -0.08, headZ: 0.13, handRy: -0.01, cornerUpL: 0.45, cornerUpR: 0.2, browMidL: 0.3, tailCurl: 0.2 },
  // both fists on his hips, chest out, one brow up: what's next?
  both({ curl: 0.95, thumb: 0.5, handLx: -0.06, handLy: 0.03, handRx: -0.06, handRy: 0.03, wristLz: -0.9, wristRz: -0.9, elbow: 0.9, chestX: -0.13, bellyX: -0.03, headX: -0.06, headZ: -0.07, hipsX: -0.016, hipsRoll: -0.04, cornerUpL: 0.2, cornerUpR: 0.62, cheekR: 0.35, browMidR: 0.55, browOutR: 0.45, browInL: -0.15, tailLift: 0.25, blaze: 0.25, wag: 0.3 }),
  // tall, with his ears up, interested in something past the student
  both({ curl: 0.15, stretch: 0.025, chestX: -0.07, neckX: 0.05, chestY: -0.14, headY: -0.16, gazeX: -0.3, gazeY: 0.15, headZ: 0.05, finTop: 0.24, finMid: 0.16, browMid: 0.45, lidUp: -0.16, cornerUp: 0.12, tailLift: 0.25 }),
  // slouched on one leg, arms loose
  { hipsX: -0.04, hipsRoll: -0.11, hipsY: -0.02, bellyX: 0.04, chestZ: 0.11, chestX: 0.09, chestY: 0.08, headZ: -0.14, headX: 0, handLx: 0.09, handLy: 0.03, handLz: 0.05, handRx: 0.03, handRy: 0.04, handRz: 0.04, finTopL: -0.16, finTopR: -0.1, mouthX: -0.2, cornerUpR: 0.55, cheekR: 0.25, browMidR: 0.3, lidUpL: 0.16, lidUpR: 0.2, tailLift: -0.1 },
  // knees soft, fists loose, weight forward: he could go at any moment
  both({ curl: 0.75, thumb: 0.5, hipsY: -0.028, hipsZ: 0.018, chestX: 0.11, chestY: 0.07, neckX: 0.05, headX: -0.1, headY: 0.06, headZ: 0.06, handLx: 0.03, handLy: 0.13, handLz: 0.08, handRx: 0.05, handRy: 0.09, handRz: 0.02, elbow: 0.35, cornerUpL: 0.6, cornerUpR: 0.3, cheekL: 0.35, lidLow: 0.15, browInL: -0.15, browInR: -0.2, browOut: 0.3, tailLift: 0.3, finSweep: -0.15, blaze: 0.3 }),
];

export type Habit = "flame" | "vest" | "peek" | "stretch" | "ear" | "wiggle" | "draw" | "heels" | "paw" | "sniff" | "tap" | "jog" | Company;
/** What he does beside a student who is working: he reads along, thinks, breathes. His hands and feet stay where they are. */
export type Company = "along" | "withYou" | "breath" | "sway" | "hm" | "perk";
/** `pace` scales how fast every part answers. Under 1 is lazier than a reaction, which suits a character with nothing to do. */
type HabitSpec = { size: "small" | "medium" | "big"; /** For while a student works, and never otherwise. */ company?: true; hold: number; pace: number; beats: Omit<Beat, "over">[] };

export const HABITS: Record<Habit, HabitSpec> = {
  // Looks round at his flame, gives it a puff, and is pleased with it.
  flame: {
    size: "medium", hold: 3.6, pace: 0.8,
    beats: [
      { at: 0, pose: { gazeX: 0.2, headY: 0.05 } },
      { at: 0.18, pose: { gazeX: -0.95, gazeY: -0.05, headY: -0.42, neckY: -0.16, chestY: -0.12, headZ: -0.06, browMidR: 0.35, browOutR: 0.3, tailLift: 0.35, tailCurl: -0.3, finTopR: 0.12 } },
      { at: 1.1, pose: { pucker: 0.75, puffL: 0.35, puffR: 0.35, headX: -0.05, chestX: -0.04, flame: 0.12 } },
      { at: 1.45, pose: { pucker: 0.2, puffL: 0, puffR: 0, headX: 0.05, chestX: 0.03, flame: -0.35, blaze: 1.2, tailLift: 0.5, browMidR: 0.7, browMidL: 0.6, lidUpL: -0.25, lidUpR: -0.25 } },
      { at: 2.1, pose: { ...both({ cornerUp: 0.6, cheek: 0.55, lidUp: 0.1, lidLow: 0.35, browMid: 0.25 }), pucker: 0, gazeX: -0.1, headY: -0.1, neckY: -0.03, chestY: 0, flame: 0, blaze: 0.2, tailLift: 0.15, wag: 0.6 } },
      { at: 3, pose: { gazeX: 0, headY: 0, headZ: 0, tailCurl: 0, tailLift: 0 } },
    ],
  },
  // Straightens his vest and checks the result.
  vest: {
    size: "medium", hold: 3.1, pace: 0.75,
    beats: [
      { at: 0, pose: both({ gazeY: -0.7, lidUp: 0.15 }) },
      { at: 0.16, pose: both({ curl: 0.1, thumb: -0.3, headX: 0.2, neckX: 0.05, handLx: -0.12, handLy: 0.13, handLz: 0.1, handRx: -0.12, handRy: 0.13, handRz: 0.1, elbow: 0.35, browMid: 0.12 }) },
      { at: 0.85, pose: both({ curl: 1, thumb: 0.8, handLy: 0.05, handRy: 0.05, chestX: -0.09, headX: 0.14, stretch: 0.014, press: 0.4 }) },
      { at: 1.15, pose: { handLy: 0.08, handRy: 0.03, chestZ: 0.05, headZ: -0.05 } },
      { at: 1.45, pose: { handLy: 0.03, handRy: 0.08, chestZ: -0.05, headZ: 0.05 } },
      { at: 1.85, pose: both({ curl: 0, thumb: 0, gazeY: 0.05, headX: -0.07, headZ: 0.06, neckX: 0, chestZ: 0, chestX: -0.06, handLx: 0, handLy: 0, handLz: 0, handRx: 0, handRy: 0, handRz: 0, elbow: 0, press: 0.15, cornerUp: 0.55, cheek: 0.4, lidLow: 0.25, stretch: 0 }) },
    ],
  },
  // Sneaks a look at the question. The Character turns it towards the work.
  peek: {
    size: "medium", hold: 3, pace: 0.8,
    beats: [
      { at: 0, pose: { gazeX: 0.85, gazeY: 0.2 } },
      { at: 0.14, pose: { headY: 0.3, neckY: 0.12, neckX: 0.09, chestX: 0.07, chestY: 0.08, hipsX: 0.018, hipsRoll: 0.03, headZ: 0.1, browInL: 0.5, browMidL: 0.75, browOutL: 0.55, browMidR: 0.15, lidUpL: -0.2, lidUpR: -0.1, pucker: 0.3, finTopL: 0.16, finTopR: 0.06, finSweepL: 0.12 } },
      { at: 1.15, pose: { gazeX: 0.6, gazeY: 0.05, headZ: 0.04, headX: 0.05 } },
      { at: 1.75, pose: { gazeX: 0, gazeY: 0, headY: 0.06, neckY: 0.02, headX: -0.03, cornerUpL: 0.45, cornerUpR: 0.4, cheekL: 0.35, cheekR: 0.3, pucker: 0, browMidR: 0.5 } },
      { at: 2.3, pose: { chestX: 0, chestY: 0, neckX: 0, hipsX: 0, hipsRoll: 0, headY: 0, headZ: 0 } },
    ],
  },
  // A long stretch, right up to his fins, and a shake to finish.
  stretch: {
    size: "big", hold: 5.2, pace: 0.5,
    beats: [
      { at: 0, pose: both({ curl: 0.6, hipsY: -0.05, stretch: -0.03, chestX: 0.08, headX: 0.08, lidUp: 0.35 }) },
      { at: 0.35, pose: both({ curl: -1, fan: 1, thumb: -0.9, hipsY: 0.012, stretch: 0.055, chestX: -0.15, bellyX: -0.06, headX: -0.14, handLx: 0.16, handLy: 0.56, handLz: -0.02, handRx: 0.13, handRy: 0.58, handRz: -0.02, wristLx: -0.35, wristRx: -0.35, lidUp: 0.94, lidLow: 0.35, browIn: -0.25, browMid: 0.1, jaw: 0.5, cheek: 0.35, cornerOut: 0.12, toe: 0.18, finTop: 0.22, finMid: 0.2, finSweep: -0.2, tailLift: 0.45 }) },
      { at: 1.5, pose: { chestZ: 0.09, headZ: 0.09, handLy: 0.6, handRy: 0.52, jaw: 0.6 } },
      { at: 2.25, pose: { chestZ: -0.08, headZ: -0.08, handLy: 0.52, handRy: 0.6, jaw: 0.35 } },
      { at: 3.05, pose: both({ curl: 0.2, fan: 0, thumb: 0, stretch: -0.024, hipsY: -0.035, chestX: 0.05, bellyX: 0.02, chestZ: 0, headX: 0.08, headZ: 0, handLx: 0.09, handLy: 0.05, handLz: 0, handRx: 0.09, handRy: 0.05, handRz: 0, wristLx: 0, wristRx: 0, jaw: 0, toe: 0, lidUp: 0.5, finTop: -0.15, finMid: -0.1, finSweep: 0, tailLift: 0 }) },
      { at: 3.55, pose: { headY: 0.13, headZ: 0.05 } }, { at: 3.75, pose: { headY: -0.13, headZ: -0.05 } }, { at: 3.95, pose: { headY: 0.07, headZ: 0.02 } },
      { at: 4.2, pose: both({ curl: 0, headY: 0, headZ: 0, headX: -0.03, hipsY: 0, stretch: 0, chestX: 0, handLx: 0, handLy: 0, handRx: 0, handRy: 0, lidUp: 0, lidLow: 0.2, cheek: 0.4, cornerUp: 0.5, cornerOut: 0, browIn: 0, browMid: 0.2, finTop: 0.08 }) },
    ],
  },
  // One fin hears something.
  ear: {
    size: "small", hold: 2, pace: 1,
    beats: [
      { at: 0, pose: { finTopR: -0.34, finMidR: -0.2 } }, { at: 0.13, pose: { finTopR: 0.24, finMidR: 0.12 } }, { at: 0.28, pose: { finTopR: -0.2 } }, { at: 0.42, pose: { finTopR: 0.16, finSweepR: 0.15 } },
      { at: 0.5, pose: { gazeX: -0.6, gazeY: 0.25, browMidR: 0.35, browOutR: 0.3 } },
      { at: 0.62, pose: { headY: -0.14, headZ: -0.07 } },
      { at: 1.4, pose: { gazeX: 0, gazeY: 0, headY: 0, headZ: 0, finTopR: 0, finMidR: 0, finSweepR: 0 } },
    ],
  },
  // Too much energy, and it comes out of his tail.
  wiggle: {
    size: "medium", hold: 2.9, pace: 1,
    beats: [
      { at: 0, pose: both({ curl: 0.8, thumb: 0.5, hipsY: -0.03, stretch: -0.012, handLy: 0.05, handRy: 0.05, handLx: 0.04, handRx: 0.04, elbow: 0.2, wag: 1.1 }) },
      { at: 0.2, pose: both({ hipsX: 0.026, hipsRoll: 0.07, chestZ: -0.07, headZ: 0.07, cornerUp: 0.75, cheek: 0.7, lidLow: 0.45, jaw: 0.16, browMid: 0.25 }) },
      { at: 0.52, pose: { hipsX: -0.026, hipsRoll: -0.07, chestZ: 0.07, headZ: -0.06 } },
      { at: 0.84, pose: { hipsX: 0.024, hipsRoll: 0.065, chestZ: -0.06, headZ: 0.05 } },
      { at: 1.16, pose: { hipsX: -0.02, hipsRoll: -0.055, chestZ: 0.05, headZ: -0.04 } },
      { at: 1.55, pose: both({ curl: 0, thumb: 0, hipsX: 0, hipsRoll: 0, chestZ: 0, headZ: 0.03, hipsY: 0, stretch: 0, handLy: 0, handRy: 0, handLx: 0, handRx: 0, elbow: 0, jaw: 0, cheek: 0.4, cornerUp: 0.45, wag: 0.5 }) },
    ],
  },
  // Writes in the air with his flame, and his eyes follow the line.
  draw: {
    size: "big", hold: 4.6, pace: 0.7,
    beats: [
      { at: 0, pose: { gazeX: -0.7, gazeY: 0.1, tailLift: 0.4 } },
      { at: 0.16, pose: { headY: -0.32, neckY: -0.12, headZ: -0.05, tail3: 0.2, tail4: 0.3, tail5: 0.35, mouthX: -0.45, press: 0.3, browInL: -0.2, browInR: -0.2, browMidR: 0.35 } },
      { at: 0.85, pose: { tailLift: 0.6, tail4: 0.1, tail5: -0.1, gazeY: 0.5 } },
      { at: 1.35, pose: { tailLift: 0.5, tail3: -0.15, tail4: -0.35, tail5: -0.45, gazeX: -0.95 } },
      { at: 1.85, pose: { tailLift: 0.25, tail3: -0.1, tail4: -0.2, tail5: -0.2, gazeY: -0.1 } },
      { at: 2.35, pose: { tailLift: 0.35, tail3: 0.2, tail4: 0.35, tail5: 0.4, gazeX: -0.65 } },
      { at: 2.85, pose: { ...both({ browIn: 0.1, browMid: 0.55, browOut: 0.4, cornerUp: 0.7, cheek: 0.6, lidLow: 0.3 }), press: 0, mouthX: 0, jaw: 0.15, headZ: 0.08, gazeY: 0.15 } },
      { at: 3.4, pose: { tailLift: 0, tail3: 0, tail4: 0, tail5: 0, gazeX: 0, gazeY: 0, headY: 0, neckY: 0, headZ: 0.02, jaw: 0, wag: 0.4 } },
    ],
  },
  // Rocks on his heels and whistles, itching to start.
  heels: {
    size: "medium", hold: 4, pace: 0.7,
    beats: [
      { at: 0, pose: both({ curl: 0.5, handLx: 0.02, handLz: -0.12, handRx: 0.02, handRz: -0.12, elbow: 0.4 }) },
      { at: 0.2, pose: both({ toe: -0.32, hipsZ: -0.05, hipsY: -0.012, chestX: 0.1, headX: -0.1, gazeY: 0.6, gazeX: 0.25, pucker: 0.75, browMid: 0.45 }) },
      { at: 0.95, pose: both({ toe: 0.42, hipsZ: 0.045, hipsY: 0.045, stretch: 0.02, chestX: -0.08, headX: 0.02, headZ: 0.12 }) },
      { at: 1.7, pose: both({ toe: -0.32, hipsZ: -0.05, hipsY: -0.012, stretch: 0, chestX: 0.1, headX: -0.1, gazeX: -0.3, headZ: -0.1, pucker: 0.6 }) },
      { at: 2.45, pose: both({ toe: 0.36, hipsZ: 0.04, hipsY: 0.04, stretch: 0.015, chestX: -0.07, headX: 0.01, headZ: 0.05 }) },
      { at: 3.1, pose: both({ curl: 0, toe: 0, hipsZ: 0, hipsY: 0, stretch: 0, chestX: 0, headX: 0, headZ: 0, gazeX: 0, gazeY: 0, pucker: 0, handLx: 0, handLz: 0, handRx: 0, handRz: 0, elbow: 0, cornerUp: 0.35 }) },
    ],
  },
  // Fists on hips and a tapping foot. He is not cross, he just wants to get going, and he knows you saw.
  tap: {
    size: "medium", hold: 3.9, pace: 0.9,
    beats: [
      { at: 0, pose: { gazeX: 0.6, gazeY: 0.15, browMidL: 0.4 } },
      { at: 0.16, pose: both({ curl: 0.95, thumb: 0.5, handLx: -0.06, handLy: 0.03, handRx: -0.06, handRy: 0.03, wristLz: -0.9, wristRz: -0.9, elbow: 0.9, chestX: -0.08, hipsX: -0.02, hipsRoll: -0.05, headY: 0.18, neckY: 0.05, headZ: 0.09, press: 0.25, mouthX: 0.3, cornerUpL: 0.35, cornerUpR: 0, blaze: 0.35 }) },
      { at: 0.6, pose: { toeL: -0.42 } }, { at: 0.78, pose: { toeL: 0 } }, { at: 0.98, pose: { toeL: -0.42, headZ: 0.05 } }, { at: 1.16, pose: { toeL: 0 } }, { at: 1.36, pose: { toeL: -0.42 } }, { at: 1.54, pose: { toeL: 0 } },
      { at: 1.7, pose: { gazeX: -0.05, gazeY: 0.05 } },
      { at: 1.82, pose: { headY: 0.03, neckY: 0, headZ: -0.08, headX: -0.05, mouthX: 0, press: 0.1, cornerUpL: 0.95, cornerUpR: 0.45, cheekL: 0.65, lidLowL: 0.35, browMidL: 0.75, browOutL: 0.6 } },
      { at: 2.3, pose: { toeL: -0.4 } }, { at: 2.48, pose: { toeL: 0 } },
      { at: 3.0, pose: both({ curl: 0.2, thumb: 0, handLx: 0, handLy: 0, handRx: 0, handRy: 0, wristLz: 0, wristRz: 0, elbow: 0, chestX: 0, hipsX: 0, hipsRoll: 0, headY: 0, headZ: 0, headX: 0, gazeX: 0, gazeY: 0, blaze: 0.1, cheekL: 0.3, lidLowL: 0 }) },
    ],
  },
  // Warms up like a runner: quick steps on the spot, a roll of the shoulders, ready.
  jog: {
    size: "big", hold: 4.1, pace: 1,
    beats: [
      { at: 0, pose: both({ curl: 0.95, thumb: 0.8, hipsY: -0.03, stretch: -0.014, chestX: 0.07, headX: -0.05, handLy: 0.14, handRy: 0.14, handLz: 0.05, handRz: 0.05, elbow: 0.45, blaze: 0.3 }) },
      { at: 0.22, pose: both({ footLy: 0.055, footRy: 0, handLz: -0.04, handRz: 0.13, handRy: 0.2, chestY: -0.09, hipsY: -0.012, hipsRoll: 0.03, cornerUpL: 0.8, cornerUpR: 0.45, cheekL: 0.55, browMid: 0.35, jaw: 0.12, blaze: 0.7 }) },
      ...[0.46, 0.7, 0.94, 1.18, 1.42].map((at, i) => ({ at, pose: i % 2 ? { footLy: 0.055, footRy: 0, handLz: -0.04, handLy: 0.13, handRz: 0.13, handRy: 0.2, chestY: -0.09, hipsRoll: 0.03, hipsX: -0.012 } : { footLy: 0, footRy: 0.055, handLz: 0.13, handLy: 0.2, handRz: -0.04, handRy: 0.13, chestY: 0.09, hipsRoll: -0.03, hipsX: 0.012 } })),
      { at: 1.68, pose: both({ footLy: 0, footRy: 0, chestY: 0, hipsRoll: 0, hipsX: 0, hipsY: -0.03, stretch: -0.02, handLy: 0.05, handRy: 0.05, handLz: 0, handRz: 0, handLx: 0.05, handRx: 0.05, jaw: 0 }) },
      { at: 2.05, pose: both({ curl: 0.5, hipsY: 0.004, stretch: 0.024, chestX: -0.12, chestZ: 0.07, headZ: -0.12, elbow: 0.2, browMidL: 0.6, browMidR: 0.1 }) },
      { at: 2.55, pose: both({ chestZ: -0.07, headZ: 0.12, stretch: 0.01 }) },
      { at: 3.1, pose: both({ curl: 0.2, thumb: 0, hipsY: 0, stretch: 0, chestX: -0.03, chestZ: 0, headZ: 0.03, headX: 0, handLx: 0, handLy: 0, handRx: 0, handRy: 0, elbow: 0, cheekL: 0.25, blaze: 0.1 }) },
    ],
  },
  // Finds his own hand interesting.
  paw: {
    size: "small", hold: 3, pace: 0.75,
    beats: [
      { at: 0, pose: { gazeX: 0.45, gazeY: -0.5 } },
      { at: 0.14, pose: { curlL: 0.8, thumbL: 0.5, handLx: 0.0, handLy: 0.3, handLz: 0.15, elbowL: -0.1, wristLx: -0.6, headY: 0.24, neckY: 0.06, headX: 0.13, headZ: 0.09, browMidL: 0.6, browOutL: 0.45, pucker: 0.2 } },
      // opens it one finger at a time, turns it over, and closes it again
      { at: 0.75, pose: { curlL: -0.7, thumbL: -0.7, fanL: 0.7 } }, { at: 0.9, pose: { curl2L: -0.8 } }, { at: 1.05, pose: { curl3L: -0.8 } },
      { at: 0.95, pose: { wristLy: 0.45, wristLx: -0.3 } }, { at: 1.35, pose: { wristLy: -0.35, wristLx: -0.55, curlL: 0.5, curl2L: 0.5, curl3L: 0.6 } },
      { at: 1.8, pose: { curlL: 0, curl2L: 0, curl3L: 0, thumbL: 0, fanL: 0, handLx: 0, handLy: 0, handLz: 0, elbowL: 0, wristLx: 0, wristLy: 0, gazeX: 0, gazeY: 0, headY: 0, neckY: 0, headX: 0, headZ: 0, pucker: 0, cornerUpL: 0.4, cornerUpR: 0.3 } },
    ],
  },
  // Smells something, and it is not a snack.
  sniff: {
    size: "small", hold: 2.4, pace: 1,
    beats: [
      { at: 0, pose: { gazeX: 0.3, gazeY: 0.45 } },
      { at: 0.12, pose: { headX: -0.1, neckX: 0.05, nose: 0.9, lipUpC: 0.2 } }, { at: 0.34, pose: { nose: 0 } }, { at: 0.52, pose: { nose: 0.9, headY: 0.07, headX: -0.13 } }, { at: 0.74, pose: { nose: 0 } }, { at: 0.92, pose: { nose: 0.7 } },
      { at: 1.2, pose: { nose: 0, lipUpC: 0, headX: 0.02, headY: 0, neckX: 0, gazeX: 0, gazeY: 0, mouthX: 0.35, browMidL: 0.4 } },
      { at: 1.8, pose: { mouthX: 0 } },
    ],
  },
  // Reads the question too, a line at a time. The Character turns it towards the work.
  along: {
    size: "small", company: true, hold: 4.6, pace: 0.55,
    beats: [
      { at: 0, pose: { gazeX: 0.5, gazeY: 0.05 } },
      { at: 0.2, pose: { headY: 0.09, neckY: 0.04, headZ: 0.03, browMidL: 0.25, browMidR: 0.12 } },
      { at: 0.9, pose: { gazeX: 0.9 } }, { at: 1.35, pose: { gazeX: 0.45, gazeY: -0.14 } }, { at: 2.2, pose: { gazeX: 0.85 } }, { at: 2.6, pose: { gazeX: 0.45, gazeY: -0.3, headX: 0.03 } },
      { at: 3.5, pose: { gazeX: 0, gazeY: 0, headY: 0, neckY: 0, headZ: 0, headX: 0, browMidL: 0, browMidR: 0, cornerUpL: 0.3, cornerUpR: 0.2 } },
    ],
  },
  // Looks up from the work to the student, and is glad to be there.
  withYou: {
    size: "small", company: true, hold: 3.8, pace: 0.55,
    beats: [
      { at: 0, pose: { gazeX: 0.55, gazeY: -0.05 } }, { at: 0.2, pose: { headY: 0.08, neckY: 0.03 } },
      { at: 1.2, pose: { gazeX: 0, gazeY: 0 } },
      { at: 1.35, pose: { headY: 0, neckY: 0, headZ: 0.07, headX: -0.02, cornerUpL: 0.55, cornerUpR: 0.4, cheekL: 0.35, cheekR: 0.28, lidLowL: 0.2, lidLowR: 0.2, browMidL: 0.22, browMidR: 0.22, wag: 0.35 } },
      { at: 3, pose: { headZ: 0, headX: 0, cheekL: 0.1, cheekR: 0.1, wag: 0 } },
    ],
  },
  // One slow breath, all the way down to his shoulders. It is catching.
  breath: {
    size: "small", company: true, hold: 5.2, pace: 0.4,
    beats: [
      { at: 0, pose: both({ chestX: -0.07, stretch: 0.016, neckX: 0.02, nose: 0.25, finTop: 0.08, browMid: 0.1 }) },
      { at: 1.9, pose: both({ chestX: 0.035, stretch: -0.012, neckX: 0, nose: 0, puff: 0.18, pucker: 0.2, finTop: -0.12, finMid: -0.07, lidUp: 0.3, headX: 0.03, browMid: 0 }) },
      { at: 3.7, pose: both({ chestX: 0, stretch: 0, puff: 0, pucker: 0, finTop: 0, finMid: 0, lidUp: 0, headX: 0, cornerUp: 0.25 }) },
    ],
  },
  // His weight goes from one foot to the other, and his tail balances it.
  sway: {
    size: "small", company: true, hold: 5.4, pace: 0.4,
    beats: [
      { at: 0, pose: { hipsX: 0.018, hipsRoll: 0.04, chestZ: -0.035, headZ: 0.045, tailCurl: 0.22 } },
      { at: 2, pose: { hipsX: -0.016, hipsRoll: -0.035, chestZ: 0.03, headZ: -0.04, tailCurl: -0.2 } },
      { at: 4, pose: { hipsX: 0, hipsRoll: 0, chestZ: 0, headZ: 0, tailCurl: 0 } },
    ],
  },
  // Works on it himself for a moment.
  hm: {
    size: "small", company: true, hold: 4, pace: 0.6,
    beats: [
      { at: 0, pose: { gazeX: -0.35, gazeY: 0.55 } },
      { at: 0.2, pose: { headX: -0.05, headZ: 0.06, headY: -0.06, browMidR: 0.45, browOutR: 0.3, browInL: -0.1, mouthX: 0.32, press: 0.2, finTopR: 0.08 } },
      { at: 1.8, pose: { gazeX: 0.3, gazeY: 0.5, headY: 0.05, headZ: 0.02 } },
      { at: 2.9, pose: { gazeX: 0, gazeY: 0, headX: 0, headY: 0, headZ: 0, browMidR: 0.1, browOutR: 0, browInL: 0, mouthX: 0, press: 0, finTopR: 0, cornerUpL: 0.3, cornerUpR: 0.2 } },
    ],
  },
  // An ear turns to the student.
  perk: {
    size: "small", company: true, hold: 2.8, pace: 0.75,
    beats: [
      { at: 0, pose: { finTopL: -0.16 } }, { at: 0.18, pose: { finTopL: 0.2, finMidL: 0.12, finSweepL: 0.1, browMidL: 0.2 } },
      { at: 1.6, pose: { finTopL: 0, finMidL: 0, finSweepL: 0, browMidL: 0 } },
    ],
  },
};

/** Picks what to do next. It leaves out the last five, or three beside a working student, and never puts two big ones together. */
export class HabitPicker {
  private readonly recent: Habit[] = [];
  private readonly rand: () => number;
  constructor(rand: () => number) { this.rand = rand; }
  next(kind: "any" | "small" | "company" = "any"): Habit {
    const last = this.recent[this.recent.length - 1], all = (Object.keys(HABITS) as Habit[]).filter((h) => Boolean(HABITS[h].company) === (kind === "company"));
    const open = all.filter((h) => (kind !== "small" || HABITS[h].size === "small") && !this.recent.slice(kind === "small" ? -1 : kind === "company" ? -3 : -5).includes(h) && !(last && HABITS[last].size === "big" && HABITS[h].size === "big"));
    const pick = open[Math.floor(this.rand() * open.length)]!;
    this.recent.push(pick);
    return pick;
  }
}

const SIDED = /^(gazeX|headY|neckY|chestY|bellyY|headZ|neckZ|chestZ|hipsX|hipsRoll|hipsTurn|mouthX|jawX)$/;
/** The same action towards his other side. */
export function mirrored(p: Pose): Pose {
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(p)) {
    const side = /^(.*?)([LR])([xyz]?)$/.exec(k);
    if (side) out[`${side[1]}${side[2] === "L" ? "R" : "L"}${side[3]}`] = v!;
    else out[k] = SIDED.test(k) ? -v! : v!;
  }
  return out as Pose;
}

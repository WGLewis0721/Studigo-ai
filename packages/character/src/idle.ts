import { both, type Beat, type Pose } from "./emotions.ts";

/**
 * What he does when nobody asks anything of him. Breath, blinks, gaze and drift
 * always run underneath. These sit on top, one at a time, and any touch or
 * event cuts them short.
 */

/** Seconds without input. The app's companion uses the same two numbers for leaning and sleeping. */
export const IDLE = { habitsFrom: 8, gap: [10, 14], leanAt: 60, sleepAt: 180 } as const;

/**
 * The ways he stands with nothing to do. He changes every few seconds, so he
 * never holds one pose from habit to habit.
 */
export const STANCES: Pose[] = [
  // a hand on his hip, weight on that leg
  { handLx: -0.06, handLy: 0.03, wristLz: -0.9, elbowL: 0.9, hipsX: 0.034, hipsRoll: 0.09, chestZ: -0.09, chestY: 0.1, headY: -0.08, headZ: 0.13, handRy: -0.01, cornerUpL: 0.45, cornerUpR: 0.2, browMidL: 0.3, tailCurl: 0.2 },
  // paws together in front of him, looking up at whoever is there
  both({ handLx: -0.13, handLy: 0.1, handLz: 0.07, handRx: -0.13, handRy: 0.09, handRz: 0.07, chestX: 0.06, bellyX: 0.02, headX: -0.09, headZ: -0.1, hipsX: -0.02, hipsRoll: -0.05, chestZ: 0.04, cornerUp: 0.35, cheek: 0.25, browMid: 0.35, browIn: 0.25, wag: 0.4 }),
  // tall, with his ears up, interested in something past the student
  both({ stretch: 0.025, chestX: -0.07, neckX: 0.05, chestY: -0.14, headY: -0.16, gazeX: -0.3, gazeY: 0.15, headZ: 0.05, finTop: 0.24, finMid: 0.16, browMid: 0.45, lidUp: -0.16, cornerUp: 0.12, tailLift: 0.25 }),
  // slouched on one leg, arms loose
  { hipsX: -0.04, hipsRoll: -0.11, hipsY: -0.02, bellyX: 0.04, chestZ: 0.11, chestX: 0.09, chestY: 0.08, headZ: -0.14, headX: 0, handLx: 0.09, handLy: 0.03, handLz: 0.05, handRx: 0.03, handRy: 0.04, handRz: 0.04, finTopL: -0.16, finTopR: -0.1, mouthX: -0.25, cornerUpR: 0.4, lidUpL: 0.1, lidUpR: 0.14, tailLift: -0.2 },
  // paws behind his back, rocking forward a little
  both({ handLx: 0, handLz: -0.2, handLy: 0.03, handRx: 0, handRz: -0.2, handRy: 0.03, elbow: 0.5, chestX: 0.09, neckX: 0.09, headX: -0.06, chestY: 0.06, headY: 0.12, headZ: 0.09, cornerUp: 0.45, cheek: 0.35, lidLow: 0.2, browMid: 0.2, hipsZ: 0.015 }),
];

export type Habit = "flame" | "vest" | "peek" | "stretch" | "ear" | "wiggle" | "draw" | "heels" | "paw" | "sniff";
/** `pace` scales how fast every part answers. Under 1 is lazier than a reaction, which suits a character with nothing to do. */
type HabitSpec = { size: "small" | "medium" | "big"; hold: number; pace: number; beats: Omit<Beat, "over">[] };

export const HABITS: Record<Habit, HabitSpec> = {
  // Looks round at his flame, gives it a puff, and is pleased with it.
  flame: {
    size: "medium", hold: 3.6, pace: 0.8,
    beats: [
      { at: 0, pose: { gazeX: 0.2, headY: 0.05 } },
      { at: 0.18, pose: { gazeX: -0.95, gazeY: -0.05, headY: -0.42, neckY: -0.16, chestY: -0.12, headZ: -0.06, browMidR: 0.35, browOutR: 0.3, tailLift: 0.35, tailCurl: -0.3, finTopR: 0.12 } },
      { at: 1.1, pose: { pucker: 0.75, puffL: 0.35, puffR: 0.35, headX: -0.05, chestX: -0.04, flame: 0.12 } },
      { at: 1.45, pose: { pucker: 0.2, puffL: 0, puffR: 0, headX: 0.05, chestX: 0.03, flame: -0.35, tailLift: 0.5, browMidR: 0.7, browMidL: 0.6, lidUpL: -0.25, lidUpR: -0.25 } },
      { at: 2.1, pose: { ...both({ cornerUp: 0.6, cheek: 0.55, lidUp: 0.1, lidLow: 0.35, browMid: 0.25 }), pucker: 0, gazeX: -0.1, headY: -0.1, neckY: -0.03, chestY: 0, flame: 0, tailLift: 0.15, wag: 0.6 } },
      { at: 3, pose: { gazeX: 0, headY: 0, headZ: 0, tailCurl: 0, tailLift: 0 } },
    ],
  },
  // Straightens his vest and checks the result.
  vest: {
    size: "medium", hold: 3.1, pace: 0.75,
    beats: [
      { at: 0, pose: both({ gazeY: -0.7, lidUp: 0.15 }) },
      { at: 0.16, pose: both({ headX: 0.2, neckX: 0.05, handLx: -0.12, handLy: 0.13, handLz: 0.1, handRx: -0.12, handRy: 0.13, handRz: 0.1, elbow: 0.35, browMid: 0.12 }) },
      { at: 0.85, pose: both({ handLy: 0.05, handRy: 0.05, chestX: -0.09, headX: 0.14, stretch: 0.014, press: 0.4 }) },
      { at: 1.15, pose: { handLy: 0.08, handRy: 0.03, chestZ: 0.05, headZ: -0.05 } },
      { at: 1.45, pose: { handLy: 0.03, handRy: 0.08, chestZ: -0.05, headZ: 0.05 } },
      { at: 1.85, pose: both({ gazeY: 0.05, headX: -0.07, headZ: 0.06, neckX: 0, chestZ: 0, chestX: -0.06, handLx: 0, handLy: 0, handLz: 0, handRx: 0, handRy: 0, handRz: 0, elbow: 0, press: 0.15, cornerUp: 0.55, cheek: 0.4, lidLow: 0.25, stretch: 0 }) },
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
      { at: 0, pose: both({ hipsY: -0.05, stretch: -0.03, chestX: 0.08, headX: 0.08, lidUp: 0.35 }) },
      { at: 0.35, pose: both({ hipsY: 0.012, stretch: 0.055, chestX: -0.15, bellyX: -0.06, headX: -0.14, handLx: 0.16, handLy: 0.56, handLz: -0.02, handRx: 0.13, handRy: 0.58, handRz: -0.02, wristLx: -0.35, wristRx: -0.35, lidUp: 0.94, lidLow: 0.35, browIn: -0.25, browMid: 0.1, jaw: 0.5, cheek: 0.35, cornerOut: 0.12, toe: 0.18, finTop: 0.22, finMid: 0.2, finSweep: -0.2, tailLift: 0.45 }) },
      { at: 1.5, pose: { chestZ: 0.09, headZ: 0.09, handLy: 0.6, handRy: 0.52, jaw: 0.6 } },
      { at: 2.25, pose: { chestZ: -0.08, headZ: -0.08, handLy: 0.52, handRy: 0.6, jaw: 0.35 } },
      { at: 3.05, pose: both({ stretch: -0.024, hipsY: -0.035, chestX: 0.05, bellyX: 0.02, chestZ: 0, headX: 0.08, headZ: 0, handLx: 0.09, handLy: 0.05, handLz: 0, handRx: 0.09, handRy: 0.05, handRz: 0, wristLx: 0, wristRx: 0, jaw: 0, toe: 0, lidUp: 0.5, finTop: -0.15, finMid: -0.1, finSweep: 0, tailLift: 0 }) },
      { at: 3.55, pose: { headY: 0.13, headZ: 0.05 } }, { at: 3.75, pose: { headY: -0.13, headZ: -0.05 } }, { at: 3.95, pose: { headY: 0.07, headZ: 0.02 } },
      { at: 4.2, pose: both({ headY: 0, headZ: 0, headX: -0.03, hipsY: 0, stretch: 0, chestX: 0, handLx: 0, handLy: 0, handRx: 0, handRy: 0, lidUp: 0, lidLow: 0.2, cheek: 0.4, cornerUp: 0.5, cornerOut: 0, browIn: 0, browMid: 0.2, finTop: 0.08 }) },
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
      { at: 0, pose: both({ hipsY: -0.03, stretch: -0.012, handLy: 0.05, handRy: 0.05, handLx: 0.04, handRx: 0.04, elbow: 0.2, wag: 1.1 }) },
      { at: 0.2, pose: both({ hipsX: 0.026, hipsRoll: 0.07, chestZ: -0.07, headZ: 0.07, cornerUp: 0.75, cheek: 0.7, lidLow: 0.45, jaw: 0.16, browMid: 0.25 }) },
      { at: 0.52, pose: { hipsX: -0.026, hipsRoll: -0.07, chestZ: 0.07, headZ: -0.06 } },
      { at: 0.84, pose: { hipsX: 0.024, hipsRoll: 0.065, chestZ: -0.06, headZ: 0.05 } },
      { at: 1.16, pose: { hipsX: -0.02, hipsRoll: -0.055, chestZ: 0.05, headZ: -0.04 } },
      { at: 1.55, pose: both({ hipsX: 0, hipsRoll: 0, chestZ: 0, headZ: 0.03, hipsY: 0, stretch: 0, handLy: 0, handRy: 0, handLx: 0, handRx: 0, elbow: 0, jaw: 0, cheek: 0.4, cornerUp: 0.45, wag: 0.5 }) },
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
      { at: 0, pose: both({ handLx: 0.02, handLz: -0.12, handRx: 0.02, handRz: -0.12, elbow: 0.4 }) },
      { at: 0.2, pose: both({ toe: -0.32, hipsZ: -0.05, hipsY: -0.012, chestX: 0.1, headX: -0.1, gazeY: 0.6, gazeX: 0.25, pucker: 0.75, browMid: 0.45 }) },
      { at: 0.95, pose: both({ toe: 0.42, hipsZ: 0.045, hipsY: 0.045, stretch: 0.02, chestX: -0.08, headX: 0.02, headZ: 0.12 }) },
      { at: 1.7, pose: both({ toe: -0.32, hipsZ: -0.05, hipsY: -0.012, stretch: 0, chestX: 0.1, headX: -0.1, gazeX: -0.3, headZ: -0.1, pucker: 0.6 }) },
      { at: 2.45, pose: both({ toe: 0.36, hipsZ: 0.04, hipsY: 0.04, stretch: 0.015, chestX: -0.07, headX: 0.01, headZ: 0.05 }) },
      { at: 3.1, pose: both({ toe: 0, hipsZ: 0, hipsY: 0, stretch: 0, chestX: 0, headX: 0, headZ: 0, gazeX: 0, gazeY: 0, pucker: 0, handLx: 0, handLz: 0, handRx: 0, handRz: 0, elbow: 0, cornerUp: 0.35 }) },
    ],
  },
  // Finds his own hand interesting.
  paw: {
    size: "small", hold: 3, pace: 0.75,
    beats: [
      { at: 0, pose: { gazeX: 0.45, gazeY: -0.5 } },
      { at: 0.14, pose: { handLx: 0.0, handLy: 0.3, handLz: 0.15, elbowL: -0.1, wristLx: -0.6, headY: 0.24, neckY: 0.06, headX: 0.13, headZ: 0.09, browMidL: 0.6, browOutL: 0.45, pucker: 0.2 } },
      { at: 0.95, pose: { wristLy: 0.45, wristLx: -0.3 } }, { at: 1.35, pose: { wristLy: -0.35, wristLx: -0.55 } },
      { at: 1.8, pose: { handLx: 0, handLy: 0, handLz: 0, elbowL: 0, wristLx: 0, wristLy: 0, gazeX: 0, gazeY: 0, headY: 0, neckY: 0, headX: 0, headZ: 0, pucker: 0, cornerUpL: 0.4, cornerUpR: 0.3 } },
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
};

/** Picks what to do next. It leaves out the last five, and never puts two big ones together. */
export class HabitPicker {
  private readonly recent: Habit[] = [];
  private readonly rand: () => number;
  constructor(rand: () => number) { this.rand = rand; }
  next(smallOnly = false): Habit {
    const last = this.recent[this.recent.length - 1], all = Object.keys(HABITS) as Habit[];
    const open = all.filter((h) => (!smallOnly || HABITS[h].size === "small") && !this.recent.slice(smallOnly ? -1 : -5).includes(h) && !(last && HABITS[last].size === "big" && HABITS[h].size === "big"));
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

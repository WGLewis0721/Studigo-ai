import type { SpeechTrack, Viseme } from "./contract.ts";
import type { Emotion, Pose } from "./emotions.ts";
import { mirrored } from "./idle.ts";
import type { BodyControl } from "./rig.ts";
import { stressed } from "./talking.ts";

/**
 * How he talks with his hands. A gesture belongs to a word that matters: it winds up the other
 * way just before, arrives on the word, and then hangs in the air until the next one or settles.
 *
 * Every gesture is written for his left arm and turned over for his right. The arm that gestures
 * leaves whatever the feeling had it doing, and the other arm keeps the feeling's pose.
 */
export type HandGesture = "offer" | "turn" | "point" | "chest" | "chop" | "shrug" | "count" | "wide";

export const HANDS: Record<HandGesture, { ready: Pose; strike: Pose; /** seconds the hand stays on the word */ hold: number }> = {
  // an open palm, held out with the idea on it
  offer: {
    hold: 0.4,
    ready: { handLx: -0.04, handLy: 0.1, handLz: 0.04, curlL: 0.5, wristLy: -0.3, hipsY: -0.012, chestY: 0.04 },
    strike: { handLx: 0.15, handLy: 0.2, handLz: 0.2, elbowL: 0.1, wristLx: -0.35, wristLy: -0.9, curlL: -0.4, thumbL: -0.5, fanL: 0.4, chestY: -0.08, chestX: 0.04, chestZ: -0.03, hipsX: -0.012, hipsRoll: -0.03, neckY: -0.03 },
  },
  // a hand that turns over: on the other hand
  turn: {
    hold: 0.35,
    ready: { handLx: 0.06, handLy: 0.18, handLz: 0.14, wristLx: -0.3, wristLy: -0.9, curlL: 0.3, chestZ: 0.02 },
    strike: { handLx: 0.12, handLy: 0.24, handLz: 0.17, wristLx: -0.3, wristLy: 0.6, curlL: -0.3, thumbL: -0.3, fanL: 0.3, chestZ: -0.04, neckZ: -0.03 },
  },
  // one finger, straight at the student's work
  point: {
    hold: 0.45,
    ready: { handLx: -0.02, handLy: 0.2, handLz: 0.02, elbowL: 0.5, curlL: 0.9, thumbL: 0.6, chestY: 0.06 },
    strike: { handLx: 0.25, handLy: 0.2, handLz: 0.15, elbowL: 0.2, wristLx: -0.2, curlL: -0.7, curl2L: 1, curl3L: 1.05, thumbL: 0.6, chestY: -0.1, chestX: 0.05, hipsX: 0.015, hipsRoll: 0.03, neckY: 0.04 },
  },
  // a tap on his own chest: me, I
  chest: {
    hold: 0.4,
    ready: { handLx: 0.02, handLy: 0.14, handLz: 0.16, curlL: 0.2, chestX: 0.03 },
    strike: { handLx: -0.2, handLy: 0.22, handLz: 0.1, elbowL: 0.3, wristLx: -0.5, wristLz: 0.3, curlL: 0.15, thumbL: 0.1, chestX: -0.06, chestY: 0.04, stretch: 0.012 },
  },
  // the edge of a flat hand, down on a strong word
  chop: {
    hold: 0.3,
    ready: { handLx: 0.02, handLy: 0.38, handLz: 0.12, elbowL: 0.2, wristLx: -0.5, curlL: -0.5, chestX: -0.03, stretch: 0.012 },
    strike: { handLx: 0.05, handLy: 0.14, handLz: 0.25, wristLx: -0.1, wristLy: -0.4, curlL: -0.8, thumbL: -0.2, chestX: 0.06, hipsY: -0.015, neckX: 0.03 },
  },
  // shoulders to his ears and both palms up, one higher than the other
  shrug: {
    hold: 0.45,
    ready: { handLy: -0.01, handRy: -0.01, shrugL: -0.3, shrugR: -0.3, curlL: 0.4, curlR: 0.4 },
    strike: { handLx: 0.2, handLy: 0.17, handLz: 0.1, elbowL: -0.2, wristLx: -0.3, wristLy: -0.9, curlL: -0.6, fanL: 0.5, thumbL: -0.5, shrugL: 1, handRx: 0.14, handRy: 0.1, handRz: 0.08, wristRx: -0.2, wristRy: -0.7, curlR: -0.4, fanR: 0.4, thumbR: -0.4, shrugR: 0.7, neckZ: -0.06, chestZ: -0.03, chestX: -0.03 },
  },
  // one finger up: first of all
  count: {
    hold: 0.4,
    ready: { handLx: 0.02, handLy: 0.22, handLz: 0.14, wristLx: -0.6, curlL: 1, thumbL: 0.8 },
    strike: { handLx: 0.04, handLy: 0.36, handLz: 0.2, elbowL: 0.1, wristLx: -0.9, wristLy: 0.9, curlL: -0.9, curl2L: 1, curl3L: 1.05, thumbL: 0.9, chestY: -0.05, neckX: -0.02 },
  },
  // both arms thrown wide, from a crouch
  wide: {
    hold: 0.45,
    ready: { handLx: -0.08, handLy: 0.12, handLz: 0.1, handRx: -0.08, handRy: 0.1, handRz: 0.1, curlL: 0.8, curlR: 0.8, hipsY: -0.025, stretch: -0.015, chestX: 0.05 },
    strike: { handLx: 0.27, handLy: 0.3, handLz: 0, elbowL: -0.2, wristLx: -0.2, curlL: -0.9, fanL: 0.9, thumbL: -0.7, shrugL: 0.3, handRx: 0.24, handRy: 0.2, handRz: 0.04, elbowR: -0.1, wristRx: -0.2, curlR: -0.7, fanR: 0.7, thumbR: -0.6, chestX: -0.09, hipsY: 0.004, stretch: 0.025 },
  },
};

/** Each feeling has its own few. Counting through a list means the same one never comes twice running. */
const USUAL: readonly HandGesture[] = ["offer", "turn", "chop", "point"];
const BY_FEELING: Partial<Record<Emotion, readonly HandGesture[]>> = {
  happiness: ["offer", "wide", "chest", "turn"], excitement: ["wide", "chop", "point", "count"], proud: ["chest", "offer", "wide"],
  curiosity: ["turn", "point", "shrug"], encouraging: ["offer", "chop", "point", "chest"], concern: ["offer", "turn", "chest"],
  thoughtfulness: ["turn", "count", "shrug"], attentive: ["point", "turn", "offer"], annoyed: ["shrug", "chop", "turn"], surprised: ["wide", "point", "shrug"],
};

export interface Cue { /** when the word is said, in seconds of the track */ at: number; gesture: HandGesture; side: "L" | "R" }

/** A hand needs this long to get there, so it sets off this long before the word. The wind-up comes before that. */
const LANDS = 0.17, WINDUP = 0.16;
/** Words closer together than this share one gesture. */
const APART = 0.5;
/** With the next word this near, the hand waits for it in the air. Otherwise it settles. */
const WAITS = 1.6;
const OPEN = new Set<Viseme>(["aa", "E", "I", "O", "U"]);

/**
 * Picks the words that get a gesture. A strong word gets one and a quiet word gets nothing.
 * A phrase with no strong word, as in text read aloud, gives one to its longest sound.
 */
export function cues(track: Pick<SpeechTrack, "visemes" | "duration">, feeling: Emotion, towardsWork: "L" | "R" = "L"): Cue[] {
  const words: number[] = [];
  let phrase: { at: number; long: number; strong: boolean }[] = [];
  const close = () => {
    const strong = phrase.filter((v) => v.strong);
    if (strong.length) words.push(...strong.map((v) => v.at));
    else if (phrase.length) words.push(phrase.reduce((a, b) => (b.long > a.long ? b : a)).at);
    phrase = [];
  };
  track.visemes.forEach((v, i) => {
    if (v.shape === "sil") return close();
    if (OPEN.has(v.shape)) phrase.push({ at: v.at, long: (track.visemes[i + 1]?.at ?? track.duration) - v.at, strong: stressed(v) });
  });
  close();
  const list = BY_FEELING[feeling] ?? USUAL, out: Cue[] = [];
  let side: "L" | "R" = "L";
  for (const at of words) {
    const last = out.at(-1);
    if (last && at - last.at < APART) continue;
    let gesture = list[out.length % list.length]!;
    if (gesture === last?.gesture) gesture = list[(out.length + 1) % list.length]!;
    // he often changes hands, and not every time
    if (last && out.length % 3 !== 2) side = side === "L" ? "R" : "L";
    out.push({ at, gesture, side: gesture === "point" ? towardsWork : side });
  }
  return out;
}

const ARM = /^(?:hand|elbow|shrug|wrist|curl\d?|thumb|fan)([LR])/;
/** Which arm a control belongs to, if any. */
export const armOf = (c: string) => (ARM.exec(c)?.[1] as "L" | "R" | undefined) ?? null;
/** His other fingers do what the first one does, unless the pose says otherwise. */
const full = (p: Pose): Pose => { const out: Pose = { ...p }; for (const S of ["L", "R"] as const) if (p[`curl${S}`] !== undefined) { out[`curl2${S}`] ??= p[`curl${S}`]; out[`curl3${S}`] ??= p[`curl${S}`]; } return out; };
const scaled = (p: Pose, arm: number, rest: number): Pose => Object.fromEntries(Object.entries(p).map(([k, v]) => [k, v! * (armOf(k) ? arm : rest)]));

type Moment = { pose: Pose; /** the arm that leads */ side: "L" | "R" | null; /** how much of each arm the gesture has */ arms: { L: number; R: number } };
const NOTHING: Moment = { pose: {}, side: null, arms: { L: 0, R: 0 } };
const MOMENTS = new Map<string, { ready: Moment; strike: Moment; hang: Moment }>();
for (const [name, g] of Object.entries(HANDS)) for (const side of ["L", "R"] as const) {
  const turned = (p: Pose) => full(side === "L" ? p : mirrored(p)), strike = turned(g.strike);
  const arms = { L: Object.keys(strike).some((k) => armOf(k) === "L") ? 1 : 0, R: Object.keys(strike).some((k) => armOf(k) === "R") ? 1 : 0 };
  MOMENTS.set(name + side, { ready: { pose: turned(g.ready), side, arms }, strike: { pose: strike, side, arms }, hang: { pose: scaled(strike, 0.5, 0.3), side, arms } });
}

/** What his hands are asked to do at a moment of the track. */
export function handsAt(list: readonly Cue[], at: number): Moment {
  let i = -1;
  while (i + 1 < list.length && list[i + 1]!.at - LANDS - WINDUP <= at) i++;
  const cue = list[i];
  if (!cue) return NOTHING;
  const moments = MOMENTS.get(cue.gesture + cue.side)!, since = at - cue.at, next = list[i + 1];
  if (since < -LANDS) return moments.ready;
  if (since < HANDS[cue.gesture].hold) return moments.strike;
  return next && next.at - cue.at < WAITS ? moments.hang : NOTHING;
}

/** A gesture runs through him in order: body, shoulder, arm, wrist, fingers. The arm that only joins in comes a moment after the one that leads. */
export const HAND_LAG = { arm: 0.04, other: 0.06 } as const;
export const lagOf = (c: string) => (/^shrug/.test(c) ? 0.02 : /^(hand|elbow)/.test(c) ? HAND_LAG.arm : /^wrist/.test(c) ? 0.09 : /^curl[LR]/.test(c) ? 0.13 : /^curl2/.test(c) ? 0.16 : /^curl3/.test(c) ? 0.19 : /^(thumb|fan)/.test(c) ? 0.14 : 0);
/** Speed, damping and top speed of each control while his hands talk. Up, out and forward differ, so the hand travels on a curve. */
export const handSpring = (c: string): readonly [number, number, number] => (/^hand.y/.test(c) ? [3.5, 0.6, 5] : /^hand.x/.test(c) ? [2.9, 0.62, 5] : /^hand.z/.test(c) ? [3.2, 0.56, 5] : /^(elbow|shrug)/.test(c) ? [3, 0.62, 8] : /^wrist/.test(c) ? [3, 0.5, 8] : /^(curl|thumb|fan)/.test(c) ? [3.4, 0.55, 6.6] : [2.6, 0.6, 8]);

/** Every control a talking hand can move: both whole arms, and whatever of his body goes with them. */
export const HAND_CHANNELS = [...new Set([
  ...(["L", "R"] as const).flatMap((S) => [`hand${S}x`, `hand${S}y`, `hand${S}z`, `elbow${S}`, `shrug${S}`, `wrist${S}x`, `wrist${S}y`, `wrist${S}z`, `curl${S}`, `curl2${S}`, `curl3${S}`, `thumb${S}`, `fan${S}`]),
  ...[...MOMENTS.values()].flatMap((m) => [...Object.keys(m.ready.pose), ...Object.keys(m.strike.pose)]),
])] as BodyControl[];

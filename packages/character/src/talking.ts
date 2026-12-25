import type { SpeechTrack, Viseme } from "./contract.ts";
import { both, type Channel, type Emotion, type Pose } from "./emotions.ts";

/**
 * How his face talks. While he speaks his mouth belongs to the words, and what he feels moves up
 * into his cheeks, lids and brows, as it does on a person.
 *
 * The corners do as much of the work as the lips. They spread for "ee", come in and down as the jaw
 * drops for "ah", and slide forward for "oh" and "oo". Every shape starts from a level, relaxed mouth.
 */
const VISEMES: Record<Viseme, Pose> = {
  sil: {},
  PP: both({ press: 0.9, pucker: 0.1, cornerOut: -0.14, puff: 0.2, cheek: -0.04 }),
  FF: both({ jaw: 0.16, lipUpC: 0.5, lipUp: 0.06, lipLowC: -0.6, cornerOut: -0.16, cheek: 0.06 }),
  TH: both({ jaw: 0.24, tongue: 0.75, lipUpC: 0.3, lipUp: 0.12, lipLowC: 0.25, cornerOut: 0.06, cheek: -0.04 }),
  DD: both({ jaw: 0.2, tongue: 1, lipUpC: 0.22, lipLowC: 0.3, cornerOut: 0.12 }),
  kk: both({ jaw: 0.3, lipUpC: 0.15, lipLowC: 0.2, cornerOut: -0.02, cheek: -0.08 }),
  CH: both({ jaw: 0.14, pucker: 0.5, lipUpC: 0.45, lipLowC: 0.45, cornerOut: -0.4, cheek: -0.04, puff: -0.1 }),
  SS: both({ jaw: 0.05, lipUp: 0.45, lipUpC: 0.3, lipLow: 0.4, lipLowC: 0.55, cornerOut: 0.5, cheek: 0.16 }),
  nn: both({ jaw: 0.17, tongue: 1, lipUpC: 0.16, lipLowC: 0.2, cornerOut: 0.04 }),
  RR: both({ jaw: 0.2, pucker: 0.42, lipUpC: 0.25, lipLowC: 0.28, cornerOut: -0.38, cheek: -0.04, puff: -0.08 }),
  aa: both({ jaw: 0.8, lipUpC: 0.25, cornerOut: -0.4, cornerUp: -0.08, cheek: -0.1, puff: -0.12 }),
  E: both({ jaw: 0.42, lipUp: 0.3, lipLowC: 0.12, cornerOut: 0.34, cheek: 0.06 }),
  I: both({ jaw: 0.26, lipUp: 0.4, lipLow: 0.24, lipLowC: 0.26, cornerOut: 1.1, cornerUp: 0.14, cheek: 0.42 }),
  O: both({ jaw: 0.66, pucker: 0.6, lipUpC: 0.4, cornerOut: -0.5, cheek: -0.06, puff: -0.15 }),
  U: both({ jaw: 0.28, pucker: 0.85, lipUpC: 0.3, cornerOut: -0.6, cheek: -0.06, puff: -0.18 }),
};
const VOWELS = new Set<Viseme>(["aa", "E", "I", "O", "U"]);

/** What speech moves, and how much of the feeling's own pose stays under it. */
export const SPOKEN = {
  jaw: 0.15, press: 0.15, pucker: 0.15, tongue: 0, cornerUpL: 0.4, cornerUpR: 0.4, cornerOutL: 0.2, cornerOutR: 0.2,
  lipUpC: 0.4, lipLowC: 0.4, lipUpL: 0.4, lipUpR: 0.4, lipLowL: 0.4, lipLowR: 0.4, cheekL: 0.85, cheekR: 0.85, puffL: 0.5, puffR: 0.5,
} as const satisfies Partial<Record<Channel, number>>;

/** Sounds made behind the lips. The lips have nothing to do, so they borrow the shape of the vowels on either side: they are round for the t in "two" and spread for the t in "tea". */
const FREE: Partial<Record<Viseme, number>> = { DD: 0.65, nn: 0.65, kk: 0.7, TH: 0.45, SS: 0.3 };
const BORROWED = ["cornerOutL", "cornerOutR", "pucker", "cheekL", "cheekR", "puffL", "puffR"] as const satisfies readonly Channel[];

/** The mouth at a moment of a track, and which sound it is on. */
export function mouthAt({ visemes }: SpeechTrack, now: number): { pose: Pose; index: number } {
  let index = -1;
  while (index + 1 < visemes.length && visemes[index + 1]!.at <= now) index++;
  const on = visemes[index];
  if (!on) return { pose: {}, index };
  const pose: Pose = {};
  for (const c in VISEMES[on.shape]) pose[c as Channel] = VISEMES[on.shape][c as Channel]! * on.weight;
  const free = FREE[on.shape];
  if (free) {
    const near = [visemes[index - 1], visemes[index + 1]].filter((v) => v && VOWELS.has(v.shape) && Math.abs(v.at - on.at) < 0.3).map((v) => VISEMES[v!.shape]);
    if (near.length) for (const c of BORROWED) pose[c] = (pose[c] ?? 0) * (1 - free) + (near.reduce((sum, v) => sum + (v[c] ?? 0), 0) / near.length) * free;
  }
  return { pose, index };
}

export const stressed = (v: SpeechTrack["visemes"][number] | undefined) => !!v && VOWELS.has(v.shape) && v.weight >= 0.95;

/** What the top of his face does on a word that matters. */
const ACCENTS = {
  lift: both({ browIn: 0.4, browMid: 0.55, browOut: 0.35, lidUp: -0.14, headX: -0.05 }),
  left: { browInL: 0.15, browMidL: 0.75, browOutL: 0.6, browInR: -0.15, browMidR: -0.15, lidUpL: -0.1, lidLowR: 0.12, cheekR: 0.14, headZ: 0.05, headX: -0.02 },
  right: { browInR: 0.15, browMidR: 0.75, browOutR: 0.6, browInL: -0.15, browMidL: -0.15, lidUpR: -0.1, lidLowL: 0.12, cheekL: 0.14, headZ: -0.05, headX: -0.02 },
  knit: both({ browIn: -0.4, browMid: -0.2, browPinch: 0.35, lidLow: 0.16, headX: 0.06 }),
  warm: both({ cheek: 0.24, lidLow: 0.28, browMid: 0.12, browOut: -0.1, headX: 0.045 }),
  soft: both({ browIn: 0.5, browMid: 0.2, browOut: -0.1, browPinch: 0.12, headX: 0.04 }),
} satisfies Record<string, Pose>;
type Accent = keyof typeof ACCENTS;
const USUAL: readonly Accent[] = ["left", "warm", "lift", "right", "knit"];
const BY_FEELING: Partial<Record<Emotion, readonly Accent[]>> = {
  excitement: ["lift", "warm", "left", "lift", "right"], surprised: ["lift", "left", "right"],
  concern: ["soft", "warm", "left"], encouraging: ["warm", "left", "soft", "lift"],
  curiosity: ["left", "knit", "right", "lift"], thoughtfulness: ["knit", "left", "right"], attentive: ["left", "soft", "knit"],
  annoyed: ["left", "knit", "right"],
};
/** The next accent for what he feels. Counting through a list means the same one never comes twice running. */
export function accent(feeling: Emotion, n: number): Pose { const list = BY_FEELING[feeling] ?? USUAL; return ACCENTS[list[n % list.length]!]; }
export const ACCENTED = [...new Set(Object.values(ACCENTS).flatMap((p) => Object.keys(p) as Channel[]))];

import type { ChirpId } from "./chirps.ts";
import type { Emotion } from "./emotions.ts";
import type { Gesture } from "./gestures.ts";

/**
 * Who he is, as data. The rules behind it are in docs/animation/_shared/personality.md.
 * Every platform reads this file, so he is the same Studigo everywhere.
 */

/** Eight words or fewer, and never about speed, blame or being clever. An id never changes: recorded clips use it. */
export const LINES = {
  correct1: "Nice!", correct2: "You knew that one!", correct3: "Yes! Got it.",
  streak3: "Three in a row!", streak5: "Five in a row! Wow.",
  comeback1: "You got it back!", comeback2: "That one's yours now.", comeback3: "Rematch won!",
  wrong1: "Ooh. Let's look closer.", wrong2: "Huh. That's a tricky one.", wrong3: "One step at a time.",
  stay: "I'm right here. Let's work it out.",
  blindspot1: "Worth a second look.", blindspot2: "Interesting. Look at this one.",
  done1: "We did it! Mostly you.", done2: "All done. That was you!",
  achievement: "Look what you earned!",
  miss: "We'll see that one again.",
  hint: "Try this.", stuck: "Stuck? Okay. One step at a time.",
  hello1: "You're here! Come on!", hello2: "There you are! Let's go.", hello3: "Come on!",
  lean1: "Ready when you are.", lean2: "Take your time.", lean3: "Ask me something!",
  wake1: "I was awake.", wake2: "Just resting my eyes.",
  tickle1: "Hey! That tickles.", tickle2: "Hee! Not the belly!",
  poked: "Whoa!", really: "Oh, really?", flop: "You got me.", tail: "Careful. That end's hot.",
} as const;
export type LineId = keyof typeof LINES;

/** One part of a reaction. `for` is how long it lasts before the next part. */
export interface Step { emotion: Emotion; intensity: number; gesture?: Gesture; for?: number }
/** One way to react. He picks between versions and never repeats the one he used last. */
export interface Version { steps: readonly [Step, ...Step[]]; line?: LineId; /** Seconds before he speaks, for a reaction that has to land first. */ after?: number }

const v = (line: LineId | undefined, ...steps: [Step, ...Step[]]): Version => ({ steps, line });
const later = (after: number, version: Version): Version => ({ ...version, after });

export const REACTIONS = {
  correct: [
    v("correct1", { emotion: "happiness", intensity: 0.85, gesture: "nod" }),
    v("correct2", { emotion: "happiness", intensity: 0.95, gesture: "bounce" }),
    v("correct3", { emotion: "excitement", intensity: 0.6, gesture: "pump" }),
  ],
  streak3: [v("streak3", { emotion: "happiness", intensity: 1, gesture: "pump", for: 1.5 }, { emotion: "proud", intensity: 0.8 })],
  streak5: [v("streak5", { emotion: "excitement", intensity: 0.95, gesture: "hop" })],
  cardGood: [
    v(undefined, { emotion: "happiness", intensity: 0.7, gesture: "nod" }),
    v(undefined, { emotion: "happiness", intensity: 0.6 }),
    v(undefined, { emotion: "proud", intensity: 0.5 }),
  ],
  comeback: [
    later(0.7, v("comeback1", { emotion: "surprised", intensity: 1, for: 0.85 }, { emotion: "proud", intensity: 1 })),
    later(0.6, v("comeback2", { emotion: "surprised", intensity: 0.9, for: 0.7 }, { emotion: "excitement", intensity: 1, gesture: "hop", for: 2 }, { emotion: "proud", intensity: 0.9 })),
    later(0.65, v("comeback3", { emotion: "surprised", intensity: 1, for: 0.75 }, { emotion: "happiness", intensity: 1, gesture: "pump", for: 1.6 }, { emotion: "proud", intensity: 1 })),
  ],
  done: [
    v("done1", { emotion: "excitement", intensity: 1, gesture: "celebrate", for: 3.2 }, { emotion: "proud", intensity: 1 }),
    v("done2", { emotion: "surprised", intensity: 0.8, for: 0.55 }, { emotion: "excitement", intensity: 1, gesture: "celebrate", for: 3.2 }, { emotion: "proud", intensity: 0.8 }),
  ],
  achievement: [v("achievement", { emotion: "proud", intensity: 0.95 })],
  // a flicker of care, then he looks at the question with the student
  wrong: [
    v("wrong1", { emotion: "concern", intensity: 0.55, gesture: "lean", for: 0.8 }, { emotion: "curiosity", intensity: 0.8 }),
    v("wrong2", { emotion: "concern", intensity: 0.5, for: 0.8 }, { emotion: "attentive", intensity: 1 }),
    v("wrong3", { emotion: "concern", intensity: 0.55, for: 0.8 }, { emotion: "encouraging", intensity: 0.8 }),
  ],
  // three misses in a row, and he stays close instead of trying something new
  stay: [v("stay", { emotion: "concern", intensity: 0.3, for: 0.6 }, { emotion: "encouraging", intensity: 1, gesture: "lean", for: 3 }, { emotion: "attentive", intensity: 0.9 })],
  blindspot: [
    v("blindspot1", { emotion: "curiosity", intensity: 0.9, gesture: "lean" }),
    v("blindspot2", { emotion: "attentive", intensity: 1, for: 1.5 }, { emotion: "curiosity", intensity: 0.8 }),
  ],
  cardMiss: [
    v("miss", { emotion: "curiosity", intensity: 0.6, gesture: "nod" }),
    v(undefined, { emotion: "attentive", intensity: 0.8 }),
    v(undefined, { emotion: "encouraging", intensity: 0.65 }),
  ],
  hint: [v("hint", { emotion: "attentive", intensity: 0.9 }), v(undefined, { emotion: "curiosity", intensity: 0.7, gesture: "lean" })],
  stall1: [v(undefined, { emotion: "attentive", intensity: 0.9 }), v(undefined, { emotion: "thoughtfulness", intensity: 0.8 })],
  stall2: [v("stuck", { emotion: "encouraging", intensity: 0.95 })],
  hello: [
    v("hello1", { emotion: "happiness", intensity: 1, gesture: "wave" }),
    v("hello2", { emotion: "surprised", intensity: 0.8, for: 0.5 }, { emotion: "excitement", intensity: 0.8, gesture: "wave" }),
    v("hello3", { emotion: "excitement", intensity: 0.75, gesture: "hop" }),
  ],
  lean: [v("lean1", { emotion: "happiness", intensity: 0.4, gesture: "lean" }), v("lean2", { emotion: "attentive", intensity: 0.7, gesture: "lean" }), v("lean3", { emotion: "curiosity", intensity: 0.7, gesture: "lean" })],
  // he was not asleep
  wake: [
    later(0.65, v("wake1", { emotion: "surprised", intensity: 0.8, for: 0.5 }, { emotion: "happiness", intensity: 0.4, gesture: "pretend" })),
    later(0.6, v("wake2", { emotion: "surprised", intensity: 0.7, for: 0.45 }, { emotion: "happiness", intensity: 0.35, gesture: "pretend", for: 2 }, { emotion: "happiness", intensity: 0.7 })),
  ],
  gameMiss: [v(undefined, { emotion: "concern", intensity: 0.35, for: 0.7 }, { emotion: "happiness", intensity: 0.5 })],
  gameOver: [v(undefined, { emotion: "contentment", intensity: 0.7, gesture: "nod" })],

  // being poked builds up, and a few quiet seconds later he is over it
  poke1: [v("tickle1", { emotion: "happiness", intensity: 0.85 }), v(undefined, { emotion: "curiosity", intensity: 0.85 }), v(undefined, { emotion: "happiness", intensity: 0.9, gesture: "tickle" })],
  poke2: [v("poked", { emotion: "surprised", intensity: 1 })],
  poke3: [v("really", { emotion: "annoyed", intensity: 1 })],
  poke4: [v("flop", { emotion: "contentment", intensity: 1, gesture: "flop" })],
  belly: [v("tickle2", { emotion: "happiness", intensity: 1, gesture: "tickle" })],
  ear: [v(undefined, { emotion: "curiosity", intensity: 0.75, gesture: "flick" })],
  tail: [v("tail", { emotion: "surprised", intensity: 0.7, gesture: "whip", for: 1.3 }, { emotion: "happiness", intensity: 0.6 })],
} satisfies Record<string, readonly [Version, ...Version[]]>;
export type ReactionName = keyof typeof REACTIONS;

/** Seconds without a poke before he has forgotten about it, and how long each step lasts before the next can start. */
export const POKES = { forgets: 6, holds: 0.6 } as const;

/** Lines that would be too much every time. He says one in three. */
export const RARE: ReadonlySet<ReactionName> = new Set(["correct", "cardMiss", "hint", "lean", "poke1", "ear"]);

/** The sound he makes when he has no recorded line for a reaction. He stays quiet where a sound would break the student's thought. */
export const CHIRP: Partial<Record<ReactionName, ChirpId>> = {
  correct: "yes", streak3: "yes", streak5: "wow", cardGood: "yes", comeback: "wow", done: "wow", achievement: "wow",
  wrong: "hm", blindspot: "hm", stay: "mm", cardMiss: "mm", hint: "hm", stall2: "mm", hello: "hey",
  wake: "gasp", gameMiss: "mm", gameOver: "mm",
  poke1: "giggle", poke2: "gasp", poke3: "hmph", poke4: "flop", belly: "giggle", ear: "hm", tail: "gasp",
};

export class VersionPicker {
  private readonly last = new Map<ReactionName, number>();
  private readonly rand: () => number;
  constructor(rand: () => number) { this.rand = rand; }
  pick(name: ReactionName): Version & { spoken: boolean } {
    const all: readonly Version[] = REACTIONS[name], before = this.last.get(name);
    const open = all.map((_, i) => i).filter((i) => all.length === 1 || i !== before);
    const i = open[Math.floor(this.rand() * open.length)]!;
    this.last.set(name, i);
    return { ...all[i]!, spoken: !RARE.has(name) || this.rand() < 1 / 3 };
  }
}

import type { ChirpId } from "./chirps.ts";
import type { Controls } from "./controls.ts";
import type { Emotion } from "./emotions.ts";
import type { Habit } from "./idle.ts";
import type { LineId } from "./personality.ts";
import type { BodyControls } from "./rig.ts";

/** Sent only after the software that owns the result has saved it. */
export type LearningEvent =
  | { name: "correct" | "correctFast" | "wrong" | "blindspot" | "comeback" }
  | { name: "cardGood" | "cardMiss" | "setDone" | "missionComplete" }
  | { name: "hintOpened" | "sessionReturn" }
  | { name: "stall"; level: 1 | 2 };

/** Sent only by the ledger that verifies achievements. */
export type AchievementEvent = { name: "achievement"; id: string; tier: "small" | "big" };

/** The game decides what happened. He only reacts. */
export type GameEvent = { name: "gameStart" | "gameHit" | "gameMiss" | "gameWin" | "gameOver" };

export type BodyPart = "head" | "ear" | "belly" | "tail";
/** Points run from -1 to 1 across his bounding box, x to the right, y up. An adapter that can tell which part was touched says so. */
export type TouchInput =
  | { kind: "poke" | "pet" | "hold"; x: number; y: number; part?: BodyPart }
  | { kind: "drag"; dx: number; dy: number }
  | { kind: "release" };

export type Viseme = "sil" | "PP" | "FF" | "TH" | "DD" | "kk" | "CH" | "SS" | "nn" | "RR" | "aa" | "E" | "I" | "O" | "U";

export type SpeechTrack = {
  id: string;
  /** Seconds from the start of the audio. */
  visemes: { at: number; shape: Viseme; weight: number }[];
  duration: number;
  /** Position of the audio in seconds. The audio is the clock, not the frame count. */
  clock: () => number;
};

export type CosmeticSlot = "eyes" | "head" | "neck" | "body" | "tail";
export type Cosmetics = Partial<Record<CosmeticSlot, string>>;
export type Placement = "window" | "seat" | "question" | "stage" | "game";
export type MotionLevel = "full" | "calm" | "still";
export type Mood = "bright" | "steady" | "cozy";

export type CharacterState = {
  emotion: Emotion;
  intensity: number;
  activity: "idle" | "reacting" | "thinking" | "speaking" | "listening" | "lean" | "sleep";
  mood: Mood;
  /** What he is up to while nobody asks anything of him. */
  habit: Habit | null;
  /** What he would say with this reaction. The app decides whether speech is on. */
  line: { id: LineId; text: string } | null;
  /** The latest thing he wants to be heard. `n` goes up by one each time. An adapter with sound on plays the recording of `line`, or else `chirp`. */
  voice: { n: number; line: LineId | null; chirp: ChirpId | null };
  streak: number;
  cosmetics: Cosmetics;
  placement: Placement;
  motion: MotionLevel;
};

/** What an adapter draws: controls for `FaceSolver` and `RigPose`. */
export type CharacterPose = { face: Controls; body: BodyControls };

export interface CharacterInterface {
  event(event: LearningEvent | AchievementEvent | GameEvent): void;
  touch(input: TouchInput): void;
  look(target: { x: number; y: number } | null): void;
  thinking(on: boolean): void;
  /** The student is reading, typing or answering. He keeps to breathing, blinking and looking. */
  working(on: boolean): void;
  /** The student is speaking. He goes quiet, keeps still and looks at them. He is told, and never hears the microphone. */
  listening(on: boolean): void;
  /** Shows an emotion directly. Rooms send events instead; this is for tests, story beats and tools. */
  feel(emotion: Emotion, intensity?: number): void;
  say(track: SpeechTrack): () => void;
  setCosmetics(cosmetics: Cosmetics): void;
  /** `workSide` is where the student's work is, seen from the screen, so he knows where to peek. */
  setPlacement(placement: Placement, workSide?: "left" | "right"): void;
  setMotion(level: MotionLevel): void;
  state(): CharacterState;
  /** Advances time and returns the pose an adapter applies. */
  update(dt: number): CharacterPose;
  dispose(): void;
}

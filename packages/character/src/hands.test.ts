import assert from "node:assert/strict";
import test from "node:test";
import { Character } from "./character.ts";
import type { MotionLevel, SpeechTrack } from "./contract.ts";
import { EMOTIONS, type Emotion } from "./emotions.ts";
import { HANDS, cues } from "./hands.ts";
import { mirrored } from "./idle.ts";
import { VOICE } from "./voice-data.ts";
import { readAloud, recorded } from "./voice.ts";

const FPS = 120;
/** Two strong words, a quiet one between them, and a pause. */
const LINE: SpeechTrack["visemes"] = [{ at: 0, shape: "sil", weight: 0 }, { at: 0.6, shape: "aa", weight: 1 }, { at: 0.8, shape: "nn", weight: 0.6 }, { at: 0.95, shape: "E", weight: 0.5 }, { at: 1.4, shape: "I", weight: 1 }, { at: 1.6, shape: "sil", weight: 0 }];
type Hand = [number, number, number];
/** Says the line and returns where both hands were on every frame, and for how long after it ended. */
function perform(motion: MotionLevel = "full", after = 1) {
  const c = new Character({ seed: 3, motion });
  c.working(true);
  for (let i = 0; i < FPS; i++) c.update(1 / FPS);
  let t = 0;
  c.say({ id: "test", visemes: LINE, duration: 1.8, clock: () => t });
  const frames: { t: number; L: Hand; R: Hand }[] = [];
  for (let i = 0; i < (1.8 + after) * FPS; i++) { t += 1 / FPS; const { body } = c.update(1 / FPS); frames.push({ t, L: [body.handLx, body.handLy, body.handLz], R: [body.handRx, body.handRy, body.handRz] }); }
  return frames;
}
const far = (a: Hand, b: Hand) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

test("a gesture lands within 80 ms of its word", () => {
  const frames = perform(), list = cues({ visemes: LINE, duration: 1.8 }, "neutral");
  assert.equal(list.length, 2);
  for (const cue of list) {
    const pose = cue.side === "L" ? HANDS[cue.gesture].strike : mirrored(HANDS[cue.gesture].strike);
    const goal: Hand = [pose[`hand${cue.side}x`] ?? 0, pose[`hand${cue.side}y`] ?? 0, pose[`hand${cue.side}z`] ?? 0];
    // the wind-up can pass close by, so count from the moment the hand sets off for the word
    const lands = frames.find((f) => f.t >= cue.at - 0.15 && far(f[cue.side], goal) < 0.04);
    assert.ok(lands && Math.abs(lands.t - cue.at) <= 0.08, `${cue.gesture} for the word at ${cue.at} s landed at ${lands?.t.toFixed(3)} s`);
  }
});

test("the same gesture never comes twice running, and a quiet word gets nothing", () => {
  for (const feeling of Object.keys(EMOTIONS) as Emotion[]) for (const line of Object.keys(VOICE)) {
    const track = recorded(line as keyof typeof VOICE)!, list = cues(track, feeling);
    list.forEach((cue, i) => { if (i) { assert.notEqual(cue.gesture, list[i - 1]!.gesture, `${feeling} ${line}`); assert.ok(cue.at - list[i - 1]!.at >= 0.5); } });
  }
  assert.deepEqual(cues({ visemes: LINE, duration: 1.8 }, "neutral").map((c) => c.at), [0.6, 1.4]);
});

test("text read aloud, with no word marked strong, still gets a gesture in each phrase", () => {
  const read = readAloud("Move the 3 first. Then divide by 2.", () => 0), list = cues(read.track ?? (read as unknown as SpeechTrack), "attentive");
  assert.ok(list.length >= 2, `${list.length} gestures`);
});

test("his hands stop when the speech stops", () => {
  const frames = perform("full", 1.2), end = frames.at(-1)!;
  assert.ok(Math.max(...frames.map((f) => Math.hypot(...f.L)), ...frames.map((f) => Math.hypot(...f.R))) > 0.15, "he gestured");
  for (const S of ["L", "R"] as const) assert.ok(Math.hypot(...end[S]) < 0.04, `hand ${S} is still ${Math.hypot(...end[S]).toFixed(3)} out`);
});

test("hands are quiet in still, and a quarter as big in calm", () => {
  const most = (motion: MotionLevel) => Math.max(...perform(motion).flatMap((f) => [Math.hypot(...f.L), Math.hypot(...f.R)]));
  assert.equal(most("still"), 0);
  assert.ok(most("calm") < most("full") * 0.35, `calm ${most("calm").toFixed(3)}, full ${most("full").toFixed(3)}`);
});

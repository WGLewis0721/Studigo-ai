import assert from "node:assert/strict";
import test from "node:test";
import { Character } from "./character.ts";
import type { AchievementEvent, CharacterPose, GameEvent, LearningEvent, SpeechTrack } from "./contract.ts";
import { CONTROLS } from "./controls.ts";
import { EMOTIONS, response, type Emotion } from "./emotions.ts";
import { GESTURES } from "./gestures.ts";
import { BODY } from "./rig.ts";

const copy = (p: CharacterPose) => ({ face: { ...p.face }, body: { ...p.body } });
const run = (c: Character, seconds: number, fps = 60) => { let p = c.update(0); for (let i = 0; i < seconds * fps; i++) p = c.update(1 / fps); return copy(p); };
const five: Emotion[] = ["happiness", "curiosity", "excitement", "concern", "thoughtfulness", "proud", "surprised", "attentive", "encouraging", "annoyed"];
const events: (LearningEvent | AchievementEvent | GameEvent)[] = [
  ...(["correct", "correctFast", "wrong", "blindspot", "comeback", "cardGood", "cardMiss", "setDone", "missionComplete", "hintOpened", "sessionReturn", "gameStart", "gameHit", "gameMiss", "gameWin", "gameOver"] as const).map((name) => ({ name }) as LearningEvent),
  { name: "stall", level: 1 }, { name: "stall", level: 2 }, { name: "achievement", id: "a", tier: "small" }, { name: "achievement", id: "b", tier: "big" },
];

test("every channel a performance names has a timing", () => {
  for (const p of [...Object.values(EMOTIONS), ...Object.values(GESTURES)]) for (const b of p.beats) for (const c of Object.keys(b.pose)) assert.ok(response(c as never).hz > 0);
  for (const c of [...CONTROLS, ...BODY]) assert.ok(response(c).hz > 0);
});

test("every reaction starts within 100 ms", () => {
  for (const event of events) {
    const c = new Character(), still = new Character();
    run(c, 1); run(still, 1);
    c.event(event);
    const a = run(c, 0.1), b = run(still, 0.1);
    const change = CONTROLS.reduce((m, k) => Math.max(m, Math.abs(a.face[k] - b.face[k])), 0);
    assert.ok(change > 0.04, `${event.name} moved ${change.toFixed(3)}`);
  }
});

test("nothing snaps, even when reactions interrupt each other", () => {
  const c = new Character({ seed: 2 }), limit = (k: string) => (/^lid/.test(k) ? 0.62 : /^gaze/.test(k) ? 0.75 : 0.45);
  let before = copy(c.update(0));
  for (let i = 0; i < 60 * 40; i++) {
    if (i % 23 === 0) c.event(events[(i / 23) % events.length]!);
    if (i % 71 === 0) c.touch({ kind: "poke", x: 0.4, y: 0.3 });
    const now = copy(c.update(1 / 60));
    for (const k of CONTROLS) assert.ok(Math.abs(now.face[k] - before.face[k]) < limit(k), `${k} jumped ${(now.face[k] - before.face[k]).toFixed(2)} at frame ${i}`);
    for (const k of BODY) assert.ok(Math.abs(now.body[k] - before.body[k]) < 0.16, `${k} jumped ${(now.body[k] - before.body[k]).toFixed(2)} at frame ${i}`);
    before = now;
  }
});

test("regions peak at different times", () => {
  for (const emotion of five) {
    const c = new Character({ seed: 3 });
    run(c, 0.8);
    const base = copy(c.update(0)), half: Record<string, number> = {};
    c.feel(emotion);
    const end = (() => { const d = new Character({ seed: 3 }); run(d, 0.8); d.feel(emotion); return run(d, 0.75); })();
    for (let i = 1; i <= 45; i++) {
      const p = c.update(1 / 60);
      for (const k of CONTROLS) { const span = end.face[k] - base.face[k]; if (Math.abs(span) > 0.12 && !(k in half) && (p.face[k] - base.face[k]) / span > 0.5) half[k] = i / 60; }
    }
    const group = (re: RegExp) => { const v = Object.entries(half).filter(([k]) => re.test(k)).map(([, t]) => t); return v.length ? Math.min(...v) : null; };
    const times = [group(/^brow/), group(/^lidLow/), group(/^cheek/), group(/^corner/), group(/^jaw$/), group(/^gaze/)].filter((t): t is number => t !== null);
    assert.ok(times.length >= 3 && new Set(times).size >= 3, `${emotion}: ${JSON.stringify(half)}`);
  }
});

test("a held face is never frozen", () => {
  for (const emotion of five) {
    const c = new Character({ seed: 6 });
    c.feel(emotion); run(c, 1);
    let quiet = 0, before = copy(c.update(0));
    for (let i = 0; i < 60; i++) { const now = copy(c.update(1 / 60)); if (CONTROLS.every((k) => Math.abs(now.face[k] - before.face[k]) < 1e-4)) quiet++; before = now; }
    assert.equal(quiet, 0);
  }
});

test("he settles back to neutral on his own", () => {
  for (const emotion of five) {
    const c = new Character();
    c.feel(emotion); run(c, 5);
    assert.equal(c.state().emotion, "neutral");
    assert.equal(c.state().activity, "idle");
  }
});

test("a mistake never lowers his mood or makes him sad at the student", () => {
  const c = new Character();
  c.event({ name: "setDone" }); run(c, 4);
  const mood = c.state().mood;
  assert.equal(mood, "bright");
  for (let i = 0; i < 6; i++) { c.event({ name: "wrong" }); run(c, 0.9); assert.ok(["curiosity", "attentive", "encouraging"].includes(c.state().emotion)); run(c, 1.5); }
  assert.equal(c.state().mood, mood);
});

test("speed earns nothing extra", () => {
  const face = (name: "correct" | "correctFast") => { const c = new Character(); c.event({ name }); return run(c, 0.6); };
  assert.deepEqual(face("correct"), face("correctFast"));
});

test("a comeback is at least as big as any single right answer", () => {
  const c = new Character(), d = new Character();
  c.event({ name: "comeback" }); d.event({ name: "correct" });
  assert.equal(c.state().emotion, "surprised");
  assert.ok(c.state().intensity >= d.state().intensity);
  const seen = new Set<string>();
  for (let i = 0; i < 40; i++) { run(c, 0.1); seen.add(c.state().emotion); }
  assert.ok(seen.has("proud"));
});

test("the mouth follows the audio clock, not the frame count", () => {
  const track = (clock: () => number): SpeechTrack => ({ id: "t", duration: 1, clock, visemes: [{ at: 0, shape: "sil", weight: 1 }, { at: 0.3, shape: "aa", weight: 1 }, { at: 0.6, shape: "PP", weight: 1 }] });
  let audio = 0;
  const c = new Character();
  run(c, 0.5); c.say(track(() => audio));
  const closed = run(c, 0.4);
  audio = 0.4;
  const open = run(c, 0.2);
  assert.ok(closed.face.jaw < 0.1 && open.face.jaw > 0.4, `${closed.face.jaw} ${open.face.jaw}`);
  audio = 0.7;
  const shut = run(c, 0.2);
  assert.ok(shut.face.press > 0.5 && shut.face.jaw < 0.15);
  audio = 1.4;
  run(c, 0.4);
  assert.notEqual(c.state().activity, "speaking");
});

test("still shows the expression at once and then does not move", () => {
  const c = new Character({ motion: "still" });
  c.feel("happiness");
  const a = run(c, 0.1), b = run(c, 1);
  assert.ok(a.face.cornerUpL > 0.8);
  assert.deepEqual(a, b);
});

test("calm keeps the face and removes jumps", () => {
  const peak = (motion: "full" | "calm") => { const c = new Character({ motion }); c.event({ name: "setDone" }); let y = 0, smile = 0; for (let i = 0; i < 120; i++) { const p = c.update(1 / 60); y = Math.max(y, p.body.rootY); smile = Math.max(smile, p.face.cornerUpL); } return { y, smile }; };
  const full = peak("full"), calm = peak("calm");
  assert.ok(full.y > 0.15 && calm.y < 0.1, `${full.y} ${calm.y}`);
  assert.ok(calm.smile > 0.7);
});

test("frame rate does not change the performance", () => {
  const at = (fps: number) => { const c = new Character({ seed: 1 }); c.feel("excitement"); return run(c, 1, fps); };
  const a = at(30), b = at(120);
  for (const k of ["jaw", "browInL", "cheekL", "cornerUpR"] as const) assert.ok(Math.abs(a.face[k] - b.face[k]) < 0.12, `${k} ${a.face[k]} ${b.face[k]}`);
});

test("he falls asleep when left alone and wakes at a touch", () => {
  const c = new Character();
  run(c, 170, 20);
  assert.notEqual(c.state().activity, "sleep");
  run(c, 20, 20);
  assert.equal(c.state().activity, "sleep");
  c.touch({ kind: "poke", x: 0, y: 0 });
  assert.equal(c.state().activity, "reacting");
});

test("annoyance is a joke, and it always ends in a smile", () => {
  for (let seed = 1; seed <= 5; seed++) {
    const c = new Character({ seed });
    c.feel("annoyed");
    const p = run(c, 2.4);
    assert.ok(p.face.cornerUpL > 0.6 && p.face.cornerUpR > 0.6 && p.face.cheekL > 0.5, `${p.face.cornerUpL} ${p.face.cornerUpR}`);
  }
});

test("he sends the student back to their work, whichever side it is on", () => {
  const turn = (side: "left" | "right") => { const c = new Character(); c.setPlacement("window", side); c.feel("encouraging"); const p = run(c, 1.95); return [p.face.gazeX, p.body.headY]; };
  assert.ok(turn("right").every((v) => v > 0.05) && turn("left").every((v) => v < -0.05), JSON.stringify([turn("right"), turn("left")]));
});

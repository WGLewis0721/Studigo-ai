import assert from "node:assert/strict";
import test from "node:test";
import { Character } from "./character.ts";
import type { BodyPart, TouchInput } from "./contract.ts";
import { CONTROLS } from "./controls.ts";
import { EMOTIONS, response } from "./emotions.ts";
import { GESTURES } from "./gestures.ts";
import { random } from "./motion.ts";
import { LINES, POKES, REACTIONS, VersionPicker, type ReactionName } from "./personality.ts";
import { BODY, BONES, RigPose, bodyNeutral, boneIndex } from "./rig.ts";
import { lens, partAt } from "./view.ts";

const names = Object.keys(REACTIONS) as ReactionName[];
const run = (c: Character, seconds: number) => { let p = c.update(0); for (let i = 0; i < seconds * 60; i++) p = c.update(1 / 60); return { face: { ...p.face }, body: { ...p.body } }; };
const poke = (c: Character, part?: BodyPart, x = 0.2) => c.touch({ kind: "poke", x, y: 0.3, ...(part && { part }) });

test("his lines are short and kind", () => {
  for (const [id, text] of Object.entries(LINES)) {
    assert.ok(text.split(/\s+/).length <= 8, `${id} is too long`);
    assert.doesNotMatch(text, /[—–]|smart|fast|quick|hurry|finally|wrong|oh no|miss(ed)? you|disappoint|sad|easy/i, `${id}: ${text}`);
  }
});

test("every reaction uses faces, gestures and lines that exist", () => {
  for (const n of names) for (const { steps } of REACTIONS[n] as readonly { steps: readonly { emotion: string; gesture?: string }[] }[]) for (const s of steps) {
    assert.ok(s.emotion in EMOTIONS);
    if (s.gesture) assert.ok(s.gesture in GESTURES);
  }
  for (const g of Object.values(GESTURES)) for (const b of g.beats) for (const c of Object.keys(b.pose)) assert.ok(response(c as never).hz > 0);
});

test("he never reacts the same way twice in a row", () => {
  const picker = new VersionPicker(random(4));
  for (const n of names.filter((k) => REACTIONS[k].length > 1)) {
    const seen = Array.from({ length: 40 }, () => JSON.stringify(picker.pick(n).steps));
    seen.forEach((s, i) => { if (i) assert.notEqual(s, seen[i - 1], n); });
    assert.equal(new Set(seen).size, REACTIONS[n].length, `${n} never uses one of its versions`);
  }
});

test("the common moments have at least two versions", () => {
  for (const n of ["correct", "wrong", "comeback", "done", "cardGood", "cardMiss", "hello", "wake", "poke1"] as const) assert.ok(REACTIONS[n].length >= 2, n);
});

test("poking builds up to a flop, ends in a smile, and is forgotten", () => {
  const c = new Character({ seed: 9 }), seen: string[] = [];
  for (let i = 0; i < 4; i++) { poke(c); seen.push(c.state().emotion); if (i < 3) run(c, 1); }
  assert.ok(["happiness", "curiosity"].includes(seen[0]!));
  assert.deepEqual(seen.slice(1), ["surprised", "annoyed", "contentment"]);
  const down = run(c, 1.8);
  assert.ok(down.body.footLz > 0.1 && down.body.toeL < -0.6 && down.face.lidUpL > 0.8, "he lands on his bottom with his feet out in front");
  const up = run(c, 1.9);
  assert.ok(up.body.footLz < 0.04 && up.face.cornerUpL > 0.6, `${up.body.footLz} ${up.face.cornerUpL}`);
  run(c, 3); poke(c);
  assert.ok(["happiness", "curiosity"].includes(c.state().emotion), "it starts again from the first step");
});

test("a few quiet seconds and he is over it", () => {
  const c = new Character({ seed: 3 });
  poke(c); run(c, 1); poke(c); assert.equal(c.state().emotion, "surprised");
  run(c, POKES.forgets + 0.2); poke(c);
  assert.notEqual(c.state().emotion, "annoyed");
});

test("rapid taps push him about without racing to the flop", () => {
  const c = new Character({ seed: 5 });
  for (let i = 0; i < 6; i++) { poke(c); run(c, 0.09); }
  assert.ok(["happiness", "curiosity"].includes(c.state().emotion));
});

test("where he is touched changes what he does", () => {
  const line = (input: TouchInput) => { const c = new Character({ seed: 6 }); run(c, 0.5); c.touch(input); return { e: c.state().emotion, p: run(c, 0.45) }; };
  const head = line({ kind: "pet", x: 0, y: 0.6, part: "head" }), belly = line({ kind: "pet", x: 0, y: -0.2, part: "belly" }), tail = line({ kind: "poke", x: -0.8, y: 0, part: "tail" });
  assert.equal(head.e, "contentment");
  assert.ok(belly.e === "happiness" && belly.p.face.jaw > 0.35);
  assert.ok(tail.e === "surprised" && tail.p.body.headY < -0.2, "he looks at his tail");
  const flick = (x: number) => { const c = new Character({ seed: 6 }); poke(c, "ear", x); let l = 0, r = 0; for (let i = 0; i < 12; i++) { const { body } = c.update(1 / 60); l = Math.max(l, Math.abs(body.finTopL)); r = Math.max(r, Math.abs(body.finTopR)); } return l - r; };
  assert.ok(flick(0.5) > 0.05 && flick(-0.5) < -0.05, "the ear that was touched flicks");
});

test("he was not asleep", () => {
  const c = new Character({ seed: 8 });
  for (let i = 0; i < 190 * 20; i++) c.update(1 / 20);
  assert.equal(c.state().activity, "sleep");
  poke(c);
  assert.equal(c.state().emotion, "surprised");
  assert.equal(c.state().line, null, "first the gasp");
  run(c, 1.3);
  assert.match(c.state().line!.text, /awake|resting/);
  assert.equal(c.state().emotion, "happiness");
});

test("typing wakes him without a show, and a right answer in his sleep still counts", () => {
  const c = new Character({ seed: 8 }), d = new Character({ seed: 8 });
  for (let i = 0; i < 190 * 20; i++) { c.update(1 / 20); d.update(1 / 20); }
  c.working(true); assert.equal(c.state().activity, "idle"); assert.equal(c.state().line, null);
  d.event({ name: "correct" }); assert.equal(d.state().streak, 1); assert.ok(["happiness", "excitement"].includes(d.state().emotion));
});

test("three misses in a row and he stays close", () => {
  const c = new Character({ seed: 2 });
  for (let i = 0; i < 3; i++) { c.event({ name: "wrong" }); run(c, 0.9); }
  assert.equal(c.state().emotion, "encouraging");
  assert.equal(c.state().line!.id, "stay");
  c.event({ name: "correct" }); c.event({ name: "wrong" });
  assert.notEqual(c.state().line?.id, "stay");
});

test("common lines are rare, and big ones are not", () => {
  let spoken = 0;
  for (let seed = 1; seed <= 90; seed++) { const c = new Character({ seed }); c.event({ name: "correct" }); if (c.state().line) spoken++; c.event({ name: "comeback" }); run(c, 0.8); assert.ok(c.state().line); }
  assert.ok(spoken > 12 && spoken < 50, `${spoken} of 90`);
});

test("fifty random ways to interrupt him, and nothing snaps", () => {
  const rand = random(77), parts: (BodyPart | undefined)[] = ["head", "ear", "belly", "tail", undefined];
  for (let n = 0; n < 50; n++) {
    const c = new Character({ seed: n + 1, motion: "full" });
    let before: Record<string, number> = { ...c.update(0).face, ...c.update(0).body };
    let next = 0.2;
    for (let i = 0; i < 60 * 8; i++) {
      if (i / 60 > next) {
        next = i / 60 + 0.12 + rand() * 1.1;
        const k = rand(), part = parts[Math.floor(rand() * 5)], x = rand() * 2 - 1;
        if (k < 0.45) c.event([{ name: "correct" }, { name: "wrong" }, { name: "comeback" }, { name: "setDone" }, { name: "hintOpened" }, { name: "sessionReturn" }, { name: "stall", level: 2 }, { name: "cardMiss" }][Math.floor(rand() * 8)] as never);
        else if (k < 0.75) poke(c, part, x);
        else if (k < 0.85) c.touch({ kind: "pet", x, y: 0.3, ...(part && { part }) });
        else if (k < 0.92) c.look({ x, y: 0.2 });
        else c.thinking(rand() < 0.5);
      }
      const p = c.update(1 / 60), now: Record<string, number> = { ...p.face, ...p.body };
      for (const k of [...CONTROLS, ...BODY]) {
        const limit = /^lid/.test(k) ? 0.62 : /^gaze/.test(k) ? 0.8 : (CONTROLS as readonly string[]).includes(k) ? 0.45 : 0.18;
        assert.ok(Math.abs(now[k]! - before[k]!) < limit, `sequence ${n}: ${k} jumped ${(now[k]! - before[k]!).toFixed(2)} at ${(i / 60).toFixed(2)} s`);
      }
      before = now;
    }
  }
});

test("raising his tail raises it, and the floor holds everything up", () => {
  const rig = new RigPose(), flame = boneIndex("flame"), height = (o: object) => { rig.solve({ ...bodyNeutral(), ...o }); const m = rig.matrices(), [x, y, z] = BONES[flame]!.at; return m[flame * 12 + 4]! * x + m[flame * 12 + 5]! * y + m[flame * 12 + 6]! * z + m[flame * 12 + 7]!; };
  const rest = height({});
  assert.ok(height({ tailLift: 0.4 }) > rest + 0.1);
  assert.ok(height({ tailLift: -2 }) > 0.04, "a dropped tail rests on the floor");
});

test("the renderer can tell which part was touched", () => {
  const rig = new RigPose();
  rig.solve(bodyNeutral());
  const camera = lens({ at: [-0.05, 0.92, 0.1], yaw: 0, pitch: 0.06, distance: 6.4, fov: 20 }, 1).matrix, bones = rig.matrices();
  const at = (x: number, y: number) => partAt(camera, bones, 1, x, y);
  assert.equal(at(0.04, 0.25), "head");
  assert.equal(at(0.04, -0.28), "belly");
  assert.equal(at(0.32, 0.5), "ear");
  assert.equal(at(-0.47, -0.13), "tail");
  assert.equal(at(0.9, 0.9), null);
});

import assert from "node:assert/strict";
import test from "node:test";
import { Character } from "./character.ts";
import { CONTROLS } from "./controls.ts";
import { response } from "./emotions.ts";
import { HABITS, IDLE, mirrored, type Habit } from "./idle.ts";
import { BODY } from "./rig.ts";

/** Lets time pass and notes when each habit starts. */
function watch(c: Character, seconds: number, each?: (t: number) => void) {
  const seen: { habit: Habit; at: number }[] = [];
  let last: Habit | null = null;
  for (let i = 0; i < seconds * 30; i++) {
    c.update(1 / 30); each?.(i / 30);
    const { habit } = c.state();
    if (habit && habit !== last) seen.push({ habit, at: i / 30 });
    last = habit;
  }
  return seen;
}

test("every channel a habit names has a timing, and every habit ends where it began", () => {
  for (const [name, { beats }] of Object.entries(HABITS)) {
    const end: Record<string, number> = {};
    for (const b of beats) for (const [k, v] of Object.entries(b.pose)) { assert.ok(response(k as never).hz > 0); end[k] = v!; }
    for (const k of ["rootY", "hipsY", "hipsX", "headY", "gazeX", "tailLift", "handLy", "handRy"]) assert.equal(end[k] ?? 0, 0, `${name} leaves ${k} at ${end[k]}`);
  }
});

test("habits start after a few seconds and none comes round again within a minute", () => {
  for (let seed = 1; seed <= 25; seed++) {
    const seen = watch(new Character({ seed }), 175);
    assert.ok(seen.length >= 9, `seed ${seed} did only ${seen.length}`);
    assert.ok(seen[0]!.at >= IDLE.habitsFrom - 0.1 && seen[0]!.at <= 11, `first at ${seen[0]!.at}`);
    seen.forEach((a, i) => {
      const again = seen.slice(i + 1).find((b) => b.habit === a.habit);
      if (again) assert.ok(again.at - a.at > 60, `seed ${seed}: ${a.habit} after ${(again.at - a.at).toFixed(0)} s`);
      const next = seen[i + 1];
      // leaning in at a minute counts as something happening
      const from = next && a.at < IDLE.leanAt && next.at > IDLE.leanAt ? Math.max(a.at, IDLE.leanAt) : a.at;
      if (next) assert.ok(next.at - a.at >= 8 && next.at - from < 18, `seed ${seed}: gap ${next.at - from}`);
    });
  }
});

test("two students do not see the same order", () => {
  const order = (seed: number) => watch(new Character({ seed }), 100).map((h) => h.habit).join();
  assert.ok(new Set([1, 2, 3, 4, 5, 6].map(order)).size >= 5);
});

test("he leans in at a minute, sleeps at three, and any touch wakes him", () => {
  const c = new Character({ seed: 4 }), when: Record<string, number> = {};
  watch(c, 190, (t) => { when[c.state().activity] ??= t; });
  assert.ok(Math.abs(when.lean! - 60) < 5, `lean ${when.lean}`);
  assert.ok(Math.abs(when.sleep! - 180) < 5, `sleep ${when.sleep}`);
  c.touch({ kind: "pet", x: 0, y: 0.4 });
  assert.equal(c.state().activity, "reacting");
});

test("beside a student who is working he reads along and breathes, and nothing more", () => {
  for (let seed = 1; seed <= 12; seed++) {
    const c = new Character({ seed });
    c.working(true);
    const seen = watch(c, 58);
    assert.ok(seen.length >= 3 && seen.length <= 5, `seed ${seed} did ${seen.length}`);
    assert.ok(seen.every((h) => HABITS[h.habit].company), seen.map((h) => h.habit).join());
    c.working(false);
    const after = watch(c, 40);
    assert.ok(after.length >= 1 && after.every((h) => !HABITS[h.habit].company), after.map((h) => h.habit).join());
  }
});

test("what he does beside them is small: no hands, no feet, no sound, and his head hardly turns", () => {
  const most = { headX: 0.06, headY: 0.1, headZ: 0.08, neckY: 0.05, neckX: 0.03, chestX: 0.08, chestZ: 0.04, hipsX: 0.02, hipsRoll: 0.05, stretch: 0.02 } as Record<string, number>;
  for (const [name, { beats, company, size }] of Object.entries(HABITS)) {
    if (!company) continue;
    assert.equal(size, "small", name);
    for (const { pose } of beats) for (const [k, v] of Object.entries(pose)) {
      assert.ok(!/^(hand|foot|toe|curl|thumb|fan|wrist|elbow|root|hipsY|jaw)/.test(k), `${name} moves ${k}`);
      if (k in most) assert.ok(Math.abs(v!) <= most[k]!, `${name}: ${k} ${v}`);
    }
  }
  assert.equal(watch((() => { const c = new Character({ seed: 5, motion: "calm" }); c.working(true); return c; })(), 58).length, 0);
});

test("he stays up with a student who is still working after three minutes", () => {
  const c = new Character({ seed: 4 });
  c.working(true);
  watch(c, 400);
  assert.notEqual(c.state().activity, "sleep");
  watch(c, 30);
  assert.equal(c.state().activity, "sleep");
});

test("a habit stops the moment something happens", () => {
  for (const act of [(c: Character) => c.touch({ kind: "poke", x: 0.3, y: 0.2 }), (c: Character) => c.event({ name: "correct" }), (c: Character) => c.look({ x: 0.5, y: 0 }), (c: Character) => c.working(true)]) {
    const c = new Character({ seed: 8 });
    while (!c.state().habit) c.update(1 / 30);
    c.update(0.1); act(c);
    assert.equal(c.state().habit, null);
  }
});

test("calm keeps to small habits and still has none", () => {
  const calm = watch(new Character({ seed: 3, motion: "calm" }), 120);
  assert.ok(calm.length > 3 && calm.every((h) => HABITS[h.habit].size === "small"));
  assert.equal(watch(new Character({ seed: 3, motion: "still" }), 60).length, 0);
});

test("his eyes start every turn of his head", () => {
  for (const [name, { beats }] of Object.entries(HABITS)) for (const flip of [false, true]) {
    const first = (re: RegExp, size: number) => Math.min(...beats.flatMap((b) => Object.entries(flip ? mirrored(b.pose) : b.pose).filter(([k, v]) => re.test(k) && Math.abs(v!) >= size).map(([k]) => b.at + response(k as never).delay)));
    const head = first(/^headY$/, 0.12);
    if (name !== "stretch" && Number.isFinite(head)) assert.ok(first(/^gaze/, 0.2) < head, `${name}: eyes ${first(/^gaze/, 0.2)}, head ${head}`);
  }
});

for (const work of [false, true]) test(`nothing jumps in three minutes of ${work ? "keeping a student company" : "idling"}`, () => {
  const c = new Character({ seed: 12 }); c.working(work);
  const size = { ...c.update(0).face, ...c.update(0).body };
  let before = { ...size };
  for (let i = 0; i < 60 * 175; i++) {
    const p = c.update(1 / 60), now = { ...p.face, ...p.body };
    for (const k of [...CONTROLS, ...BODY]) { const limit = /^lid/.test(k) ? 0.4 : /^gaze/.test(k) ? 0.75 : /^nose/.test(k) ? 0.3 : 0.16; assert.ok(Math.abs(now[k] - before[k]) < limit, `${k} jumped ${(now[k] - before[k]).toFixed(2)} at ${(i / 60).toFixed(1)} s`); }
    before = now;
  }
});

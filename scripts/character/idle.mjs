// Watches him idle for three minutes and reports what he does, and any frame where a part of him jumps.
//   node scripts/character/idle.mjs [seed]
import { BONES, Character, RigPose, boneIndex } from "../../packages/character/src/index.ts";

const seed = Number(process.argv[2] ?? 3), c = new Character({ seed }), rig = new RigPose(), FPS = 60, SECONDS = 178;
const POINTS = { head: "crest", "left hand": "handL", "right hand": "handR", "tail tip": "flame", "left fin": "finTopL", "right fin": "finTopR", hips: "belly" };
const path = Object.fromEntries(Object.keys(POINTS).map((k) => [k, []])), did = [];
let habit = null, activity = "idle", moving = 0, last = null;
for (let i = 0; i < SECONDS * FPS; i++) {
  const p = c.update(1 / FPS), s = c.state(), m = (rig.solve(p.body), rig.matrices());
  if (s.habit && s.habit !== habit) did.push(`${(i / FPS).toFixed(1)} s ${s.habit}`);
  if (s.activity !== activity) did.push(`${(i / FPS).toFixed(1)} s ${s.activity}`);
  habit = s.habit; activity = s.activity;
  for (const [name, bone] of Object.entries(POINTS)) { const o = boneIndex(bone) * 12, [x, y, z] = BONES[boneIndex(bone)].at; path[name].push([0, 1, 2].map((a) => m[o + a * 4] * x + m[o + a * 4 + 1] * y + m[o + a * 4 + 2] * z + m[o + a * 4 + 3])); }
  const face = Object.values(p.face); if (last && face.some((v, k) => Math.abs(v - last[k]) > 1e-4)) moving++; last = face;
}
console.log(did.join("\n"));
let worst = 0;
for (const [name, at] of Object.entries(path)) {
  const step = at.slice(1).map((p, i) => Math.hypot(...p.map((x, a) => x - at[i][a])));
  let top = 0, when = 0;
  // a snap reaches its top speed in one frame. Anything with weight needs a few
  for (let i = 1; i < step.length; i++) {
    const peak = Math.max(...step.slice(Math.max(0, i - 15), i + 16)), gain = Math.abs(step[i] - step[i - 1]) / peak;
    if (peak > 0.002 && gain > top) { top = gain; when = i / FPS; }
  }
  worst = Math.max(worst, top);
  console.log(`${name.padEnd(11)} gains at most ${(top * 100).toFixed(0)}% of its speed in one frame, at ${when.toFixed(1)} s. Fastest ${(Math.max(...step) * FPS).toFixed(2)} a second`);
}
console.log(`face moving in ${((100 * moving) / (SECONDS * FPS - 1)).toFixed(1)}% of frames`);
if (worst > 0.6) { console.error("A part of him jumped."); process.exitCode = 1; }

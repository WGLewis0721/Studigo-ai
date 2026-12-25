// Finds hands that sink into him, which a clip from one side can hide.
//   node scripts/character/contact.mjs [part/parts]
import { readFileSync } from "node:fs";
import { BONES, Character, EMOTIONS, FaceSolver, HABITS, REACTIONS, RigPose, STANCES, boneIndex, decodeFace, readGlb } from "../../packages/character/src/index.ts";

const load = (name) => { const f = readFileSync(new URL(`../../apps/web/public/mascot/character/${name}`, import.meta.url)); return f.buffer.slice(f.byteOffset, f.byteOffset + f.length); };
const file = load("studigo.glb"), glb = readGlb(file), solver = new FaceSolver(decodeFace(load("studigo-face.bin"))), rig = new RigPose();
const node = JSON.parse(new TextDecoder().decode(new Uint8Array(file, 20, new DataView(file).getUint32(12, true)))).nodes.find((n) => n.mesh !== undefined);

const read = ({ data, stride, size, type, normalized, count }) => {
  const v = new DataView(data.buffer, data.byteOffset), out = new Float32Array(count * size);
  const [width, get, top] = { 5120: [1, "getInt8", 127], 5121: [1, "getUint8", 255], 5122: [2, "getInt16", 32767], 5123: [2, "getUint16", 65535], 5126: [4, "getFloat32", 1] }[type];
  for (let i = 0; i < count; i++) for (let k = 0; k < size; k++) out[i * size + k] = v[get](i * stride + k * width, true) / (normalized ? top : 1);
  return out;
};
const { attributes: A } = glb, raw = read(A.POSITION), joint = read(A.JOINTS_0), weight = read(A.WEIGHTS_0), n = A.POSITION.count;
// positions are stored as whole numbers, and the first joint's bind matrix holds the scale that undoes it
const bind = glb.bind, unit = bind[0], shift = [0, 1, 2].map((k) => bind[12 + k] + BONES[boneIndex(glb.joints[0])].at[k]);
export const rest = raw.map((x, i) => x * unit + shift[i % 3]);
const names = glb.joints.map((j) => boneIndex(j));
const fingers = (S) => ["index", "middle", "ring", "thumb"].flatMap((f) => [`${f}${S}`, `${f}Tip${S}`]), arm = { L: ["foreL", "handL"].map(boneIndex), R: ["foreR", "handR"].map(boneIndex) }, limb = new Set(["L", "R"].flatMap((S) => [`arm${S}`, `fore${S}`, `hand${S}`, ...fingers(S)]).map(boneIndex));
const share = (i, set) => { let w = 0; for (let k = 0; k < 4; k++) if (set.has(names[joint[i * 4 + k]])) w += weight[i * 4 + k]; return w; };
export const hand = Object.fromEntries(["L", "R"].map((S) => { const set = new Set([`hand${S}`, ...fingers(S)].map(boneIndex)); return [S, Array.from({ length: n }, (_, i) => i).filter((i) => share(i, set) > 0.9)]; }));
export const isLimb = Array.from({ length: n }, (_, i) => share(i, limb) > 0.05);
export const solid = []; for (let t = 0; t < glb.index.length; t += 3) if (![0, 1, 2].some((k) => isLimb[glb.index[t + k]])) solid.push(glb.index[t], glb.index[t + 1], glb.index[t + 2]);

const place = (m, b, x, y, z, w, out, o) => { for (let a = 0; a < 3; a++) out[o + a] += w * (m[b * 12 + a * 4] * x + m[b * 12 + a * 4 + 1] * y + m[b * 12 + a * 4 + 2] * z + m[b * 12 + a * 4 + 3]); };
export function pose(p) {
  rig.solve(p.body); const m = rig.matrices(), body = new Float32Array(n * 3), head = boneIndex("head");
  for (let i = 0; i < n; i++) for (let k = 0; k < 4; k++) if (weight[i * 4 + k]) place(m, names[joint[i * 4 + k]], rest[i * 3], rest[i * 3 + 1], rest[i * 3 + 2], weight[i * 4 + k], body, i * 3);
  solver.solve(p.face);
  const face = new Float32Array(solver.skinCount * 3);
  for (let i = 0; i < solver.skinCount; i++) place(m, head, solver.position[i * 3], solver.position[i * 3 + 1], solver.position[i * 3 + 2], 1, face, i * 3);
  return { body, face };
}
const faceTri = solver.index.filter((_, t, all) => { const s = t - (t % 3); return all[s] < solver.skinCount && all[s + 1] < solver.skinCount && all[s + 2] < solver.skinCount; });

/** How many times the surface wraps a point: about 1 inside, about 0 outside. Works on surfaces with holes. */
function wraps(P, T, x, y, z) {
  let total = 0;
  for (let t = 0; t < T.length; t += 3) {
    const a = T[t] * 3, b = T[t + 1] * 3, c = T[t + 2] * 3;
    const ax = P[a] - x, ay = P[a + 1] - y, az = P[a + 2] - z, bx = P[b] - x, by = P[b + 1] - y, bz = P[b + 2] - z, cx = P[c] - x, cy = P[c + 1] - y, cz = P[c + 2] - z;
    const la = Math.sqrt(ax * ax + ay * ay + az * az), lb = Math.sqrt(bx * bx + by * by + bz * bz), lc = Math.sqrt(cx * cx + cy * cy + cz * cz);
    total += Math.atan2(ax * (by * cz - bz * cy) + ay * (bz * cx - bx * cz) + az * (bx * cy - by * cx), la * lb * lc + (ax * bx + ay * by + az * bz) * lc + (bx * cx + by * cy + bz * cz) * la + (cx * ax + cy * ay + cz * az) * lb);
  }
  return total / (2 * Math.PI);
}
/** Share of the hand that is inside his head, neck or chest, from points spread over palm and fingers. */
export function buried(shape, S, points = 60) {
  const step = Math.max(1, Math.floor(hand[S].length / points));
  let inside = 0, count = 0;
  for (let q = 0; q < hand[S].length; q += step) {
    const i = hand[S][q] * 3, x = shape.body[i], y = shape.body[i + 1], z = shape.body[i + 2];
    count++; if (wraps(shape.body, solid, x, y, z) + wraps(shape.face, faceTri, x, y, z) > 0.5) inside++;
  }
  return inside / count;
}

/** How far the lowest part of him is under the floor. */
export const sunk = (shape) => { let low = 0; for (let i = 1; i < shape.body.length; i += 3) if (shape.body[i] < low) low = shape.body[i]; return -low; };
const LIMIT = { hand: 0.1, floor: 0.035 };

if (process.argv[1]?.endsWith("contact.mjs")) {
  // every face, every habit, and every version of every reaction. "2/3" runs the second third of them.
  const [part, parts] = (process.argv[2] ?? "1/1").split("/").map(Number);
  const list = [
    ...Object.keys(EMOTIONS).map((e) => [e, 2.6, (c) => c.feel(e)]),
    ...Object.entries(REACTIONS).flatMap(([name, all]) => all.map((v, i) => [`${name} ${i + 1}`, v.steps.some((s) => s.gesture === "flop") ? 4.6 : 1 + v.steps.reduce((t, s) => t + (s.for ?? 1.6), 0), (c) => { c.versions = { pick: () => ({ ...v, spoken: true }) }; c.react(name); }])),
    ...Object.keys(HABITS).map((h) => [`habit ${h}`, HABITS[h].hold, (c) => { c.picker = { next: () => h }; c.nextHabit = c.t; }]),
    ...STANCES.map((_, i) => [`stance ${i + 1}`, 5, (c) => { c.stood = i; const pick = c.stand; c.stand = () => { c.stand = pick; c.rand = () => 0.99; c.stood = -1; const before = c.rand; let n = 0; c.rand = () => (n++ === 1 ? (i + 0.5) / STANCES.length : 0.99); c.stand(); c.rand = before; c.nextStanding = c.t + 99; }; c.stand(); }]),
  ].filter((_, i) => i % parts === part - 1);
  let failed = 0;
  for (const [name, seconds, act] of list) {
    const c = new Character({ seed: 3, motion: "full" }); for (let i = 0; i < 60; i++) c.update(1 / 60);
    act(c); let worst = 0, when = 0, which = "", floor = 0, floorAt = 0;
    for (let f = 0; f < seconds * 60; f++) {
      const p = c.update(1 / 60); if (f % 10) continue;
      const s = pose(p), under = sunk(s); if (under > floor) { floor = under; floorAt = f / 60; }
      for (const S of ["L", "R"]) { const b = buried(s, S); if (b > worst) { worst = b; when = f / 60; which = S; } }
    }
    const bad = worst > LIMIT.hand || floor > LIMIT.floor; failed += bad;
    console.log(`${bad ? "FAIL" : "ok  "} ${name.padEnd(18)} hand ${which || "-"} ${(worst * 100).toFixed(0).padStart(3)}% inside at ${when.toFixed(2)} s   floor ${(floor * 100).toFixed(1)} cm at ${floorAt.toFixed(2)} s`);
  }
  if (failed) process.exitCode = 1;
}

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { CONTROLS, LIMITS, neutral, type Control } from "./controls.ts";
import { decodeFace } from "./face-data.ts";
import { EYE, FaceSolver } from "./face.ts";
import { readGlb } from "./glb.ts";
import { random } from "./motion.ts";
import { BONES, RigPose, bodyNeutral, boneIndex } from "./rig.ts";

const asset = (name: string) => { const b = readFileSync(new URL(`../../../apps/web/public/mascot/character/${name}`, import.meta.url)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer; };
const data = decodeFace(asset("studigo-face.bin"));
const solver = new FaceSolver(data);
const posed = (c: Partial<Record<Control, number>>) => { solver.solve({ ...neutral(), ...c }); return solver.position.slice(0, data.count * 3); };
const rest = posed({});
/** How far each skin vertex moved, split by where it sits on the face. */
const moved = (c: Partial<Record<Control, number>>) => {
  const p = posed(c), out = { brow: 0, mouth: 0, left: 0, right: 0, lid: 0 };
  for (let i = 0; i < data.count; i++) {
    const d = Math.hypot(p[i * 3]! - rest[i * 3]!, p[i * 3 + 1]! - rest[i * 3 + 1]!, p[i * 3 + 2]! - rest[i * 3 + 2]!), a = data.map[i * 3]!, e = data.map[i * 3 + 1]!;
    if (e > 0.42) out.brow = Math.max(out.brow, d);
    if (e < -0.15 && Math.abs(a) < 0.5) out.mouth = Math.max(out.mouth, d);
    if (a > 0.12) out.left = Math.max(out.left, d);
    if (a < -0.12) out.right = Math.max(out.right, d);
  }
  return out;
};

test("every control at both ends of its range gives finite geometry", () => {
  for (const c of CONTROLS) for (const v of LIMITS[c]) {
    solver.solve({ ...neutral(), [c]: v });
    assert.ok(solver.position.every(Number.isFinite) && solver.normal.every(Number.isFinite), `${c} at ${v}`);
  }
});

test("wild input is clamped, never a broken mesh", () => {
  const next = random(9);
  for (let k = 0; k < 60; k++) {
    solver.solve(Object.fromEntries(CONTROLS.map((c) => [c, k === 0 ? NaN : (next() * 2 - 1) * 5])) as never);
    for (let i = 0; i < solver.position.length; i += 3) assert.ok(Math.hypot(solver.position[i]!, solver.position[i + 1]! - 1.17, solver.position[i + 2]! - 0.25) < 0.75);
  }
});

test("brows, mouth and each side move on their own", () => {
  const brow = moved({ browInL: 1, browMidL: 1, browOutL: 1 });
  assert.ok(brow.brow > 0.01 && brow.mouth < 0.001 && brow.right < 0.004, JSON.stringify(brow));
  const jaw = moved({ jaw: 1 });
  assert.ok(jaw.mouth > 0.05 && jaw.brow < 0.001, JSON.stringify(jaw));
  const corner = moved({ cornerUpR: 1 });
  assert.ok(corner.right > 0.02 && corner.left < 0.004, JSON.stringify(corner));
});

test("the face stays joined to the body along its border", () => {
  const shapes: Partial<Record<Control, number>>[] = [
    { jaw: 1, browMidL: 1.2, browMidR: 1.2, cornerOutL: 1.1, cornerOutR: 1.1, cheekL: 1, cheekR: 1 },
    { jaw: 1.08, pucker: 0.5, cornerOutL: -1, cornerOutR: -1 },
    { pucker: 1, puffL: 1, puffR: 1 },
  ];
  for (const shape of shapes) { const p = posed(shape); for (let i = 0; i < data.border * 3; i++) assert.ok(Math.abs(p[i]! - rest[i]!) < 1e-6, JSON.stringify(shape)); }
});

test("no gap shows at the corners of an open mouth", () => {
  const { lipUp, lipLow } = solver.parts, end = lipUp.cols - 1, joined = new Set<string>();
  for (let t = 0; t < solver.index.length; t += 3) for (let k = 0; k < 3; k++) { const p = solver.index[t + k]!, q = solver.index[t + ((k + 1) % 3)]!; joined.add(p < q ? `${p}-${q}` : `${q}-${p}`); }
  for (const q of [0, end]) for (let r = 0; r < lipUp.rows; r++) assert.ok(joined.has(`${lipUp.start + r * lipUp.cols + q}-${lipLow.start + r * lipLow.cols + q}`), `row ${r}, column ${q}`);
});

test("lids close fully and ride outside the eyeball", () => {
  const next = random(4);
  for (let k = 0; k < 40; k++) {
    solver.solve({ ...neutral(), ...Object.fromEntries(CONTROLS.filter((c) => /^(lid|cheek|brow)/.test(c)).map((c) => { const [a, b] = LIMITS[c]; return [c, a + (b - a) * next()]; })) });
    for (const eye of solver.lidGap()) assert.ok(eye.every((g) => g >= 0));
  }
  solver.solve({ ...neutral(), lidUpL: 1, lidUpR: 1 });
  for (const eye of solver.lidGap()) assert.ok(Math.max(...eye) < 0.02, "shut");
  solver.solve(neutral());
  for (const eye of solver.lidGap()) assert.ok(Math.max(...eye) > 0.4, "open");
});

test("lips never pass through each other", () => {
  const next = random(12);
  for (let k = 0; k < 60; k++) {
    const p = posed(Object.fromEntries(CONTROLS.filter((c) => /^(jaw|corner|lip|mouth|puck|press|puff)/.test(c)).map((c) => { const [a, b] = LIMITS[c]; return [c, a + (b - a) * next()]; })));
    for (let q = 1; q < data.mid.length - 1; q++) {
      const [up, low] = [data.mid[q]! * 3, data.midlow[q]! * 3].map((i) => Math.asin((p[i + 1]! - 1.17) / Math.hypot(p[i]!, p[i + 1]! - 1.17, p[i + 2]! - 0.25)));
      assert.ok(up! - low! > -1e-4);
    }
  }
});

test("the shipped body matches the rig", () => {
  const body = readGlb(asset("studigo.glb"));
  assert.deepEqual(body.joints, BONES.map((b) => b.name));
  assert.equal(body.bind.length, BONES.length * 16);
  assert.deepEqual(body.images.map((i) => i.mime), ["image/webp", "image/webp", "image/webp"], "colour, relief and embroidery");
  const w = body.attributes.WEIGHTS_0!;
  for (let i = 0; i < w.count; i += 97) assert.equal(w.data[i * 4]! + w.data[i * 4 + 1]! + w.data[i * 4 + 2]! + w.data[i * 4 + 3]!, 255);
});

test("feet stay planted while he crouches and leans", () => {
  const rig = new RigPose(), foot = (m: Float32Array, name: string) => { const [x, y, z] = BONES[boneIndex(name)]!.at, o = boneIndex(name) * 12; return [0, 1, 2].map((r) => m[o + r * 4]! * x + m[o + r * 4 + 1]! * y + m[o + r * 4 + 2]! * z + m[o + r * 4 + 3]!); };
  for (const pose of [{ hipsY: -0.08 }, { hipsX: 0.03, hipsRoll: 0.08 }, { hipsZ: 0.03, hipsPitch: 0.1, hipsY: -0.04 }]) {
    rig.solve({ ...bodyNeutral(), ...pose });
    const m = rig.matrices();
    for (const name of ["footL", "footR"]) foot(m, name).forEach((v, k) => assert.ok(Math.abs(v - BONES[boneIndex(name)]!.at[k]!) < 0.004, `${name} ${JSON.stringify(pose)}`));
  }
});

test("the eyeball constant matches the asset", () => {
  const rim = [...data.rimL].map((i) => data.map[i * 3]!);
  assert.ok(Math.min(...rim) < EYE.x * 4 && Math.max(...rim) > 0.6);
});

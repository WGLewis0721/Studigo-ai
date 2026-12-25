import assert from "node:assert/strict";
import test from "node:test";
import { Pace, noGraphicsCard } from "../components/companion/pace.ts";

/** Runs frames until time is up. Returns the second he gave up, or null. */
function run(pace: Pace, seconds: number, gap: (at: number, frame: number) => number): number | null {
  let at = 0;
  for (let frame = 0; at < seconds; frame += 1) { const next = gap(at, frame); at += next; if (!pace.keepsUp(next)) return at; }
  return null;
}
const jitter = (frame: number) => Math.sin(frame * 12.9898) * 0.003;

test("standing still at half the frames of a common screen is not slow", () => {
  const pace = new Pace(2);
  assert.equal(run(pace, 300, (_at, frame) => 1 / 30 + jitter(frame)), null);
  assert.equal(pace.sharpness, 2);
});

test("a page that is busy when he appears, or freezes once, costs him nothing", () => {
  const pace = new Pace(2);
  assert.equal(run(pace, 30, (at) => at < 1.4 ? 0.2 : 1 / 60), null);
  assert.equal(run(pace, 30, (_at, frame) => frame === 400 ? 2.5 : 1 / 60), null);
  assert.equal(pace.sharpness, 2);
});

test("a rough patch makes him softer and he stays", () => {
  const pace = new Pace(2);
  assert.equal(run(pace, 60, (at) => at > 5 && at < 9 ? 1 / 15 : 1 / 60), null);
  assert.ok(pace.sharpness < 2 && pace.sharpness >= 1, String(pace.sharpness));
});

test("a device that can't keep up gets softer first, then the drawing", () => {
  const steady = new Pace(2), gone = run(steady, 60, () => 1 / 14);
  assert.ok(gone !== null && gone > 8 && gone < 16, String(gone));
  assert.equal(steady.sharpness, 0.75);
  const hopeless = run(new Pace(2), 60, () => 0.25);
  assert.ok(hopeless !== null && hopeless < 8, String(hopeless));
});

test("a device that all but stops while he is drawn is let go within a few frames, however long they are", () => {
  for (const [frame, within] of [[2, 6.1], [1, 3.1], [0.5, 3.1], [0.3, 3.1]] as const) {
    const gone = run(new Pace(2), 60, () => frame);
    assert.ok(gone !== null && gone <= within, `${frame} s a frame: ${gone}`);
  }
  // a page can freeze twice in a row, and more than once, without that being his doing
  assert.equal(run(new Pace(2), 40, (_at, frame) => frame % 300 < 2 ? 2.5 : 1 / 60), null);
});

test("quick frames between the long ones do not hide that the page is stuck", () => {
  // measured on a computer with no graphics card: a long frame, then a quick one, over and over
  for (const [long, quick, within] of [[3, 0.1, 12.5], [8, 0.15, 25], [0.97, 0.17, 6], [0.5, 0.2, 6]] as const) {
    const gone = run(new Pace(1), 90, (_at, frame) => frame % 2 ? quick : long);
    assert.ok(gone !== null && gone <= within, `${long} s then ${quick} s: ${gone}`);
  }
  // a long pause now and then, with smooth time between, is the page and not him
  assert.equal(run(new Pace(2), 120, (_at, frame) => frame % 200 === 0 ? 3 : 1 / 60), null);
});

test("a computer that draws on its processor is known by the name it gives", () => {
  for (const name of ["ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)", "llvmpipe (LLVM 15.0.7, 256 bits)", "ANGLE (Microsoft, Microsoft Basic Render Driver (0x0000008C) Direct3D11 vs_5_0 ps_5_0, D3D11)", "Mesa/X.org, softpipe", "Apple Software Renderer"]) assert.ok(noGraphicsCard(name), name);
  for (const name of ["ANGLE (Intel, Intel(R) Iris(R) Xe Graphics (0x000046A8) Direct3D11 vs_5_0 ps_5_0, D3D11)", "Apple GPU", "Adreno (TM) 740", "Mali-G78", "PowerVR Rogue GE8320", "ANGLE (NVIDIA, NVIDIA GeForce RTX 4090)", "", null]) assert.ok(!noGraphicsCard(name), String(name));
});

test("coming back to the screen starts over", () => {
  const pace = new Pace(1);
  run(pace, 2.4, () => 1 / 14); pace.settle();
  assert.equal(run(pace, 20, () => 1 / 60), null);
  assert.equal(pace.sharpness, 1);
});

// Writes the skin of his face at rest and at the ends of what moves near his forehead, so gear can be fitted to all of it.
//   node scripts/character/head.mts <out.json>
import fs from "node:fs";
import { FaceSolver } from "../../packages/character/src/face.ts";
import { decodeFace } from "../../packages/character/src/face-data.ts";
import { neutral, type Control } from "../../packages/character/src/controls.ts";

const raw = fs.readFileSync(new URL("../../apps/web/public/mascot/character/studigo-face.bin", import.meta.url));
const face = new FaceSolver(decodeFace(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength) as ArrayBuffer));
const both = (names: string[], v: number) => Object.fromEntries(names.flatMap((n) => ["L", "R"].map((s) => [n + s, v]))) as Partial<Record<Control, number>>;
const poses = { rest: {}, up: both(["browIn", "browMid", "browOut"], 1.2), down: { ...both(["browIn", "browMid", "browOut"], -1), browPinch: 1 }, wide: { ...both(["browIn", "browMid", "browOut"], 1.2), ...both(["lidUp"], -0.6), ...both(["cheek"], 1.1) } };
const out: Record<string, unknown> = { index: [...face.index], skin: face.skinCount };
for (const [name, pose] of Object.entries(poses)) { face.solve({ ...neutral(), ...pose }); out[name] = [...face.position].map((v) => +v.toFixed(5)); }
fs.writeFileSync(process.argv[2]!, JSON.stringify(out));

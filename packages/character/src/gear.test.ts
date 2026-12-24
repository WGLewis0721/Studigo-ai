import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import test from "node:test";
import { decodeFace } from "./face-data.ts";
import { FaceSolver } from "./face.ts";
import { readGlb } from "./glb.ts";
import { boneIndex } from "./rig.ts";

const folder = new URL("../../../apps/web/public/mascot/character/", import.meta.url);
const read = (name: string) => { const b = readFileSync(new URL(name, folder)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer; };
const body = readGlb(read("studigo.glb")), face = new FaceSolver(decodeFace(read("studigo-face.bin")));

for (const name of readdirSync(new URL("gear/", folder))) {
  const piece = readGlb(read(`gear/${name}`)), worn = piece.worn!;
  test(`${name} was fitted to the body and face that ship today`, () => {
    assert.deepEqual([...worn.madeFor], [body.attributes.POSITION!.count, face.count], "run its script in scripts/character again");
    assert.ok(boneIndex(worn.bone) >= 0);
  });
  test(`${name} only ever darkens points he has`, () => {
    for (const [pairs, count] of [[worn.shade.body, body.attributes.POSITION!.count], [worn.shade.face, face.count]] as const) {
      assert.ok(pairs.length > 0);
      for (let i = 0; i < pairs.length; i += 2) assert.ok(pairs[i]! < count && pairs[i + 1]! < 65535);
    }
  });
  test(`${name} is small enough to load with him`, () => {
    assert.ok(piece.attributes.POSITION!.count < 20_000);
    assert.ok(readFileSync(new URL(`gear/${name}`, folder)).length < 700_000);
  });
}

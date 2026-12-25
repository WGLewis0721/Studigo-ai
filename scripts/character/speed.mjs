// Time to work out one frame of him on this machine, without drawing it.
//   node scripts/character/speed.mjs
import { readFileSync } from "node:fs";
import { Character, FaceSolver, RigPose, decodeFace } from "../../packages/character/src/index.ts";

const file = readFileSync(new URL("../../apps/web/public/mascot/character/studigo-face.bin", import.meta.url));
const face = new FaceSolver(decodeFace(file.buffer.slice(file.byteOffset, file.byteOffset + file.length)));
const character = new Character(), rig = new RigPose();
const spent = { behaviour: 0, face: 0, body: 0 }, frames = 1200;
const run = (count) => {
  for (let i = 0; i < count; i++) {
    if (i % 200 === 0) character.feel(["excitement", "concern", "curiosity"][(i / 200) % 3]);
    const a = performance.now(), pose = character.update(1 / 60), b = performance.now();
    face.solve(pose.face);
    const c = performance.now();
    rig.solve(pose.body); rig.matrices();
    spent.behaviour += b - a; spent.face += c - b; spent.body += performance.now() - c;
  }
};
run(300);
for (const k in spent) spent[k] = 0;
run(frames);
for (const [k, v] of Object.entries(spent)) console.log(k.padEnd(10), (v / frames).toFixed(2), "ms");

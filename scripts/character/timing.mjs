// Measures when each part of the face moves in every gate emotion, from the shipped performance code.
//   node scripts/character/timing.mjs > docs/animation/stages/01_face/output/timing.json
import { Character, EMOTIONS } from "../../packages/character/src/index.ts";

const REGIONS = { eyes: ["gazeX", "gazeY"], "upper lids": ["lidUpL", "lidUpR"], "lower lids": ["lidLowL", "lidLowR"], brows: ["browInL", "browMidL", "browOutL", "browInR", "browMidR", "browOutR"], cheeks: ["cheekL", "cheekR"], "mouth corners": ["cornerUpL", "cornerUpR"], lips: ["press", "pucker", "lipUpL", "lipUpC"], jaw: ["jaw"] };
const out = {};
for (const emotion of ["happiness", "curiosity", "excitement", "concern", "thoughtfulness"]) {
  const make = () => { const c = new Character({ seed: 3, motion: "full" }); for (let i = 0; i < 60; i++) c.update(1 / 60); return c; };
  const c = make(), idle = make(), frames = [];
  c.feel(emotion);
  for (let i = 0; i < 6 * 120; i++) { const p = c.update(1 / 120).face, q = idle.update(1 / 120).face; frames.push(Object.fromEntries(Object.keys(p).map((k) => [k, p[k] - q[k]]))); }
  out[emotion] = {};
  for (const [name, list] of Object.entries(REGIONS)) {
    // follow the channel of this region that travels furthest in the first second
    const reach = (k) => Math.max(...frames.slice(24, 100).map((f) => Math.abs(f[k])));
    const used = list.filter((k) => EMOTIONS[emotion].beats.some((b) => k in b.pose));
    if (!used.length) { out[emotion][name] = null; continue; }
    const k = used.reduce((a, b) => (reach(b) > reach(a) ? b : a));
    if (reach(k) < 0.12) { out[emotion][name] = null; continue; }
    const after = frames.slice(20, 100).map((f) => f[k]), peak = after.reduce((a, b) => (Math.abs(b) > Math.abs(a) ? b : a)), at = frames.findIndex((f, i) => i >= 20 && f[k] === peak);
    const half = frames.findIndex((f, i) => i > 12 && i <= at && f[k] / peak >= 0.5), before = Math.min(...frames.slice(0, Math.max(half, 1)).map((f) => f[k] / peak)), hold = frames[98][k];
    out[emotion][name] = { channel: k, halfway_ms: Math.round((half / 120) * 1000), peak_ms: Math.round((at / 120) * 1000), counter_move: +Math.max(0, -before).toFixed(2), overshoot: Math.abs(hold) < Math.abs(peak) * 0.4 ? null : +Math.max(0, peak / hold - 1).toFixed(2) };
  }
}
console.log(JSON.stringify(out, null, 1));

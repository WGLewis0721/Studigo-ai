import { Character, CharacterView, VoicePlayer, bodyImages } from "/src/index.ts";

const canvas = document.getElementById("c"), nav = document.querySelector("nav");
const get = async (url) => (await fetch(url)).arrayBuffer();
const [body, face] = await Promise.all([get("/asset/studigo.glb"), get("/asset/studigo-face.bin")]);
const images = await Promise.all(bodyImages(body).map(({ bytes, mime }) => createImageBitmap(new Blob([bytes], { type: mime }), { colorSpaceConversion: "none", premultiplyAlpha: "none" })));
const gl = canvas.getContext("webgl2", { antialias: true, alpha: true, premultipliedAlpha: true, preserveDrawingBuffer: true });
const view = new CharacterView(gl, { body, face, images });

export const SHOTS = {
  front: { at: [0, 1.2, 0.35], yaw: 0, pitch: 0, distance: 2.45, fov: 20 },
  three: { at: [0.02, 1.2, 0.33], yaw: -0.54, pitch: 0, distance: 2.45, fov: 20 },
  other: { at: [-0.02, 1.2, 0.33], yaw: 0.54, pitch: 0, distance: 2.45, fov: 20 },
  full: { at: [-0.05, 0.92, 0.1], yaw: 0, pitch: 0.06, distance: 6.4, fov: 20 },
  dock: { at: [0, 1.13, 0.25], yaw: 0.12, pitch: 0.03, distance: 4.15, fov: 20 },
  side: { at: [-0.05, 0.92, 0.1], yaw: -0.7, pitch: 0.06, distance: 6.4, fov: 20 },
};
const size = (w, h = w) => { canvas.width = w; canvas.height = h; };
const back = [0.045, 0.05, 0.062];
function pixels() {
  const { width: w, height: h } = canvas, p = new Uint8Array(w * h * 4);
  gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, p);
  const b = back.map((x) => Math.round(255 * (1.055 * x ** (1 / 2.4) - 0.055)));
  for (let i = 0; i < p.length; i += 4) { const k = 1 - p[i + 3] / 255; if (k) { p[i] += b[0] * k; p[i + 1] += b[1] * k; p[i + 2] += b[2] * k; p[i + 3] = 255; } }
  return p;
}

/** Collects his voice on the film's own clock, so sound and picture line up however slowly the frames are drawn. */
function recorder(clock) {
  const rate = 44100, made = [], decode = new OfflineAudioContext(1, 1, rate);
  let last = Promise.resolve();
  return {
    settled: () => last.then(() => new Promise((r) => setTimeout(r, 0))),
    speaker: { now: () => clock.t, lag: () => 0, play: (sound) => (last = (async () => {
      let { samples, rate: from } = sound;
      if (sound.url) { samples = (await decode.decodeAudioData(await get(sound.url))).getChannelData(0); from = rate; }
      const one = { at: clock.t, samples, from, until: Infinity };
      made.push(one);
      return { startedAt: one.at, stop: () => { one.until = Math.min(one.until, clock.t); } };
    })()) },
    mix(seconds) {
      const out = new Float32Array(Math.ceil(seconds * rate));
      for (const { at, samples, from, until } of made) for (let i = 0, n = Math.floor((samples.length / from) * rate); i < n; i++) {
        const k = Math.round(at * rate) + i, p = (i * from) / rate, j = Math.floor(p), fade = Math.min(1, Math.max(0, 1 - (k / rate - until) / 0.05));
        if (k < out.length) out[k] += (samples[j] + ((samples[j + 1] ?? 0) - samples[j]) * (p - j)) * fade;
      }
      return { rate, data: new Uint8Array(out.buffer) };
    },
  };
}

/** Records a performance frame by frame, so the clip does not depend on how fast this machine is. */
export async function record(name, { shot = "front", seconds = 3.4, act, seed = 3, w = 1440, h = w, size: s = 720, fps = 30, stills = [], sound = false, options = {} }) {
  size(w, h);
  const c = new Character({ seed, ...options });
  for (let i = 0; i < 60; i++) c.update(1 / 60);
  const q = `name=${name}&w=${w}&h=${h}&fps=${fps}&size=${s}`, wanted = [...stills];
  const clock = { t: 0 }, tape = sound ? recorder(clock) : null, player = tape && new VoicePlayer(tape.speaker, "/asset/voice");
  for (let f = 0; f < seconds * fps; f++) {
    const t = f / fps;
    act(c, t, f);
    if (tape) { clock.t = t; player.follow(c); await tape.settled(); }
    c.update(1 / fps / 2);
    view.draw(c.update(1 / fps / 2), SHOTS[shot], w, h, 1 / fps);
    const p = pixels();
    await fetch(`/frame?${q}`, { method: "POST", body: p });
    if (wanted.length && t >= wanted[0] - 1e-6) {
      const at = wanted.shift(), blob = await new Promise((r) => { const o = document.createElement("canvas"); o.width = w; o.height = h; const x = o.getContext("2d"), d = x.createImageData(w, h); for (let y = 0; y < h; y++) d.data.set(p.subarray((h - 1 - y) * w * 4, (h - y) * w * 4), y * w * 4); x.putImageData(d, 0, 0); const m = document.createElement("canvas"); m.width = s; m.height = Math.round((s * h) / w); const g = m.getContext("2d"); g.imageSmoothingQuality = "high"; g.drawImage(o, 0, 0, m.width, m.height); m.toBlob(r, "image/png"); });
      await fetch(`/still?name=${name}-${at.toFixed(2)}.png`, { method: "POST", body: blob });
    }
  }
  if (tape) { const { rate, data } = tape.mix(seconds); await fetch(`/sound?name=${name}&rate=${rate}`, { method: "POST", body: data }); }
  await fetch(`/end?name=${name}`, { method: "POST" });
}

/** Films one scene from scenes.mjs. */
export async function film({ steps = [], ...scene }) {
  running = false;
  const left = [...steps].sort((a, b) => a.at - b.at);
  await record(scene.name, { ...scene, act: (c, t) => {
    while (left.length && t >= left[0].at - 1e-6) { const { at: _, ...step } = left.shift(); for (const [method, args] of Object.entries(step)) c[method](...args); }
  } });
}

/** One picture: a row per act, a column per moment. */
export async function sheet(name, { rows, times, shot = "front", cell = 240, w = cell * 2, options = {} }) {
  const out = document.createElement("canvas"), g = out.getContext("2d");
  out.width = cell * times.length; out.height = cell * rows.length; g.imageSmoothingQuality = "high";
  size(w);
  for (const [r, row] of rows.entries()) {
    const c = new Character({ seed: row.seed ?? 3, ...options }), left = [...times];
    for (let i = 0; i < 60; i++) c.update(1 / 60);
    row.act(c);
    for (let f = 0; left.length; f++) {
      const pose = c.update(1 / 60);
      if (f / 60 < left[0] - 1e-6) continue;
      left.shift(); view.draw(pose, SHOTS[row.shot ?? shot], w, w, 1 / 60);
      const p = pixels(), d = new ImageData(w, w), one = document.createElement("canvas");
      for (let y = 0; y < w; y++) d.data.set(p.subarray((w - 1 - y) * w * 4, (w - y) * w * 4), y * w * 4);
      one.width = one.height = w; one.getContext("2d").putImageData(d, 0, 0);
      g.drawImage(one, (times.length - left.length - 1) * cell, r * cell, cell, cell);
    }
  }
  await fetch(`/still?name=${name}`, { method: "POST", body: await new Promise((r) => out.toBlob(r, "image/jpeg", 0.92)) });
}

let live = new Character({ seed: 5 }), shot = "front", running = true, last = 0;
const stats = { solve: 0, frames: 0 };
size(Math.min(720, innerWidth * devicePixelRatio));
function loop(now) {
  if (!running) return;
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  const t = performance.now();
  view.draw(live.update(dt), SHOTS[shot], canvas.width, canvas.height, dt);
  stats.solve += performance.now() - t; stats.frames++;
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);
const button = (label, fn) => { const b = document.createElement("button"); b.textContent = label; b.onclick = fn; nav.append(b); };
["happiness", "curiosity", "excitement", "concern", "thoughtfulness", "proud", "surprised", "attentive", "encouraging", "annoyed", "contentment", "sleepy", "neutral"].forEach((e) => button(e, () => live.feel(e)));
["correct", "comeback", "wrong", "setDone", "sessionReturn"].forEach((name) => button(name, () => live.event({ name })));
Object.keys(SHOTS).forEach((k) => button(k, () => { shot = k; }));
canvas.onpointermove = (e) => { const r = canvas.getBoundingClientRect(); live.look({ x: ((e.clientX - r.left) / r.width) * 2 - 1, y: 1 - ((e.clientY - r.top) / r.height) * 2 }); };
canvas.onpointerleave = () => live.look(null);
canvas.onpointerdown = (e) => { const r = canvas.getBoundingClientRect(), x = ((e.clientX - r.left) / r.width) * 2 - 1, y = 1 - ((e.clientY - r.top) / r.height) * 2, part = view.part(x, y); if (part) live.touch({ kind: "poke", x, y, part }); };

Object.assign(window, { record, film, sheet, SHOTS, view, stats, size, Character, stop: () => { running = false; }, still: (act, s, at, w = 720) => { running = false; size(w); const c = new Character({ seed: 3 }); for (let i = 0; i < 60; i++) c.update(1 / 60); act(c, 0); for (let t = 0; t < at; t += 1 / 60) c.update(1 / 60); view.draw(c.update(1 / 60), typeof s === "string" ? SHOTS[s] : s, w, w); } });
document.title = "Stage ready";

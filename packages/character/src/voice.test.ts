import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";
import type { Controls } from "./controls.ts";
import { decodeFace } from "./face-data.ts";
import { FaceSolver } from "./face.ts";
import { Character, CHIRP, CHIRPS, LINES, REACTIONS, VOICE, VoicePlayer, chirp, readAloud, recorded, wordMouth, type Emotion, type LineId, type Speaker, type SpeechTrack, type Viseme } from "./index.ts";

const FPS = 60, CLOSED = new Set<Viseme>(["PP"]), OPEN = new Set<Viseme>(["aa", "E", "O"]);
/** Plays a track against a perfect clock and records his mouth on every frame. */
function watch(track: { visemes: SpeechTrack["visemes"]; duration: number }) {
  const c = new Character({ seed: 4 });
  for (let i = 0; i < 90; i++) c.update(1 / FPS);
  let t = 0; const frames: { t: number; jaw: number; press: number }[] = [];
  c.say({ id: "x", ...track, clock: () => t });
  for (; t < track.duration + 0.5; t += 1 / FPS) { const { face } = c.update(1 / FPS); frames.push({ t, jaw: face.jaw, press: face.press }); }
  return frames;
}

test("his mouth is within 80 ms of every recorded line", () => {
  for (const line of Object.keys(VOICE) as LineId[]) {
    const track = recorded(line)!, frames = watch(track), v = track.visemes;
    for (const [i, { at, shape, weight }] of v.entries()) {
      const end = v[i + 1]?.at ?? track.duration;
      if (CLOSED.has(shape)) {
        const best = frames.filter((f) => f.t > at - 0.12 && f.t < end + 0.12).reduce((a, b) => (b.press > a.press ? b : a));
        assert.ok(best.press > 0.3, `${line}: lips close at ${at}, only ${best.press.toFixed(2)}`);
        assert.ok(best.t > at - 0.08 && best.t < end + 0.08, `${line}: lips closed at ${best.t.toFixed(2)}, sound at ${at}`);
      }
      if (OPEN.has(shape) && weight > 0.7 && end - at > 0.09) {
        const most = Math.max(...frames.filter((f) => f.t > at - 0.08 && f.t < end + 0.08).map((f) => f.jaw));
        assert.ok(most > 0.2, `${line}: ${shape} at ${at} opens only ${most.toFixed(2)}`);
      }
    }
    const goal = (t: number) => { const now = v.filter((x) => x.at <= t).at(-1); return now && OPEN.has(now.shape) ? now.weight : 0; };
    const match = (lag: number) => frames.reduce((sum, f) => sum + f.jaw * goal(f.t - lag), 0);
    const lags = Array.from({ length: 31 }, (_, i) => (i - 15) / 100), best = lags.reduce((a, b) => (match(b) > match(a) ? b : a));
    assert.ok(Math.abs(best) <= 0.05, `${line}: his jaw runs ${(best * 1000).toFixed(0)} ms from the sound`);
  }
});

test("every recorded line is one he says, and its clip is there", () => {
  const used = new Set(Object.values(REACTIONS).flat().map((v) => v.line));
  for (const line of Object.keys(VOICE) as LineId[]) {
    assert.ok(line in LINES && used.has(line), line);
    assert.ok(existsSync(new URL(`../../../apps/web/public/mascot/character/voice/${line}.mp3`, import.meta.url)), line);
    const { visemes, duration } = recorded(line)!;
    assert.ok(visemes.every((v, i) => v.at >= (visemes[i - 1]?.at ?? 0) && v.at <= duration));
    assert.equal(visemes.at(-1)!.shape, "sil");
  }
});

test("chirps are short, clean, as loud as each other, and never twice the same", () => {
  for (const id of CHIRPS) for (let seed = 1; seed < 6; seed++) {
    const { samples, rate, duration, visemes } = chirp(id, seed);
    assert.ok(duration < 1, `${id} lasts ${duration}`);
    let sum = 0, peak = 0, step = 0;
    for (let i = 0; i < samples.length; i++) { const s = samples[i]!; assert.ok(Number.isFinite(s)); sum += s * s; peak = Math.max(peak, Math.abs(s)); step = Math.max(step, Math.abs(s - (samples[i - 1] ?? 0))); }
    const level = Math.sqrt(sum / samples.length);
    assert.ok(peak <= 0.701 && level > 0.05 && level <= 0.101, `${id}: peak ${peak.toFixed(2)}, level ${level.toFixed(3)}`);
    assert.ok(Math.abs(samples[0]!) < 1e-3 && Math.abs(samples.at(-1)!) < 1e-3, `${id} would click`);
    assert.equal(samples.length, Math.ceil(duration * rate));
    assert.equal(visemes.at(-1)!.shape, "sil");
  }
  assert.notDeepEqual(chirp("yes", 1).samples, chirp("yes", 2).samples);
  assert.deepEqual(chirp("yes", 3).samples, chirp("yes", 3).samples);
});

test("he speaks once for each reaction, and lets the gasp come before the words", () => {
  const c = new Character({ seed: 2 });
  for (let i = 0; i < 30; i++) c.update(1 / FPS);
  assert.equal(c.state().voice.n, 0);
  c.event({ name: "comeback" });
  assert.deepEqual(c.state().voice, { n: 1, line: null, chirp: "gasp" });
  assert.equal(c.state().line, null);
  for (let i = 0; i < 60; i++) c.update(1 / FPS);
  assert.equal(c.state().voice.n, 2);
  assert.match(c.state().voice.line!, /^comeback/);
  assert.equal(c.state().line!.id, c.state().voice.line);
  for (let i = 0; i < 300; i++) c.update(1 / FPS);
  assert.equal(c.state().voice.n, 2);
});

test("he is quiet while he waits, thinks and stays out of the way", () => {
  const c = new Character({ seed: 9 });
  for (let i = 0; i < 50 * FPS; i++) c.update(1 / FPS);
  c.working(true); c.thinking(true);
  for (let i = 0; i < 5 * FPS; i++) c.update(1 / FPS);
  c.thinking(false);
  c.event({ name: "stall", level: 1 });
  assert.equal(c.state().voice.n, 0);
  assert.equal(CHIRP.stall1, undefined);
});

test("while a student speaks he is silent, still and looking at them", () => {
  const c = new Character({ seed: 5 });
  for (let i = 0; i < 60; i++) c.update(1 / FPS);
  c.say({ id: "x", visemes: [{ at: 0, shape: "aa", weight: 1 }], duration: 9, clock: () => 1 });
  c.listening(true);
  assert.equal(c.state().activity, "listening");
  for (let i = 0; i < 60; i++) c.update(1 / FPS);
  let far = 0, open = 0, sway = 0, last = c.update(1 / FPS).body.headY;
  for (let i = 0; i < 40 * FPS; i++) {
    const { face, body } = c.update(1 / FPS);
    far = Math.max(far, Math.abs(face.gazeX)); open = Math.max(open, face.jaw); sway = Math.max(sway, Math.abs(body.headY - last)); last = body.headY;
    assert.equal(c.state().activity, "listening"); assert.equal(c.state().habit, null);
  }
  assert.ok(far < 0.12, `eyes wander ${far.toFixed(2)}`); assert.ok(open < 0.08, `mouth opens ${open.toFixed(2)}`); assert.ok(sway < 0.01);
  c.touch({ kind: "poke", x: 0, y: 0 }); c.event({ name: "correct" });
  assert.equal(c.state().voice.n, 0, "he never talks over a student");
  for (let i = 0; i < 6 * FPS; i++) c.update(1 / FPS);
  assert.equal(c.state().activity, "listening");
  c.listening(false);
  assert.equal(c.state().emotion, "happiness");
  for (let i = 0; i < 5 * FPS; i++) c.update(1 / FPS);
  assert.equal(c.state().activity, "idle");
});

const later = () => new Promise((r) => setTimeout(r, 0));
function desk(wait = 0) {
  const played: string[] = []; let stopped = 0; const clock = { t: 0 };
  const speaker: Speaker = {
    now: () => clock.t, lag: () => 0.02,
    async play(sound) { played.push("url" in sound ? sound.url : `chirp ${sound.samples.length > 0}`); clock.t += wait; return { startedAt: clock.t, stop: () => { stopped += 1; } }; },
  };
  return { speaker, played, clock, stopped: () => stopped };
}

test("the player says what he wants to say, once, and stops when a student speaks", async () => {
  const d = desk(), c = new Character({ seed: 3 }), p = new VoicePlayer(d.speaker, "/v");
  c.event({ name: "stall", level: 2 });
  p.follow(c); p.follow(c); await later();
  assert.deepEqual(d.played, ["/v/stuck.mp3"]);
  assert.equal(c.state().activity, "speaking");
  c.event({ name: "hintOpened" }); p.follow(c); await later();
  assert.equal(d.played.length, 2); assert.equal(d.stopped(), 1, "the old line stops first");
  c.listening(true); p.follow(c);
  assert.equal(d.stopped(), 2);
  c.listening(false); p.on = false; c.event({ name: "correct" }); p.follow(c); await later();
  assert.equal(d.played.length, 2, "sound off means no sound");
});

test("a clip that loads too late is dropped, not played over the next moment", async () => {
  const d = desk(1.2), c = new Character({ seed: 3 }), p = new VoicePlayer(d.speaker, "/v");
  c.event({ name: "stall", level: 2 }); p.follow(c); await later();
  assert.equal(d.stopped(), 1); assert.notEqual(c.state().activity, "speaking");
});

test("he can move his mouth to any text", () => {
  assert.deepEqual(wordMouth("mum"), ["PP", "U", "PP"]);
  assert.deepEqual(wordMouth("five"), ["FF", "I", "FF"]);
  assert.ok(wordMouth("x²").length > 0); assert.deepEqual(wordMouth("…"), []);
  assert.ok(wordMouth("2x+3=7").length > 10);
  let t = 0; const text = "Move the 3 first. Then divide by 2.", read = readAloud(text, () => t);
  const shape = () => read.track.visemes.filter((v) => v.at <= read.track.clock()).at(-1)!;
  t = 0.4; read.reached(text.indexOf("divide"));
  const divide = read.track.clock();
  assert.equal(shape().shape, "DD");
  t += 5; assert.ok(read.track.clock() - divide < 1, "he waits for the voice at the end of a word");
  read.pause(); const held = read.track.clock(); t += 3; assert.equal(read.track.clock(), held); read.resume();
  read.reached(text.indexOf("Move")); assert.equal(read.track.clock(), 0, "he follows the voice back");
});

const bytes = readFileSync(new URL("../../../apps/web/public/mascot/character/studigo-face.bin", import.meta.url));
const skin = decodeFace(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer), solver = new FaceSolver(skin);
/** His mouth in thousandths of his height: from corner to corner, corners above the middle of the lips, and lips apart. */
function mouth(face: Controls) {
  solver.solve(face);
  const m = skin.mid.length, p = (i: number, k: number) => solver.position[i * 3 + k]! * 1000, L = skin.mid[m - 1]!, R = skin.mid[0]!, up = p(skin.mid[(m - 1) / 2]!, 1), low = p(skin.midlow[(m - 1) / 2]!, 1);
  return { wide: p(L, 0) - p(R, 0), high: (p(L, 1) + p(R, 1) - up - low) / 2, apart: up - low };
}
function sounding(feeling: Emotion, shape: Viseme) {
  const c = new Character({ seed: 4 }); let t = 0, pose = c.update(1 / FPS);
  for (let i = 0; i < 60; i++) c.update(1 / FPS);
  c.feel(feeling);
  for (let i = 0; i < 28; i++) pose = c.update(1 / FPS);
  const quiet = mouth(pose.face);
  c.say({ id: "x", duration: 9, visemes: [{ at: 0, shape, weight: 1 }], clock: () => t });
  for (let i = 0; i < 20; i++) { t += 1 / FPS; pose = c.update(1 / FPS); }
  return { quiet, now: mouth(pose.face) };
}

test("the corners of his mouth shape every sound, even through a grin", () => {
  for (const feeling of ["neutral", "happiness", "excitement", "proud"] as const) {
    const at = Object.fromEntries((["PP", "FF", "SS", "aa", "E", "I", "O", "U"] as const).map((s) => [s, sounding(feeling, s)])) as Record<Viseme, ReturnType<typeof sounding>>;
    const wide = (s: Viseme) => at[s].now.wide, high = (s: Viseme) => at[s].now.high;
    assert.ok(wide("I") > wide("E") && wide("E") > wide("aa") && wide("aa") > wide("O") && wide("O") > wide("U"), `${feeling}: ee ${wide("I").toFixed(0)}, eh ${wide("E").toFixed(0)}, ah ${wide("aa").toFixed(0)}, oh ${wide("O").toFixed(0)}, oo ${wide("U").toFixed(0)}`);
    assert.ok(wide("I") - wide("aa") > 45, `${feeling}: corners travel only ${(wide("I") - wide("aa")).toFixed(0)} between ee and ah`);
    assert.ok(wide("I") - wide("FF") > 35 && wide("SS") - wide("FF") > 20, `${feeling}: f ${wide("FF").toFixed(0)}, s ${wide("SS").toFixed(0)}, ee ${wide("I").toFixed(0)}`);
    assert.ok(wide("O") < at.O.now.apart * 3.6 && wide("U") < at.U.now.apart * 4.5, `${feeling}: oh is ${wide("O").toFixed(0)} by ${at.O.now.apart.toFixed(0)}, oo ${wide("U").toFixed(0)} by ${at.U.now.apart.toFixed(0)}`);
    for (const s of ["aa", "SS", "E"] as const) assert.ok(high(s) < Math.max(50, at[s].quiet.high * 0.62), `${feeling}: corners stay up at ${high(s).toFixed(0)} for ${s}, ${at[s].quiet.high.toFixed(0)} when quiet`);
    assert.ok(at.FF.now.apart > 6 && at.PP.now.apart < 2, `${feeling}: f opens ${at.FF.now.apart.toFixed(0)}, p opens ${at.PP.now.apart.toFixed(0)}`);
  }
});

test("his brows, cheeks and lids act while he talks, and not in step with his jaw", () => {
  for (const line of ["correct2", "stuck", "done1"] as const) {
    const c = new Character({ seed: 4 }), track = recorded(line)!; let t = 0;
    for (let i = 0; i < 90; i++) c.update(1 / FPS);
    c.say({ id: "x", ...track, clock: () => t });
    const seen: Controls[] = [];
    for (; t < track.duration; t += 1 / FPS) seen.push({ ...c.update(1 / FPS).face });
    const range = (k: keyof Controls) => Math.max(...seen.map((f) => f[k])) - Math.min(...seen.map((f) => f[k]));
    assert.ok(Math.max(range("browMidL"), range("browMidR")) > 0.35, `${line}: brows move ${range("browMidL").toFixed(2)}`);
    assert.ok(Math.max(range("cheekL"), range("cheekR")) > 0.25, `${line}: cheeks move ${range("cheekL").toFixed(2)}`);
    const mean = (k: keyof Controls) => seen.reduce((s, f) => s + f[k], 0) / seen.length, along = (a: keyof Controls, b: keyof Controls) => seen.reduce((s, f) => s + (f[a] - mean(a)) * (f[b] - mean(b)), 0);
    assert.ok(Math.abs(along("browMidL", "jaw") / Math.sqrt(along("browMidL", "browMidL") * along("jaw", "jaw"))) < 0.75, `${line}: his brow bobs with his jaw`);
  }
});

import { chirp, type ChirpId } from "./chirps.ts";
import type { CharacterInterface, SpeechTrack, Viseme } from "./contract.ts";
import type { LineId } from "./personality.ts";
import { VOICE } from "./voice-data.ts";

type Visemes = SpeechTrack["visemes"];

/** The mouth for one of his recorded lines, or null when it was never recorded. */
export function recorded(line: LineId | null): { duration: number; visemes: Visemes } | null {
  const found = line && VOICE[line];
  return found ? { duration: found.duration, visemes: found.visemes.map(([at, shape, weight]) => ({ at, shape, weight })) } : null;
}

// --- a mouth for any text that is read aloud ------------------------------------------------

/** Letters to mouth shapes, longest first. Close enough to watch, and right on the lips: m, b, p, f and v always close. */
const LETTERS: readonly (readonly [string, readonly Viseme[]])[] = [
  ["tion", ["CH", "nn"]], ["igh", ["aa", "I"]], ["eigh", ["E", "I"]], ["ough", ["O"]], ["qu", ["kk", "U"]], ["wh", ["U"]], ["th", ["TH"]], ["sh", ["CH"]], ["ch", ["CH"]], ["ph", ["FF"]], ["ck", ["kk"]], ["ng", ["kk"]], ["kn", ["nn"]], ["wr", ["RR"]],
  ["oo", ["U"]], ["ee", ["I"]], ["ea", ["I"]], ["ai", ["E", "I"]], ["ay", ["E", "I"]], ["oa", ["O"]], ["ow", ["O", "U"]], ["ou", ["aa", "U"]], ["oi", ["O", "I"]], ["oy", ["O", "I"]], ["au", ["O"]], ["aw", ["O"]], ["er", ["RR"]], ["ir", ["RR"]], ["ur", ["RR"]], ["ar", ["aa", "RR"]], ["or", ["O", "RR"]],
  ["a", ["aa"]], ["e", ["E"]], ["i", ["I"]], ["o", ["O"]], ["u", ["U"]], ["y", ["I"]],
  ["b", ["PP"]], ["p", ["PP"]], ["m", ["PP"]], ["f", ["FF"]], ["v", ["FF"]], ["w", ["U"]], ["r", ["RR"]], ["l", ["nn"]], ["n", ["nn"]], ["t", ["DD"]], ["d", ["DD"]], ["s", ["SS"]], ["z", ["SS"]], ["c", ["kk"]], ["k", ["kk"]], ["g", ["kk"]], ["q", ["kk"]], ["x", ["kk", "SS"]], ["j", ["CH"]], ["h", []],
];
const VOWELS = new Set<Viseme>(["aa", "E", "I", "O", "U"]);
const SPELLED: Record<string, string> = {
  "0": "zero", "1": "wun", "2": "too", "3": "three", "4": "for", "5": "five", "6": "six", "7": "seven", "8": "ait", "9": "nine",
  "+": " plus ", "-": " mynus ", "−": " mynus ", "×": " tymes ", "*": " tymes ", "÷": " over ", "/": " over ", "=": " eekwols ", "%": " persent ", "<": " less ", ">": " more ",
};

export function wordMouth(word: string): Viseme[] {
  let left = [...word.toLowerCase()].map((c) => SPELLED[c] ?? c).join("").replace(/[^a-z]/g, "");
  if (left.length > 3) left = left.replace(/([^aeiou])e$/, "$1");
  const out: Viseme[] = [];
  while (left) {
    const [letters, shapes] = LETTERS.find(([l]) => left.startsWith(l)) ?? [left[0]!, []];
    for (const s of shapes) if (out.at(-1) !== s) out.push(s);
    left = left.slice(letters.length);
  }
  return out;
}

export interface ReadAloud {
  track: SpeechTrack;
  /** Call when the voice reaches a letter of the text, as speech engines report. He catches up with it at once. */
  reached(charIndex: number): void;
  pause(): void; resume(): void;
}

/**
 * Moves his mouth to a voice that only tells us which word it is on. Each word is timed by its length,
 * and every report puts him back on the right word. `now` is a clock in seconds.
 */
export function readAloud(text: string, now: () => number, rate = 1): ReadAloud {
  const visemes: Visemes = [], words: { index: number; at: number; end: number }[] = [];
  let at = 0;
  for (const m of text.matchAll(/\S+/g)) {
    const shapes = wordMouth(m[0]), start = at;
    for (const shape of shapes) { visemes.push({ at, shape, weight: VOWELS.has(shape) ? 0.85 : 0.95 }); at += (VOWELS.has(shape) ? 0.105 : 0.07) / rate; }
    visemes.push({ at, shape: "sil", weight: 0 });
    words.push({ index: m.index, at: start, end: at });
    at += (/[.!?:]["')\]]?$/.test(m[0]) ? 0.42 : /[,;]$/.test(m[0]) ? 0.2 : 0.035) / rate;
  }
  let word = 0, since = now(), offset = 0, held: number | null = null, reports = false;
  const clock = () => {
    const raw = offset + (held ?? now()) - since;
    // once the voice reports its words, he waits at the end of each one for the next report
    return reports && words[word] ? Math.min(raw, words[word]!.end + 0.01) : raw;
  };
  return {
    track: { id: "read-aloud", visemes, duration: at + 60, clock },
    reached(charIndex) {
      let found = words.length - 1;
      while (found >= 0 && words[found]!.index > charIndex) found--;
      if (found < 0) return;
      reports = true; word = found; offset = words[found]!.at; since = held ?? now();
    },
    pause() { held ??= now(); },
    resume() { if (held !== null) { since += now() - held; held = null; } },
  };
}

// --- playing his own voice --------------------------------------------------------------------

/** The part of the Web Audio API that is used, so tests and other platforms can stand in for it. */
export interface Speaker {
  /** Seconds. `lag` is how long a sound takes to leave the speaker. */
  now(): number; lag(): number;
  play(sound: { url: string } | { samples: Float32Array; rate: number }): Promise<{ startedAt: number; stop(): void } | null>;
}

/** Listens to what he wants to say and says it, mouth and sound together. Call `follow` on every frame. */
export class VoicePlayer {
  private heard = 0;
  private turn = 0;
  private quiet: (() => void) | null = null;
  private readonly speaker: Speaker;
  private readonly folder: string;
  on: boolean;
  constructor(speaker: Speaker, folder: string, on = true) { this.speaker = speaker; this.folder = folder; this.on = on; }

  follow(character: CharacterInterface) {
    const { voice, activity } = character.state();
    if (activity === "listening") this.stop();
    if (voice.n === this.heard) return;
    this.heard = voice.n;
    if (this.on) void this.say(character, voice.line, voice.chirp);
  }

  stop() { this.turn += 1; this.quiet?.(); this.quiet = null; }

  private async say(character: CharacterInterface, line: LineId | null, sound: ChirpId | null) {
    this.stop();
    const turn = this.turn, clip = recorded(line), made = clip ? null : sound ? chirp(sound, this.heard) : null;
    if (!clip && !made) return;
    const asked = this.speaker.now(), playing = await this.speaker.play(clip ? { url: `${this.folder}/${line}.mp3` } : made!).catch(() => null);
    if (!playing) return;
    // a clip that took too long to load would come after the moment has passed
    if (turn !== this.turn || playing.startedAt - asked > 0.6) return playing.stop();
    const { duration, visemes } = (clip ?? made)!;
    const hush = character.say({ id: line ?? sound!, visemes, duration, clock: () => this.speaker.now() - playing.startedAt - this.speaker.lag() });
    this.quiet = () => { hush(); playing.stop(); };
  }
}

/** A `Speaker` for browsers. Make it after the student has asked for sound, because browsers block it before that. */
export function webSpeaker(context: AudioContext, volume = 0.9, read = (url: string) => fetch(url).then((r) => { if (!r.ok) throw new Error(`${r.status} for ${url}`); return r.arrayBuffer(); })): Speaker {
  const clips = new Map<string, Promise<AudioBuffer>>(), out = context.createGain();
  out.gain.value = volume; out.connect(context.destination);
  const load = (url: string) => {
    let clip = clips.get(url);
    if (!clip) {
      clip = read(url).then((b) => context.decodeAudioData(b));
      clip.catch(() => clips.delete(url));
      clips.set(url, clip);
    }
    return clip;
  };
  return {
    now: () => context.currentTime,
    lag: () => context.outputLatency || context.baseLatency || 0,
    async play(sound) {
      let buffer: AudioBuffer;
      if ("url" in sound) buffer = await load(sound.url);
      else { buffer = context.createBuffer(1, sound.samples.length, sound.rate); buffer.getChannelData(0).set(sound.samples); }
      if (context.state !== "running") await context.resume();
      const source = context.createBufferSource(), level = context.createGain(), startedAt = context.currentTime + 0.01;
      source.buffer = buffer; source.connect(level); level.connect(out); source.start(startedAt);
      return { startedAt, stop: () => { level.gain.setTargetAtTime(0, context.currentTime, 0.02); source.stop(context.currentTime + 0.12); } };
    },
  };
}

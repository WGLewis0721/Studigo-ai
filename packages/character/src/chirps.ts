import type { SpeechTrack, Viseme } from "./contract.ts";
import { random } from "./motion.ts";

/**
 * The small sounds he makes between words. They are worked out here, so there is nothing to download,
 * every platform gets the same ones, and he never makes exactly the same sound twice.
 */

type Vowel = "ah" | "eh" | "ee" | "oo" | "mm";
/** `pitch` is in hertz, spread evenly over the note. `rasp` is the little growl in it, `air` the breath. */
interface Note { pitch: readonly number[]; from: Vowel; to: Vowel; long: number; gap?: number; loud?: number; rasp?: number; air?: number }

const NOTES = {
  yes: [{ pitch: [430, 470], from: "eh", to: "eh", long: 0.09, gap: 0.04, loud: 0.8 }, { pitch: [560, 700, 660], from: "eh", to: "ee", long: 0.17 }],
  wow: [{ pitch: [340, 620, 760, 560], from: "oo", to: "ah", long: 0.42, rasp: 0.25 }, { pitch: [640, 520], from: "ah", to: "oo", long: 0.14, loud: 0.7 }],
  hm: [{ pitch: [300, 290], from: "mm", to: "mm", long: 0.12, gap: 0.03, loud: 0.7 }, { pitch: [310, 400, 470], from: "mm", to: "oo", long: 0.22, loud: 0.85 }],
  mm: [{ pitch: [330, 350, 290], from: "mm", to: "mm", long: 0.2, gap: 0.05, loud: 0.7 }, { pitch: [300, 330, 300], from: "mm", to: "oo", long: 0.26, loud: 0.75 }],
  hey: [{ pitch: [420, 640, 600], from: "eh", to: "ee", long: 0.24, gap: 0.05 }, { pitch: [600, 760], from: "ah", to: "ah", long: 0.12, loud: 0.85 }],
  giggle: [
    { pitch: [600, 560], from: "eh", to: "eh", long: 0.075, gap: 0.05, air: 0.35 }, { pitch: [680, 620], from: "ee", to: "eh", long: 0.075, gap: 0.05, air: 0.35 },
    { pitch: [720, 640], from: "ee", to: "eh", long: 0.075, gap: 0.055, air: 0.35, loud: 0.9 }, { pitch: [640, 520], from: "eh", to: "ah", long: 0.12, air: 0.4, loud: 0.75 },
  ],
  gasp: [{ pitch: [420, 780], from: "oo", to: "ah", long: 0.15, air: 0.8 }],
  hmph: [{ pitch: [360, 300], from: "mm", to: "mm", long: 0.09, gap: 0.02, loud: 0.8, rasp: 0.4 }, { pitch: [290, 230], from: "mm", to: "eh", long: 0.14, rasp: 0.5, air: 0.5 }],
  flop: [{ pitch: [640, 660, 480, 330, 250], from: "ah", to: "oo", long: 0.6, rasp: 0.2, loud: 0.9 }],
  purr: [{ pitch: [215, 235, 225, 205], from: "mm", to: "mm", long: 0.75, rasp: 0.95, loud: 0.6 }],
} as const satisfies Record<string, readonly Note[]>;
export type ChirpId = keyof typeof NOTES;
export const CHIRPS = Object.keys(NOTES) as ChirpId[];

/** Three resonances of the mouth and how strong each is. */
const MOUTH: Record<Vowel, readonly [readonly [number, number, number], readonly [number, number, number]]> = {
  ah: [[950, 1650, 3300], [1, 0.7, 0.25]], eh: [[720, 2250, 3400], [1, 0.75, 0.3]], ee: [[430, 2900, 3700], [1, 0.6, 0.35]],
  oo: [[480, 1050, 3000], [1, 0.45, 0.08]], mm: [[330, 1150, 2700], [0.75, 0.12, 0.04]],
};
const SHAPE: Record<Vowel, readonly [Viseme, number]> = { ah: ["aa", 0.9], eh: ["E", 0.8], ee: ["I", 0.8], oo: ["O", 0.7], mm: ["PP", 0.7] };

export interface Chirp { samples: Float32Array; rate: number; duration: number; visemes: SpeechTrack["visemes"] }

export function chirp(id: ChirpId, seed = 1, rate = 24000): Chirp {
  const rand = random(seed * 101 + 7), key = 1 + (rand() - 0.5) * 0.12, pace = 1 + (rand() - 0.5) * 0.16;
  const notes: readonly Note[] = NOTES[id], visemes: SpeechTrack["visemes"] = [];
  const duration = notes.reduce((sum, n) => sum + (n.long + (n.gap ?? 0)) * pace, 0) + 0.03;
  const samples = new Float32Array(Math.ceil(duration * rate));
  const low = [0, 0, 0], band = [0, 0, 0];
  let phase = 0, start = 0;
  for (const note of notes) {
    const long = note.long * pace, count = Math.floor(long * rate), first = Math.floor(start * rate), [fa, ga] = MOUTH[note.from], [fb, gb] = MOUTH[note.to];
    visemes.push({ at: start, shape: SHAPE[note.from][0], weight: SHAPE[note.from][1] });
    if (note.to !== note.from) visemes.push({ at: start + long * 0.45, shape: SHAPE[note.to][0], weight: SHAPE[note.to][1] });
    for (let i = 0; i < count; i++) {
      const u = i / count, k = u * (note.pitch.length - 1), j = Math.min(note.pitch.length - 2, Math.floor(k)), w = k - j, blend = w * w * (3 - 2 * w);
      const growl = 1 - (note.rasp ?? 0.08) * 0.5 * (1 + Math.sin((i / rate) * Math.PI * 2 * 27));
      const pitch = (note.pitch[j]! * (1 - blend) + note.pitch[j + 1]! * blend) * key * (1 + 0.008 * Math.sin((i / rate) * Math.PI * 2 * 6.5));
      phase = (phase + pitch / rate) % 1;
      // a rounded pulse: bright enough to have a voice, soft enough not to buzz
      const pulse = Math.exp(-28 * (phase - 0.3) ** 2) * 1.6 - 0.45, breath = (rand() * 2 - 1) * (note.air ?? 0.06);
      const rise = Math.min(1, i / (0.012 * rate)), fall = Math.min(1, (count - i) / (Math.min(0.06, long * 0.4) * rate));
      const input = (pulse * growl + breath * 0.5) * rise * fall * (note.loud ?? 1);
      let out = 0;
      for (let f = 0; f < 3; f++) {
        const at = fa[f]! * (1 - u) + fb[f]! * u, c = 2 * Math.sin((Math.PI * Math.min(at, rate / 6.5)) / rate);
        low[f]! += c * band[f]!;
        band[f]! += c * (input - low[f]! - 0.16 * band[f]!);
        out += band[f]! * (ga[f]! * (1 - u) + gb[f]! * u);
      }
      samples[first + i] = out;
    }
    start += long;
    if (note.gap) { visemes.push({ at: start, shape: "sil", weight: 0 }); start += note.gap * pace; }
  }
  visemes.push({ at: start, shape: "sil", weight: 0 });
  // as loud as the recorded lines, and faded so it cannot click
  let sum = 0, peak = 0;
  for (const s of samples) { sum += s * s; peak = Math.max(peak, Math.abs(s)); }
  const gain = Math.min(0.1 / Math.sqrt(sum / samples.length), 0.7 / peak), tail = Math.floor(0.01 * rate);
  for (let i = 0; i < samples.length; i++) samples[i]! *= gain * Math.min(1, i / 24, (samples.length - 1 - i) / tail);
  return { samples, rate, duration, visemes };
}

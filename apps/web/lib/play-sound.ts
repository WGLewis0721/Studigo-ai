import { useSyncExternalStore } from "react";

/**
 * The app's sounds, made in the browser from a few notes so there is nothing to
 * download. They are quiet, and a wrong answer never gets an alarm.
 */
export type SoundName = "tap" | "pick" | "right" | "notYet" | "next" | "portal" | "won" | "find" | "plate" | "cloth" | "tick" | "stamp" | "count" | "pop" | "gem";

/** "air" is noise through a narrow band around `hz`: cloth, dust and thumps. */
type Note = { at: number; hz: number; to?: number; long: number; loud: number; wave: OscillatorType | "air" };

const note = (at: number, hz: number, long = 0.12, loud = 0.5, wave: Note["wave"] = "triangle", to?: number): Note => ({ at, hz, to, long, loud, wave });

/** One pentatonic scale, so any two sounds that overlap still agree. */
export const SOUNDS: Record<SoundName, Note[]> = {
  tap: [note(0, 392, 0.06, 0.4, "triangle", 294)],
  pick: [note(0, 587, 0.07, 0.4), note(0.05, 784, 0.09, 0.35)],
  right: [note(0, 587, 0.1), note(0.08, 784, 0.1), note(0.16, 1175, 0.26, 0.55)],
  notYet: [note(0, 392, 0.14, 0.35, "sine"), note(0.12, 440, 0.2, 0.35, "sine")],
  next: [note(0, 294, 0.16, 0.3, "sine", 587)],
  portal: [note(0, 147, 0.5, 0.45, "sine", 587), note(0.12, 294, 0.45, 0.25, "triangle", 1175)],
  won: [note(0, 392, 0.12), note(0.1, 494, 0.12), note(0.2, 587, 0.12), note(0.3, 784, 0.42, 0.6), note(0.3, 988, 0.42, 0.3)],
  find: [note(0, 784, 0.1, 0.35, "sine"), note(0.09, 988, 0.1, 0.35, "sine"), note(0.18, 1175, 0.1, 0.4, "sine"), note(0.27, 1568, 0.5, 0.45, "sine")],
  // the results, in the order they are heard. Small speakers lose the low half of a thump, so each has a knock in the middle too
  plate: [note(0, 165, 0.34, 1.5, "sine", 62), note(0, 330, 0.16, 0.7, "triangle", 150), note(0, 900, 0.1, 1.3, "air", 240), note(0.02, 392, 0.36, 0.34), note(0.02, 587, 0.42, 0.26)],
  cloth: [note(0, 420, 0.3, 1.3, "air", 2600), note(0.27, 1500, 0.13, 0.9, "air", 500), note(0.27, 196, 0.14, 0.6, "sine", 130)],
  tick: [note(0, 784, 0.1, 0.66), note(0, 1568, 0.06, 0.26, "sine")],
  stamp: [note(0, 196, 0.26, 1.35, "sine", 78), note(0, 1700, 0.08, 1, "air", 500), note(0.03, 392, 0.4, 0.52), note(0.03, 494, 0.4, 0.4), note(0.03, 587, 0.5, 0.46), note(0.09, 1175, 0.5, 0.2, "sine")],
  count: [note(0, 1175, 0.05, 0.4)],
  pop: [note(0, 392, 0.11, 0.75, "sine", 784), note(0.05, 1175, 0.2, 0.36, "sine")],
  gem: [
    note(0, 98, 0.5, 1, "sine", 65), note(0, 247, 0.2, 0.6, "triangle", 123), note(0, 2400, 0.6, 0.5, "air", 6200),
    ...[587, 784, 988, 1175, 1568].map((hz, i) => note(0.05 + i * 0.065, hz, 0.36, 0.56)), note(0.4, 1976, 1.1, 0.42, "sine"), note(0.4, 1175, 1.1, 0.34), note(0.4, 784, 1.1, 0.34), note(0.52, 2349, 0.9, 0.2, "sine")
  ]
};
/** Steps up the same scale, for things that are counted: each one is a little higher than the last. */
const LADDER = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24];
let hiss: AudioBuffer | null = null;
function air(context: AudioContext): AudioBuffer {
  if (!hiss) {
    hiss = context.createBuffer(1, context.sampleRate, context.sampleRate);
    const data = hiss.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }
  return hiss;
}

const KEY = "studigo.sound";
const listeners = new Set<() => void>();
let audio: AudioContext | null = null;

export function soundOn(): boolean {
  try { return window.localStorage.getItem(KEY) !== "off"; } catch { return true; }
}

export function setSoundOn(on: boolean) {
  try { window.localStorage.setItem(KEY, on ? "on" : "off"); } catch { /* it lasts for this visit only */ }
  listeners.forEach((notify) => notify());
}

/** Tells `notify` each time sound is switched, here or in another tab. Returns the way to stop. */
export function onSoundChange(notify: () => void): () => void {
  listeners.add(notify); window.addEventListener("storage", notify);
  return () => { listeners.delete(notify); window.removeEventListener("storage", notify); };
}

export function useSoundOn(): boolean {
  return useSyncExternalStore(onSoundChange, soundOn, () => true);
}

/** The page's one player: opening it can take a quarter of a second, so Studigo and the game share it. It is never closed. */
export const pageAudio = () => (audio ??= new AudioContext());

let carried: ((name: SoundName, step: number) => void) | null = null;
/** The iPhone and iPad app has no page to make a sound in, so it hands over a player of its own. */
export const carrySound = (player: typeof carried) => { carried = player; };
export const playSound = (name: SoundName, step = 0) => carried ? carried(name, step) : makeSound(name, step);

/** Call from a tap or a key press: browsers keep audio off until then. It never throws. `step` plays it higher up the scale. */
export function makeSound(name: SoundName, step = 0) {
  if (typeof window === "undefined" || !soundOn()) return;
  try {
    const audio = pageAudio();
    if (audio.state === "suspended") void audio.resume();
    const start = audio.currentTime + 0.01, up = 2 ** (LADDER[Math.min(step, LADDER.length - 1)]! / 12);
    for (const { at, hz, to, long, loud, wave } of SOUNDS[name]) {
      const level = audio.createGain();
      let voice: AudioScheduledSourceNode & AudioNode, out: AudioNode, pitch: AudioParam;
      if (wave === "air") {
        const source = audio.createBufferSource(), band = audio.createBiquadFilter();
        source.buffer = air(audio); band.type = "bandpass"; band.Q.value = 0.9;
        source.connect(band); voice = source; out = band; pitch = band.frequency;
      } else {
        const tone = audio.createOscillator();
        tone.type = wave; voice = tone; out = tone; pitch = tone.frequency;
      }
      pitch.setValueAtTime(hz * up, start + at);
      if (to) pitch.exponentialRampToValueAtTime(to * up, start + at + long);
      level.gain.setValueAtTime(0.0001, start + at);
      level.gain.exponentialRampToValueAtTime(loud * 0.16, start + at + 0.012);
      level.gain.exponentialRampToValueAtTime(0.0001, start + at + long);
      out.connect(level).connect(audio.destination);
      voice.start(start + at);
      voice.stop(start + at + long + 0.02);
    }
  } catch { /* the app works the same without sound */ }
}

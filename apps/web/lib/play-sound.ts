import { useSyncExternalStore } from "react";

/**
 * The app's sounds, made in the browser from a few notes so there is nothing to
 * download. They are quiet, and a wrong answer never gets an alarm.
 */
export type SoundName = "tap" | "pick" | "right" | "notYet" | "next" | "portal" | "won" | "find";

type Note = { at: number; hz: number; to?: number; long: number; loud: number; wave: OscillatorType };

const note = (at: number, hz: number, long = 0.12, loud = 0.5, wave: OscillatorType = "triangle", to?: number): Note => ({ at, hz, to, long, loud, wave });

/** One pentatonic scale, so any two sounds that overlap still agree. */
export const SOUNDS: Record<SoundName, Note[]> = {
  tap: [note(0, 392, 0.06, 0.4, "triangle", 294)],
  pick: [note(0, 587, 0.07, 0.4), note(0.05, 784, 0.09, 0.35)],
  right: [note(0, 587, 0.1), note(0.08, 784, 0.1), note(0.16, 1175, 0.26, 0.55)],
  notYet: [note(0, 392, 0.14, 0.35, "sine"), note(0.12, 440, 0.2, 0.35, "sine")],
  next: [note(0, 294, 0.16, 0.3, "sine", 587)],
  portal: [note(0, 147, 0.5, 0.45, "sine", 587), note(0.12, 294, 0.45, 0.25, "triangle", 1175)],
  won: [note(0, 392, 0.12), note(0.1, 494, 0.12), note(0.2, 587, 0.12), note(0.3, 784, 0.42, 0.6), note(0.3, 988, 0.42, 0.3)],
  find: [note(0, 784, 0.1, 0.35, "sine"), note(0.09, 988, 0.1, 0.35, "sine"), note(0.18, 1175, 0.1, 0.4, "sine"), note(0.27, 1568, 0.5, 0.45, "sine")]
};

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

/** Call from a tap or a key press: browsers keep audio off until then. It never throws. */
export function playSound(name: SoundName) {
  if (typeof window === "undefined" || !soundOn()) return;
  try {
    const audio = pageAudio();
    if (audio.state === "suspended") void audio.resume();
    const start = audio.currentTime + 0.01;
    for (const { at, hz, to, long, loud, wave } of SOUNDS[name]) {
      const voice = audio.createOscillator(), level = audio.createGain();
      voice.type = wave;
      voice.frequency.setValueAtTime(hz, start + at);
      if (to) voice.frequency.exponentialRampToValueAtTime(to, start + at + long);
      level.gain.setValueAtTime(0.0001, start + at);
      level.gain.exponentialRampToValueAtTime(loud * 0.16, start + at + 0.012);
      level.gain.exponentialRampToValueAtTime(0.0001, start + at + long);
      voice.connect(level).connect(audio.destination);
      voice.start(start + at);
      voice.stop(start + at + long + 0.02);
    }
  } catch { /* the app works the same without sound */ }
}

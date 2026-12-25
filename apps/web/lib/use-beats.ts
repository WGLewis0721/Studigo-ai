import { useEffect, useRef, useState } from "react";
import type { Beat } from "./results";

/** Plays a list of beats on its own clock, or all of them at once. Returns how many have happened. */
export function useBeats(beats: Beat[] | null, now: boolean, onBeat: (beat: Beat) => void): number {
  const [passed, setPassed] = useState(0), hear = useRef(onBeat);
  useEffect(() => { hear.current = onBeat; });
  useEffect(() => {
    if (!beats) return;
    if (now) { setPassed(beats.length); return; }
    const timers = beats.map((beat, index) => window.setTimeout(() => { setPassed(index + 1); hear.current(beat); }, beat.at));
    return () => timers.forEach(window.clearTimeout);
  }, [beats, now]);
  return passed;
}

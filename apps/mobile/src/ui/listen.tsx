import * as Speech from "expo-speech";
import { useEffect, useState } from "react";
import { change, hush, readAlong } from "~/studigo/him";
import { Key } from "./kit";

const RATE = 0.93;
/** Reads the question out when the child asks, and his mouth follows the voice. Nothing plays by itself. */
export function Listen({ text }: { text: string }) {
  const [on, setOn] = useState(false), words = text.replace(/\s+/g, " ").trim().slice(0, 2400);
  useEffect(() => () => { void Speech.stop(); hush(); }, []);
  const done = () => { setOn(false); hush(); };
  const toggle = () => {
    void Speech.stop();
    if (on) return done();
    setOn(true);
    Speech.speak(words, { language: "en-US", rate: RATE, onStart: () => readAlong(words, RATE), onBoundary: (event: { charIndex?: number }) => { if (typeof event?.charIndex === "number") change({ spoken: event.charIndex }); }, onDone: done, onStopped: done, onError: done });
  };
  return words ? <Key tone="stone" size="small" label={on ? "Stop" : "Read it to me"} onPress={toggle} /> : null;
}

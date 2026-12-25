"use dom";

import { IS_DOM } from "expo/dom";
import { useEffect, useRef, useState } from "react";
import { carryFiles } from "@/components/companion/files";
import { startLive, type Framing, type Live } from "@/components/companion/live";
import { readWorn } from "@/lib/closet";
import { makeSound, setSoundOn } from "@/lib/play-sound";
import packed from "~/packed/character.json";
import type { Him } from "./him";

const files: Record<string, string> = packed;
carryFiles(async (name) => {
  const text = files[name];
  if (!text) throw new Error(`He has no ${name}.`);
  const raw = atob(text), bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i += 1) bytes[i] = raw.charCodeAt(i);
  return bytes.buffer;
});

type Props = Pick<Him, "worn" | "thinking" | "working" | "sound" | "news" | "look" | "heard" | "reading" | "spoken"> & {
  calm: boolean; /** A screen has a place for him. */ shown: boolean; framing: Framing;
  onLive(live: boolean): Promise<void>;
  /** His window has opened, for the first time or again after the phone closed it to save memory. */
  onOpen(): Promise<void>;
  /** What he says when he is poked. */
  onWords(words: string): Promise<void>;
  dom?: import("expo/dom").DOMProps;
};

/** The same 3D Studigo as on the website, from the same files, drawn into one small see-through window. */
export default function StudigoLive({ shown, framing, worn, thinking, working, sound, news, look, heard, reading, spoken, calm, onLive, onOpen, onWords }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null), [he, setHe] = useState<Live | null>(null), said = useRef(-1), touch = useRef<{ x: number; y: number; pet: boolean } | null>(null), mouth = useRef<ReturnType<Live["read"]> | null>(null);

  useEffect(() => {
    let gone = false, live: Live | null = null;
    void onOpen();
    startLive(canvas.current!, {
      motion: calm ? "calm" : "full", heard: true,
      onFrame({ voice, line }) {
        if (voice.n === said.current) return;
        const first = said.current < 0;
        said.current = voice.n;
        if (!first && voice.line && line && !voice.line.startsWith("hello")) void onWords(line.text);
      },
      onStop() { setHe(null); void onLive(false); }
    }).then((ready) => { if (gone) return ready.stop(); live = ready; setHe(ready); void onLive(true); }, (reason) => { console.info("Studigo is a drawing on this device.", reason); void onLive(false); });
    return () => { gone = true; live?.stop(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- he is made once
  }, []);

  useEffect(() => { he?.frame(framing, "right", 1); }, [he, framing]);
  useEffect(() => { he?.show(shown); if (!shown) { he?.release(); he?.look(null); } }, [he, shown]);
  useEffect(() => { he?.wear(readWorn(worn)); }, [he, worn]);
  useEffect(() => { he?.thinking(thinking); he?.working(working); }, [he, thinking, working]);
  useEffect(() => { he?.motion(calm ? "calm" : "full"); }, [he, calm]);
  useEffect(() => { setSoundOn(sound); he?.sound(sound); }, [he, sound]);
  useEffect(() => { if (news?.event.name === "smile") he?.smile(); else if (news) he?.event(news.event); }, [he, news?.n]); // eslint-disable-line react-hooks/exhaustive-deps -- once for each piece of news
  useEffect(() => { if (heard) makeSound(heard.name, heard.step); }, [heard?.n]); // eslint-disable-line react-hooks/exhaustive-deps -- once for each sound
  useEffect(() => {
    if (!he || !reading) return;
    const reader = he.read(reading.text, reading.rate);
    mouth.current = reader;
    return () => { mouth.current = null; reader.stop(); };
  }, [he, reading?.n]); // eslint-disable-line react-hooks/exhaustive-deps -- once for each reading
  useEffect(() => { if (spoken > 0) mouth.current?.reached(spoken); }, [spoken]);
  useEffect(() => {
    if (!look || !he) return;
    he.look(look);
    const back = window.setTimeout(() => he.look(null), 1400);
    return () => window.clearTimeout(back);
  }, [he, look?.n]); // eslint-disable-line react-hooks/exhaustive-deps -- once for each look

  return (
    <canvas ref={canvas} aria-hidden="true" style={{ position: IS_DOM ? "fixed" : "absolute", inset: 0, width: "100%", height: "100%", touchAction: "none" }}
      onPointerDown={(event) => { touch.current = { x: event.clientX, y: event.clientY, pet: false }; event.currentTarget.setPointerCapture(event.pointerId); }}
      onPointerMove={(event) => {
        const at = touch.current;
        if (!at) return;
        if (Math.hypot(event.clientX - at.x, event.clientY - at.y) > 8) at.pet = true;
        if (at.pet) he?.pet(event.clientX, event.clientY);
      }}
      onPointerUp={(event) => { if (touch.current?.pet) he?.release(); else if (!he?.poke(event.clientX, event.clientY)) he?.look({ x: event.clientX, y: event.clientY }); touch.current = null; }}
      onPointerCancel={() => { he?.release(); touch.current = null; }} />
  );
}

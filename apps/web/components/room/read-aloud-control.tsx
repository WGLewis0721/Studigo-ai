"use client";

import { useEffect, useRef, useState } from "react";
import { useCompanion } from "@/components/companion/companion";

/** Explicit on-demand OS/browser speech. Never autoplays or records audio. */
export function ReadAloudControl({ text, label = "Read this aloud" }: { text: string; label?: string }) {
  const utterance = useRef<SpeechSynthesisUtterance | null>(null);
  const companion = useCompanion();
  /** Studigo's mouth, while this control is reading. */
  const reader = useRef<ReturnType<typeof companion.read>>(null);
  const hush = () => { reader.current?.stop(); reader.current = null; };
  const [status, setStatus] = useState<"idle" | "playing" | "paused" | "unavailable">("idle");
  useEffect(() => () => {
    if (utterance.current && typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    utterance.current = null;
    reader.current?.stop();
  }, []);
  function play() {
    if (!text.trim()) return;
    if (!("speechSynthesis" in window) || typeof SpeechSynthesisUtterance === "undefined") {
      setStatus("unavailable");
      return;
    }
    window.speechSynthesis.cancel();
    hush();
    // OCR line breaks are visual wraps, not pauses in a sentence.
    const message = new SpeechSynthesisUtterance(text.replace(/\s+/g, " ").trim().slice(0, 2400));
    message.lang = document.documentElement.lang || navigator.language || "en-US";
    message.rate = 0.93;
    // Cancelling an earlier reading ends it late: only the current one may stop his mouth.
    const mine = () => utterance.current === message;
    message.onstart = () => { if (mine()) reader.current = companion.read(message.text, message.rate); };
    message.onboundary = (event) => { if (mine()) reader.current?.reached(event.charIndex); };
    message.onend = () => { if (!mine()) return; hush(); utterance.current = null; setStatus("idle"); };
    message.onerror = () => { if (!mine()) return; hush(); utterance.current = null; setStatus("unavailable"); };
    utterance.current = message;
    window.speechSynthesis.speak(message);
    setStatus("playing");
  }
  function pause() {
    if (!("speechSynthesis" in window)) return;
    window.speechSynthesis.pause();
    reader.current?.pause();
    setStatus("paused");
  }
  function resume() {
    if (!("speechSynthesis" in window)) return;
    window.speechSynthesis.resume();
    reader.current?.resume();
    setStatus("playing");
  }
  function stop() {
    hush();
    utterance.current = null;
    if ("speechSynthesis" in window) window.speechSynthesis.cancel();
    setStatus("idle");
  }
  return <div className="readAloudControl" role="group" aria-label={label}>
    {status === "playing" ? <button type="button" onClick={pause}>Pause reading</button> :
      status === "paused" ? <button type="button" onClick={resume}>Resume reading</button> :
        <button type="button" onClick={play} disabled={!text.trim()}>Read to me</button>}
    {(status === "playing" || status === "paused") &&
      <button type="button" onClick={stop}>Stop</button>}
    {status === "unavailable" && <span role="status">Audio is unavailable. The text is still here.</span>}
  </div>;
}

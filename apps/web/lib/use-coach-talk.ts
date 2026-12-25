"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { asksWhatHeRemembers, whatHeRemembers, type AboutMe, type Recall } from "@studigo/learning";
import { readGauge } from "./accuracy-bar";
import { operationHeaders } from "./ai-operation-client";
import { exchanges, readFrames, talkFailure, NEVER_ANSWERED, type Exchange, type Failure, type Said, type TalkEvent, type Went } from "./coach-talk";
import type { RestoredThread } from "./thread-restore";

export type CoachTalk = {
  phase: "opening" | "ready" | "waiting";
  /** Oldest first. The last one is what is on the screen. */
  talk: Exchange[];
  /** The question he is waiting on. */
  open: string | null;
  went: Went | null;
  /** The last reply came during this visit, so it is worth telling rather than just showing. */
  fresh: boolean;
  failure: Failure | null;
  say(text: string): void;
  again(): void;
  startOver(): void;
};

const CHANGE_IT = "tap About me on your island";

/** The child's side of the same Coach chat: one saved conversation for each class, read back when the screen opens. */
export function useCoachTalk({ roomId, about, recall }: { roomId: string; about: AboutMe | null; recall: Recall | null }): CoachTalk {
  const [phase, setPhase] = useState<CoachTalk["phase"]>("opening");
  const [messages, setMessages] = useState<Said[]>([]);
  const [open, setOpen] = useState<string | null>(null);
  const [went, setWent] = useState<Went | null>(null);
  const [fresh, setFresh] = useState(false);
  const [failure, setFailure] = useState<Failure | null>(null);
  const chat = useRef<string | null>(null), busy = useRef(true), here = useRef(true);
  /** One id for each thing they say. Trying again keeps it, so an answer is never counted twice. */
  const lost = useRef<{ id: string; text: string } | null>(null);

  useEffect(() => {
    here.current = true;
    void (async () => {
      const response = await fetch(`/api/chat/thread?roomId=${encodeURIComponent(roomId)}`, { headers: { accept: "application/json" } }).catch(() => null);
      const saved = response?.ok ? (await response.json().catch(() => null) as { coach?: RestoredThread } | null)?.coach : null;
      if (!here.current) return;
      if (saved) {
        const last = saved.messages.at(-1);
        chat.current = saved.conversationId;
        setMessages(saved.messages.map(({ id, role, content, citations }) => ({ id, role, content, citations })));
        setOpen(saved.openQuestion);
        if (saved.turn === "interrupted" && saved.retryInteractionId && last) { lost.current = { id: saved.retryInteractionId, text: last.content }; setFailure(NEVER_ANSWERED); }
      }
      busy.current = false;
      setPhase("ready");
    })();
    return () => { here.current = false; };
  }, [roomId]);

  async function send(id: string, text: string) {
    if (busy.current) return;
    busy.current = true;
    lost.current = { id, text };
    setPhase("waiting");
    setFailure(null);
    setWent(null);
    setMessages((all) => [...all.filter((message) => message.id !== id), { id, role: "user", content: text, citations: [] }]);
    let status: number | null = null, reason = "", done: TalkEvent | null = null;
    try {
      const response = await fetch("/api/chat", {
        method: "POST", headers: operationHeaders(id),
        body: JSON.stringify({ roomId, question: text, mode: "coach", surface: "coach", interactionId: id, conversationId: chat.current, gauge: readGauge(roomId) })
      });
      status = response.status;
      if (!response.ok || status === 202 || !response.body) reason = (await response.json().catch(() => null) as { error?: string } | null)?.error ?? "";
      else {
        const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
        for (let rest = "", part = await reader.read(); !part.done; part = await reader.read()) {
          const read = readFrames(rest + part.value);
          rest = read.rest;
          for (const event of read.events) {
            if (event.type === "start" && event.conversationId) chat.current = event.conversationId;
            if (event.type === "done") done = event;
          }
        }
      }
    } catch { /* A dropped connection is told below, in his words. */ }
    if (!here.current) return;
    busy.current = false;
    setPhase("ready");
    if (!done?.text) { setFailure(talkFailure(status, reason)); return; }
    lost.current = null;
    const reply: Said = { id: crypto.randomUUID(), role: "assistant", content: done.text, citations: done.citations ?? [] };
    setMessages((all) => [...all, reply]);
    setOpen(done.question ?? null);
    setWent(done.went ?? null);
    setFresh(true);
  }

  function say(words: string) {
    const text = words.trim();
    if (!text || busy.current) return;
    // What he remembers is read from the record and never goes to a model, so he cannot make a memory up.
    if (about && asksWhatHeRemembers(text)) {
      setFailure(null); setWent(null); setFresh(true);
      setMessages((all) => [...all, { id: crypto.randomUUID(), role: "user", content: text, citations: [], local: true },
        { id: crypto.randomUUID(), role: "assistant", content: whatHeRemembers(about, recall, new Date(), CHANGE_IT), citations: [], local: true }]);
      return;
    }
    void send(crypto.randomUUID(), text);
  }

  async function startOver() {
    if (busy.current) return;
    if (chat.current) {
      const cleared = await fetch("/api/chat/clear", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ roomId, conversationId: chat.current, surface: "coach" }) }).catch(() => null);
      if (!here.current) return;
      if (!cleared?.ok) { setFailure({ line: "I couldn't start over just now. Try again in a minute.", again: false }); return; }
    }
    chat.current = null; lost.current = null;
    setMessages([]); setOpen(null); setWent(null); setFailure(null); setFresh(false);
  }

  return {
    phase, talk: useMemo(() => exchanges(messages), [messages]), open, went, fresh, failure, say,
    again: () => { if (lost.current) void send(lost.current.id, lost.current.text); },
    startOver: () => void startOver()
  };
}

"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { beatHit, lessonFailure, lessonSteps, stepAt, wrongToCross, type LessonMission, type LessonSnapshot, type LessonStep } from "./lesson-run";
import { formativeReflection } from "./learning-mission-stages";
import type { MathLesson } from "./math-lesson";
import { playSound } from "./play-sound";
import type { Topic } from "./rooms";

export type Lesson = {
  phase: "opening" | "failed" | "thin" | "reading" | "math" | "asking" | "answered" | "done";
  topic: Topic;
  step: LessonStep | null;
  /** Counted over the questions only. */
  now: number;
  total: number;
  source: LessonSnapshot["source"];
  documentId: string | null;
  picked: number[];
  crossed: number | null;
  /** The child asked to be shown the answer. */
  shown: boolean;
  hit: boolean;
  busy: boolean;
  failure: { line: string; fix: "retry" | "bag" } | null;
  told: { state: "loading" | "failed" } | { state: "ready"; text: string } | null;
  /** Problems like the ones on the page, worked together after the reading. Null when the page has none. */
  math: MathLesson | null;
  mathDone(): void;
  pick(index: number): void;
  check(): void;
  hint(): void;
  next(): void;
  tellMe(): void;
  retry(): void;
  again(): void;
};

class LessonError extends Error {
  constructor(readonly status: number | null) { super("lesson"); }
}

/** One topic's lesson, opened at once: a saved place comes back, anything else starts fresh. The database owns the place. */
export function useLesson(roomId: string, topic: Topic): Lesson {
  const [snapshot, setSnapshot] = useState<LessonSnapshot | null>(null);
  const [question, setQuestion] = useState(0);
  const [picked, setPicked] = useState<number[]>([]);
  const [crossed, setCrossed] = useState<number | null>(null);
  const [outcome, setOutcome] = useState<"right" | "wrong" | "shown" | null>(null);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<Lesson["failure"]>(null);
  const [told, setTold] = useState<Lesson["told"]>(null);
  const [math, setMath] = useState<MathLesson | null>(null);
  const [mathPart, setMathPart] = useState<"ahead" | "now" | "over">("ahead");
  const working = useRef(false), takes = useRef(0);
  const saving = useRef<Promise<unknown>>(Promise.resolve());

  const mission = snapshot?.mission ?? null, source = snapshot?.source ?? null;
  const steps = useMemo(() => source ? lessonSteps(topic.objective || topic.title, source.excerpt) : [], [source, topic.objective, topic.title]);
  const at = mission && mission.phase !== "done" ? stepAt(steps, mission.phase, question) : -1;
  const step = at >= 0 ? steps[at]! : null;
  const asked = steps.filter((item) => item.beat.kind !== "read");
  const now = Math.max(0, at - 1);

  async function send(body: Record<string, unknown>, current: LessonMission | null): Promise<LessonSnapshot> {
    const response = await fetch("/api/learn/mission", {
      method: "POST", headers: { "content-type": "application/json" }, keepalive: body.action === "question",
      body: JSON.stringify({ roomId, topicId: topic.id, requestId: crypto.randomUUID(), expectedRevision: current?.revision ?? 0, ...body })
    }).catch(() => null);
    const payload = await response?.json().catch(() => null) as LessonSnapshot | null;
    if (!response?.ok || !payload) throw new LessonError(response?.status ?? null);
    return payload;
  }

  /** Without the guided journey the server needs to be told which passage to teach from. */
  async function begin(current: LessonMission | null, journey: boolean): Promise<LessonSnapshot> {
    let chunkId: string | null = null;
    if (!journey) {
      const reading = await fetch("/api/learn", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ roomId, topicId: topic.id }) }).catch(() => null);
      const found = await reading?.json().catch(() => null) as { citations?: { chunkId?: string }[] } | null;
      chunkId = found?.citations?.find((citation) => citation.chunkId)?.chunkId ?? null;
      if (!chunkId) throw new LessonError(reading?.ok ? 422 : reading?.status ?? null);
    }
    return send({ action: current ? "restart" : "start", reflection: null, chunkId }, current);
  }

  function clear() {
    setPicked([]);
    setCrossed(null);
    setOutcome(null);
  }

  function show(next: LessonSnapshot) {
    setSnapshot(next);
    setQuestion(next.journey?.question ?? 0);
    clear();
  }

  async function run(job: () => Promise<void>) {
    if (working.current) return;
    working.current = true;
    setBusy(true);
    setFailure(null);
    try {
      await saving.current;
      await job();
    } catch (error) {
      setFailure(lessonFailure(error instanceof LessonError ? error.status : null));
    } finally {
      working.current = false;
      setBusy(false);
    }
  }

  const open = (fresh: boolean) => run(async () => {
    const response = await fetch(`/api/learn/mission?roomId=${encodeURIComponent(roomId)}`, { cache: "no-store" }).catch(() => null);
    const saved = await response?.json().catch(() => null) as LessonSnapshot | null;
    if (!response?.ok || !saved) throw new LessonError(response?.status ?? null);
    const kept = saved.mission;
    const resume = !fresh && kept && kept.topic_id === topic.id && saved.sourceCurrent !== false;
    show(!resume ? await begin(kept, Boolean(saved.journey)) : kept.paused ? await send({ action: "resume" }, kept) : saved);
  });

  /** On to the next phase that has something in it. A page can be too short to fill all four. */
  const advance = (reflection: "ready" | "review" | null) => run(async () => {
    let snap = await send({ action: "advance", reflection }, mission);
    while (snap.mission && snap.mission.phase !== "done" && stepAt(steps, snap.mission.phase, 0) < 0) {
      snap = await send({ action: "advance", reflection: snap.mission.phase === "try" ? "review" : null }, snap.mission);
    }
    show(snap);
    playSound("next");
  });

  /** Asked for while the page is being read. A lesson without it goes straight to the questions. */
  async function findMath() {
    const take = takes.current++;
    setMathPart("ahead");
    const response = await fetch(`/api/learn/math?roomId=${encodeURIComponent(roomId)}&topicId=${encodeURIComponent(topic.id)}&take=${take}`, { cache: "no-store" }).catch(() => null);
    const found = response?.ok ? await response.json().catch(() => null) as { math?: MathLesson | null } | null : null;
    if (take === takes.current - 1) setMath(found?.math ?? null);
  }

  useEffect(() => {
    void open(false);
    void findMath();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- a lesson opens once; the screen is remounted for another topic
  }, []);

  function settle(result: "right" | "wrong" | "shown") {
    setOutcome(result);
    playSound(result === "right" ? "right" : "notYet");
  }

  function next() {
    if (!step || !mission || busy) return;
    if (step.last) {
      void advance(formativeReflection(step.phase, outcome !== null, outcome === "right" && crossed === null));
      return;
    }
    playSound("next");
    const place = step.question + 1;
    setQuestion(place);
    clear();
    if (!snapshot?.journey) return;
    // Saved in order and never waited on: a lost save costs one step's place, not the lesson.
    saving.current = saving.current.then(() => send({ action: "question", question: place }, mission)).catch(() => {});
  }

  async function tellMe() {
    setTold({ state: "loading" });
    const response = await fetch("/api/learn", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ roomId, topicId: topic.id }) }).catch(() => null);
    const answer = await response?.json().catch(() => null) as { explanation?: string } | null;
    setTold(response?.ok && answer?.explanation?.trim() ? { state: "ready", text: answer.explanation } : { state: "failed" });
  }

  const beat = step?.beat;
  const forward = () => mission && !step ? void advance(mission.phase === "try" ? "review" : null) : next();
  return {
    phase: !snapshot ? failure ? "failed" : "opening" : failure ? "failed" : mission?.phase === "done" ? "done" : mathPart === "now" && math ? "math" : !step ? "thin" : beat?.kind === "read" ? "reading" : outcome ? "answered" : "asking",
    topic, step, now, source, documentId: mission?.document_id ?? null, picked, crossed, busy, failure, told, math: mathPart === "over" ? null : math,
    total: asked.length,
    shown: outcome === "shown", hit: outcome === "right",
    pick(index) {
      if (outcome || !beat || beat.kind === "read" || index === crossed) return;
      playSound("pick");
      setPicked(beat.kind !== "boxes" ? [index] : picked.includes(index) ? picked.filter((item) => item !== index) : [...picked, index]);
    },
    check() { if (!outcome && beat && picked.length) settle(beatHit(beat, picked) ? "right" : "wrong"); },
    hint() {
      if (outcome || !beat) return;
      const out = wrongToCross(beat, picked, crossed);
      if (out === null) { setPicked([]); settle("shown"); return; }
      setCrossed(out);
      setPicked(picked.filter((index) => index !== out));
    },
    next() {
      if (!math || mathPart !== "ahead" || mission?.phase !== "brief") { forward(); return; }
      playSound("next");
      setMathPart("now");
    },
    mathDone() { setMathPart("over"); forward(); },
    tellMe: () => void tellMe(),
    retry: () => void open(false),
    again: () => { setTold(null); void open(true); void findMath(); }
  };
}

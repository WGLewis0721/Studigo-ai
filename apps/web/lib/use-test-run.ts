"use client";

import { useEffect, useRef, useState } from "react";
import { createGestureBook, operationHeaders } from "./ai-operation-client";
import { ASSESSMENT_MODES } from "./practice-assessment";
import { firstOpen, nextPlace, openOnes, rightOf, testCount, type Gate, type TestAnswer, type TestAnswers, type TestQuestion, type TestResult } from "./test-run";

/** `gate` is before a test, `check` is before handing it in, `review` goes over what got away. */
export type TestPhase = "opening" | "gate" | "building" | "answering" | "check" | "marking" | "finished" | "review" | "failed";
type Saved = { id: string; status: "draft" | "submitted"; result: TestResult | null; draft_answers?: TestAnswers | null };

export type TestRun = {
  phase: TestPhase;
  gate: Gate;
  questions: TestQuestion[];
  index: number;
  answers: TestAnswers;
  /** Places without an answer yet. */
  open: number[];
  result: TestResult | null;
  /** The last answer did not reach the server. It is still on the screen. */
  unsaved: boolean;
  error: string | null;
  start: () => void;
  /** A new test, even when one is half done. */
  fresh: () => void;
  answer: (value: TestAnswer) => void;
  goTo: (index: number) => void;
  next: () => void;
  /** Back to the questions without an answer, one after another. */
  sweep: () => void;
  handIn: () => void;
  review: () => void;
  /** Which of the ones that got away is on the screen. */
  at: number;
  nextLook: () => void;
  retry: () => void;
};

const BUILD_FAILED = "I couldn't write the test just now. Your pages are fine.";
const MARK_FAILED = "I couldn't mark it just now. Your answers are safe.";
const OPEN_FAILED = "I couldn't open your test just now. Nothing is lost.";

const read = async <T,>(response: Response) => await response.json().catch(() => null) as T | null;

/** A whole test: it is written once, every answer is saved as it is given, and nothing is marked until it is handed in. */
export function useTestRun({ roomId, topicIds }: { roomId: string; topicIds: string[] }): TestRun {
  const [phase, setPhase] = useState<TestPhase>("opening"), [gate, setGate] = useState<Gate>({ kind: "new", count: testCount(topicIds.length) });
  const [testId, setTestId] = useState<string | null>(null), [questions, setQuestions] = useState<TestQuestion[]>([]), [answers, setAnswers] = useState<TestAnswers>({});
  const [index, setIndex] = useState(0), [at, setAt] = useState(0), [result, setResult] = useState<TestResult | null>(null), [unsaved, setUnsaved] = useState(false);
  const [error, setError] = useState<string | null>(null), again = useRef<() => void>(() => {});
  const sweeping = useRef(false), open = openOnes(questions, answers);
  const gestures = useRef(createGestureBook()), saving = useRef<Promise<void>>(Promise.resolve()), version = useRef(0);

  const fail = (words: string, retry: () => void) => { again.current = retry; setError(words); setPhase("failed"); };

  async function load(id: string): Promise<{ test: Saved; questions: TestQuestion[] } | null> {
    const response = await fetch(`/api/practice-tests?testId=${encodeURIComponent(id)}`).catch(() => null);
    const found = response?.ok ? await read<{ test: Saved; questions: TestQuestion[] }>(response) : null;
    if (!found?.questions?.length) return null;
    setTestId(id); setQuestions(found.questions); setAnswers(found.test.draft_answers ?? {}); setUnsaved(false);
    setIndex(firstOpen(found.questions, found.test.draft_answers ?? {}));
    return found;
  }

  async function opening() {
    setPhase("opening"); setError(null);
    const response = await fetch(`/api/practice-tests?roomId=${encodeURIComponent(roomId)}`).catch(() => null);
    const list = response?.ok ? await read<{ tests: Saved[] }>(response) : null;
    if (!list) { fail(OPEN_FAILED, () => void opening()); return; }
    const newest = list.tests[0], last = list.tests.find((test) => test.result);
    if (last?.result) { setResult(last.result); setGate({ kind: "again", right: rightOf(last.result), total: last.result.reviews.length }); }
    if (newest?.status === "draft") {
      const found = await load(newest.id);
      if (found) setGate({ kind: "going", done: found.questions.length - openOnes(found.questions, found.test.draft_answers ?? {}).length, total: found.questions.length });
    }
    setPhase("gate");
  }

  async function build() {
    const body = JSON.stringify({ roomId, count: testCount(topicIds.length), kinds: ASSESSMENT_MODES, topicIds }), attempt = gestures.current.begin("test-build", body);
    if (!attempt.started) return;
    setPhase("building"); setError(null);
    const response = await fetch("/api/practice-tests", { method: "POST", headers: operationHeaders(attempt.id), body }).catch(() => null);
    if (response) gestures.current.finish("test-build", response.status);
    const made = response?.status === 201 ? await read<{ testId: string }>(response) : null;
    if (made && await load(made.testId)) { setResult(null); setPhase("answering"); return; }
    gestures.current.abort("test-build");
    fail(BUILD_FAILED, () => void build());
  }

  function answer(value: TestAnswer) {
    const question = questions[index];
    if (!question || phase !== "answering") return;
    const next = { ...answers, [question.id]: value }, mine = ++version.current;
    setAnswers(next);
    // one save at a time, so an older one can never land on top of a newer one
    saving.current = saving.current.catch(() => {}).then(async () => {
      if (mine !== version.current) return;
      const response = await fetch("/api/practice-tests", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ testId, answers: next }) }).catch(() => null);
      if (mine === version.current) setUnsaved(!response?.ok);
    });
  }

  async function handIn() {
    if (!testId) return;
    const slot = `test-hand-in:${testId}`, body = JSON.stringify({ testId, answers }), attempt = gestures.current.begin(slot, body);
    if (!attempt.started) return;
    setPhase("marking"); setError(null);
    await saving.current.catch(() => {});
    const response = await fetch("/api/practice-tests/submit", { method: "POST", headers: operationHeaders(attempt.id), body }).catch(() => null);
    if (response) gestures.current.finish(slot, response.status);
    const marked = response?.status === 200 ? await read<{ result: TestResult }>(response) : null;
    if (marked?.result?.reviews) { setResult(marked.result); setPhase("finished"); return; }
    gestures.current.abort(slot);
    fail(MARK_FAILED, () => void handIn());
  }

  useEffect(() => {
    void opening();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when the screen opens
  }, []);
  useEffect(() => {
    if (!unsaved || !window.addEventListener) return; // the iPhone app has no tab to close
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [unsaved]);

  return {
    phase, gate, questions, index, answers, open, result, unsaved, error, answer,
    start: () => { if (gate.kind === "going") setPhase("answering"); else void build(); },
    fresh: () => void build(),
    goTo: (place) => { sweeping.current = false; setIndex(Math.max(0, Math.min(questions.length - 1, place))); setPhase("answering"); },
    next: () => { const place = nextPlace(index, questions.length, open, sweeping.current); if (place === "check") setPhase("check"); else setIndex(place); },
    sweep: () => { sweeping.current = true; setIndex(open[0] ?? 0); setPhase("answering"); },
    handIn: () => void handIn(),
    at,
    review: () => { setAt(0); setPhase("review"); },
    nextLook: () => setAt(at + 1),
    retry: () => again.current()
  };
}

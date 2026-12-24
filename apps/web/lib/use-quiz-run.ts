"use client";

import { startTransition, useEffect, useRef, useState } from "react";
import type { CompanionEvent } from "./companion-logic";
import { createGestureBook, operationHeaders } from "./ai-operation-client";
import { ASSESSMENT_MODES } from "./practice-assessment";
import {
  attemptBody, buildBody, isAnswered, plainFailure,
  type QuizRun, type RunAnswer, type RunPhase, type RunQuestion, type RunResult
} from "./quiz-run";

/** Play mode starts by itself: the questions are built on mount, with no setup screen. */
export function useQuizRun({ roomId, topicIds, count = 5, onGraded, companion }: {
  roomId: string;
  topicIds: string[];
  count?: number;
  onGraded?: () => void;
  companion: { event(name: CompanionEvent): void };
}): QuizRun {
  const [phase, setPhase] = useState<RunPhase>("building");
  const [questions, setQuestions] = useState<RunQuestion[]>([]);
  const [index, setIndex] = useState(0);
  const [answers, setAnswers] = useState<RunAnswer[]>([]);
  const [choice, setChoiceState] = useState<number | null>(null);
  const [written, setWrittenState] = useState("");
  const [result, setResult] = useState<RunResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [buildFailed, setBuildFailed] = useState(false);
  const gestures = useRef(createGestureBook());
  const pending = useRef<1 | 3 | null>(null);

  const question = phase === "building" || phase === "failed" || phase === "finished" ? null : questions[index] ?? null;

  async function build() {
    if (!topicIds.length) {
      setBuildFailed(true);
      setError("Studigo has no topic to quiz on yet.");
      setPhase("failed");
      return;
    }
    const body = buildBody(roomId, topicIds, count, ASSESSMENT_MODES);
    const attempt = gestures.current.begin("quiz-build", body);
    if (!attempt.started) return;
    setPhase("building");
    setError(null);
    setBuildFailed(false);
    setAnswers([]);
    setIndex(0);
    setChoiceState(null);
    setWrittenState("");
    setResult(null);

    let status: number | null = null;
    try {
      const response = await fetch("/api/quiz", { method: "POST", headers: operationHeaders(attempt.id), body });
      status = response.status;
      gestures.current.finish("quiz-build", status);
      const payload = await response.json().catch(() => null) as { questions?: RunQuestion[] } | null;
      if (response.ok && status !== 202 && status !== 409 && payload?.questions?.length) {
        setQuestions(payload.questions);
        setPhase("answering");
        return;
      }
    } catch { /* A dropped connection is reported below, in plain words. */ }
    gestures.current.abort("quiz-build");
    setError(plainFailure("build", status));
    setBuildFailed(true);
    setPhase("failed");
  }

  async function send(confidence: 1 | 3) {
    if (!question || phase !== "answering" || !isAnswered(question, choice, written)) return;
    const slot = `quiz-grade:${question.id}`;
    const body = attemptBody(question, choice, written, confidence);
    const attempt = gestures.current.begin(slot, body);
    if (!attempt.started) return;

    pending.current = confidence;
    setPhase("checking");
    setError(null);
    let status: number | null = null;
    let graded: RunResult | null = null;
    try {
      const response = await fetch("/api/quiz/attempt", { method: "POST", headers: operationHeaders(attempt.id), body });
      status = response.status;
      gestures.current.finish(slot, status);
      const payload = await response.json().catch(() => null) as RunResult | null;
      if (response.ok && status !== 202 && status !== 409 && payload) graded = payload;
    } catch { /* Reported below, with the answer kept. */ }

    if (!graded) {
      gestures.current.abort(slot);
      setError(plainFailure("grade", status));
      setPhase("answering");
      return;
    }
    pending.current = null;
    setResult({ ...graded, confidence });
    setAnswers((previous) => [...previous, { score: graded.score, confidence, isCorrect: Boolean(graded.isCorrect), comeback: Boolean(question.comeback) }]);
    companion.event(graded.isCorrect ? question.comeback ? "comeback" : "correct" : confidence === 3 ? "blindspot" : "wrong");
    setPhase("result");
    if (onGraded) startTransition(onGraded);
  }

  function next() {
    const last = index + 1 >= questions.length;
    if (last) companion.event("setDone");
    setIndex(index + 1);
    setChoiceState(null);
    setWrittenState("");
    setResult(null);
    setError(null);
    setPhase(last ? "finished" : "answering");
  }

  function retry() {
    if (buildFailed) void build();
    else if (pending.current) void send(pending.current);
  }

  useEffect(() => {
    void build();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- one build when the screen opens; "Another five" calls build again
  }, []);

  return {
    phase,
    question,
    index,
    total: questions.length,
    answers,
    choice,
    setChoice: (picked) => {
      if (phase !== "answering") return;
      setError(null);
      setChoiceState(picked);
    },
    written,
    setWritten: (text) => {
      if (phase !== "answering") return;
      setError(null);
      setWrittenState(text);
    },
    result,
    error,
    send: (confidence) => void send(confidence),
    next,
    again: () => void build(),
    retry
  };
}

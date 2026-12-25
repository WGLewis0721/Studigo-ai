"use client";

import "./quiz-play.css";
import Link from "next/link";
import { useEffect, useRef, useState, type MouseEvent } from "react";
import { studigoHere } from "@/components/companion/summon";
import { CitationChips } from "@/components/room/citations";
import { MathAnswer, MathPrompt } from "@/components/room/math-question";
import { MathText } from "@/components/room/math-text";
import { readMathAsk } from "@/lib/math-question";
import { playSound } from "@/lib/play-sound";
import { spokenQuestion } from "@/lib/practice-assessment";
import type { Block } from "@/lib/results";
import {
  SURE_WRONG_LINE, choiceForKey, countWord, endLines, isAnswered, resultHeading, summarize, usesChoices, whyLines,
  type QuizRun, type RunQuestion
} from "@/lib/quiz-run";
import { HowFar, PlayKey, PlayLink, Says, SoundKey } from "./kit";
import { Results, spokenResult } from "./results";
import { PlayStudigo } from "./studigo";

const BLANK = "____";

/** The whole screen: one question, one key that matters, and the way out. */
export function QuizPlay({ run, title, won, leaveHref, onLeave, onDone }: {
  run: QuizRun;
  /** What the round was about. */
  title: string;
  /** What the saved answers say it won. Undefined until that is known. */
  won: Block[] | undefined;
  leaveHref: string;
  onLeave?: () => void;
  onDone: () => void;
}) {
  const [asking, setAsking] = useState(false);
  const [slow, setSlow] = useState(false);
  const [showSource, setShowSource] = useState(false);
  const questionRef = useRef<HTMLHeadingElement>(null);
  const resultRef = useRef<HTMLHeadingElement>(null);

  const question = run.question;
  const finished = run.phase === "finished";
  const choosing = question ? usesChoices(question.kind) : false;
  const binary = question?.kind === "true_false";
  const answered = question ? isAnswered(question, run.choice, run.written) : false;
  const locked = run.phase !== "answering";
  const math = question ? readMathAsk(question.prompt) : null;
  const correct = run.result?.isCorrect ?? false;
  const sureWrong = !correct && run.result?.confidence === 3;
  const citations = run.result?.citations ?? [];
  const questionId = question?.id ?? null;

  useEffect(() => {
    if (run.phase !== "building") return;
    setSlow(false);
    const timer = window.setTimeout(() => setSlow(true), 10_000);
    return () => window.clearTimeout(timer);
  }, [run.phase]);

  useEffect(() => { setShowSource(false); }, [run.index, run.phase]);

  useEffect(() => {
    if (questionId && run.phase === "answering") questionRef.current?.focus();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- focus moves when a new question appears, not on every change
  }, [questionId]);

  useEffect(() => {
    if (run.phase === "result") { resultRef.current?.focus(); playSound(correct ? "right" : "notYet"); }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once for each phase
  }, [run.phase]);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (asking) {
        if (event.key === "Escape") setAsking(false);
        return;
      }
      const target = event.target instanceof HTMLElement ? event.target : null;
      const typing = target?.matches("input, textarea") ?? false;
      const onControl = target?.closest("button, a") != null;
      if (run.phase === "answering" && question && choosing && !typing) {
        const pick = choiceForKey(event.key, question.choices.length, binary ?? false);
        if (pick !== null) {
          event.preventDefault();
          run.setChoice(pick);
          return;
        }
      }
      if (event.key !== "Enter" || onControl) return;
      if (typing && target?.tagName === "TEXTAREA" && event.shiftKey) return;
      if (run.phase === "answering" && question && isAnswered(question, run.choice, run.written)) {
        event.preventDefault();
        run.send(3);
      } else if (run.phase === "result") {
        event.preventDefault();
        run.next();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  function leave(event: MouseEvent<HTMLAnchorElement>) {
    if (run.answers.length > 0 && !finished) {
      event.preventDefault();
      setAsking(true);
    } else {
      onLeave?.();
    }
  }

  const summary = summarize(run.answers);

  return (
    <main className="play pWorld pQuiz" data-phase={run.phase}>
      <div className="pSky" aria-hidden="true" />
      <div className="pQuizBody">
        <header className="pQuizTop">
          <Link className="pRound" href={leaveHref} aria-label="Leave" title="Leave" onClick={leave}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
          </Link>
          {run.total > 0 && !finished ? <HowFar now={run.index} total={run.total} /> : <span />}
          <SoundKey />
        </header>

        <div className="pQuizStage">
          {run.phase === "building" && (
            <section className="pQuizCenter" aria-busy="true">
              <span className="pQuizPortal" aria-hidden="true" />
              <PlayStudigo pose="center" size={170} thinking />
              <Says>{slow ? "Still going. Every question comes from your own files." : "Writing your questions. Good ones take a moment."}</Says>
            </section>
          )}

          {run.phase === "failed" && (
            <section className="pQuizCenter">
              <PlayStudigo pose="read" size={150} />
              <p className="pName pQuizAlert" role="alert">{run.error ?? "Studigo could not start this set."}</p>
              <PlayKey tone="gem" size="big" slant onClick={run.retry}>Try again</PlayKey>
            </section>
          )}

          {finished && (
            <Results title={title} heading={spokenResult(title, summary.right, summary.total)} score={summary.right > 0 ? { right: summary.right, total: summary.total } : `Tried all ${countWord(summary.total)}`}
              won={won} line={endLines(summary)[0]!}>
              <PlayKey tone="ember" size="big" slant wide onClick={onDone}>Keep going</PlayKey>
              <PlayKey tone="stone" size="small" onClick={run.again}>Another five</PlayKey>
            </Results>
          )}

          {question && !finished && run.phase !== "building" && run.phase !== "failed" && (
            <div className="pQuizQ">
              <div className="pQuizHost" data-mood={run.result ? correct ? "right" : "wrong" : undefined}>
                <PlayStudigo pose={run.result ? correct ? "celebrate" : "read" : run.phase === "checking" ? "read" : "center"} size={220} behind
                  thinking={run.phase === "checking"} working={run.phase === "answering"} company={run.phase === "answering"}
                  news={!run.result ? null : correct ? question.comeback ? "comeback" : "correct" : "wrong"} />
                {question.comeback && !run.result ? <Says tail={false}>This one got you last time.</Says> : null}
                {run.phase === "answering" && <ListenKey key={question.id} text={spokenQuestion(question)} />}
              </div>
              <div className="pTablet pQuizTablet">
                <h2 className="pQuizPrompt" ref={questionRef} tabIndex={-1} data-long={question.prompt.length > 90 || undefined}>
                  {math ? <MathPrompt ask={math} typed={run.written.trim()} /> : question.kind === "fill_blank" ? <BlankPrompt question={question} filled={run.written.trim()} /> : question.prompt}
                </h2>
              </div>

              <div className="pQuizPick">
                {choosing && (
                  <div className="pQuizChoices" role="radiogroup" aria-label="Answer choices" data-binary={binary || undefined}>
                    {question.choices.map((text, index) => {
                      const verdict = run.result ? index === run.result.correctChoice ? "right" : index === run.choice ? "wrong" : undefined : undefined;
                      return (
                        <button key={index} type="button" role="radio" aria-checked={run.choice === index} className="pQuizChoice"
                          data-verdict={verdict} data-long={text.length > 40 || undefined} disabled={locked} onClick={() => run.setChoice(index)}>
                          <span className="pQuizGem" aria-hidden="true">{binary ? index === 0 ? "T" : "F" : String.fromCharCode(65 + index)}</span>
                          <span className="pQuizText">{math && !binary ? <MathText source={text} /> : text}</span>
                          {verdict === "right" && <b className="pQuizVerdict">Right answer</b>}
                          {verdict === "wrong" && <b className="pQuizVerdict">Your pick</b>}
                          {!run.result && run.choice === index && <b className="pQuizVerdict">Picked</b>}
                        </button>
                      );
                    })}
                  </div>
                )}

                {question.kind === "fill_blank" && (
                  <input className="pQuizField" value={run.written} onChange={(event) => run.setWritten(event.target.value)}
                    placeholder={math ? "Type a number, like 5 or 2/3" : "The missing word or phrase…"}
                    aria-label={math ? "Your answer" : "Fill in the blank"} maxLength={120} autoComplete="off" autoCapitalize="none" disabled={locked} />
                )}

                {question.kind === "short_answer" && (
                  <textarea className="pQuizField pQuizArea" aria-label="Your answer" value={run.written} rows={3}
                    onChange={(event) => run.setWritten(event.target.value)} placeholder="Answer in a sentence or two…" disabled={locked} />
                )}

                <div className="pQuizSendRow">
                  {answered && run.phase === "answering" && run.error && (
                    <div className="pQuizErrorBox">
                      <p className="pName pQuizAlert" role="alert">{run.error}</p>
                      <PlayKey tone="gem" size="big" slant wide onClick={run.retry}>Try again</PlayKey>
                    </div>
                  )}
                  {answered && !(run.phase === "answering" && run.error) && (
                    <div className="pQuizSend">
                      <PlayKey tone="stone" disabled={locked} aria-label="Just a guess. Sends your answer and says you were guessing." onClick={() => run.send(1)}>Just a guess</PlayKey>
                      <PlayKey tone="ember" slant disabled={locked} aria-label="I'm sure. Sends your answer and says you are confident." onClick={() => run.send(3)}>I'm sure</PlayKey>
                    </div>
                  )}
                </div>
              </div>
              {run.phase === "result" && run.result && (
                <section className="pQuizSheet" data-right={correct || undefined} aria-label="Answer feedback">
                  <h2 className="pQuizVerdictTitle" ref={resultRef} tabIndex={-1}>{resultHeading(correct)}</h2>
                  {!correct && !choosing && run.result.expectedAnswer && (
                    <p className="pQuizAnswer"><strong>Answer:</strong> {math ? <MathAnswer text={run.result.expectedAnswer} /> : run.result.expectedAnswer}</p>
                  )}
                  {sureWrong && <p className="pQuizSure">{SURE_WRONG_LINE}</p>}
                  {whyLines(run.result.explanation || run.result.feedback, correct).map((line, index) => <p key={index} className="pQuizWhy">{line}</p>)}
                  {showSource && citations.length > 0 && <div className="pQuizSource"><CitationChips citations={citations} /></div>}
                  <div className="pQuizNext">
                    <PlayKey tone={correct ? "gem" : "gold"} size="big" slant wide onClick={run.next}>Next</PlayKey>
                    {citations.length > 0 && (
                      <button type="button" className="pQuizWhere" aria-expanded={showSource} onClick={() => setShowSource((open) => !open)}>{showSource ? "Hide the page" : "Where it says so"}</button>
                    )}
                  </div>
                </section>
              )}
            </div>
          )}
        </div>
      </div>

      {asking && (
        <div className="pQuizAsk">
          <div className="pTablet pQuizAskBox" role="dialog" aria-modal="true" aria-labelledby="pqAskTitle">
            <p id="pqAskTitle" className="pTitle">Leave now?</p>
            <p className="pText">Your answers so far are saved.</p>
            <div className="pQuizAskKeys">
              <PlayKey tone="gem" size="big" autoFocus onClick={() => setAsking(false)}>Stay</PlayKey>
              <PlayLink tone="stone" size="small" href={leaveHref} onClick={() => onLeave?.()}>Leave</PlayLink>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}

/** The question's blank, shown as a slot that fills as the child types. */
function BlankPrompt({ question, filled }: { question: RunQuestion; filled: string }) {
  const [before, after] = question.prompt.split(BLANK);
  return (
    <>
      {before}
      <span className="pQuizBlank" data-filled={filled ? "" : undefined}>{filled || "?"}</span>
      {after}
    </>
  );
}

/** Reads the question and its choices aloud, when the child asks. Nothing plays by itself. `quiet` is words to tap, for use beside other text. */
export function ListenKey({ text, quiet = false }: { text: string; quiet?: boolean }) {
  const [playing, setPlaying] = useState(false);
  const mouth = useRef<ReturnType<NonNullable<ReturnType<typeof studigoHere>>["read"]> | null>(null);
  const shut = () => { mouth.current?.stop(); mouth.current = null; };
  useEffect(() => () => {
    if (typeof window !== "undefined" && "speechSynthesis" in window) window.speechSynthesis.cancel();
    mouth.current?.stop();
  }, []);
  if (!text.trim()) return null;

  function toggle() {
    if (typeof window === "undefined" || !("speechSynthesis" in window) || typeof SpeechSynthesisUtterance === "undefined") return;
    window.speechSynthesis.cancel();
    shut();
    if (playing) {
      setPlaying(false);
      return;
    }
    const message = new SpeechSynthesisUtterance(text.replace(/\s+/g, " ").trim().slice(0, 2400));
    message.lang = document.documentElement.lang || navigator.language || "en-US";
    message.rate = 0.93;
    // his mouth follows the voice, word by word, when he is there
    message.onstart = () => { mouth.current = studigoHere()?.read(message.text, message.rate) ?? null; };
    message.onboundary = (event) => mouth.current?.reached(event.charIndex);
    message.onend = message.onerror = () => { shut(); setPlaying(false); };
    window.speechSynthesis.speak(message);
    setPlaying(true);
  }

  const label = playing ? "Stop reading" : "Read it to me";
  return quiet ? <button type="button" className="pQuizWhere" onClick={toggle}>{label}</button> : <PlayKey tone="stone" size="small" onClick={toggle}>{label}</PlayKey>;
}

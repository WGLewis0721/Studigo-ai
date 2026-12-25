"use client";

import "./quiz-play.css";
import "./test-play.css";
import Link from "next/link";
import { useEffect, useRef } from "react";
import { spokenQuestion } from "@/lib/practice-assessment";
import { choiceForKey, countWord, usesChoices } from "@/lib/quiz-run";
import type { Block } from "@/lib/results";
import { gateLine, misses, rightOf, testLines, toLearn, type TestAnswer } from "@/lib/test-run";
import type { TestRun } from "@/lib/use-test-run";
import { HowFar, PlayKey, PlayLink, Says, SoundKey } from "./kit";
import { ListenKey, QuestionAnswer, QuestionTablet, WhySheet } from "./quiz-play";
import { Results, spokenResult } from "./results";
import { PlayStudigo } from "./studigo";

const EMPTY: TestAnswer = { selectedChoice: null, response: "" };
const capital = (word: string) => word[0]!.toUpperCase() + word.slice(1);

/** Through the gate: a whole test with him keeping quiet, then what it won, then a look at what got away. */
export function TestPlay({ run, title, won, leaveHref, learnHref, onDone }: {
  run: TestRun;
  title: string;
  /** What the saved answers say it won. Undefined until that is known. */
  won: Block[] | undefined;
  leaveHref: string;
  learnHref: (topicId: string) => string;
  onDone: () => void;
}) {
  const head = useRef<HTMLHeadingElement>(null);
  const { phase, index } = run, question = phase === "answering" ? run.questions[index] ?? null : null;
  const given = question ? run.answers[question.id] ?? EMPTY : EMPTY, done = question ? !run.open.includes(index) : false;
  const away = run.result ? misses(run.result) : [], look = phase === "review" ? away[run.at] ?? null : null, learn = run.result ? toLearn(run.result) : null;
  const total = run.questions.length, left = run.open.length;

  useEffect(() => { head.current?.focus(); }, [question?.id, look?.id]);

  useEffect(() => {
    if (!question) return;
    function onKey(event: KeyboardEvent) {
      if (event.metaKey || event.ctrlKey || event.altKey || !question) return;
      const target = event.target instanceof HTMLElement ? event.target : null, typing = target?.matches("input, textarea") ?? false;
      if (usesChoices(question.kind) && !typing) {
        const pick = choiceForKey(event.key, question.choices.length, question.kind === "true_false");
        if (pick !== null) { event.preventDefault(); run.answer({ selectedChoice: pick, response: "" }); return; }
      }
      if (event.key !== "Enter" || !done || target?.closest("button, a") || (target?.tagName === "TEXTAREA" && event.shiftKey)) return;
      event.preventDefault();
      run.next();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  return (
    // what is marked wears the quiz's own "result" look
    <main className="play pWorld pQuiz pTest" data-phase={phase === "review" ? "result" : phase}>
      <div className="pSky" aria-hidden="true" />
      <div className="pQuizBody">
        <header className="pQuizTop">
          <Link className="pRound" href={leaveHref} aria-label="Leave. Your answers are kept." title="Leave">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
          </Link>
          {question ? <HowFar now={index} total={total} /> : look ? <HowFar now={run.at} total={away.length} /> : <span />}
          <SoundKey />
        </header>

        <div className="pQuizStage">
          {phase === "opening" && <section className="pQuizCenter" aria-busy="true"><PlayStudigo pose="center" size={200} /></section>}

          {phase === "gate" && (
            <section className="pQuizCenter pTestGate">
              <h1 className="pTitle">Test day<small>{title}</small></h1>
              <span className="pTestHost"><span className="pQuizPortal" aria-hidden="true" /><PlayStudigo pose="wave" size={220} /></span>
              <Says>{gateLine(run.gate)}</Says>
              <PlayKey size="big" slant sound="pick" onClick={run.start}>{run.gate.kind === "going" ? "Keep going" : run.gate.kind === "again" ? "New test" : "Start"}</PlayKey>
              {run.gate.kind === "going" && <button type="button" className="pQuizWhere" onClick={run.fresh}>Start a new one</button>}
              {run.gate.kind === "again" && away.length > 0 && <button type="button" className="pQuizWhere" onClick={run.review}>See what got away</button>}
            </section>
          )}

          {(phase === "building" || phase === "marking") && (
            <section className="pQuizCenter" aria-busy="true">
              <span className="pQuizPortal" aria-hidden="true" />
              <PlayStudigo pose="read" size={170} thinking />
              <Says>{phase === "building" ? "Writing your test from your own pages. It takes a moment." : "Reading every answer. Hang on!"}</Says>
            </section>
          )}

          {phase === "failed" && (
            <section className="pQuizCenter">
              <PlayStudigo pose="read" size={150} />
              <p className="pName pQuizAlert" role="alert">{run.error}</p>
              <PlayKey tone="gem" size="big" slant onClick={run.retry}>Try again</PlayKey>
            </section>
          )}

          {question && (
            <div className="pQuizQ">
              <div className="pQuizHost">
                <PlayStudigo pose="center" size={220} behind working company />
                <ListenKey key={question.id} text={spokenQuestion(question)} />
              </div>
              <QuestionTablet question={question} written={given.response} headRef={head} />
              <div className="pQuizPick">
                <QuestionAnswer key={question.id} question={question} choice={given.selectedChoice} written={given.response} locked={false}
                  onChoice={(selectedChoice) => run.answer({ selectedChoice, response: "" })} onWritten={(response) => run.answer({ selectedChoice: null, response })} />
                <div className="pQuizSendRow">
                  {run.unsaved && <p className="pName pQuizAlert pTestUnsaved" role="alert">That one isn&apos;t saved yet. <button type="button" onClick={() => run.answer(given)}>Save it</button></p>}
                  <div className="pTestKeys">
                    <button type="button" className="pRound" aria-label="Back one question" title="Back" disabled={index === 0} onClick={() => run.goTo(index - 1)}>
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M14.5 6 8.5 12l6 6" /></svg>
                    </button>
                    <PlayKey tone={done ? "ember" : "stone"} size="big" slant={done} sound="next" onClick={run.next}>{done ? "Next" : "Skip for now"}</PlayKey>
                  </div>
                </div>
              </div>
            </div>
          )}

          {phase === "check" && (
            <section className="pQuizCenter">
              <PlayStudigo pose={left ? "center" : "celebrate"} size={200} news={left ? null : "cardGood"} />
              <Says>{left ? `${capital(countWord(left))} still open. Want another go at ${left === 1 ? "it" : "them"}?` : `That's all ${countWord(total)}. Ready to hand it in?`}</Says>
              {left ? <PlayKey tone="gem" size="big" slant onClick={run.sweep}>Go back</PlayKey> : <PlayKey size="big" slant onClick={run.handIn}>Hand it in</PlayKey>}
              {left ? <PlayKey tone="stone" onClick={run.handIn}>Hand it in like this</PlayKey> : <button type="button" className="pQuizWhere" onClick={() => run.goTo(0)}>Look it over first</button>}
            </section>
          )}

          {phase === "finished" && run.result && (
            <Results title={title} heading={spokenResult(title, rightOf(run.result), run.result.reviews.length)} won={won} line={testLines(run.result)}
              score={rightOf(run.result) ? { right: rightOf(run.result), total: run.result.reviews.length } : `Did all ${countWord(run.result.reviews.length)}`}>
              {away.length ? <PlayKey size="big" slant wide onClick={run.review}>See what got away</PlayKey> : <PlayKey size="big" slant wide onClick={onDone}>Keep going</PlayKey>}
              {away.length > 0 && <PlayKey tone="stone" size="small" onClick={onDone}>Back to my island</PlayKey>}
            </Results>
          )}

          {look && (
            <div className="pQuizQ">
              <div className="pQuizHost" data-mood="wrong"><PlayStudigo pose="read" size={220} behind /></div>
              <QuestionTablet question={look} written="" headRef={head} />
              <div className="pQuizPick"><QuestionAnswer question={look} choice={look.selected_choice} written={look.response ?? ""} locked correctChoice={look.correct_choice} /></div>
              <WhySheet key={look.id} question={look} heading="Here it is." line={!usesChoices(look.kind) || look.selected_choice !== null ? undefined : "You left this one open."}
                result={{ isCorrect: false, expectedAnswer: look.expected_answer, explanation: look.explanation, feedback: look.feedback, citations: look.citations ?? [] }}
                next={run.at + 1 < away.length ? <PlayKey tone="gold" size="big" slant wide onClick={run.nextLook}>Next</PlayKey>
                  : learn ? <PlayLink size="big" slant wide href={learnHref(learn.topic_id)}>Show me how<small>{learn.title}</small></PlayLink>
                  : <PlayKey size="big" slant wide onClick={onDone}>Keep going</PlayKey>} />
            </div>
          )}
        </div>
      </div>
    </main>
  );
}

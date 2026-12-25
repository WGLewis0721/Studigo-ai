"use client";

import "./quiz-play.css";
import "./lesson-play.css";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { RichText } from "@/components/room/rich-text";
import { guideLine, lessonPage, pageText, type PageBlock, type QuestionBeat } from "@/lib/lesson-run";
import type { Lesson } from "@/lib/use-lesson";
import { HowFar, PlayKey, PlayLink, Says, SoundKey } from "./kit";
import { MathLessonPlay } from "./math-lesson-play";
import { ListenKey } from "./quiz-play";
import type { NextPrize, TopicProof } from "@/lib/results";
import { Results } from "./results";
import { PlayStudigo } from "./studigo";

function PageText({ blocks }: { blocks: PageBlock[] }) {
  const said = ({ label, text }: PageBlock) => <>{label && <b>{label}: </b>}{text}</>;
  return (
    <div className="pPage">
      {blocks.map((block, index) => block.kind === "heading" ? <h3 key={index}>{block.text}</h3>
        : <p key={index} data-fact={block.kind === "fact" || undefined}>{said(block)}</p>)}
    </div>
  );
}

/** A lesson in the quiz's own clothes: his page on the tablet, then one question at a time. It is never graded. */
export function LessonPlay({ lesson, proof = null, next = null, leaveHref, bagHref, onQuiz }: {
  lesson: Lesson;
  /** What the saved answers said about this topic when the lesson opened. A lesson is help, so it never changes this. */
  proof?: TopicProof | null;
  next?: NextPrize | null;
  leaveHref: string;
  bagHref: string;
  onQuiz: () => void;
}) {
  const [slow, setSlow] = useState(false);
  const [showPage, setShowPage] = useState(false);
  const headRef = useRef<HTMLHeadingElement>(null), scrollRef = useRef<HTMLDivElement>(null);
  const { phase, topic, step, source } = lesson;
  const beat = step && step.beat.kind !== "read" ? step.beat as QuestionBeat : null;
  const asking = phase === "asking" || phase === "answered", answered = phase === "answered";
  const reading = source && lessonPage(source.excerpt, topic.title);
  const page = source?.pageNumber ? `page ${source.pageNumber}` : "your page";
  const original = lesson.documentId ? `/api/documents/download?documentId=${encodeURIComponent(lesson.documentId)}&inline=1${source?.pageNumber ? `&page=${source.pageNumber}` : ""}` : null;

  useEffect(() => {
    if (phase !== "opening") return;
    setSlow(false);
    const timer = window.setTimeout(() => setSlow(true), 8_000);
    return () => window.clearTimeout(timer);
  }, [phase]);

  useEffect(() => { if (lesson.told) scrollRef.current?.scrollTo({ top: 0 }); }, [lesson.told]);
  useEffect(() => { setShowPage(false); headRef.current?.focus(); }, [phase, lesson.now]);

  return (
    <main className="play pWorld pQuiz pLesson" data-phase={answered ? "result" : phase} data-page={showPage || undefined}>
      <div className="pSky" aria-hidden="true" />
      <div className="pQuizBody">
        <header className="pQuizTop">
          <Link className="pRound" href={leaveHref} aria-label="Back to the map" title="Back to the map">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M14.5 6 8.5 12l6 6" /></svg>
          </Link>
          {asking ? <HowFar now={lesson.now} total={lesson.total} /> : phase === "reading" || phase === "math" ? <p className="pLessonName">{topic.title}</p> : <span />}
          <SoundKey />
        </header>

        <div className="pQuizStage">
          {phase === "opening" && (
            <section className="pQuizCenter" aria-busy="true">
              <span className="pQuizPortal" aria-hidden="true" />
              <PlayStudigo pose="read" size={170} thinking />
              <Says>{slow ? "Still looking. You have a lot of pages. Impressive." : "Finding the right page. One second."}</Says>
            </section>
          )}

          {phase === "failed" && lesson.failure && (
            <section className="pQuizCenter">
              <PlayStudigo pose="read" size={150} />
              <p className="pName pQuizAlert" role="alert">{lesson.failure.line}</p>
              {lesson.failure.fix === "bag" ? <PlayLink tone="gem" size="big" slant href={bagHref}>Add a page</PlayLink> : <PlayKey tone="gem" size="big" slant disabled={lesson.busy} onClick={lesson.retry}>Try again</PlayKey>}
              <PlayLink tone="stone" size="small" href={leaveHref}>Back to the map</PlayLink>
            </section>
          )}

          {(phase === "reading" || phase === "thin") && source && reading && (
            <div className="pLessonRead">
              <div className="pQuizHost">
                <PlayStudigo pose="read" size={220} behind working />
                <Says tail={false}>{lesson.math ? "Here's your page. Look it over, then I'll show you how one works." : phase === "thin" ? "Your page only says a little about this one. Read it with me." : "Read this with me. Then I get to ask you stuff."}</Says>
              </div>
              <article className="pTablet pLessonPage">
                <div className="pLessonScroll" ref={scrollRef} role="region" tabIndex={0} aria-labelledby="plPage">
                <h2 id="plPage" className="pLessonFrom" ref={headRef} tabIndex={-1}>From {page}</h2>
                {lesson.told && (
                  <div className="pLessonTold" role="status">
                    <h3>{lesson.told.state === "failed" ? "Hm." : "Here's how I'd say it"}</h3>
                    {lesson.told.state === "ready" ? <RichText text={lesson.told.text} className="lessonText" /> : <p>{lesson.told.state === "loading" ? "Thinking of a good way to put it…" : "I can't find the words right now. Your page still can."}</p>}
                  </div>
                )}
                <PageText blocks={reading} />
                </div>
              </article>
              <div className="pLessonKeys">
                <PlayKey className="pLessonGo" tone="ember" size="big" slant disabled={lesson.busy} onClick={lesson.next}>{lesson.math ? "Show me one" : phase === "thin" ? "Got it" : "Ask me"}</PlayKey>
                <div className="pLessonHelp">
                  <ListenKey text={pageText(reading)} />
                  {!lesson.told && <PlayKey tone="stone" size="small" onClick={lesson.tellMe}>Say it your way</PlayKey>}
                </div>
              </div>
            </div>
          )}

          {phase === "math" && lesson.math && <MathLessonPlay math={lesson.math} busy={lesson.busy} onDone={lesson.mathDone} />}

          {asking && beat && (
            <div className="pQuizQ">
              <div className="pQuizHost" data-mood={answered ? lesson.hit ? "right" : "wrong" : undefined}>
                <PlayStudigo pose={answered ? lesson.hit ? "celebrate" : "read" : "center"} size={220} behind working={!answered} company={!answered}
                  news={answered ? lesson.shown ? null : lesson.hit ? "correct" : "wrong" : lesson.crossed !== null ? "hintOpened" : null} />
                {!answered && <PlayKey tone="stone" size="small" sound="pick" onClick={lesson.hint}>{lesson.crossed === null && beat.options.length > 2 ? "Hint" : "Show me"}</PlayKey>}
              </div>
              <div className="pTablet pQuizTablet">
                <h2 className="pQuizPrompt" ref={answered ? undefined : headRef} tabIndex={-1} data-long={beat.kind === "blank" || beat.prompt.length > 90 || undefined}>
                  {beat.kind === "blank" ? <>{beat.before}<span className="pQuizBlank" data-filled={lesson.picked.length ? "" : undefined}>{lesson.picked.length ? beat.options[lesson.picked[0]!] : "?"}</span>{beat.after}</> : beat.prompt}
                </h2>
              </div>
              <div className="pQuizPick">
                <div className="pQuizChoices" role="radiogroup" aria-label={beat.kind === "blank" ? "Which word is missing?" : "Answer choices"}>
                  {beat.options.map((text, index) => {
                    const right = guideLine(beat).includes(text) && (beat.kind !== "blank" || text === beat.answer);
                    const verdict = !answered ? undefined : right ? "right" : lesson.picked.includes(index) ? "wrong" : undefined;
                    return (
                      <button key={index} type="button" role="radio" aria-checked={lesson.picked.includes(index)} className="pQuizChoice" data-verdict={verdict} data-long={text.length > 40 || undefined}
                        data-crossed={lesson.crossed === index || undefined} disabled={answered || lesson.crossed === index} onClick={() => lesson.pick(index)}>
                        <span className="pQuizGem" aria-hidden="true">{String.fromCharCode(65 + index)}</span>
                        <span className="pQuizText">{text}</span>
                        {verdict === "right" && <b className="pQuizVerdict">Right answer</b>}
                        {verdict === "wrong" && <b className="pQuizVerdict">Your pick</b>}
                      </button>
                    );
                  })}
                </div>
                <div className="pQuizSendRow">
                  {!answered && lesson.picked.length > 0 && <div className="pLessonCheck"><PlayKey tone="ember" size="big" slant wide onClick={lesson.check}>Check it</PlayKey></div>}
                </div>
              </div>
              {answered && (
                <section className="pQuizSheet" data-right={lesson.hit || undefined} aria-label="Answer feedback">
                  <h2 className="pQuizVerdictTitle" ref={headRef} tabIndex={-1}>{lesson.hit ? "Got it." : lesson.shown ? "Here it is." : "Not yet."}</h2>
                  <p className="pQuizWhy">{lesson.hit ? `Straight from ${page}.` : beat.kind === "blank" ? `${page[0]!.toUpperCase()}${page.slice(1)} says: ${guideLine(beat)}` : `The right answer is straight from ${page}.`}</p>
                  {showPage && reading && <div className="pLessonAgain"><PageText blocks={reading} />{original && <a className="pLessonFile" href={original} target="_blank" rel="noopener noreferrer">Open my file</a>}</div>}
                  <div className="pQuizNext">
                    <PlayKey tone={lesson.hit ? "gem" : "gold"} size="big" slant wide disabled={lesson.busy} onClick={lesson.next}>Next</PlayKey>
                    {source && <button type="button" className="pQuizWhere" aria-expanded={showPage} onClick={() => setShowPage((open) => !open)}>{showPage ? "Hide the page" : "Show me the page"}</button>}
                  </div>
                </section>
              )}
            </div>
          )}

          {phase === "done" && (
            <Results title={topic.title} heading={`${topic.title.replace(/[.!?]+$/, "")}. You did this one together.`} score="Done together"
              won={next ? [{ kind: "next", ...next }] : []} line={proof?.has ? "Old friends, you and this one." : "Now win it without me. That's how you get the gem."}>
              <PlayKey tone="ember" size="big" slant wide onClick={onQuiz}>{proof?.has ? "Try it myself" : "Win the gem"}</PlayKey>
              <PlayKey tone="stone" size="small" disabled={lesson.busy} onClick={lesson.again}>Show me again</PlayKey>
            </Results>
          )}
        </div>
      </div>
    </main>
  );
}

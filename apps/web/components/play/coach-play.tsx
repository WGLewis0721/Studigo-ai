"use client";

import "./quiz-play.css";
import "./lesson-play.css";
import "./coach-play.css";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState, type CSSProperties, type FormEvent } from "react";
import { studigoHere } from "@/components/companion/summon";
import { CitationChips } from "@/components/room/citations";
import { MathComboView } from "@/components/room/math-combo-view";
import { MathModelView } from "@/components/room/math-model-view";
import { MathReply } from "@/components/room/math-reply";
import { MathStepEntry } from "@/components/room/math-step-entry";
import { RichText } from "@/components/room/rich-text";
import { useFitViewport } from "@/components/room/use-fit-viewport";
import { HINT, movesFor, newsFor, spokenTable, starters, tableOf, wipeMs, type Move, type Table } from "@/lib/coach-talk";
import { playSound } from "@/lib/play-sound";
import type { CoachTalk } from "@/lib/use-coach-talk";
import { PlayKey, PlayLink, Says, SoundKey } from "./kit";
import { ListenKey } from "./quiz-play";
import { PlayStudigo } from "./studigo";

/** What he said, then the question that is still open. */
function Reply({ table, current = false, busy = false, onSend = () => {} }: { table: Table; current?: boolean; busy?: boolean; onSend?: (text: string) => void }) {
  if (table.math) return <MathReply view={table.math.view} words={table.math.words} current={current} disabled={busy} onSend={onSend} />;
  return (
    <>
      {table.words && <RichText text={table.words} className="pCoachWords" />}
      {table.combo && <MathComboView combo={table.combo} />}
      {table.model && <MathModelView model={table.model} />}
      {table.question && <RichText text={table.question} className="pCoachQuestion" />}
    </>
  );
}

/** Asking Studigo, one exchange at a time: what they said, what he says, and what can be tapped next. */
export function CoachPlay({ talk: { phase, talk, open, went, fresh, failure, say, again, startOver }, title, topic, ready, leaveHref, bagHref }: {
  talk: CoachTalk;
  /** The class. */
  title: string;
  /** What the starters are about. */
  topic: string | null;
  /** He has at least one page to answer from. */
  ready: boolean;
  leaveHref: string;
  bagHref: string;
}) {
  const [text, setText] = useState(""), [says, setSays] = useState<string | null>(null), [toldId, setToldId] = useState<string | null>(null);
  const [showSource, setShowSource] = useState(false), [slow, setSlow] = useState(false), [hinting, setHinting] = useState(false);
  const field = useRef<HTMLInputElement>(null), region = useRef<HTMLDivElement>(null), sheet = useRef<HTMLDialogElement>(null);
  const mouth = useRef<{ stop(): void } | null>(null);
  useFitViewport(true);

  const now = talk.at(-1) ?? null, earlier = talk.slice(0, -1), waiting = phase === "waiting";
  const reply = now?.reply ?? null;
  // While he thinks, the question he asked stays where it was.
  const last = reply ?? earlier.at(-1)?.reply ?? null;
  const table = useMemo(() => last ? tableOf(last.content, open) : null, [last, open]);
  const spoken = useMemo(() => table ? spokenTable(table) : "", [table]);
  const told = !reply || !fresh || toldId === reply.id;
  const news = reply && fresh ? newsFor(went, table) : null, right = news === "correct", missed = news === "wrong" || news === "cardMiss";
  const moves = reply && table ? movesFor(table) : { go: null, quiet: [] };
  const starting = phase !== "opening" && !now;
  const idle = !waiting && !failure && !!reply && !open && !moves.go && !table?.math;
  const entry = table?.math?.view.entry ? table.math.view : null;
  const citations = reply?.citations ?? [];

  const finish = () => { mouth.current?.stop(); mouth.current = null; if (reply) setToldId(reply.id); };

  useEffect(() => {
    setShowSource(false);
    if (region.current) {
      region.current.scrollTop = 0;
      const newest = [...region.current.querySelectorAll(".mathLines li")].at(-1)?.getBoundingClientRect().bottom ?? 0, over = newest - region.current.getBoundingClientRect().bottom;
      if (over > 0) region.current.scrollTop = over + 30;
    }
    if (!reply || !fresh) return;
    playSound(right ? "right" : missed ? "notYet" : "pop");
    if (document.activeElement === document.body) region.current?.focus({ preventScroll: true });
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) { setToldId(reply.id); return; }
    mouth.current = studigoHere()?.read(spoken, 1) ?? null;
    const timer = window.setTimeout(finish, wipeMs(spoken));
    return () => { window.clearTimeout(timer); mouth.current?.stop(); mouth.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once for each reply
  }, [reply?.id]);

  useEffect(() => {
    if (!waiting) { setHinting(false); return; }
    setSlow(false);
    const timer = window.setTimeout(() => setSlow(true), 9_000);
    return () => window.clearTimeout(timer);
  }, [waiting]);

  function send(words: string) {
    if (waiting || phase === "opening" || !words.trim()) return;
    // On a phone the keyboard goes away, so the answer has the whole screen.
    if (window.matchMedia("(pointer: coarse)").matches && document.activeElement instanceof HTMLElement) document.activeElement.blur();
    setHinting(words === HINT.send);
    setText("");
    say(words);
  }
  const submit = (event: FormEvent) => { event.preventDefault(); if (text.trim()) { playSound("tap"); send(text); } };

  const key = (move: Move) => <PlayKey key={move.label} tone="stone" size="small" onClick={() => send(move.send)}>{move.label}</PlayKey>;
  const back = (
    <Link className="pRound" href={leaveHref} aria-label="Back to the map" title="Back to the map" onClick={() => playSound("next")}>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M14.5 6 8.5 12l6 6" /></svg>
    </Link>
  );

  return (
    <main className="play pWorld pQuiz pCoach" data-phase={ready ? starting ? "start" : phase : "empty"}>
      <div className="pSky" aria-hidden="true" />
      <div className="pQuizBody">
        <header className="pQuizTop">
          {back}
          {earlier.length > 0
            ? <button type="button" className="pCoachEarlier" onClick={() => { playSound("tap"); sheet.current?.showModal(); }}>Earlier</button>
            : <p className="pLessonName">{title}</p>}
          <SoundKey />
        </header>
        <h1 className="srOnly">Ask Studigo about {title}</h1>

        {!ready ? (
          <section className="pQuizCenter">
            <PlayStudigo pose="read" size={170} />
            <Says>I need something to read first. Then you can ask me anything about it.</Says>
            <PlayLink tone="ember" size="big" slant href={bagHref}>Add a page</PlayLink>
          </section>
        ) : (
          <div className="pCoachTalk">
            <div className="pQuizHost" data-mood={right ? "right" : missed ? "wrong" : undefined}>
              <PlayStudigo pose={waiting ? "read" : right ? "celebrate" : starting ? "wave" : "center"} size={220} behind onSays={setSays}
                thinking={waiting} working={Boolean(open) && !waiting} company={Boolean(open) && !waiting} news={waiting && hinting ? "hintOpened" : news} />
              {says ? <Says tail={false}>{says}</Says> : now?.said ? <p className="pCoachSaid"><span className="srOnly">You said: </span><span>{now.said}</span></p> : null}
            </div>

            {phase !== "opening" && (
              <section className="pTablet pCoachTablet" aria-label="What Studigo says" aria-live="polite" aria-busy={waiting}>
                <div className="pLessonScroll" ref={region} tabIndex={-1} onPointerDown={told ? undefined : finish}>
                  {starting && <><p className="pTitle">Stuck on something?</p><p className="pText">Ask me. I look in your pages first, and I never guess.</p></>}
                  {!reply && !starting && (
                    <>
                      {waiting && <p className="pCoachWait"><i aria-hidden="true" /><i aria-hidden="true" /><i aria-hidden="true" /><span className={slow ? undefined : "srOnly"}>{slow ? "Still looking. I want to get this one right." : "Looking in your pages."}</span></p>}
                      {failure && <p className="pCoachLost" role="alert">{failure.line}</p>}
                      {table && (table.question || table.math) && <Reply table={{ ...table, words: "", combo: null, math: table.math && { view: table.math.view, words: "" } }} busy />}
                    </>
                  )}
                  {reply && table && (
                    <div key={reply.id} className="pCoachReply" data-telling={!told || undefined} style={{ "--wipe": `${wipeMs(spoken)}ms` } as CSSProperties}>
                      <Reply table={table} current busy={waiting} onSend={send} />
                    </div>
                  )}
                  {reply && told && (
                    <div className="pCoachAside">
                      <ListenKey key={reply.id} text={spoken} quiet />
                      {citations.length > 0 && <button type="button" className="pQuizWhere" aria-expanded={showSource} onClick={() => setShowSource((shown) => !shown)}>{showSource ? "Hide the page" : "Where it says so"}</button>}
                    </div>
                  )}
                  {showSource && <div className="pQuizSource"><CitationChips citations={citations} /></div>}
                </div>
              </section>
            )}

            <div className="pCoachKeys" data-off={waiting || !told || undefined}>
              {failure?.again && <PlayKey tone="gem" size="big" slant wide onClick={again}>Try again</PlayKey>}
              {(starting || idle) && starters(topic).map((move, index) => <PlayKey key={move.label} tone={index ? "stone" : "gem"} wide onClick={() => send(move.send)}>{move.label}</PlayKey>)}
              {!failure && table?.choices.map((choice) => (
                <button key={choice} type="button" className="pQuizChoice" onClick={() => { playSound("pick"); send(choice); }}>
                  <span className="pQuizGem" aria-hidden="true">{choice[0]}</span><span className="srOnly">{choice[0]}: </span><span className="pQuizText">{choice.slice(3)}</span>
                </button>
              ))}
              {moves.go && <PlayKey tone="ember" size="big" slant wide onClick={() => send(moves.go!.send)}>{moves.go.label}</PlayKey>}
              {(moves.quiet.length > 0 || table?.missing) && !failure && (
                <div className="pCoachQuiet">
                  {moves.quiet.map(key)}
                  {reply && table?.missing && <PlayLink tone="stone" size="small" href={bagHref}>Add a page</PlayLink>}
                </div>
              )}
            </div>

            {entry ? (
              <MathStepEntry value={text} onChange={setText} onSubmit={() => send(text)} disabled={waiting} variable={entry.variable}
                placeholder={entry.stage === "fix" ? "Type the problem" : "Type your next line"} ariaLabel={entry.stage === "fix" ? "Type the problem from your page" : "Your next line of work"} />
            ) : (
              <form className="pCoachAsk" onSubmit={submit}>
                <input ref={field} className="pQuizField" value={text} onChange={(event) => setText(event.target.value)} maxLength={600} enterKeyHint="send" autoComplete="off"
                  placeholder={open ? "Your answer" : starting ? "Ask me anything" : "Ask me more"} aria-label={open ? "Your answer" : "Ask Studigo"} />
                <button type="submit" className="pCoachSend" aria-label="Send" disabled={!text.trim() || waiting || phase === "opening"}>
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 19V5M5.5 11.5 12 5l6.5 6.5" /></svg>
                </button>
              </form>
            )}
          </div>
        )}
      </div>

      <dialog className="pTablet pCoachSheet" ref={sheet} aria-labelledby="pcEarlier" onClick={(event) => { if (event.target === sheet.current) sheet.current.close(); }}>
        <div className="pCoachPast">
          <h2 id="pcEarlier" className="pTitle">Earlier</h2>
          <ol tabIndex={0} aria-labelledby="pcEarlier">
            {earlier.map((exchange) => (
              <li key={exchange.id}>
                {exchange.said && <h3>{exchange.said}</h3>}
                {exchange.reply && <Reply table={tableOf(exchange.reply.content, null)} />}
              </li>
            ))}
          </ol>
          <div className="pCoachPastKeys">
            <PlayKey tone="gem" autoFocus onClick={() => sheet.current?.close()}>Back</PlayKey>
            <PlayKey tone="stone" size="small" onClick={() => { sheet.current?.close(); startOver(); }}>Start over</PlayKey>
          </div>
        </div>
      </dialog>
    </main>
  );
}

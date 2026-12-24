"use client";

import "./home.css";
import "./first-class.css";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type MouseEvent } from "react";
import { announceLeap } from "@/components/app-home";
import { StudigoStage, type StageHandle } from "@/components/companion/stage";
import { SAMPLE, roomEntryForFirstRun } from "@/lib/first-run";
import {
  IDEAS,
  LINES,
  classFields,
  ideaAnswer,
  pickedIdea,
  plainProblem,
  sampleFields,
  startStepFor,
  type BagDocument,
  type ClassFields,
  type FirstStep,
  type Idea,
  type SampleFacts
} from "@/lib/play-first";
import { Bag } from "./bag";
import { PlayKey, Says, SoundKey } from "./kit";

export type CreateResult = { roomId?: string; error?: string };

const NO_FILES: BagDocument[] = [];

function toFormData(fields: ClassFields) {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
}

/** The first minute: meet Studigo, name a class in one answer, then add its stuff. */
export function FirstClass({ firstTime, onCreate, sample = SAMPLE, onOpen }: {
  firstTime: boolean;
  onCreate: (data: FormData) => Promise<CreateResult>;
  sample?: SampleFacts;
  /** Where to go once a class is open. Without it, the room opens in place. */
  onOpen?: (roomId: string, path: string) => void;
}) {
  const router = useRouter();
  const stage = useRef<StageHandle>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const moved = useRef(false);
  const [step, setStep] = useState<FirstStep>(startStepFor(firstTime));
  const [answer, setAnswer] = useState("");
  const [roomId, setRoomId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const picked = pickedIdea(answer);

  useEffect(() => { stage.current?.react("wave", 1700); }, []);
  useEffect(() => {
    if (!moved.current) { moved.current = true; return; }
    heading.current?.focus({ preventScroll: true });
  }, [step]);

  function open(id: string, path: string) {
    if (onOpen) onOpen(id, path);
    else router.push(path);
  }

  /** The room is made by the real action. Nothing typed is lost when it fails. */
  async function make(fields: ClassFields, then: (id: string) => Promise<void> | void) {
    if (busy) return;
    setBusy(true);
    setProblem(null);
    let result: CreateResult;
    try {
      result = await onCreate(toFormData(fields));
    } catch {
      result = {};
    }
    if (!result.roomId) {
      setBusy(false);
      setProblem(plainProblem(result.error));
      return;
    }
    setRoomId(result.roomId);
    await then(result.roomId);
    setBusy(false);
  }

  function showMe(event: MouseEvent<HTMLButtonElement>) {
    const button = event.currentTarget;
    void make(sampleFields(sample), async (id) => {
      announceLeap(button);
      await stage.current?.leapTo(button.getBoundingClientRect());
      open(id, roomEntryForFirstRun(id, "sample"));
    });
  }

  function makeMine() {
    void make(classFields(answer), () => setStep("bag"));
  }

  function pickIdea(idea: Idea) {
    setAnswer(ideaAnswer(idea));
    setProblem(null);
    if (idea === "Something else") field.current?.focus();
  }

  function materials() {
    if (roomId) open(roomId, roomEntryForFirstRun(roomId, "own"));
  }

  function back() {
    setProblem(null);
    setStep("meet");
  }

  if (step === "bag") {
    return (
      <main className="play pWorld pFirst" data-step="bag">
        <div className="pSky" aria-hidden="true" />
        <header className="pTop">
          <div />
          <div><SoundKey /></div>
        </header>
        <div className="pFirstBody">
          <h1 className="srOnly" ref={heading} tabIndex={-1}>New class</h1>
          <div className="pFirstHead"><StudigoStage size={116} /></div>
          <Bag documents={NO_FILES} onAdd={materials} onOpenAll={materials} />
          <PlayKey size="small" tone="stone" className="pFirstOpen" onClick={() => { if (roomId) open(roomId, roomEntryForFirstRun(roomId, "sample")); }}>
            Open my class
          </PlayKey>
        </div>
      </main>
    );
  }

  if (step === "ask") {
    return (
      <main className="play pWorld pFirst" data-step="ask" data-busy={busy || undefined} aria-busy={busy || undefined}>
        <div className="pSky" aria-hidden="true" />
        {busy && <div className="pFirstRise" aria-hidden="true" />}
        <header className="pTop">
          <div>
            {firstTime && (
              <button type="button" className="pRound" aria-label="Back" onClick={back} disabled={busy}>
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>
              </button>
            )}
          </div>
          <div><SoundKey /></div>
        </header>
        <div className="pFirstAsk">
          <div className="pFirstHead">
            <StudigoStage size={140} />
            <Says tail={false}>{firstTime ? LINES.ask : LINES.askAgain}</Says>
          </div>
          <section className="pTablet pFirstCard" aria-labelledby="pFirstQuestion">
            <h1 className="pTitle" id="pFirstQuestion" ref={heading} tabIndex={-1}>What are you learning?</h1>
            <input
              ref={field}
              className="pFirstField"
              name="class"
              value={answer}
              onChange={(event) => { setAnswer(event.target.value); setProblem(null); }}
              placeholder="Type your own"
              aria-labelledby="pFirstQuestion"
              maxLength={200}
              autoComplete="off"
              enterKeyHint="done"
              disabled={busy}
            />
            <div className="pFirstIdeas" role="group" aria-label="Ideas">
              {IDEAS.map((idea) => (
                <PlayKey key={idea} size="small" tone={picked === idea ? "gem" : "stone"} aria-pressed={picked === idea} wide disabled={busy} sound="pick" onClick={() => pickIdea(idea)}>
                  {idea}
                </PlayKey>
              ))}
            </div>
            {problem && <p className="pFirstProblem" role="alert">{problem}</p>}
            <PlayKey size="big" slant wide className="pFirstMake" disabled={busy} onClick={makeMine}>
              {busy ? "Making your island" : "Make my island"}
            </PlayKey>
          </section>
        </div>
      </main>
    );
  }

  return (
    <main className="play pWorld pFirst" data-step="meet" data-busy={busy || undefined} aria-busy={busy || undefined}>
      <h1 className="srOnly">Start your first class</h1>
      <header className="pTop">
        <div />
        <div><SoundKey /></div>
      </header>
      <div className="pScene">
        <picture>
          <source media="(min-aspect-ratio: 1/1)" srcSet="/play/home-wide.webp" width={1536} height={1024} />
          {/* eslint-disable-next-line @next/next/no-img-element -- art direction needs <picture>; the files are already sized and compressed */}
          <img src="/play/home-tall.webp" width={1024} height={1536} alt="" fetchPriority="high" draggable={false} />
        </picture>
        <span className="pPortal" aria-hidden="true" />
        <div className="pStand">
          <Says>{LINES.meet}</Says>
          <div className="pFirstLeap">
            <StudigoStage ref={stage} size={196} />
          </div>
        </div>
      </div>
      {busy && <div className="pFirstRise" aria-hidden="true" />}
      <div className="pGo">
        <PlayKey size="big" slant sound="portal" className="pFirstShow" disabled={busy} onClick={showMe}>
          {busy ? "Making your island" : "Show me"}
          <small>Sample: {sample.subject}</small>
        </PlayKey>
        <PlayKey size="small" tone="stone" className="pFirstOwn" disabled={busy} onClick={() => { setProblem(null); setStep("ask"); }}>
          I have my own stuff
        </PlayKey>
        {problem && <p className="pFirstProblem" role="alert">{problem}</p>}
      </div>
    </main>
  );
}

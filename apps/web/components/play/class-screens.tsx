"use client";

import "./home.css";
import "./first-class.css";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import type { Recall } from "@studigo/learning";
import { useAboutMe } from "@/components/memory/about-me";
import { bagLine } from "@/lib/play-first";
import { playSound } from "@/lib/play-sound";
import type { StudyDocument, Topic } from "@/lib/rooms";
import { useBag } from "@/lib/use-bag";
import { Bag } from "./bag";
import type { PlayClass } from "@/lib/play-class";
import { summarize, type QuizRun } from "@/lib/quiz-run";
import { nextPrize, wonBy, type Proof, type Block } from "@/lib/results";
import type { IslandName } from "@/lib/play-world";
import { useLesson } from "@/lib/use-lesson";
import { useCoachTalk } from "@/lib/use-coach-talk";
import { useQuizRun } from "@/lib/use-quiz-run";
import { useTestRun } from "@/lib/use-test-run";
import { ClassMap } from "./class-map";
import { CoachPlay } from "./coach-play";
import { Says, SoundKey } from "./kit";
import { LessonPlay } from "./lesson-play";
import { QuizPlay } from "./quiz-play";
import { TestPlay } from "./test-play";
import { PlayStudigo } from "./studigo";

const NO_WINDOW = { event() {} };

export function ClassMapScreen({ roomId, title, island, play, testLabel }: { roomId: string; title: string; island: IslandName; play: PlayClass; testLabel?: string }) {
  const router = useRouter();
  const open = (mode: string, topicId?: string) => router.push(`/app/rooms/${roomId}?mode=${mode}${topicId ? `&topic=${topicId}` : ""}`);
  return (
    <ClassMap title={title} island={island} topics={play.topics} nowId={play.nowId} line={play.line} go={play.go} testLabel={testLabel} backHref="/app"
      onGo={() => router.push(play.go.href)}
      onLearn={(topicId) => open("learn", topicId)}
      onPractice={(topicId) => open("quiz", topicId)}
      onAsk={() => open("coach")}
      onBag={() => open("materials")}
      onTest={() => open("test")}
    />
  );
}

/** How long the results wait to hear what the round proved. After that they show what the child saw for themselves. */
const PROOF_MS = 2600;

/** Asks for the saved evidence again as the last answer goes in, and compares it with what there was before the round. */
function useWon(run: Pick<QuizRun, "phase" | "answers" | "index" | "total">, proof: Proof | null, topicIds: string[], refresh: () => void): Block[] | undefined {
  const [won, setWon] = useState<Block[]>(), before = useRef(proof), asked = useRef<number | null>(null), latest = useRef(proof);
  const { phase, answers } = run, last = run.index + 1 >= run.total;
  useEffect(() => { latest.current = proof; });
  useEffect(() => {
    if (phase === "building") { before.current = latest.current; asked.current = null; setWon(undefined); }
    if (phase === "result" && last && before.current) { asked.current = latest.current?.at ?? null; refresh(); }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once for each phase, not for each new `refresh`
  }, [phase, last]);
  useEffect(() => {
    if (phase !== "finished" || won) return;
    const { beaten } = summarize(answers), settle = (after: Proof | null) => setWon(wonBy(before.current, after, topicIds, beaten));
    if (!before.current || (proof && proof.at !== asked.current)) { settle(proof); return; }
    const timer = window.setTimeout(() => settle(null), PROOF_MS);
    return () => window.clearTimeout(timer);
  }, [phase, proof, won, answers, topicIds]);
  return won;
}

export function QuizScreen({ roomId, topicIds, title, proof }: { roomId: string; topicIds: string[]; title: string; proof: Proof | null }) {
  const router = useRouter(), map = `/app/rooms/${roomId}`;
  const run = useQuizRun({ roomId, topicIds, companion: NO_WINDOW });
  const won = useWon(run, proof, topicIds, () => router.refresh());
  return <QuizPlay run={run} title={title} won={won} leaveHref={map} onDone={() => { router.push(map); router.refresh(); }} />;
}

const NO_ANSWERS: QuizRun["answers"] = [];
/** The whole class in one go, marked at the end. */
export function TestScreen({ roomId, topicIds, title, proof }: { roomId: string; topicIds: string[]; title: string; proof: Proof | null }) {
  const router = useRouter(), map = `/app/rooms/${roomId}`, run = useTestRun({ roomId, topicIds }), marked = run.phase === "finished";
  // the saved answers are asked for again the moment it is marked, and the results wait for them
  const [shown, setShown] = useState(false);
  useEffect(() => setShown(marked), [marked]);
  const won = useWon({ phase: marked ? shown ? "finished" : "result" : run.phase === "building" ? "building" : "answering", answers: NO_ANSWERS, index: 0, total: 1 }, proof, topicIds, () => router.refresh());
  return <TestPlay run={run} title={title} won={won} leaveHref={map} learnHref={(topicId) => `${map}?mode=learn&topic=${topicId}`} onDone={() => { router.push(map); router.refresh(); }} />;
}

export function LessonScreen({ roomId, topic, proof }: { roomId: string; topic: Topic; proof: Proof | null }) {
  const router = useRouter(), map = `/app/rooms/${roomId}`;
  const next = useMemo(() => proof && nextPrize(proof, [topic.id]), [proof, topic.id]);
  return <LessonPlay lesson={useLesson(roomId, topic)} proof={proof?.topics.find((item) => item.id === topic.id)} next={next} leaveHref={map} bagHref={`${map}?mode=materials`} onQuiz={() => router.push(`${map}?mode=quiz&topic=${topic.id}`)} />;
}

/** The same Coach chat the rest of the app keeps, as a talk with him. */
export function CoachScreen({ roomId, title, topic, ready, recall }: { roomId: string; title: string; topic: string | null; ready: boolean; recall: Recall | null }) {
  const map = `/app/rooms/${roomId}`;
  return <CoachPlay talk={useCoachTalk({ roomId, about: useAboutMe(), recall })} title={title} topic={topic} ready={ready} leaveHref={map} bagHref={`${map}?mode=materials`} />;
}

/** The class's files. Adding one uploads and reads it; once it is read, the way back to the island is the big key. */
export function BagScreen({ roomId, title, documents }: { roomId: string; title: string; documents: StudyDocument[] }) {
  const router = useRouter(), map = `/app/rooms/${roomId}`;
  const { files, add, problem } = useBag({ roomId, documents, onChanged: () => router.refresh() });
  const stuck = files.some((file) => file.status === "stuck");
  const ready = files.some((file) => file.status === "ready" || file.status === "partial") && !files.some((file) => file.status === "reading");
  return (
    <main className="play pWorld pFirst" data-step="bag">
      <div className="pSky" aria-hidden="true" />
      <header className="pTop">
        <div>
          <Link className="pRound" href={map} aria-label="Back to your island" title="Back to your island" onClick={() => playSound("next")}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M14.5 6 8.5 12l6 6" /></svg>
          </Link>
        </div>
        <div><SoundKey /></div>
      </header>
      <div className="pFirstBody">
        <h1 className="srOnly">{title}: my stuff</h1>
        <div className="pFirstHead"><PlayStudigo pose={ready && !stuck ? "celebrate" : files.length ? "read" : "center"} size={116} thinking={files.some((file) => file.status === "reading")} news={ready && !stuck ? "cardGood" : null} /><Says>{bagLine(files)}</Says></div>
        <Bag documents={files} onAdd={add} problem={problem} onOpenAll={() => router.push(`${map}?mode=materials&all=1`)} onGo={ready ? () => { router.push(map); router.refresh(); } : undefined} />
      </div>
    </main>
  );
}

"use client";

import "./home.css";
import "./first-class.css";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { bagLine } from "@/lib/play-first";
import { playSound } from "@/lib/play-sound";
import type { StudyDocument, Topic } from "@/lib/rooms";
import { useBag } from "@/lib/use-bag";
import { Bag } from "./bag";
import type { PlayClass } from "@/lib/play-class";
import type { IslandName } from "@/lib/play-world";
import { useLesson } from "@/lib/use-lesson";
import { useQuizRun } from "@/lib/use-quiz-run";
import { ClassMap } from "./class-map";
import { Says, SoundKey } from "./kit";
import { LessonPlay } from "./lesson-play";
import { QuizPlay } from "./quiz-play";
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
    />
  );
}

export function QuizScreen({ roomId, topicIds }: { roomId: string; topicIds: string[] }) {
  const router = useRouter(), map = `/app/rooms/${roomId}`;
  const run = useQuizRun({ roomId, topicIds, companion: NO_WINDOW });
  return <QuizPlay run={run} leaveHref={map} onDone={() => { router.push(map); router.refresh(); }} />;
}

export function LessonScreen({ roomId, topic }: { roomId: string; topic: Topic }) {
  const router = useRouter(), map = `/app/rooms/${roomId}`;
  return <LessonPlay lesson={useLesson(roomId, topic)} leaveHref={map} bagHref={`${map}?mode=materials`} onQuiz={() => router.push(`${map}?mode=quiz&topic=${topic.id}`)} />;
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

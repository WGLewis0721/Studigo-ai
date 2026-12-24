"use client";

import { useRouter } from "next/navigation";
import type { PlayClass } from "@/lib/play-class";
import type { IslandName } from "@/lib/play-world";
import { useQuizRun } from "@/lib/use-quiz-run";
import { ClassMap } from "./class-map";
import { QuizPlay } from "./quiz-play";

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

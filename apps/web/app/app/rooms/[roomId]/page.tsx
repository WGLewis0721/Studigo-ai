import type { Metadata } from "next";
import { loadStudyEvidence } from "@/lib/study-evidence";
import { requireUser } from "@/lib/auth";
import { buildHomeNext, daysUntil } from "@/lib/home-next";
import { playClass, quizTopics } from "@/lib/play-class";
import { loadCounts, loadFinds } from "@/lib/finds-store";
import { closetOn } from "@/lib/closet-store";
import { proofOf } from "@/lib/results";
import { islandsFor } from "@/lib/play-world";
import { playFirst } from "@/lib/program-flags";
import { getRoom, getRoomReadiness, listDocuments, listRooms, listTopics } from "@/lib/rooms";
import { rankWeakAreas } from "@/lib/study-planning";
import { BagScreen, ClassMapScreen, CoachScreen, LessonScreen, QuizScreen, TestScreen } from "@/components/play/class-screens";
import { RoomWorkspace } from "@/components/room/workspace";
import { phase3UiEnabledForRoom } from "@/lib/phase3-room-flag";
import { programFlag } from "@/lib/program-flags";
import { memoryOn, recallRoom } from "@/lib/companion-memory";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params
}: {
  params: Promise<{ roomId: string }>;
}): Promise<Metadata> {
  const { roomId } = await params;
  const room = await getRoom(roomId);
  return { title: `${room.title} · Studigo` };
}

export default async function RoomPage({
  params,
  searchParams
}: {
  params: Promise<{ roomId: string }>;
  searchParams: Promise<{ mode?: string; topic?: string; all?: string; settings?: string }>;
}) {
  await requireUser();
  const { roomId } = await params;
  const { mode, topic, all, settings } = await searchParams;
  const play = playFirst();

  const room = await getRoom(roomId);
  const rounds = play && (mode === "quiz" || (mode === "test" && !all));
  const [documents, topics, readiness, studyEvidence, finds, closet] = await Promise.all([
    listDocuments(roomId),
    listTopics(roomId),
    getRoomReadiness(roomId),
    loadStudyEvidence(roomId),
    // a wall that cannot be read costs a surprise, never the quiz
    rounds ? loadFinds().catch(() => null) : null,
    rounds && await closetOn() ? loadCounts().catch(() => null) : null
  ]);

  const recall = await memoryOn() ? await recallRoom(roomId, topics).catch(() => null) : null;
  const proof = play ? proofOf(topics, Date.now(), { finds: finds?.map((find) => find.id), closet: closet ?? undefined }) : null;
  if (play && mode === "quiz" && topics.length) return <QuizScreen key={topic ?? "all"} roomId={roomId} topicIds={quizTopics(topics, topic)} title={topics.find((item) => item.id === topic)?.title ?? room.title} proof={proof} />;
  if (play && mode === "test" && !all && topics.length > 1) return <TestScreen roomId={roomId} topicIds={topics.map((item) => item.id)} title={room.title} proof={proof} />;
  const lesson = play && mode === "learn" ? topics.find((item) => item.id === topic) : undefined;
  if (lesson) return <LessonScreen key={lesson.id} roomId={roomId} topic={lesson} proof={proof} />;
  if (play && mode === "materials" && !all) return <BagScreen roomId={roomId} title={room.title} documents={documents} />;
  const coaching = play && mode === "coach" && !all;
  if (coaching || (play && (!mode || mode === "quiz" || (mode === "test" && !all)))) {
    const now = Date.now();
    const resting = topics.some((item) => item.canonical?.profile) && topics.every((item) => item.canonical?.profile?.independent.earned);
    const next = buildHomeNext(room, rankWeakAreas(topics, studyEvidence.evidence, studyEvidence.asOf), readiness, now, resting);
    if (coaching) return <CoachScreen roomId={roomId} title={room.title} topic={(topics.find((item) => item.id === topic) ?? next.topic ?? topics[0])?.title ?? null} ready={documents.some(({ status }) => status === "ready" || status === "partial")} recall={recall} />;
    const rooms = await listRooms(), days = daysUntil(room.test_date, now);
    return (
      <ClassMapScreen roomId={roomId} title={room.title} island={islandsFor(rooms)[roomId]} play={playClass({ ...room, document_count: documents.length }, topics, next, now)}
        testLabel={days === null ? undefined : days < 0 ? "It's done" : days === 0 ? "Today" : days === 1 ? "Tomorrow" : `In ${days} days`} />
    );
  }

  // Learn → Explore is the production default for every authenticated,
  // owned Study Room. No query parameter or per-room enrollment is required.
  // The mission API/SQL independently enforce ownership, source revision,
  // and idempotent learner progress. No learner data migration is necessary.
  const phase3Learn = true;
  const phase3FoundationUi = phase3UiEnabledForRoom(
    room.id,
    process.env.PHASE3_UI_ROOM_IDS,
    process.env.NEXT_PUBLIC_STUDIGO_PHASE3_FOUNDATION_UI === "1"
  );

  const workspace = (
    <RoomWorkspace
      room={room}
      documents={documents}
      topics={topics}
      readiness={readiness}
      initialMode={mode}
      recall={recall}
      initialTopicId={topics.some((item) => item.id === topic) ? topic : undefined}
      openSettings={settings === "1"}
      play={play}
      phase3Learn={phase3Learn}
      phase3FoundationUi={phase3FoundationUi}
      companion3d={programFlag("STUDIGO_COMPANION_3D")}
      {...studyEvidence}
    />
  );
  return play ? <div className="appShell appShellPlay"><div className="appMain">{workspace}</div></div> : workspace;
}

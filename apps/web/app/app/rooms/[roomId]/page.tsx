import type { Metadata } from "next";
import { loadStudyEvidence } from "@/lib/study-evidence";
import { requireUser } from "@/lib/auth";
import { getRoom, getRoomReadiness, listDocuments, listTopics } from "@/lib/rooms";
import { RoomWorkspace } from "@/components/room/workspace";
import { phase3UiEnabledForRoom } from "@/lib/phase3-room-flag";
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
  searchParams: Promise<{ mode?: string }>;
}) {
  await requireUser();
  const { roomId } = await params;
  const { mode } = await searchParams;

  const room = await getRoom(roomId);
  const [documents, topics, readiness, studyEvidence] = await Promise.all([
    listDocuments(roomId),
    listTopics(roomId),
    getRoomReadiness(roomId),
    loadStudyEvidence(roomId)
  ]);

  const recall = await memoryOn() ? await recallRoom(roomId, topics).catch(() => null) : null;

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

  return (
    <RoomWorkspace
      room={room}
      documents={documents}
      topics={topics}
      readiness={readiness}
      initialMode={mode}
      recall={recall}
      phase3Learn={phase3Learn}
      phase3FoundationUi={phase3FoundationUi}
      {...studyEvidence}
    />
  );
}

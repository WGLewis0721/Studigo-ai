import { buildHomeNext, daysUntil, type HomeNext } from "./home-next";
import { playClass } from "./play-class";
import { islandsFor } from "./play-world";
import { getRoom, getRoomReadiness, listDocuments, listRooms, listTopics } from "./rooms";
import { loadStudyEvidence } from "./study-evidence";
import { rankWeakAreas } from "./study-planning";

type Loaded = { room: Awaited<ReturnType<typeof getRoom>>; documents: Awaited<ReturnType<typeof listDocuments>>; topics: Awaited<ReturnType<typeof listTopics>>; readiness: Awaited<ReturnType<typeof getRoomReadiness>>; study: Awaited<ReturnType<typeof loadStudyEvidence>> };

/** The one thing to do next in a class. */
export function classNext({ room, topics, readiness, study }: Loaded, now: number): HomeNext {
  const resting = topics.some((item) => item.canonical?.profile) && topics.every((item) => item.canonical?.profile?.independent.earned);
  return buildHomeNext(room, rankWeakAreas(topics, study.evidence, study.asOf), readiness, now, resting);
}

/** A class as an island with a trail, for the website and the phone app. */
export async function classMap(loaded: Loaded, now = Date.now()) {
  const { room, documents, topics } = loaded, rooms = await listRooms(), days = daysUntil(room.test_date, now);
  return {
    title: room.title, island: islandsFor(rooms)[room.id]!,
    play: playClass({ ...room, document_count: documents.length }, topics, classNext(loaded, now), now),
    testLabel: days === null ? undefined : days < 0 ? "It's done" : days === 0 ? "Today" : days === 1 ? "Tomorrow" : `In ${days} days`
  };
}
/** What the way in to asking Studigo needs: something to ask about, and whether he has a page to answer from. */
export const askAbout = (loaded: Loaded, wanted?: string, now = Date.now()): { topic: string | null; ready: boolean } => ({
  topic: (loaded.topics.find((item) => item.id === wanted) ?? classNext(loaded, now).topic ?? loaded.topics[0])?.title ?? null,
  ready: loaded.documents.some(({ status }) => status === "ready" || status === "partial")
});
export type ClassMapFacts = Awaited<ReturnType<typeof classMap>>;

export async function loadClass(roomId: string): Promise<Loaded> {
  const room = await getRoom(roomId);
  const [documents, topics, readiness, study] = await Promise.all([listDocuments(roomId), listTopics(roomId), getRoomReadiness(roomId), loadStudyEvidence(roomId)]);
  return { room, documents, topics, readiness, study };
}

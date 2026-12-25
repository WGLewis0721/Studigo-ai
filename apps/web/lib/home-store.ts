import { requireUser } from "./auth";
import { aboutMe, memoryOn, recallRoom } from "./companion-memory";
import { buildHomeNext, pickFocusRoom, type HomeNext } from "./home-next";
import { playTopic } from "./play-class";
import { homePlay } from "./play-home";
import { islandsFor } from "./play-world";
import { getRoomReadiness, listTopics, type listRooms } from "./rooms";
import { loadStudyEvidence } from "./study-evidence";
import { rankWeakAreas } from "./study-planning";

type Rooms = Awaited<ReturnType<typeof listRooms>>;

/** The next-up card remains a truthful room action while Guided Learn is paused. */
export async function loadNext(rooms: Rooms, now = Date.now()): Promise<HomeNext | null> {
  const room = pickFocusRoom(rooms, now);
  if (!room) return null;
  try {
    const [topics, readiness, study] = await Promise.all([listTopics(room.id), getRoomReadiness(room.id), loadStudyEvidence(room.id)]);
    return buildHomeNext(room, rankWeakAreas(topics, study.evidence, study.asOf), readiness, now, topics.some((topic) => topic.canonical?.profile) && topics.every((topic) => topic.canonical?.profile?.independent.earned));
  } catch {
    return buildHomeNext(room, [], { topicCount: 0, practicedTopicCount: 0, masteredCount: 0 }, now);
  }
}

/** What Studigo says to a student who comes back. Null when he is not remembering anything. */
export async function loadHello(roomId: string) {
  if (!await memoryOn()) return null;
  return { about: aboutMe(await requireUser()), recall: await listTopics(roomId).then((topics) => recallRoom(roomId, topics)).catch(() => null) };
}

/** His island, for the website and the phone app. Null before the first class. */
export async function loadIsland(rooms: Rooms, now = Date.now()) {
  const room = pickFocusRoom(rooms, now), next = await loadNext(rooms, now);
  if (!room || !next) return null;
  const islands = islandsFor(rooms);
  return {
    play: homePlay(room, next, playTopic(next), now),
    hello: await loadHello(next.roomId),
    islands: rooms.map(({ id, title }) => ({ id, title, island: islands[id]! }))
  };
}
export type Island = NonNullable<Awaited<ReturnType<typeof loadIsland>>>;

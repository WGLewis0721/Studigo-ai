import type { HomeNext } from "./home-next";
import { gemFor } from "./gems";
import { homeMood, homePlay, type PlayRoom, type PlayTopic } from "./play-home";
import { padState } from "./play-map";
import type { PadState } from "./play-world";
import type { Topic } from "./rooms";
import type { Item } from "./skins";

export type MapTopic = { id: string; title: string; state: PadState; gem?: Item };
export type PlayClass = { topics: MapTopic[]; nowId: string | null; line: string; go: { label: string; note: string; href: string } };

/** What Home and the map both say about the topic that comes next. */
export function playTopic(next: HomeNext): PlayTopic | null {
  if (!next.topic) return null;
  const { id, title, last_practiced_at, canonical } = next.topic;
  return { id, title, helps: next.helps ?? null, started: Boolean(last_practiced_at), needsCheck: Boolean(canonical?.profile?.needsCheck ?? canonical?.needsCheck) };
}

/** A class as a trail. It says what Home says, but standing on the island: the key starts something here. */
export function playClass(room: PlayRoom, topics: Topic[], next: HomeNext, now: number): PlayClass {
  const topic = playTopic(next), mood = homeMood(room, next, topic, now), { line, go } = homePlay(room, next, topic, now), here = `/app/rooms/${room.id}`;
  return {
    topics: [...topics].sort((a, b) => a.order_index - b.order_index || a.id.localeCompare(b.id)).map((item) => {
      const profile = item.canonical?.profile, gem = gemFor(item.id, profile);
      return { id: item.id, title: item.title, state: padState(profile, Boolean(item.last_practiced_at)), ...(gem ? { gem } : {}) };
    }),
    nowId: topic?.id ?? null,
    line: mood === "unread" ? "I'm reading your pages. Each topic I find gets a spot on this trail." : line,
    go: {
      label: go.label,
      note: topic ? topic.title : mood === "resting" ? "A few from everywhere" : "",
      href: mood === "resting" ? `${here}?mode=quiz` : mood === "unread" ? `${here}?mode=materials` : go.href
    }
  };
}

/** The topics a quiz asks about: the one in the link when it is still in this class, or all of them. */
export function quizTopics(topics: ReadonlyArray<{ id: string }>, asked: string | undefined): string[] {
  const found = topics.find((topic) => topic.id === asked);
  return found ? [found.id] : topics.map((topic) => topic.id);
}

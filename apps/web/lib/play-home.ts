import { whenItWas, recallLines, type Recall, type RecallKind } from "@studigo/learning";
import { daysUntil, type FocusRoom, type HomeNext } from "./home-next";

/** Why this is the thing to do now. It comes from saved answers and the test date, never from a guess. */
export type HomeMood = "empty" | "resting" | "testToday" | "testTomorrow" | "slipped" | "buildsUp" | "fresh" | "again" | "unread";

const LINES: Record<HomeMood, readonly ((topic: string, helps: string) => string)[]> = {
  empty: [
    () => "Nothing here yet. Feed me a page and watch this island wake up.",
    () => "I'm starving. Got any homework?",
    () => "Empty island. All it needs is one page from you."
  ],
  unread: [
    () => "Let's go see how this island is doing.",
    () => "I left something over there. Come look."
  ],
  resting: [
    () => "You're all caught up. Go outside. I'll guard the island.",
    () => "Everything's resting. It sticks better that way. Weird, right?",
    () => "Done and done. I'm going to go stare at a cloud."
  ],
  testToday: [
    () => "Test today. You did the work. I'm in your corner.",
    () => "It's test day. Deep breath. You know more than you think you do."
  ],
  testTomorrow: [
    () => "Test tomorrow. One lap with me, then bed.",
    () => "Tomorrow's the test. Let's do the wobbly bits and call it a night."
  ],
  slipped: [
    (topic) => `${topic}. You had it. It got away. Let's go get it.`,
    (topic) => `${topic} thinks it lost us. Cute.`,
    (topic) => `Psst. ${topic} is trying to sneak off.`
  ],
  buildsUp: [
    (topic, helps) => `${topic} first. Then ${helps} gets way easier.`,
    (topic, helps) => `Secret shortcut to ${helps}: ${topic}. Follow me.`,
    (topic, helps) => `${helps} is standing on ${topic}. Let's go fix the floor.`
  ],
  fresh: [
    (topic) => `${topic}. Never been there. I call going first.`,
    (topic) => `New place today: ${topic}. New is my favorite.`,
    (topic) => `I found a door marked ${topic}. Obviously we're opening it.`
  ],
  again: [
    (topic) => `You and ${topic}. Round two.`,
    (topic) => `${topic} again? Good. This time without me.`,
    (topic) => `You were getting somewhere with ${topic}. I was watching.`
  ]
};

const LONGEST_TOPIC = 38;
/** A long title would fill the whole bubble. The key below it still says the full name. */
const short = (topic: string, instead = "This next one"): string => (topic.length <= LONGEST_TOPIC ? topic : instead);

export type PlayRoom = FocusRoom & { document_count: number };
export type PlayTopic = { id: string; title: string; needsCheck: boolean; started: boolean; helps?: string | null };

export function homeMood(room: PlayRoom, next: HomeNext, topic: { needsCheck: boolean; started: boolean; helps?: string | null } | null, now: number): HomeMood {
  // With files but no topics yet, they are still being read, or could not be read just now. Not empty.
  if (next.mode === "materials") return room.document_count ? "unread" : "empty";
  const days = daysUntil(room.test_date, now);
  if (days === 0) return "testToday";
  if (days === 1) return "testTomorrow";
  if (!topic) return "resting";
  return topic.needsCheck ? "slipped" : topic.helps ? "buildsUp" : topic.started ? "again" : "fresh";
}

/** The same line all day, and a different one tomorrow. */
export function homeLine(mood: HomeMood, topic: string, roomId: string, now: number, helps = ""): string {
  const lines = LINES[mood];
  const seed = [...roomId].reduce((sum, letter) => sum + letter.charCodeAt(0), 0) + Math.floor(now / 86_400_000);
  const line = lines[seed % lines.length](short(topic), short(helps, "the tricky one"));
  return line[0]!.toUpperCase() + line.slice(1);
}

export function homePlay(room: PlayRoom, next: HomeNext, topic: PlayTopic | null, now: number) {
  const mood = homeMood(room, next, topic, now);
  const mode = next.mode === "cards" ? "quiz" : next.mode;
  return {
    mood,
    line: homeLine(mood, topic?.title ?? "", room.id, now, topic?.helps ?? ""),
    go: {
      label: mood === "empty" ? "Add a page" : mood === "unread" ? "Go look" : mood === "resting" ? "One more anyway" : "Play",
      note: topic && mood !== "empty" ? `${room.title}: ${topic.title}` : room.title,
      href: mood === "empty" ? `/app/rooms/${room.id}?mode=materials` : mood === "resting" || mood === "unread" ? `/app/rooms/${room.id}` : `/app/rooms/${room.id}?mode=${mode}${topic ? `&topic=${topic.id}` : ""}`
    }
  };
}

const GOOD_NEWS: ReadonlySet<RecallKind> = new Set(["own", "still", "somewhere"]);
const ROOM_FOR_IT: ReadonlySet<HomeMood> = new Set(["fresh", "again", "resting"]);

/** The first thing he says in a day: their name, and good news from an earlier day when nothing is more pressing. */
export function homeHello(line: string, mood: HomeMood, name: string | null, recall: Recall | null, now: Date): string {
  const news = recall && ROOM_FOR_IT.has(mood) && GOOD_NEWS.has(recall.kind) && recall.topic.length <= LONGEST_TOPIC && whenItWas(recall.at, now) !== "Earlier today";
  return `${name ? `${name}! ` : ""}${news ? recallLines(recall, now).happened : line}`;
}

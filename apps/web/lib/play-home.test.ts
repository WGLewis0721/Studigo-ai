import assert from "node:assert/strict";
import test from "node:test";
import type { HomeNext } from "./home-next";
import { homeHello, homeLine, homeMood, homePlay, type HomeMood } from "./play-home";

const NOW = Date.parse("2026-03-10T15:00:00Z");
const room = (test_date: string | null = null, document_count = 0) => ({ document_count, id: "room-1", title: "Civics", test_date, updated_at: "2026-03-01T00:00:00Z" });
const next = (mode: HomeNext["mode"]): HomeNext => ({ roomId: "room-1", title: "Civics", line: "", testAhead: false, heading: "", note: "", progress: null, mode });
const topic = (over = {}) => ({ id: "topic-1", title: "Separation of powers", needsCheck: false, started: false, ...over });

test("the mood follows what is saved, and the test date comes first", () => {
  assert.equal(homeMood(room(), next("materials"), null, NOW), "empty");
  assert.equal(homeMood(room(null, 2), next("materials"), null, NOW), "unread");
  assert.equal(homeMood(room(), next("learn"), topic(), NOW), "fresh");
  assert.equal(homeMood(room(), next("quiz"), topic({ started: true }), NOW), "again");
  assert.equal(homeMood(room(), next("quiz"), topic({ started: true, needsCheck: true }), NOW), "slipped");
  assert.equal(homeMood(room(), next("quiz"), null, NOW), "resting");
  assert.equal(homeMood(room("2026-03-10T23:00:00Z"), next("quiz"), topic(), NOW), "testTomorrow");
  assert.equal(homeMood(room("2026-03-10T14:00:00Z"), next("quiz"), topic(), NOW), "testToday");
  assert.equal(homeMood(room("2026-03-30T14:00:00Z"), next("quiz"), topic(), NOW), "fresh");
});

test("he says one thing all day and something else the next", () => {
  const morning = Date.parse("2026-03-10T07:00:00Z"), night = Date.parse("2026-03-10T21:00:00Z");
  assert.equal(homeLine("slipped", "Fractions", "r", morning), homeLine("slipped", "Fractions", "r", night));
  assert.notEqual(homeLine("slipped", "Fractions", "r", morning), homeLine("slipped", "Fractions", "r", morning + 86_400_000));
});

test("a long topic name never fills the bubble, and the key still has all of it", () => {
  const title = "How the three branches of government check and balance one another";
  const play = homePlay(room(), next("quiz"), topic({ title, started: true }), NOW);
  assert.ok(!play.line.includes(title));
  assert.equal(play.go.note, `Civics: ${title}`);
});

test("one key, and it goes somewhere real", () => {
  assert.equal(homePlay(room(), next("materials"), null, NOW).go.href, "/app/rooms/room-1?mode=materials");
  assert.equal(homePlay(room(), next("cards"), topic({ started: true }), NOW).go.href, "/app/rooms/room-1?mode=quiz&topic=topic-1");
  assert.equal(homePlay(room(), next("quiz"), null, NOW).go.href, "/app/rooms/room-1");
  assert.equal(homePlay(room(null, 2), next("materials"), null, NOW).go.href, "/app/rooms/room-1");
});

test("he never scolds, hurries, or counts days away", () => {
  const moods: HomeMood[] = ["empty", "resting", "testToday", "testTomorrow", "slipped", "buildsUp", "fresh", "again", "unread"];
  for (const mood of moods) for (let day = 0; day < 6; day += 1) {
    const line = homeLine(mood, "Fractions", "r", day * 86_400_000, "Ratios");
    assert.doesNotMatch(line, /hurry|quick|fast|late|lazy|streak|missed you|disappoint|should have|percent|%|—/i, line);
    assert.ok(line.length <= 90, line);
  }
});

test("when a stuck topic is built on this one, he says what it is for", () => {
  const helped = topic({ started: true, helps: "Checks and balances" });
  assert.equal(homeMood(room(), next("quiz"), helped, NOW), "buildsUp");
  assert.equal(homeMood(room(), next("quiz"), { ...helped, needsCheck: true }, NOW), "slipped");
  for (let day = 0; day < 3; day += 1) {
    const { line, go } = homePlay(room(), next("quiz"), helped, NOW + day * 86_400_000);
    assert.match(line, /Separation of powers/); assert.match(line, /Checks and balances/);
    assert.match(go.href, /topic=topic-1/);
  }
  const long = homePlay(room(), next("quiz"), { ...helped, helps: "How the three branches of government check one another" }, NOW).line;
  assert.ok(!long.includes("three branches"));
});

test("he opens the day with a name and good news, and never hides why something matters", () => {
  const now = new Date(2026, 2, 11, 9), yesterday = new Date(2026, 2, 10, 16).toISOString();
  const own = { topicId: "t", topic: "Adding fractions", kind: "own", at: yesterday, checkDue: false } as const;
  const hello = (mood: HomeMood, recall: Parameters<typeof homeHello>[3], name: string | null = "Maya") => homeHello("The line.", mood, name, recall, now);
  assert.equal(hello("fresh", own), "Maya! Yesterday you got Adding fractions right all on your own.");
  assert.equal(hello("again", own, null), "Yesterday you got Adding fractions right all on your own.");
  for (const mood of ["slipped", "buildsUp", "testToday", "testTomorrow", "empty", "unread"] as const) assert.equal(hello(mood, own), "Maya! The line.");
  assert.equal(hello("fresh", { ...own, kind: "slipped" }), "Maya! The line.");
  assert.equal(hello("fresh", { ...own, at: now.toISOString() }), "Maya! The line.");
  assert.equal(hello("fresh", null, null), "The line.");
});

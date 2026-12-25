import assert from "node:assert/strict";
import test from "node:test";
import type { LearnerProfile } from "@studigo/learning";
import type { HomeNext } from "./home-next";
import { playClass, quizTopics } from "./play-class";
import type { Topic } from "./rooms";

const NOW = Date.parse("2026-03-10T15:00:00Z");
const room = (document_count = 1) => ({ id: "room-1", title: "Civics", test_date: null, updated_at: "2026-03-01T00:00:00Z", document_count });
const fact = (earned: boolean) => ({ times: earned ? 1 : 0, earned, lastAt: null });
const topic = (id: string, order: number, own = false): Topic => ({
  id, room_id: "room-1", title: `Topic ${id}`, objective: null, key_terms: [], priority: 1, order_index: order, origin: "study_guide", mastery_score: 0,
  status: "not_started", last_practiced_at: null, learner_edited: false,
  canonical: { profile: { stage: "unseen", assisted: fact(false), independent: fact(own), retained: fact(false), transfer: fact(false), needsCheck: false, checkAt: null, lastPracticedAt: null } as LearnerProfile } as Topic["canonical"]
});
const next = (over: Partial<HomeNext>): HomeNext => ({ roomId: "room-1", title: "Civics", line: "", testAhead: false, heading: "", note: "", progress: null, mode: "quiz", ...over });

test("the trail follows the class order, and a topic done alone wears its gem", () => {
  const b = topic("b", 2), map = playClass(room(), [b, topic("a", 1, true)], next({ mode: "learn", topic: b }), NOW);
  assert.deepEqual(map.topics.map((item) => [item.id, item.state, Boolean(item.gem)]), [["a", "won", true], ["b", "asleep", false]]);
  assert.equal(map.nowId, "b");
  assert.deepEqual([map.go.note, map.go.href], ["Topic b", "/app/rooms/room-1?mode=learn&topic=b"]);
});

test("the key on the map always starts something, and never leads back to the map", () => {
  assert.equal(playClass(room(), [topic("a", 1, true)], next({}), NOW).go.href, "/app/rooms/room-1?mode=quiz");
  assert.equal(playClass(room(), [], next({ mode: "materials" }), NOW).go.href, "/app/rooms/room-1?mode=materials");
  assert.match(playClass(room(), [], next({ mode: "materials" }), NOW).line, /reading your pages/);
  assert.match(playClass(room(0), [], next({ mode: "materials" }), NOW).go.href, /materials/);
});

test("a quiz asks about the topic in the link, and about everything when that topic is gone", () => {
  const all = [{ id: "a" }, { id: "b" }];
  assert.deepEqual(quizTopics(all, "b"), ["b"]);
  assert.deepEqual(quizTopics(all, "old"), ["a", "b"]);
  assert.deepEqual(quizTopics(all, undefined), ["a", "b"]);
});

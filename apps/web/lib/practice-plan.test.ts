import { test } from "node:test";
import assert from "node:assert/strict";
import { dueComebacks, interleave, planPractice, topicsByNeed, type AskedQuestion } from "./practice-plan";
import type { Topic } from "./rooms";

const DAY = 86_400_000;
const now = Date.parse("2026-12-22T16:00:00Z");
const at = (daysAgo: number) => new Date(now - daysAgo * DAY).toISOString();
const topic = (id: string, overrides: Partial<Topic> = {}): Topic => ({
  id, room_id: "room", title: id, objective: null, key_terms: [], priority: 50, order_index: 0, origin: "study_guide",
  mastery_score: 0, status: "not_started", last_practiced_at: null, learner_edited: false, ...overrides
});
const asked = (daysAgo: number, isCorrect: boolean, overrides: Partial<AskedQuestion> = {}): AskedQuestion => ({
  questionId: `q${daysAgo}`, topicId: "a", kind: "fill_blank", prompt: "Who makes laws?", isCorrect, confidence: null, answeredAt: at(daysAgo), ...overrides
});

test("A missed question waits a day, then comes back", () => {
  assert.deepEqual(dueComebacks([asked(0.1, false)], now), []);
  const [back] = dueComebacks([asked(1, false)], now);
  assert.equal(back!.questionId, "q1");
  assert.equal(back!.missedAt, at(1));
  assert.equal(back!.guessed, false);
});

test("The next afternoon counts as the next day even if it is a little earlier", () => {
  assert.equal(dueComebacks([asked(23 / 24, false)], now).length, 1);
  assert.equal(dueComebacks([asked(10 / 24, false)], now).length, 0);
});

test("Right once brings it back three days later, right twice retires it", () => {
  const once = [asked(6, false), asked(4, true)];
  assert.equal(dueComebacks(once, now - 3 * DAY).length, 0);
  assert.equal(dueComebacks(once, now).length, 1);
  assert.equal(dueComebacks([...once, asked(0.5, true)], now + 60 * DAY).length, 0);
});

test("Getting it right again within minutes does not count as remembering", () => {
  assert.equal(dueComebacks([asked(2, false), asked(1.99, true)], now).length, 1);
});

test("A lucky guess comes back, a sure right answer does not, and a guess never retires a question", () => {
  assert.equal(dueComebacks([asked(2, true, { confidence: 1 })], now)[0]!.guessed, true);
  assert.deepEqual(dueComebacks([asked(2, true, { confidence: 3 })], now), []);
  assert.equal(dueComebacks([asked(9, false), asked(5, true, { confidence: 1 })], now).length, 1);
});

test("The same question asked twice is one comeback, and the newest copy is used", () => {
  const due = dueComebacks([asked(9, false, { questionId: "old" }), asked(3, false, { questionId: "new" })], now);
  assert.deepEqual(due.map((entry) => entry.questionId), ["new"]);
});

test("Comebacks fill at most half, stay inside the chosen topics, and longest overdue goes first", () => {
  const comebacks = dueComebacks([
    asked(9, false, { prompt: "one", questionId: "1" }), asked(5, false, { prompt: "two", questionId: "2" }),
    asked(7, false, { prompt: "three", questionId: "3" }), asked(8, false, { prompt: "elsewhere", questionId: "4", topicId: "z" })
  ], now);
  const plan = planPractice({ topics: [topic("a"), topic("b")], count: 5, comebacks, evidence: [], now });
  assert.deepEqual(plan.comebacks.map((entry) => entry.questionId), ["1", "3"]);
  assert.equal(plan.fresh.reduce((sum, entry) => sum + entry.count, 0), 3);
});

test("A one-question quiz asks something new", () => {
  const comebacks = dueComebacks([asked(9, false)], now);
  assert.deepEqual(planPractice({ topics: [topic("a")], count: 1, comebacks, evidence: [], now }).comebacks, []);
});

test("With more topics than questions, the ones that need work are asked first, not always the same top ones", () => {
  const solid = { mastery_score: 95, status: "mastered" as const, last_practiced_at: at(1) };
  const topics = [topic("known", { ...solid, priority: 100 }), topic("shaky", { mastery_score: 30, status: "learning", last_practiced_at: at(1), priority: 40 }), topic("new", { priority: 40 })];
  const evidence = [{ topic_id: "shaky", source: "quiz" as const, score: 0, is_correct: false, created_at: at(1), confidence: 3 }];
  const plan = planPractice({ topics, count: 2, comebacks: [], evidence, now });
  assert.ok(!plan.fresh.some((entry) => entry.topic.id === "known"));
  assert.equal(topicsByNeed(topics, evidence, now).at(-1)!.topic.id, "known");
});

test("When everything is solid, the longest untouched topic goes first", () => {
  const solid = (id: string, days: number) => topic(id, { mastery_score: 95, status: "mastered", last_practiced_at: at(days) });
  assert.deepEqual(topicsByNeed([solid("yesterday", 1), solid("days", 5)], [], now).map((entry) => entry.topic.id), ["days", "yesterday"]);
});

test("Extras go to need without one topic taking them all, and a topic with a comeback gets fewer", () => {
  const topics = [topic("a", { priority: 90 }), topic("b"), topic("c")];
  const counts = (plan: ReturnType<typeof planPractice>) => Object.fromEntries(plan.fresh.map((entry) => [entry.topic.id, entry.count]));
  const even = counts(planPractice({ topics, count: 9, comebacks: [], evidence: [], now }));
  assert.equal(Object.values(even).reduce((sum, count) => sum + count, 0), 9);
  assert.ok(Object.values(even).every((count) => count >= 2 && count <= 4));
  const comebacks = dueComebacks(["1", "2", "3"].map((id) => asked(4, false, { prompt: id, questionId: id })), now);
  const some = planPractice({ topics, count: 6, comebacks, evidence: [], now });
  assert.equal(some.comebacks.length, 3);
  assert.deepEqual(counts(some), { a: 1, b: 1, c: 1 });
});

test("A set starts with something new and mixes the comebacks in", () => {
  assert.deepEqual(interleave(["n1", "n2", "n3"], ["b1"]), ["n1", "b1", "n2", "n3"]);
  assert.deepEqual(interleave([], ["b1", "b2"]), ["b1", "b2"]);
});

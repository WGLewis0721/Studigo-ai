import assert from "node:assert/strict";
import { test } from "node:test";
import { firstOpen, gateLine, misses, nextPlace, openOnes, rightOf, testCount, testLines, toLearn, type TestQuestion, type TestResult, type TestReview } from "./test-run";

const q = (id: string, kind: TestQuestion["kind"] = "multiple_choice"): TestQuestion => ({ id, kind, prompt: id, choices: ["a", "b"], difficulty: "", topic_id: "t" });
const review = (id: string, is_correct: boolean, topic_id = "t1"): TestReview => ({ ...q(id), topic_id, is_correct, score: is_correct ? 1 : 0, feedback: "", explanation: "", expected_answer: null, correct_choice: 0, citations: [], response: null, selected_choice: 1 });
const result = (reviews: TestReview[], topics: TestResult["topics"] = []): TestResult => ({ score: 0, questionCount: reviews.length, topics, reviews });

test("a small class gets a short test, a bigger one gets ten", () => {
  assert.deepEqual([1, 2, 3, 12].map(testCount), [6, 6, 10, 10]);
});

test("a test picks up at the first question that is still open", () => {
  const questions = [q("a"), q("b", "fill_blank"), q("c")];
  assert.equal(firstOpen(questions, {}), 0);
  assert.equal(firstOpen(questions, { a: { selectedChoice: 0, response: "" } }), 1);
  assert.equal(firstOpen(questions, { a: { selectedChoice: 0, response: "" }, b: { selectedChoice: null, response: "   " } }), 1, "a blank with only spaces is still open");
  assert.equal(firstOpen(questions, { a: { selectedChoice: 0, response: "" }, b: { selectedChoice: null, response: "sun" }, c: { selectedChoice: 1, response: "" } }), 2, "a full test opens on its last question");
  assert.deepEqual(openOnes(questions, { b: { selectedChoice: null, response: "sun" } }), [0, 2]);
});

test("Next walks through the test, then through the open ones, then to the end", () => {
  assert.deepEqual([nextPlace(0, 3, [1], false), nextPlace(2, 3, [1], false)], [1, "check"]);
  assert.deepEqual([nextPlace(1, 10, [1, 4, 8], true), nextPlace(4, 10, [8], true), nextPlace(8, 10, [], true)], [4, 8, "check"]);
});

test("what he says at the gate never hurries and never brings up a score as a verdict", () => {
  const lines = [gateLine({ kind: "new", count: 10 }), gateLine({ kind: "going", done: 3, total: 10 }), gateLine({ kind: "again", right: 7, total: 10 })];
  assert.match(lines[0]!, /10 questions/);
  assert.match(lines[1]!, /3 of 10/);
  assert.equal(lines[2], "Seven of ten last time. Let's go get the other three.");
  assert.equal(gateLine({ kind: "going", done: 0, total: 10 }), lines[0], "one that was never begun is a new one");
  assert.match(gateLine({ kind: "again", right: 10, total: 10 }), /last time\. Want a new one\?$/);
  for (const line of lines) assert.doesNotMatch(line, /hurry|quick|fail|only|%|sorry/i);
});

test("the end counts what was right and lists what got away, in order", () => {
  const done = result([review("a", true), review("b", false), review("c", false)]);
  assert.deepEqual([rightOf(done), misses(done).map((item) => item.id)], [1, ["b", "c"]]);
});

test("the topic to learn next is the one that got away most, and none when nothing did", () => {
  const topics = [{ topic_id: "t1", title: "Clouds", questions: 4, score: 50, misses: 2 }, { topic_id: "t2", title: "Rain", questions: 2, score: 0, misses: 2 }, { topic_id: "t3", title: "Snow", questions: 2, score: 100, misses: 0 }];
  assert.equal(toLearn(result([], topics))?.title, "Rain", "two of two is further away than two of four");
  assert.equal(toLearn(result([], [topics[2]!])), null);
});

test("his line at the end is kind for every score and true for each", () => {
  const all = result([review("a", true), review("b", true)]), some = result([review("a", true), review("b", false)]), none = result([review("a", false), review("b", false)]);
  assert.match(testLines(all), /Every one/);
  assert.match(testLines(some), /One got away/);
  assert.match(testLines(none), /now we know/i);
  for (const line of [all, some, none].map(testLines)) assert.doesNotMatch(line, /wrong|fail|bad|only/i);
});

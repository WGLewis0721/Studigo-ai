import assert from "node:assert/strict";
import test from "node:test";
import { OWN_PAGES, keepPracticed, placesFrom, secondCopies, type FoundTopic, type KnownTopic } from "./own-pages";

const found = (title: string): FoundTopic => ({ title, objective: `Explain ${title}.`, keyTerms: [], priority: 50 });
const known = (title: string, over: Partial<KnownTopic> = {}): KnownTopic => ({ id: title, title, objective: "Old words.", active: true, learner_removed: false, origin: OWN_PAGES, order_index: 0, last_practiced_at: null, ...over });

test("a first page opens a place for each topic, in the order it has them", () => {
  const { add, back } = placesFrom([found("Evaporation"), found("Condensation")], []);
  assert.deepEqual(add.map((topic) => [topic.title, topic.order]), [["Evaporation", 0], ["Condensation", 1]]);
  assert.deepEqual(back, []);
});

test("a second page adds what is new and never doubles a place", () => {
  const { add } = placesFrom([found("evaporation!"), found("Collection"), found("Collection ")], [known("Evaporation", { order_index: 4 })]);
  assert.deepEqual(add.map((topic) => [topic.title, topic.order]), [["Collection", 5]]);
});

test("a topic the student took out stays out, and one that was only put away comes back", () => {
  const { add, back } = placesFrom([found("Rain"), found("Snow")], [known("Rain", { active: false, learner_removed: true }), known("Snow", { active: false })]);
  assert.deepEqual([add, back], [[], ["Snow"]]);
});

test("topics in any alphabet get their own place", () => {
  assert.equal(placesFrom([found("蒸发"), found("降水"), found("Испарение")], [known("蒸发")]).add.length, 2);
});

test("a class never gets more than 80 places", () => {
  const { add } = placesFrom(Array.from({ length: 30 }, (_, index) => found(`New ${index}`)), Array.from({ length: 70 }, (_, index) => known(`Old ${index}`)));
  assert.equal(add.length, 10);
});

test("a guide keeps the practiced topic it names, and only that one", () => {
  const guide = [found("Evaporation!"), found("Condensation"), found("Rain")];
  const kept = keepPracticed(guide, [known("Evaporation", { last_practiced_at: "2026-12-24" }), known("Condensation"), known("Rain", { origin: "study_guide", last_practiced_at: "2026-12-24" })]);
  assert.deepEqual(kept.map((topic) => [topic.title, topic.objective]), [["Evaporation", "Old words."], ["Condensation", "Explain Condensation."], ["Rain", "Explain Rain."]]);
});

test("two pages read at once leave one place for a topic, whichever finished last", () => {
  const list = [known("Rain", { id: "a" }), known("rain ", { id: "b" }), known("Snow", { id: "c" })];
  assert.deepEqual([secondCopies(["a", "c"], list), secondCopies(["b"], list)], [[], ["b"]]);
});

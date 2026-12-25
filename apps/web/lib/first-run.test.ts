import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";
import { SAMPLE, SAMPLE_PAGE, samplePageTopics, canLeaveMaterial, resumeFirstRun, sampleMastery, roomEntryForFirstRun } from "./first-run";

test('canLeaveMaterial("") is true', () => {
  assert.equal(canLeaveMaterial(""), true);
});

test("SAMPLE.labeled is true and sampleMastery() is 0", () => {
  assert.equal(SAMPLE.labeled, true);
  assert.equal(sampleMastery(), 0);
});

test('resumeFirstRun("lesson") is "lesson" and resumeFirstRun("nope") is "material"', () => {
  assert.equal(resumeFirstRun("lesson"), "lesson");
  assert.equal(resumeFirstRun("nope"), "material");
});

test('own-file first run enters Materials rather than claiming a sample lesson', () => {
  assert.equal(roomEntryForFirstRun('room-one', 'own'), '/app/rooms/room-one?mode=materials');
  assert.equal(roomEntryForFirstRun('room-one', 'sample'), '/app/rooms/room-one');
});

test("the sample page holds every sample fact, and its topic is known without asking a model", () => {
  for (const fact of SAMPLE.facts) assert.ok(SAMPLE_PAGE.text.includes(fact), fact);
  const [topic, ...others] = samplePageTopics(SAMPLE_PAGE.text.replace(/\n\n/g, " \n")) ?? [];
  assert.equal(topic?.title, SAMPLE.topic);
  assert.deepEqual(others, []);
  for (const term of topic!.keyTerms) assert.ok(SAMPLE_PAGE.text.includes(term), term);
});

test("a student's own page is never taken for the sample", () => {
  assert.equal(samplePageTopics(""), null);
  assert.equal(samplePageTopics(`${SAMPLE_PAGE.text} The test is on Friday.`), null);
  assert.equal(samplePageTopics(SAMPLE.facts.join(" ")), null);
});

test("the sample page is the one the family plan leaves out", () => {
  // The database knows it by this checksum. A new wording needs a migration that adds its own (is_sample_page).
  assert.equal(createHash("sha256").update(SAMPLE_PAGE.text).digest("hex"), "b972a4606b6074197a78cd351e04a6717c9d0687f52f27a832f2faf7f2d2c08a");
});

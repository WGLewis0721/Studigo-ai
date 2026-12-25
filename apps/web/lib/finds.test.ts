import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import test from "node:test";
import { FIND_IDS } from "@studigo/learning";
import { FINDS, wallLine } from "./finds";
import { countsIn, deedOf } from "./finds-store";

const row = { id: "a1", owner_id: "u", room_id: "r", topic_id: "t", source: "quiz" as const, score: 0, is_correct: false, confidence: 3, created_at: "2026-01-05T16:00:00Z", question_id: "q1" };
const asked = (prompt: string, kind = "multiple_choice") => ({ kind, prompt, practice_test_id: null });

test("every find has a picture, a name, and words a child can read in one breath", () => {
  assert.deepEqual(Object.keys(FINDS).sort(), [...FIND_IDS].sort());
  for (const id of FIND_IDS) {
    const { name, why, says, clue } = FINDS[id];
    assert.ok(existsSync(new URL(`../public/play/finds/${id}.webp`, import.meta.url)), id);
    assert.ok(name.length <= 16 && why.length <= 28, `${id}: the results have room for two short lines`);
    for (const line of [says, clue]) assert.ok(line.length <= 72 && !/[—;]/.test(line), `${id}: ${line}`);
    assert.ok(!/fail|bad|lazy|hurry|days? away/i.test([why, says, clue].join(" ")), id);
  }
});

test("a dark alcove never gives away what stands in it", () => {
  for (const id of FIND_IDS) assert.ok(!FINDS[id].clue.toLowerCase().includes(FINDS[id].name.toLowerCase().split(" ").at(-1)!), id);
});

test("he counts what is on the wall, and says so when something is new", () => {
  assert.match(wallLine(0, 0), /Tap a dark one for a clue/);
  assert.match(wallLine(3, 0), /^Three so far/);
  assert.match(wallLine(8, 0), /Every single one/);
  assert.match(wallLine(3, 1), /Something turned up/);
});

test("a question is the same one when its words are, or when only the numbers of a sum changed", () => {
  const key = (prompt: string, kind?: string) => deedOf({ ...row, question: asked(prompt, kind) })!.question;
  assert.equal(key("Who signs a bill?"), key("Who signs a bill?"));
  assert.notEqual(key("Who signs a bill?"), key("Who writes a bill?"));
  assert.equal(key("Solve for x: 4x + 3 = 23", "short_answer"), key("Solve for x: 7x + 2 = 16", "short_answer"));
});

test("what they said about an answer is kept, and a card they marked themselves is no rematch", () => {
  assert.equal(deedOf({ ...row, question: asked("Q?") })!.said, "sure");
  assert.equal(deedOf({ ...row, confidence: 1, question: asked("Q?") })!.said, "guess");
  assert.equal(deedOf({ ...row, confidence: 2, question: asked("Q?") })!.said, null);
  assert.equal(deedOf({ ...row, source: "flashcard", question: asked("Q?") })!.question, null);
  assert.equal(deedOf({ ...row, topic_id: null, question: asked("Q?") }), null);
});

test("the closet counts topics done alone, topics that lasted a night, and finds, over every class", () => {
  let n = 0;
  const did = (topicId: string, hours: number, right = true) => { n += 1; return deedOf({ ...row, id: `d${n}`, question_id: `q${n}`, topic_id: topicId, room_id: topicId[0]!, is_correct: right, score: right ? 1 : 0, created_at: new Date(Date.parse(row.created_at) + hours * 3_600_000).toISOString(), question: asked(`Q${n}?`, "fill_blank") })!; };
  const count = (deeds: ReturnType<typeof did>[]) => countsIn({ deeds, topics: [], reminders: new Map() });
  assert.deepEqual(count([]), { gems: 0, kept: 0, finds: 0 });
  assert.deepEqual(count([did("a1", 0, false)]), { gems: 0, kept: 0, finds: 0 });
  assert.deepEqual(count([did("a1", 0), did("b1", 1)]), { gems: 2, kept: 0, finds: 0 });
  assert.deepEqual(count([did("a1", 0), did("a1", 30)]), { gems: 1, kept: 1, finds: 0 });
});

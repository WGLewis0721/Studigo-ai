import assert from "node:assert/strict";
import { test } from "node:test";
import { readProblem } from "@studigo/math";
import { mathLesson } from "./math-lesson";
import { MATH_START, mathNext, mathNow, mathTap, type MathPlace } from "./math-lesson-run";

const read = readProblem("3x + 5 = 20");
if (read.status !== "ok") throw new Error("unreadable");
const math = mathLesson([{ problem: read.problem, number: 3, page: 1 }], "s")!;
const right = (place: MathPlace) => math.together.moves[place.done]!.choices.findIndex((choice) => choice.why === null);

test("he shows one move at a time, then hands over", () => {
  let place: MathPlace | null = MATH_START;
  const keys: Array<string | null> = [];
  while (place?.part === "watch") { const now = mathNow(math, place); assert.equal(now.lines.length, place.done); keys.push(now.key); place = mathNext(math, place); }
  assert.deepEqual(keys, ["Go", "Next", "My turn"]);
  assert.deepEqual(place, { part: "together", done: 0, crossed: [], last: null });
});

test("a right line goes on the tablet at once, and a wrong one is crossed out and says why", () => {
  const place: MathPlace = { ...MATH_START, part: "together" }, answer = right(place), wrong = answer === 0 ? 1 : 0;
  assert.equal(mathNow(math, place).key, null, "a line has to be picked");
  const missed = mathTap(math, place, wrong);
  assert.deepEqual([missed.done, missed.crossed, missed.last], [0, [wrong], "wrong"]);
  assert.ok(mathNow(math, missed).bubble.includes(math.together.moves[0]!.choices[wrong]!.why!));
  assert.equal(mathTap(math, missed, wrong), missed, "a crossed line stays crossed");
  const hit = mathTap(math, missed, answer);
  assert.deepEqual([hit.done, hit.crossed, hit.last], [1, [], "right"]);
  assert.deepEqual(mathNow(math, hit).lines, [math.together.moves[0]!.line]);
});

test("it always ends, and never leaves the student with nothing to press", () => {
  let place: MathPlace | null = MATH_START, steps = 0;
  while (place) {
    const now = mathNow(math, place);
    assert.ok(now.key || now.choices.length);
    if (place.part === "together" && now.over) assert.equal(now.lines.length, math.together.moves.length);
    place = now.key ? mathNext(math, place) : mathTap(math, place, right(place));
    assert.ok(++steps < 30);
  }
});

test("nothing he says hurries, scores or blames", () => {
  let place: MathPlace | null = MATH_START;
  while (place) {
    const now = mathNow(math, place);
    assert.doesNotMatch(`${now.bubble} ${now.move ?? ""}`, /hurry|quick|fast|wrong|bad|fail|score|points|easy/i);
    place = now.key ? mathNext(math, place) : mathTap(math, place, right(place));
  }
});

import assert from "node:assert/strict";
import { test } from "node:test";
import { checkWork, readProblem, type Problem } from "@studigo/math";
import { arithmeticWords } from "./math-coach-words";
import { mathLesson, type MathLesson } from "./math-lesson";

const read = (text: string): Problem => { const result = readProblem(text); if (result.status !== "ok") throw new Error(text); return result.problem; };
const like = (...texts: string[]) => texts.map((text, at) => ({ problem: read(text), number: at + 1, page: 2 }));
const PAGES = ["3x + 5 = 20", "x/2 = 7", "4x - 3 = 2x + 9", "2(x - 6) + 7 = 15", "1/2 + 1/3", "3/4 - 1/6", "3 + 4 * (2 + 5)", "2.5 + 1.75", "3/4 * 2/3", "-3x + 2 = 11"];
const each = (check: (lesson: MathLesson, from: string) => void) => {
  for (const page of PAGES) for (let seed = 0; seed < 12; seed += 1) { const lesson = mathLesson(like(page), `s${seed}`); if (lesson) check(lesson, page); }
};

test("every page of readable problems gets a lesson, never on the printed problem", () => {
  for (const page of PAGES) assert.ok(mathLesson(like(page), "s"), page);
  each((lesson, from) => {
    assert.notEqual(lesson.watch.start, from);
    assert.notEqual(lesson.together.start, from);
    assert.notEqual(lesson.watch.start, lesson.together.start);
  });
});

test("every line he shows is right, and ends on the answer", () => {
  each(({ watch, together }) => {
    for (const { start, moves } of [watch, together]) {
      const verdict = checkWork(read(start), moves.map((move) => move.line));
      assert.equal(verdict.firstInvalid, null, `${start}: ${moves.map((move) => move.line).join(" | ")}`);
      assert.ok(verdict.solved, start);
    }
  });
});

test("every choice has one right line, and the wrong ones are truly wrong and say why", () => {
  let asked = 0;
  each(({ together }) => {
    let before = together.start;
    for (const move of together.moves) {
      if (move.choices.length) {
        asked += 1;
        assert.ok(move.choices.length >= 2 && move.choices.length <= 3);
        assert.deepEqual(move.choices.filter((choice) => choice.why === null).map((choice) => choice.line), [move.line]);
        assert.equal(new Set(move.choices.map((choice) => choice.line)).size, move.choices.length);
        for (const { line } of move.choices.filter((choice) => choice.why !== null)) assert.equal(checkWork(read(before), [line]).lines[0]?.status, "invalid", `${before} => ${line}`);
      }
      before = move.line;
    }
  });
  assert.ok(asked > 150, String(asked));
});

test("the right line is not always in the same place", () => {
  const spots = new Set<number>();
  each(({ together }) => { for (const { choices } of together.moves) if (choices.length === 3) spots.add(choices.findIndex((choice) => choice.why === null)); });
  assert.equal(spots.size, 3);
});

test("fractions with different bottoms are matched first, then counted", () => {
  const { watch } = mathLesson(like("1/2 + 1/3"), "s")!;
  assert.equal(watch.moves.length, 2);
  assert.match(watch.moves[0]!.say, /Rewrite both fractions so the bottom number is \d+/);
  assert.match(watch.moves[1]!.say, /pieces match/);
});

test("decimals are never called fractions", () => {
  each(({ watch, together }, from) => {
    if (from !== "2.5 + 1.75") return;
    for (const move of [...watch.moves, ...together.moves]) assert.doesNotMatch(`${move.say} ${move.why}`, /fraction|bottom/i);
  });
  assert.doesNotMatch(arithmeticWords({ operation: "add", focus: "2.5 + 1.75", result: "4.25", before: "2.5 + 1.75", after: "4.25", rewritten: "10/4 + 7/4" }, true).name, /fraction/i);
});

test("a reason fits the problem it is about", () => {
  for (let seed = 0; seed < 20; seed += 1) {
    for (const move of mathLesson(like("x/2 = 7"), `s${seed}`)!.together.moves) for (const { why } of move.choices) assert.doesNotMatch(why ?? "", /means times/);
    for (const move of mathLesson(like("12 / 4 + 3"), `s${seed}`)?.together.moves ?? []) for (const { why } of move.choices) assert.doesNotMatch(why ?? "", /bottom|pieces/);
  }
});

test("the reason is about the line it is on", () => {
  const signs = (line: string) => line.replace(/[+\-−]/g, "±");
  for (const page of ["1/2 + 1/3", "3/4 - 1/6", "2 1/3 + 1 1/2", "1/2 + 1/4"]) for (let seed = 0; seed < 30; seed += 1) {
    const { start, moves } = mathLesson(like(page), `s${seed}`)!.together, first = moves[0]!, tops = (line: string) => (line.match(/\d+(?=\/)/g) ?? []).join();
    for (const { line, why } of first.choices) {
      if (why === null) continue;
      if (signs(line) === signs(first.line)) assert.match(why, /A plus turned into a minus/, `${start} => ${line}`);
      if (/top numbers have to change/.test(why)) assert.equal(tops(line), tops(start), `${start} => ${line}`);
    }
  }
});

test("pages with nothing the engine can teach get no math part", () => {
  assert.equal(mathLesson([], "s"), null);
  assert.equal(mathLesson(like("7"), "s"), null);
});

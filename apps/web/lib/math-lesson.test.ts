import assert from "node:assert/strict";
import { test } from "node:test";
import { checkWork, readProblem, type Problem } from "@studigo/math";
import { arithmeticWords } from "./math-coach-words";
import { mathLesson, type MathLesson } from "./math-lesson";

const read = (text: string): Problem => { const result = readProblem(text); if (result.status !== "ok") throw new Error(text); return result.problem; };
const like = (...texts: string[]) => texts.map((text, at) => ({ problem: read(text), number: at + 1, page: 2 }));
const PAGES = ["3x + 5 = 20", "x/2 = 7", "4x - 3 = 2x + 9", "2(x - 6) + 7 = 15", "1/2 + 1/3", "3/4 - 1/6", "3 + 4 * (2 + 5)", "2.5 + 1.75", "3/4 * 2/3", "-3x + 2 = 11",
  "2 1/3 + 1 1/2", "3/4 ÷ 2/3", "1/2 * 4", "5 - 2 1/3", "12 / 4 + 3", "20 - 3 * 4", "7/3 - 2/3", "2(x - 3) + 4 = 3x/2 - 1"];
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

test("fractions go one idea at a time: one fraction, same pieces, count, simplify", () => {
  const says = (text: string) => mathLesson(like(text), "s")!.watch.moves.map((move) => move.say.replace(/`[^`]+`/g, "#"));
  assert.deepEqual(says("1/2 + 1/3"), ["Rewrite both so the bottom number is #.", "Now the pieces match. Add the top numbers."]);
  assert.deepEqual(says("2 1/3 + 1 1/2").slice(0, 3), ["Make each mixed number one fraction.", "Rewrite both so the bottom number is #.", "Now the pieces match. Add the top numbers."]);
  assert.deepEqual(says("3/4 ÷ 2/3").slice(0, 2), ["Flip the second number, and change ÷ to ×.", "Multiply top with top, and bottom with bottom."]);
});

test("decimals and whole numbers are never called pieces", () => {
  each(({ watch, together }, from) => {
    if (from !== "2.5 + 1.75" && from !== "12 / 4 + 3") return;
    for (const move of [...watch.moves, ...together.moves]) assert.doesNotMatch(`${move.say} ${move.why} ${move.choices.map(({ why }) => why).join()}`, /fraction|bottom|piece/i);
  });
  assert.doesNotMatch(arithmeticWords({ operation: "add", focus: "2.5 + 1.75", result: "4.25", before: "2.5 + 1.75", after: "4.25", rewritten: "10/4 + 7/4" }, true).name, /fraction/i);
});

test("every reason is true of the line it is on", () => {
  const plain = (line: string) => line.replace(/ × /g, " * ").replace(/ /g, ""), numbers = (line: string) => (line.match(/\d+/g) ?? []).map(Number), tops = (line: string) => (line.match(/\d+(?=\/)/g) ?? []).join();
  const seen = new Map<string, number>();
  each(({ together }) => {
    let before = together.start;
    for (const move of together.moves) {
      for (const { line, why } of move.choices) {
        if (why === null) continue;
        const at = `${before} => ${line} (not ${move.line}): ${why}`, sides = (text: string) => plain(text).split("="), changed = numbers(line).flatMap((now, index) => now === numbers(move.line)[index] ? [] : [{ now, was: numbers(move.line)[index]! }]);
        const kind = why.replace(/`[^`]+`/g, "#");
        seen.set(kind, (seen.get(kind) ?? 0) + 1);
        if (kind.startsWith("A plus turned")) { assert.deepEqual(numbers(line), numbers(move.line), at); assert.notEqual(plain(line), plain(move.line), at); }
        if (kind.startsWith("You did that to one side")) assert.ok(sides(line).some((side, index) => side === sides(before)[index]), at);
        const operand = Number(/`(\d+)`/.exec(why)?.[1]);
        if (kind === "You added #. Take it away instead." && operand) assert.equal(Number(sides(line)[1]), Number(sides(before)[1]) + operand, at);
        if (kind === "You took # away. Add it instead." && operand) assert.equal(Number(sides(line)[1]), Number(sides(before)[1]) - operand, at);
        if (kind.startsWith("The new bottom number is good")) assert.equal(tops(line), tops(before).split(",").length === 2 ? tops(before) : tops(line), at);
        if (kind.startsWith("Work out #") || kind.startsWith("A number changed") || kind.startsWith("Good idea")) assert.equal(changed.length, 1, at);
        if (kind.startsWith("The number is right")) assert.deepEqual(numbers(line), numbers(move.line), at);
      }
      before = move.line;
    }
  });
  assert.ok(seen.size >= 15, [...seen.keys()].join(" | "));
});

test("the answer goes back into the first line and works", () => {
  const value = (side: string) => { assert.match(side, /^[\d\s+\-*/()]+$/); return Number(new Function(`return ${side}`)()); };
  let checked = 0;
  each(({ watch, together }, from) => {
    for (const { check } of [watch, together]) {
      if (!check) { assert.doesNotMatch(from, /x/); continue; }
      const [left, right] = check.replace(/×/g, "*").replace(/(\d)\(/g, "$1*(").split("=").map(value);
      assert.ok(Math.abs(left! - right!) < 1e-9, check);
      checked += 1;
    }
  });
  assert.ok(checked > 50);
});

test("pages with nothing the engine can teach get no math part", () => {
  assert.equal(mathLesson([], "s"), null);
  assert.equal(mathLesson(like("7"), "s"), null);
});

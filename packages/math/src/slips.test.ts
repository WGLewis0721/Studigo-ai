import assert from "node:assert/strict";
import { test } from "node:test";
import { likelySlips, problemAnswer, readProblem, relatedProblem, type Problem } from "./index";

function read(text: string): Problem {
  const result = readProblem(text);
  if (result.status !== "ok") throw new Error(`${text}: ${result.status}`);
  return result.problem;
}

test("Wrong answers come from named mistakes, first-line mistakes first", () => {
  const slips = likelySlips(read("2(x - 3) + 4 = 3x/2 - 1"));
  assert.equal(slips[0]!.kind, "distribution");
  assert.equal(slips[0]!.answer.fraction, "-2");
  assert.ok(likelySlips(read("1/2 + 1/3")).some((slip) => slip.answer.fraction === "2/5" && slip.pattern === "added_numerators_and_denominators"));
  assert.ok(likelySlips(read("3 + 4 * 2")).some((slip) => slip.answer.fraction === "14" && slip.pattern === "worked_left_to_right"));
});

test("No option is ever the right answer or a repeat, across hundreds of generated problems", () => {
  const originals = ["3x + 5 = 20", "2(x - 3) + 4 = 3x/2 - 1", "5x - 3 = 2x + 9", "x/2 = 7", "1/2 + 1/3", "3 + 4 * 2", "0.5x + 1 = 3", "12 - 3(2 + 1)", "x + 4 = 9", "1/2 ÷ 3/4"];
  let checked = 0;
  for (const text of originals) {
    const problem = read(text);
    for (let seed = 0; seed < 30; seed += 1) {
      const made = relatedProblem(problem, { seed: String(seed) });
      if (!made) continue;
      const answers = likelySlips(made).map((slip) => slip.answer.fraction);
      assert.ok(!answers.includes(problemAnswer(made)!.fraction), made.text);
      assert.equal(new Set(answers).size, answers.length, made.text);
      checked += 1;
    }
  }
  assert.ok(checked > 250, `only ${checked}`);
});

test("A problem without one exact answer has no slips", () => {
  assert.deepEqual(likelySlips(read("x + 1 = x + 1")), []);
  assert.deepEqual(likelySlips(read("3x + 2x")), []);
});

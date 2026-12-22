import assert from "node:assert/strict";
import { test } from "node:test";
import { checkWork, problemAnswer, readProblem, relatedProblem, solve, type Problem } from "./index.js";

const originals = [
  "2(x − 3) + 4 = 3x/2 − 1", "3x + 5 = 20", "x + 3 = 8", "-3x = 12", "x/4 = 3", "(x + 1)/2 = 3", "5x - 3 = 2x + 9",
  "0.5x + 1.2 = 3.7", "4x = 10", "x/2 + x/3 = 5", "(2/3)x = 4", "3 + 4 × 2", "12 ÷ 4 × 3", "100 - 5 × (6 + 4)",
  "1/2 + 1/3", "1/4 + 1/4", "1/2 ÷ 3/4", "2 1/3 + 1 1/2", "1.5 × 0.4", "-3 + 5", "3(x + 2) - x", "4x + 3 - x + 2"
];

function read(text: string): Problem {
  const result = readProblem(text);
  assert.ok(result.status === "ok", text);
  return result.problem;
}

for (const text of originals) {
  test(`offers fresh, checked practice like ${text}`, () => {
    const original = read(text);
    const avoid: string[] = [];
    for (let round = 0; round < 6; round += 1) {
      const related = relatedProblem(original, { seed: `student-${round}`, avoid });
      assert.ok(related, `round ${round}`);
      assert.ok(!avoid.includes(related.text) && related.text !== original.text, related.text);
      assert.equal(related.kind, original.kind);
      avoid.push(related.text);
      const again = read(related.text);
      assert.equal(again.text, related.text);
      if (related.kind === "equation") {
        const answer = problemAnswer(related)!;
        assert.equal(checkWork(related, [`${related.variable} = ${answer.fraction}`]).solved, true);
        const [mine, theirs] = [solve(related.equation, related.variable), original.kind === "equation" && solve(original.equation, original.variable)];
        assert.ok(mine.ok && theirs && theirs.ok);
        assert.deepEqual(mine.steps.map((step) => step.rule), theirs.steps.map((step) => step.rule));
      }
      if (related.kind === "arithmetic") assert.equal(checkWork(related, [problemAnswer(related)!.fraction]).solved, true);
    }
  });
}

test("the same seed gives the same problem", () => {
  const original = read("3x + 5 = 20");
  assert.equal(relatedProblem(original, { seed: "a" })!.text, relatedProblem(original, { seed: "a" })!.text);
});

test("unlike denominators stay unlike", () => {
  for (let round = 0; round < 20; round += 1) {
    const related = relatedProblem(read("1/2 + 1/3"), { seed: String(round) })!;
    const [left, right] = related.text.split(" + ").map((part) => part.split("/")[1]);
    assert.notEqual(left, right, related.text);
  }
});

test("offers nothing for an equation without exactly one solution", () => {
  assert.equal(relatedProblem(read("2x + 1 = 2x + 3"), { seed: "a" }), null);
});

import assert from "node:assert/strict";
import { test } from "node:test";
import { checkWork, problemAnswer, readProblem, relatedProblem, solve, type Problem } from "./index";
import { rat } from "./rational";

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

test("fractions come out in lowest terms when the original's were", () => {
  const read = readProblem("2(x - 3) + 4 = 3x/2 - 1");
  assert.ok(read.status === "ok");
  for (let seed = 0; seed < 60; seed += 1) {
    const text: string = relatedProblem(read.problem, { seed: `s${seed}` })?.text ?? "";
    const parts = text.match(/(\d+)x\/(\d+)/);
    assert.ok(parts, text);
    assert.equal(rat(Number(parts[1]), Number(parts[2])).d, BigInt(parts[2]!), text);
  }
});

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

test("division that comes out even stays even", () => {
  for (const text of ["12 / 4 + 3", "24 / 6"]) {
    const read = readProblem(text);
    assert.ok(read.status === "ok");
    const next = relatedProblem(read.problem, { seed: "even" });
    assert.ok(next, text);
    assert.equal(problemAnswer(next)?.value.d, 1n, next.text);
  }
});

test("practice is not a giveaway and does not keep serving the same problem", () => {
  const read = readProblem("-3x = 12");
  assert.ok(read.status === "ok");
  const texts = Array.from({ length: 30 }, (_, seed) => relatedProblem(read.problem, { seed: `v${seed}` })?.text ?? "");
  for (const text of texts) {
    const next = readProblem(text);
    assert.ok(next.status === "ok");
    assert.notEqual(problemAnswer(next.problem)?.fraction.replace("-", ""), "1", text);
  }
  assert.ok(new Set(texts).size >= 10, [...new Set(texts)].join(", "));
});

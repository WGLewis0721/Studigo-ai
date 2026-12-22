import assert from "node:assert/strict";
import { test } from "node:test";
import { inspect } from "node:util";
import { evaluateSteps, formatFraction, parse, readProblem, simplify, solve } from "./index.js";

const sums: [string, string][] = [
  ["3 + 4 × 2", "11"], ["(3 + 4) × 2", "14"], ["10 - 2 - 3", "5"], ["12 ÷ 4 × 3", "9"], ["12 ÷ (4 × 3)", "1"],
  ["2(3 + 4)", "14"], ["-3 + 5", "2"], ["-3 - 5", "-8"], ["4 - -2", "6"], ["-2 × -3", "6"],
  ["-12 ÷ 4", "-3"], ["7 - 10", "-3"], ["0 × 9", "0"], ["0.1 + 0.2", "3/10"], ["1.5 × 0.4", "3/5"],
  ["2.5 ÷ 0.5", "5"], ["1 - 0.75", "1/4"], ["3.10 + 4.9", "8"], ["1/2 + 1/3", "5/6"], ["3/4 - 1/6", "7/12"],
  ["2/3 × 3/4", "1/2"], ["1/2 ÷ 3/4", "2/3"], ["5 ÷ 1/2", "10"], ["1/4 + 1/4", "1/2"], ["2/5 + 3/5", "1"],
  ["2 1/3 + 1 1/2", "23/6"], ["3 1/4 - 1 3/4", "3/2"], ["2 1/2 × 4", "10"], ["-1/2 + 1/4", "-1/4"], ["1/2 + 0.25", "3/4"],
  ["100 - 5 × (6 + 4)", "50"], ["18 ÷ 3 + 2 × 5", "16"], ["(8 - 3) × (2 + 1)", "15"], ["48 ÷ 6 ÷ 2", "4"], ["9999999999999999999999 + 1", "10000000000000000000000"],
  ["1/3 + 1/3 + 1/3", "1"], ["6 - 2(1 + 1)", "2"], ["-(3 - 8)", "5"], ["7/7", "1"], ["2 + 3 × 4 - 5", "9"]
];
for (const [input, answer] of sums) {
  test(`works out ${input} = ${answer}`, () => {
    const result = parse(input);
    assert.ok(result.status === "ok" && result.kind === "expression", inspect(result));
    const plan = evaluateSteps(result.node);
    assert.ok(plan.ok);
    assert.equal(plan.answer.fraction, answer);
    for (const step of plan.steps) {
      const before = readProblem(step.before);
      const after = readProblem(step.after);
      assert.ok(before.status === "ok" && before.problem.kind === "arithmetic", step.before);
      assert.ok(after.status === "ok" && after.problem.kind === "arithmetic", step.after);
      assert.equal(formatFraction(before.problem.value), answer, step.before);
      assert.equal(formatFraction(after.problem.value), answer, step.after);
    }
  });
}

test("dividing by zero is reported, not computed", () => {
  for (const input of ["5 ÷ 0", "5/0", "3 ÷ (2 - 2)", "x/0 = 3"]) {
    const result = readProblem(input);
    assert.equal(result.status === "unsupported" && result.reason, "division_by_zero", input);
  }
});

const equations: [string, string][] = [
  ["x + 3 = 8", "5"], ["x - 7 = 2", "9"], ["3x = 12", "4"], ["x/4 = 3", "12"], ["-x = 5", "-5"],
  ["2x + 3 = 11", "4"], ["3x + 5 = 20", "5"], ["5 - x = 2", "3"], ["7 = 2x - 1", "4"], ["4x = 10", "5/2"],
  ["2(x − 3) + 4 = 3x/2 − 1", "2"], ["3(x + 2) = 21", "5"], ["-2(x - 4) = 6", "1"], ["5x - 3 = 2x + 9", "4"], ["2x + 3 = 5x - 9", "4"],
  ["x/2 + x/3 = 5", "6"], ["(x + 1)/2 = 3", "5"], ["(2/3)x = 4", "6"], ["(3/4)x - 1/2 = 1", "2"], ["x/2 - 1 = x/3", "6"],
  ["0.5x + 1.2 = 3.7", "5"], ["1.5x = 6", "4"], ["0.2x - 0.1 = 0.5", "3"], ["2x + 3x = 20", "4"], ["4x - x + 2 = 11", "3"],
  ["3(x - 1) = 2(x + 4)", "11"], ["4 - 2(x + 1) = 10", "-4"], ["-3x = 12", "-4"], ["6x + 1 = 1", "0"], ["1/2(x) = 3", "?"],
  ["(1/2)(x + 6) = 5", "4"], ["(x - 2)/3 + 1 = 4", "11"], ["10 - 3x = 4x - 4", "2"], ["n + 9 = 4", "-5"], ["7y = 1", "1/7"]
];
for (const [input, answer] of equations) {
  test(`solves ${input}`, () => {
    const result = readProblem(input);
    if (answer === "?") return assert.equal(result.status, "ambiguous");
    assert.ok(result.status === "ok" && result.problem.kind === "equation", inspect(result));
    const plan = solve(result.problem.equation, result.problem.variable);
    assert.ok(plan.ok && plan.outcome.kind === "unique");
    assert.equal(plan.outcome.fraction, answer);
    assert.ok(plan.steps.length > 0);
    assert.equal(plan.steps.at(-1)!.after, `${result.problem.variable} = ${answer}`.replace(/= (.*)$/, (_all, value: string) =>
      /^0\.|\d\.\d/.test(input) ? `= ${plan.outcome.kind === "unique" ? plan.outcome.decimal ?? value : value}` : `= ${value}`));
    plan.steps.forEach((step, at) => at > 0 && assert.equal(step.before, plan.steps[at - 1]!.after, "steps chain"));
  });
}

test("the worked solution uses the expected rules in order", () => {
  const result = readProblem("2(x − 3) + 4 = 3x/2 − 1");
  assert.ok(result.status === "ok" && result.problem.kind === "equation");
  const plan = solve(result.problem.equation, "x");
  assert.ok(plan.ok);
  assert.deepEqual(plan.steps.map((step) => [step.rule, step.after]), [
    ["distribute", "2x - 6 + 4 = 3x/2 - 1"],
    ["combine_like_terms", "2x - 2 = 3x/2 - 1"],
    ["clear_fractions", "4x - 4 = 3x - 2"],
    ["subtract_both_sides", "x - 4 = -2"],
    ["add_both_sides", "x = 2"]
  ]);
});

for (const [input, kind] of [["2x + 1 = 2x + 3", "none"], ["2(x + 1) = 2x + 2", "all"], ["x = x", "all"], ["0x = 5", "none"]] as const) {
  test(`${input} has ${kind === "none" ? "no solution" : "every number as a solution"}`, () => {
    const result = readProblem(input);
    assert.ok(result.status === "ok" && result.problem.kind === "equation");
    const plan = solve(result.problem.equation, "x");
    assert.equal(plan.ok && plan.outcome.kind, kind);
  });
}

for (const [input, reason] of [["x(x + 1) = 6", "nonlinear"], ["3/x = 6", "variable_in_denominator"], ["(x + 1)(x - 1)", "nonlinear"], ["3 = 4", "no_variable"]] as const) {
  test(`${input} is outside what the engine can check`, () => {
    const result = readProblem(input);
    assert.equal(result.status === "unsupported" && result.reason, reason);
  });
}

for (const [input, answer] of [["3(x + 2) - x", "2x + 6"], ["4x + 3 - x + 2", "3x + 5"], ["-(x - 4)", "-x + 4"], ["x/2 + x/2", "x"], ["2x - 2x + 1", "1"], ["5(2x)", "10x"]] as const) {
  test(`simplifies ${input} to ${answer}`, () => {
    const result = parse(input);
    assert.ok(result.status === "ok" && result.kind === "expression");
    const plan = simplify(result.node, "x");
    assert.equal(plan.ok && plan.result, answer);
  });
}

test("random linear equations solve to an answer that balances the original", () => {
  let state = 11;
  const next = (low: number, high: number): number => low + ((state = (state * 48271) % 2147483647) % (high - low + 1));
  const term = (): string => {
    const [a, b, c] = [next(1, 12), next(1, 12), next(2, 9)];
    return [`${a}x`, `${a}(x - ${b})`, `${a}x/${c}`, `(x + ${b})/${c}`, `-${a}(${b} - x)`, `${b}/${c}`, `${a}.${b}x`][next(0, 6)]!;
  };
  let unique = 0;
  for (let i = 0; i < 3000; i += 1) {
    const text = `${term()} + ${term()} - ${next(0, 20)} = ${term()} - ${term()}`;
    if (!text.includes("x")) continue;
    const result = readProblem(text);
    assert.ok(result.status === "ok" && result.problem.kind === "equation", `${text} ${inspect(result)}`);
    const plan = solve(result.problem.equation, "x");
    assert.ok(plan.ok, text);
    if (plan.outcome.kind !== "unique") continue;
    unique += 1;
    const put = (side: string): string => side.replaceAll("x", `(${plan.outcome.kind === "unique" ? plan.outcome.fraction : ""})`);
    const [left, right] = result.problem.text.split(" = ").map(put);
    const check = readProblem(`${left} - (${right})`);
    assert.ok(check.status === "ok" && check.problem.kind === "arithmetic", `${left} - (${right})`);
    assert.equal(check.problem.value.n, 0n, text);
  }
  assert.ok(unique > 2500);
});

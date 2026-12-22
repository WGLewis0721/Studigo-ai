import assert from "node:assert/strict";
import { test } from "node:test";
import { inspect } from "node:util";
import { checkWork, readProblem, substitutionCheck, type Problem } from "./index";

function problem(text: string): Problem {
  const result = readProblem(text);
  assert.ok(result.status === "ok", inspect(result));
  return result.problem;
}

const TARGET = "2(x − 3) + 4 = 3x/2 − 1";

const correct: [string, string[]][] = [
  [TARGET, ["2x - 6 + 4 = 3x/2 - 1", "2x - 2 = 3x/2 - 1", "4x - 4 = 3x - 2", "x - 4 = -2", "x = 2"]],
  [TARGET, ["2x - 2 = 1.5x - 1", "0.5x = 1", "2"]],
  ["3x + 5 = 20", ["3x = 15", "x = 5"]],
  ["3x + 5 = 20", ["3x + 5 - 5 = 20 - 5", "3x = 15", "3x/3 = 15/3", "5 = x"]],
  ["5 - x = 2", ["-x = -3", "x = 3"]],
  ["4x = 10", ["x = 10/4", "x = 5/2"]],
  ["4x = 10", ["x = 2 1/2"]],
  ["4x = 10", ["x = 2.5"]],
  ["x/2 + x/3 = 5", ["3x + 2x = 30", "5x = 30", "x = 6"]],
  ["3 + 4 × 2", ["3 + 8", "11"]],
  ["3 + 4 × 2", ["= 3 + 8", "= 11"]],
  ["1/2 + 1/3", ["3/6 + 2/6", "5/6"]],
  ["1/2 ÷ 3/4", ["1/2 × 4/3", "4/6", "2/3"]],
  ["2 1/3 + 1 1/2", ["7/3 + 3/2", "14/6 + 9/6", "23/6"]],
  ["0.1 + 0.2", ["0.3"]],
  ["3(x + 2) - x", ["3x + 6 - x", "2x + 6"]],
  ["2x + 1 = 2x + 3", ["1 = 3"]]
];
for (const [text, lines] of correct) {
  test(`accepts ${lines.join(" → ")} for ${text}`, () => {
    const verdict = checkWork(problem(text), lines);
    assert.equal(verdict.firstInvalid, null, inspect(verdict, { depth: 6 }));
    assert.equal(verdict.needsStudent, null);
    assert.equal(verdict.solved, true);
  });
}

const mistakes: [string, string[], string, string][] = [
  // distribution
  [TARGET, ["2x - 3 + 4 = 3x/2 - 1"], "distribution", "factor_not_applied_to_every_term"],
  ["3(x + 2) = 21", ["3x + 2 = 21"], "distribution", "factor_not_applied_to_every_term"],
  ["5(x - 4) = 10", ["5x - 4 = 10"], "distribution", "factor_not_applied_to_every_term"],
  ["3(x + 2) = 21", ["x + 6 = 21"], "distribution", "factor_not_applied_to_every_term"],
  ["10 - (x + 3) = 2", ["10 - x + 3 = 2"], "distribution", "negative_not_applied_to_every_term"],
  ["-(x + 2) = 5", ["-x + 2 = 5"], "distribution", "negative_not_applied_to_every_term"],
  ["(x + 6)/2 = 5", ["x/2 + 6 = 5"], "distribution", "division_not_applied_to_every_term"],
  ["3(x + 2) - x", ["3x + 2 - x"], "distribution", "factor_not_applied_to_every_term"],
  // signs
  ["-2(x - 4) = 6", ["-2x - 8 = 6"], "sign_error", "sign_lost_while_distributing"],
  ["4 - 2(x - 1) = 10", ["4 - 2x - 2 = 10"], "sign_error", "sign_lost_while_distributing"],
  [TARGET, ["2x - 6 + 4 = 3x/2 - 1", "2x + 2 = 3x/2 - 1"], "sign_error", "sign_changed_on_a_term"],
  ["-3x = 12", ["x = 4"], "sign_error", "sign_error_when_dividing"],
  ["-3 - 5", ["8"], "sign_error", "result_has_wrong_sign"],
  ["-2 × 6", ["12"], "sign_error", "result_has_wrong_sign"],
  // fractions
  ["1/2 + 1/3", ["2/5"], "fraction_operation", "added_numerators_and_denominators"],
  ["1/2 + 1/3", ["2/6"], "fraction_operation", "numerators_not_rescaled"],
  ["3/4 - 1/6", ["2/2"], "fraction_operation", "subtracted_numerators_and_denominators"],
  ["1/2 ÷ 3/4", ["3/8"], "fraction_operation", "did_not_flip_when_dividing"],
  ["1/2 ÷ 3/4", ["6/4"], "fraction_operation", "flipped_the_wrong_fraction"],
  ["2/5 × 1/5", ["2/5"], "fraction_operation", "denominator_kept_when_multiplying"],
  ["2 1/3 + 1/3", ["3/3 + 1/3"], "fraction_operation", "mixed_number_converted_wrong"],
  ["x/2 - 1 = x/3", ["3x - 1 = 2x"], "fraction_operation", "not_every_term_multiplied"],
  ["2x - 2 = 3x/2 - 1", ["4x - 2 = 3x - 1"], "fraction_operation", "not_every_term_multiplied"],
  // like terms
  ["3x + 5 = 20", ["8x = 20"], "combining_like_terms", "unlike_terms_combined"],
  ["2x + 3x = 20", ["6x = 20"], "combining_like_terms", "coefficients_multiplied"],
  ["4x + 3 - x", ["6x"], "combining_like_terms", "unlike_terms_combined"],
  // inverse operations
  ["x + 3 = 8", ["x = 11"], "inverse_operation", "term_moved_without_changing_sign"],
  ["3x + 5 = 20", ["3x = 25"], "inverse_operation", "term_moved_without_changing_sign"],
  ["5x - 3 = 2x + 9", ["7x - 3 = 9"], "inverse_operation", "term_moved_without_changing_sign"],
  ["3x = 15", ["x = 45"], "inverse_operation", "wrong_inverse_of_coefficient"],
  ["3x = 15", ["x = 12"], "inverse_operation", "subtracted_the_coefficient"],
  ["x/4 = 3", ["x = 3/4"], "inverse_operation", "wrong_inverse_of_coefficient"],
  ["3x + 5 = 20", ["3x = 20"], "inverse_operation", "operation_on_one_side_only"],
  // slips
  ["3x + 5 = 20", ["3x = 14"], "arithmetic_slip", "one_number_miscalculated"],
  ["3x = 15", ["x = 4"], "arithmetic_slip", "one_number_miscalculated"],
  ["7 × 8", ["54"], "arithmetic_slip", "one_number_miscalculated"],
  ["3 + 4 × 2", ["3 + 6"], "arithmetic_slip", "one_number_miscalculated"],
  ["3x = 1", ["x = 0.33"], "arithmetic_slip", "rounded_answer"],
  ["2 ÷ 3", ["0.67"], "arithmetic_slip", "rounded_answer"],
  // order of operations
  ["3 + 4 × 2", ["14"], "order_of_operations", "worked_left_to_right"],
  ["20 - 6 ÷ 2", ["7"], "order_of_operations", "worked_left_to_right"],
  // honest about not knowing
  [TARGET, ["x = 9"], "unclassified", "wrong_answer_steps_skipped"],
  ["3x + 5 = 20", ["17x - 4 = 9x"], "unclassified", "unknown"]
];
for (const [text, lines, kind, pattern] of mistakes) {
  test(`${lines.at(-1)} for ${text} is ${pattern}`, () => {
    const verdict = checkWork(problem(text), lines);
    assert.equal(verdict.firstInvalid, lines.length - 1, inspect(verdict, { depth: 6 }));
    assert.equal(verdict.solved, false);
    const line = verdict.lines.at(-1)!;
    assert.ok(line.status === "invalid");
    assert.deepEqual([line.diagnosis.kind, line.diagnosis.pattern], [kind, pattern], inspect(line, { depth: 6 }));
  });
}

test("the first wrong line is reported even when later lines would check out", () => {
  const verdict = checkWork(problem(TARGET), ["2x - 6 + 4 = 3x/2 - 1", "2x + 2 = 3x/2 - 1", "x = 2"]);
  assert.equal(verdict.firstInvalid, 1);
  assert.equal(verdict.lines.length, 2);
  assert.equal(verdict.solved, false);
});

test("focus never gives the right value away", () => {
  for (const [text, lines, , pattern] of mistakes) {
    if (pattern !== "one_number_miscalculated") continue;
    const line = checkWork(problem(text), lines).lines.at(-1)!;
    assert.ok(line.status === "invalid");
    const answer = line.diagnosis.expected?.split("=").at(-1)?.trim();
    assert.notEqual(line.diagnosis.focus, answer, inspect(line, { depth: 6 }));
  }
});

test("a line only the student can clear up is handed back, not judged", () => {
  const cases: [string, string, string][] = [
    [TARGET, "2x - 2 = 3/2x - 1", "ambiguous"],
    [TARGET, "x^2 = 4", "unsupported"],
    [TARGET, "y = 2", "unreadable"],
    [TARGET, "2x - 2", "unreadable"],
    [TARGET, "idk", "unreadable"],
    [TARGET, "", "unreadable"],
    ["3 + 4 × 2", "x = 11", "unreadable"]
  ];
  for (const [text, line, status] of cases) {
    const verdict = checkWork(problem(text), [line]);
    assert.equal(verdict.lines[0]!.status, status, line);
    assert.equal(verdict.needsStudent, 0);
    assert.equal(verdict.firstInvalid, null);
    assert.equal(verdict.solved, false);
  }
});

test("copying the problem is not solving it", () => {
  for (const text of [TARGET, "3 + 4 × 2", "3(x + 2) - x"]) {
    const verdict = checkWork(problem(text), [text]);
    assert.equal(verdict.firstInvalid, null);
    assert.equal(verdict.solved, false);
  }
});

test("worksheet blanks are read as the problem", () => {
  for (const text of ["3 + 4 =", "3 + 4 = ?", "3 + 4 = ____"]) assert.equal(problem(text).text, "3 + 4");
});

test("substitutionCheck puts the answer back into both sides", () => {
  const read = readProblem("2(x - 3) + 4 = 3x/2 - 1");
  assert.equal(read.status, "ok");
  if (read.status !== "ok") return;
  assert.deepEqual(substitutionCheck(read.problem), { value: "2", left: "2", right: "2" });
  const none = readProblem("x + 1 = x + 2");
  assert.equal(none.status === "ok" && substitutionCheck(none.problem), null);
});

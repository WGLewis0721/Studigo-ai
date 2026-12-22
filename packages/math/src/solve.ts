import { format, formatEquation, type Equation, type Node } from "./ast.js";
import {
  equationSides,
  evaluate,
  sameSolutions,
  solutionsOfSides,
  type Linear,
  type LinearFailure,
  type Sides,
  type SolutionSet
} from "./linear.js";
import {
  abs,
  div,
  eq,
  formatDecimal,
  formatFraction,
  formatMixed,
  isInteger,
  isZero,
  lcm,
  mul,
  ONE,
  rat,
  sign,
  sub,
  ZERO,
  type Rational
} from "./rational.js";
import {
  collect,
  flatten,
  hasLikeTerms,
  isSimpleSide,
  linearNode,
  needsDistribution,
  styleOf,
  styledNumber,
  termsNode,
  termText,
  type Style
} from "./terms.js";

export type RuleId =
  | "distribute"
  | "combine_like_terms"
  | "simplify"
  | "clear_fractions"
  | "swap_sides"
  | "add_both_sides"
  | "subtract_both_sides"
  | "multiply_both_sides"
  | "divide_both_sides";

export type SolveStep = {
  rule: RuleId;
  /** What the rule works with: the term moved, the multiplier, the divisor. Null when there is none. */
  operand: string | null;
  before: string;
  after: string;
  equation: Equation;
};

export type Answer = { value: Rational; fraction: string; mixed: string | null; decimal: string | null };

export type SolveOutcome = ({ kind: "unique" } & Answer) | { kind: "none" } | { kind: "all" };

export type SolveResult =
  | { ok: true; variable: string; steps: SolveStep[]; outcome: SolveOutcome }
  | { ok: false; reason: LinearFailure | "no_variable" };

export function answerOf(value: Rational): Answer {
  const whole = isInteger(value);
  return {
    value,
    fraction: formatFraction(value),
    mixed: !whole && abs(value).n > value.d ? formatMixed(value) : null,
    decimal: whole ? null : formatDecimal(value)
  };
}

const allIntegers = (sides: Sides): boolean =>
  [sides.left.a, sides.left.b, sides.right.a, sides.right.b].every(isInteger);

function denominatorLcm(sides: Sides): bigint {
  return [sides.left.a, sides.left.b, sides.right.a, sides.right.b].reduce((found, value) => lcm(found, value.d), 1n);
}

const scaleLinear = (linear: Linear, by: Rational): Linear => ({ a: mul(linear.a, by), b: mul(linear.b, by) });

/**
 * A worked solution for a linear equation in one variable. Every step is
 * re-checked to keep the same solutions, and the final answer is confirmed by
 * putting it back into the original equation.
 */
export function solve(equation: Equation, variableName: string | null): SolveResult {
  const start = equationSides(equation);
  if (!start.ok) return start;
  if (variableName === null) return { ok: false, reason: "no_variable" };
  const name = variableName;
  const truth = solutionsOfSides(start.value);
  const style: Style = styleOf([equation.left, equation.right]);
  const steps: SolveStep[] = [];
  let current: Equation = equation;

  const record = (rule: RuleId, operand: string | null, next: Equation): void => {
    const sides = equationSides(next);
    if (!sides.ok || !sameSolutions(solutionsOfSides(sides.value), truth)) {
      throw new Error(`Internal: step "${rule}" changed the solutions of ${formatEquation(equation)}`);
    }
    const before = formatEquation(current);
    const after = formatEquation(next);
    current = next;
    if (before !== after) steps.push({ rule, operand, before, after, equation: next });
  };
  const fromSides = (sides: Sides): Equation => ({
    left: linearNode(sides.left, name, style),
    right: linearNode(sides.right, name, style)
  });
  const sidesNow = (): Sides => {
    const sides = equationSides(current);
    if (!sides.ok) throw new Error("Internal: lost the linear form while solving");
    return sides.value;
  };

  if (needsDistribution(current.left) || needsDistribution(current.right)) {
    const expand = (side: Node): Node => (needsDistribution(side) ? termsNode(flatten(side)!, name, style) : side);
    record("distribute", null, { left: expand(current.left), right: expand(current.right) });
  }

  const untidy = (side: Node): "like" | "untidy" | null => {
    const terms = flatten(side);
    if (terms === null) return "untidy";
    if (hasLikeTerms(terms)) return "like";
    return isSimpleSide(side) ? null : "untidy";
  };
  const leftState = untidy(current.left);
  const rightState = untidy(current.right);
  if (leftState || rightState) {
    const sides = sidesNow();
    record(leftState === "like" || rightState === "like" ? "combine_like_terms" : "simplify", null, {
      left: leftState ? linearNode(sides.left, name, style) : current.left,
      right: rightState ? linearNode(sides.right, name, style) : current.right
    });
  }

  let sides = sidesNow();
  const isolated = (): boolean => isZero(sides.left.b) && isZero(sides.right.a);
  const isolatedOnRight = (): boolean => isZero(sides.right.b) && isZero(sides.left.a);

  if (style === "fraction" && !allIntegers(sides) && !isolated() && !isolatedOnRight()) {
    const factor = rat(denominatorLcm(sides));
    sides = { left: scaleLinear(sides.left, factor), right: scaleLinear(sides.right, factor) };
    record("clear_fractions", formatFraction(factor), fromSides(sides));
  }

  if (isZero(sides.left.a) && !isZero(sides.right.a)) {
    sides = { left: sides.right, right: sides.left };
    record("swap_sides", null, fromSides(sides));
  } else if (!isZero(sides.right.a)) {
    const moved = sides.right.a;
    const operand = format(termText({ coef: moved, x: true }, name, style));
    sides = {
      left: { a: sub(sides.left.a, moved), b: sides.left.b },
      right: { a: ZERO, b: sides.right.b }
    };
    record(sign(moved) > 0 ? "subtract_both_sides" : "add_both_sides", operand, fromSides(sides));
  }

  if (isZero(sides.left.a)) {
    const outcome: SolutionSet = eq(sides.left.b, sides.right.b) ? { kind: "all" } : { kind: "none" };
    if (!sameSolutions(outcome, truth)) throw new Error("Internal: degenerate outcome disagrees with the linear form");
    return { ok: true, variable: name, steps, outcome };
  }

  if (!isZero(sides.left.b)) {
    const moved = sides.left.b;
    const operand = format(styledNumber(abs(moved), style));
    sides = { left: { a: sides.left.a, b: ZERO }, right: { a: ZERO, b: sub(sides.right.b, moved) } };
    record(sign(moved) > 0 ? "subtract_both_sides" : "add_both_sides", operand, fromSides(sides));
  }

  if (!eq(sides.left.a, ONE)) {
    const coefficient = sides.left.a;
    const value = div(sides.right.b, coefficient);
    const divides = isInteger(coefficient) || style === "decimal";
    const operand = divides
      ? format(signed(coefficient, style))
      : format(signed(div(ONE, coefficient), style));
    sides = { left: { a: ONE, b: ZERO }, right: { a: ZERO, b: value } };
    record(divides ? "divide_both_sides" : "multiply_both_sides", operand, fromSides(sides));
  }

  const value = sides.right.b;
  const left = evaluate(equation.left, value);
  const right = evaluate(equation.right, value);
  if (truth.kind !== "unique" || !eq(truth.value, value) || left === null || right === null || !eq(left, right)) {
    throw new Error(`Internal: the answer to ${formatEquation(equation)} did not check out`);
  }
  return { ok: true, variable: name, steps, outcome: { kind: "unique", ...answerOf(value) } };
}

function signed(value: Rational, style: Style): Node {
  const size = styledNumber(abs(value), style);
  return sign(value) < 0 ? { kind: "neg", arg: size, span: { start: 0, end: 0 } } : size;
}

export type SimplifyResult =
  | { ok: true; steps: { rule: "distribute" | "combine_like_terms" | "simplify"; before: string; after: string }[]; result: string; linear: Linear }
  | { ok: false; reason: LinearFailure };

/** Simplifies a linear expression such as 3(x + 2) - x to 2x + 6. */
export function simplify(node: Node, variableName: string | null): SimplifyResult {
  const terms = flatten(node);
  const name = variableName ?? "x";
  const style = styleOf([node]);
  if (terms === null) {
    const sides = equationSides({ left: node, right: node });
    if (!sides.ok) return sides;
    const result = format(linearNode(sides.value.left, name, style));
    return { ok: true, steps: [{ rule: "simplify", before: format(node), after: result }], result, linear: sides.value.left };
  }
  const steps: { rule: "distribute" | "combine_like_terms" | "simplify"; before: string; after: string }[] = [];
  let text = format(node);
  let current = node;
  if (needsDistribution(node)) {
    current = termsNode(terms, name, style);
    steps.push({ rule: "distribute", before: text, after: format(current) });
    text = format(current);
  }
  const linear = collect(terms);
  const result = format(linearNode(linear, name, style));
  if (result !== text) {
    steps.push({ rule: hasLikeTerms(terms) ? "combine_like_terms" : "simplify", before: text, after: result });
  }
  return { ok: true, steps, result, linear };
}


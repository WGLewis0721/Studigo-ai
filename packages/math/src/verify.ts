import { variablesIn, type Equation, type Node } from "./ast";
import { diagnoseEquation, diagnoseExpression, type Diagnosis } from "./diagnose";
import {
  equationSides,
  evaluate,
  sameLinear,
  sameSolutions,
  solutionsOfSides,
  toLinear,
  type LinearFailure,
  type SolutionSet
} from "./linear";
import { parse, type AmbiguityReason, type InvalidReason, type Parsed, type Reading, type UnsupportedClass } from "./parse";
import { abs, compare, eq, formatFraction, isInteger, mul, rat, sub, type Rational } from "./rational";
import { answerOf, type Answer } from "./solve";

/** A problem the engine can fully check: a linear equation to solve, or an expression to work out. */
export type Problem =
  | { kind: "equation"; text: string; variable: string; equation: Equation; solutions: SolutionSet }
  | { kind: "arithmetic"; text: string; node: Node; value: Rational }
  | { kind: "simplify"; text: string; variable: string; node: Node };

export type UnsupportedReason = UnsupportedClass | LinearFailure | "no_variable";

export type ProblemResult =
  | { status: "ok"; problem: Problem }
  | { status: "ambiguous"; reason: AmbiguityReason; readings: Reading[] }
  | { status: "unsupported"; reason: UnsupportedReason; detail: string }
  | { status: "invalid"; reason: InvalidReason; detail: string };

function unreadable(result: Exclude<ReturnType<typeof parse>, { status: "ok" }>): Exclude<ProblemResult, { status: "ok" }> {
  if (result.status === "ambiguous") return { status: "ambiguous", reason: result.reason, readings: result.readings };
  if (result.status === "unsupported") return { status: "unsupported", reason: result.class, detail: result.detail };
  return { status: "invalid", reason: result.reason, detail: result.detail };
}

/** Reads a problem and decides whether the engine can check it. It never guesses at an ambiguous one. */
export function readProblem(text: string, options: { source?: "typed" | "recognized" } = {}): ProblemResult {
  // Worksheets often print arithmetic as "3 + 4 =" and leave the answer blank.
  const result = parse(text.replace(/\s*=\s*(?:\?|_+)?\s*$/, ""), options);
  if (result.status !== "ok") return unreadable(result);
  if (result.kind === "equation") {
    const sides = equationSides(result.equation);
    if (!sides.ok) return { status: "unsupported", reason: sides.reason, detail: result.text };
    if (result.variable === null) return { status: "unsupported", reason: "no_variable", detail: result.text };
    return {
      status: "ok",
      problem: {
        kind: "equation",
        text: result.text,
        variable: result.variable,
        equation: result.equation,
        solutions: solutionsOfSides(sides.value)
      }
    };
  }
  const linear = toLinear(result.node);
  if (!linear.ok) return { status: "unsupported", reason: linear.reason, detail: result.text };
  return result.variable === null
    ? { status: "ok", problem: { kind: "arithmetic", text: result.text, node: result.node, value: linear.value.b } }
    : { status: "ok", problem: { kind: "simplify", text: result.text, variable: result.variable, node: result.node } };
}

export type LineVerdict =
  | { status: "valid"; text: string; final: boolean }
  | { status: "invalid"; text: string; diagnosis: Diagnosis; rounded: boolean }
  | { status: "ambiguous"; text: string; reason: AmbiguityReason; readings: Reading[] }
  | { status: "unsupported"; text: string; reason: UnsupportedReason }
  | { status: "unreadable"; text: string; reason: InvalidReason | "wrong_variable" | "off_topic"; detail: string };

export type WorkVerdict = {
  lines: LineVerdict[];
  /** Index of the first line that is wrong. Later lines are not judged. */
  firstInvalid: number | null;
  /** Index of the first line that could not be judged and needs the student. */
  needsStudent: number | null;
  solved: boolean;
};

const ROUNDED: Diagnosis = { kind: "arithmetic_slip", pattern: "rounded_answer", match: "exact", focus: null, expected: null };

/** True when `claim` is `exact` written with too few decimal places, such as 0.33 for 1/3. */
export function isRounded(claim: Rational, exact: Rational): boolean {
  if (eq(claim, exact) || isInteger(claim)) return false;
  let places = 0;
  let scaled = claim;
  while (!isInteger(scaled) && places < 12) {
    scaled = mul(scaled, rat(10));
    places += 1;
  }
  if (!isInteger(scaled)) return false;
  return compare(abs(sub(claim, exact)), rat(1, 10n ** BigInt(places))) < 0;
}

function isAnswerNode(node: Node): boolean {
  if (node.kind === "num") return true;
  if (node.kind === "neg") return node.arg.kind !== "neg" && isAnswerNode(node.arg);
  return node.kind === "div" && node.symbol === "/" && node.left.kind === "num" && node.right.kind === "num";
}

function isolatedValue(equation: Equation): Rational | null {
  if (equation.left.kind === "var" && isAnswerNode(equation.right)) return evaluate(equation.right);
  if (equation.right.kind === "var" && isAnswerNode(equation.left)) return evaluate(equation.left);
  return null;
}

/** "x = 5" where the student wrote only "5". */
function asClaim(parsed: Parsed, variable: string): Parsed {
  if (parsed.kind !== "expression" || parsed.variable !== null || !isAnswerNode(parsed.node)) return parsed;
  const claim = parse(`${variable} = ${parsed.text}`);
  return claim.status === "ok" ? claim : parsed;
}

function checkEquationLine(problem: Extract<Problem, { kind: "equation" }>, previous: Equation, parsed: Parsed): { verdict: LineVerdict; equation: Equation | null } {
  const claimed = asClaim(parsed, problem.variable);
  const text = claimed.text;
  if (claimed.kind !== "equation") {
    return { verdict: { status: "unreadable", text, reason: "off_topic", detail: "This line is not an equation." }, equation: null };
  }
  if (claimed.variable !== null && claimed.variable !== problem.variable) {
    return {
      verdict: { status: "unreadable", text, reason: "wrong_variable", detail: `The problem uses ${problem.variable}, not ${claimed.variable}.` },
      equation: null
    };
  }
  const sides = equationSides(claimed.equation);
  if (!sides.ok) return { verdict: { status: "unsupported", text, reason: sides.reason }, equation: null };
  const solutions = solutionsOfSides(sides.value);
  const value = isolatedValue(claimed.equation);
  if (sameSolutions(solutions, problem.solutions)) {
    const final = problem.solutions.kind === "unique" ? value !== null : claimed.variable === null;
    return { verdict: { status: "valid", text, final }, equation: claimed.equation };
  }
  const rounded = value !== null && problem.solutions.kind === "unique" && isRounded(value, problem.solutions.value);
  return {
    verdict: {
      status: "invalid",
      text,
      diagnosis: rounded ? ROUNDED : diagnoseEquation(previous, claimed.equation, problem.variable),
      rounded
    },
    equation: claimed.equation
  };
}

function checkExpressionLine(
  problem: Exclude<Problem, { kind: "equation" }>,
  previous: Node,
  parsed: Parsed
): { verdict: LineVerdict; node: Node | null } {
  const text = parsed.text;
  if (parsed.kind !== "expression") {
    return { verdict: { status: "unreadable", text, reason: "off_topic", detail: "This problem has no equals sign to balance." }, node: null };
  }
  const variable = problem.kind === "simplify" ? problem.variable : null;
  if (parsed.variable !== null && parsed.variable !== variable) {
    return {
      verdict: { status: "unreadable", text, reason: "wrong_variable", detail: `There is no ${parsed.variable} in this problem.` },
      node: null
    };
  }
  const target = toLinear(problem.node);
  const line = toLinear(parsed.node);
  if (!line.ok) return { verdict: { status: "unsupported", text, reason: line.reason }, node: null };
  if (!target.ok) throw new Error("Internal: a problem was accepted without a linear form");
  if (sameLinear(line.value, target.value)) {
    const final = problem.kind === "arithmetic" ? isAnswerNode(parsed.node) : simplestShape(parsed.node);
    return { verdict: { status: "valid", text, final }, node: parsed.node };
  }
  const rounded = problem.kind === "arithmetic" && isAnswerNode(parsed.node) && isRounded(line.value.b, target.value.b);
  return {
    verdict: {
      status: "invalid",
      text,
      diagnosis: rounded ? ROUNDED : diagnoseExpression(previous, parsed.node, variable),
      rounded
    },
    node: parsed.node
  };
}

/** a·x + b with one variable term and at most one constant. */
function simplestShape(node: Node): boolean {
  let variables = 0;
  let constants = 0;
  const visit = (part: Node): boolean => {
    if (part.kind === "add" || part.kind === "sub") return visit(part.left) && visit(part.right);
    const bare = part.kind === "neg" ? part.arg : part;
    if (variablesIn(bare).size === 0) {
      constants += 1;
      return isAnswerNode(bare);
    }
    variables += 1;
    if (bare.kind === "var") return true;
    if (bare.kind === "div") return bare.left.kind === "var" && bare.right.kind === "num";
    return bare.kind === "mul" && isAnswerNode(bare.left) && bare.right.kind === "var";
  };
  return visit(node) && variables <= 1 && constants <= 1;
}

/**
 * Checks a student's lines in order against the problem. Every verdict comes
 * from exact arithmetic. Checking stops at the first line that is wrong or
 * that only the student can clear up.
 */
export function checkWork(problem: Problem, lines: string[]): WorkVerdict {
  const verdicts: LineVerdict[] = [];
  let previousEquation = problem.kind === "equation" ? problem.equation : null;
  let previousNode = problem.kind === "equation" ? null : problem.node;
  let solved = false;
  for (const raw of lines) {
    const parsed = parse(problem.kind === "equation" ? raw : raw.replace(/^\s*=\s*/, ""));
    if (parsed.status !== "ok") {
      const reason = unreadable(parsed);
      if (reason.status === "ambiguous") verdicts.push({ status: "ambiguous", text: raw.trim(), reason: reason.reason, readings: reason.readings });
      else if (reason.status === "unsupported") verdicts.push({ status: "unsupported", text: raw.trim(), reason: reason.reason });
      else if (reason.status === "invalid") verdicts.push({ status: "unreadable", text: raw.trim(), reason: reason.reason, detail: reason.detail });
      return { lines: verdicts, firstInvalid: null, needsStudent: verdicts.length - 1, solved };
    }
    let verdict: LineVerdict;
    if (problem.kind === "equation") {
      const checked = checkEquationLine(problem, previousEquation!, parsed);
      verdict = checked.verdict;
      if (checked.equation) previousEquation = checked.equation;
    } else {
      const checked = checkExpressionLine(problem, previousNode!, parsed);
      verdict = checked.verdict;
      if (checked.node) previousNode = checked.node;
    }
    verdicts.push(verdict);
    if (verdict.status === "invalid") return { lines: verdicts, firstInvalid: verdicts.length - 1, needsStudent: null, solved };
    if (verdict.status !== "valid") return { lines: verdicts, firstInvalid: null, needsStudent: verdicts.length - 1, solved };
    solved ||= verdict.final;
  }
  return { lines: verdicts, firstInvalid: null, needsStudent: null, solved };
}

/** The exact answer to a problem, in every form a student may write it. Null when it has none or infinitely many. */
export function problemAnswer(problem: Problem): Answer | null {
  if (problem.kind === "arithmetic") return answerOf(problem.value);
  if (problem.kind === "equation" && problem.solutions.kind === "unique") return answerOf(problem.solutions.value);
  return null;
}

/** Both sides of the original equation with the answer put in, such as { value: "2", left: "2", right: "2" }. */
export function substitutionCheck(problem: Problem): { value: string; left: string; right: string } | null {
  if (problem.kind !== "equation" || problem.solutions.kind !== "unique") return null;
  const value = problem.solutions.value;
  const left = evaluate(problem.equation.left, value);
  const right = evaluate(problem.equation.right, value);
  if (left === null || right === null || !eq(left, right)) return null;
  return { value: formatFraction(value), left: formatFraction(left), right: formatFraction(right) };
}

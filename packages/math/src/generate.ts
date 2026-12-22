import { format, formatEquation, isFractionLiteral, num, type Node } from "./ast";
import { evaluateSteps } from "./arithmetic";
import { evaluate } from "./linear";
import { abs, compare, eq, isInteger, isZero, rat, sign, type Rational } from "./rational";
import { solve, simplify } from "./solve";
import { problemAnswer, readProblem, type Problem } from "./verify";

const ATTEMPTS = 6000;

/** A small seeded generator (mulberry32), so the same seed always gives the same practice problem. */
function random(seed: string): (below: number) => number {
  let state = 2166136261;
  for (const ch of seed) state = Math.imul(state ^ ch.codePointAt(0)!, 16777619) >>> 0;
  return (below) => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) % below;
  };
}

type Pick = (below: number) => number;

const between = (pick: Pick, low: number, high: number): number => low + pick(high - low + 1);

function properFraction(pick: Pick, bottomLimit: number): [number, number] {
  for (;;) {
    const bottom = between(pick, 2, Math.max(3, bottomLimit));
    const top = between(pick, 1, bottom - 1);
    if (rat(top, bottom).d === BigInt(bottom)) return [top, bottom];
  }
}

function newInteger(value: bigint, factor: boolean, pick: Pick): number {
  if (value === 0n) return 0;
  if (value === 1n && factor) return 1;
  if (value <= 9n) return between(pick, factor ? 2 : 1, 9);
  const size = Number(value > 1000000n ? 1000000n : value);
  return between(pick, Math.ceil(size / 2), Math.floor((size * 3) / 2));
}

/** The same expression with every written number swapped for a new one of the same kind. */
function vary(node: Node, pick: Pick, factor = false): Node {
  if (node.kind === "var") return node;
  if (node.kind === "num") {
    const whole = node.value.n / node.value.d;
    if (node.form === "decimal") {
      const places = format(node).split(".")[1]?.length ?? 1;
      const digits = Number(node.value.n * 10n ** BigInt(places) / node.value.d);
      const value = between(pick, Math.max(1, Math.ceil(digits / 2)), Math.max(9, Math.floor((digits * 3) / 2)));
      return { ...node, value: rat(value, 10n ** BigInt(places)) };
    }
    if (node.form === "integer") return num(rat(newInteger(node.value.n, factor, pick)));
    const [top, bottom] = properFraction(pick, Number(node.value.d < 9n ? node.value.d + 1n : 10n));
    const add = node.form === "mixed" ? between(pick, 1, Math.max(3, Number(whole))) : 0;
    return { ...node, value: rat(add * bottom + top, bottom) };
  }
  if (node.kind === "neg") return { ...node, arg: vary(node.arg, pick, factor) };
  if (isFractionLiteral(node)) {
    // 12 / 4 is a division that comes out even, so its practice twin has to come out even too.
    if (node.left.value.n % node.right.value.n === 0n && node.right.value.n > 1n) {
      const bottom = between(pick, 2, 9);
      return { ...node, left: num(rat(between(pick, 2, 9) * bottom)), right: num(rat(bottom)) };
    }
    const [top, bottom] = properFraction(pick, Math.min(10, Number(node.right.value.n) + 2));
    const improper = node.left.value.n >= node.right.value.n;
    return { ...node, left: num(rat(improper ? top + bottom : top)), right: num(rat(bottom)) };
  }
  const product = node.kind === "mul" || node.kind === "div";
  return { ...node, left: vary(node.left, pick, product), right: vary(node.right, pick, product) };
}

const small = (value: Rational, limit: bigint): boolean => compare(abs(value), rat(limit)) <= 0;

/** Keeps answers about as friendly as the original's, so practice tests the skill and not the arithmetic. */
function friendly(value: Rational, original: Rational): boolean {
  if (isInteger(original)) {
    const limit = abs(original).n > 12n ? abs(original).n * 3n : 12n;
    const tooEasy = compare(abs(value), rat(1)) <= 0 && compare(abs(original), rat(1)) > 0;
    return isInteger(value) && small(value, limit) && !tooEasy && (isZero(original) || !isZero(value));
  }
  const bottom = original.d > 12n ? original.d * 2n : 12n;
  return !isInteger(value) && value.d <= bottom && small(value, abs(original).n / original.d + 12n);
}

function ruleTrail(problem: Problem): string[] | null {
  if (problem.kind === "equation") {
    const plan = solve(problem.equation, problem.variable);
    return plan.ok ? plan.steps.map((step) => step.rule) : null;
  }
  if (problem.kind === "simplify") {
    const plan = simplify(problem.node, problem.variable);
    return plan.ok ? plan.steps.map((step) => step.rule) : null;
  }
  const plan = evaluateSteps(problem.node);
  return plan.ok ? plan.steps.map((step) => `${step.operation}${step.rewritten ? " over a common denominator" : ""}`) : null;
}

/** A child working with positive whole numbers should not be handed a negative or a fraction partway through. */
function sameNumberWorld(candidate: Problem, original: Problem): boolean {
  if (candidate.kind !== "arithmetic" || original.kind !== "arithmetic") return true;
  const partials = (problem: typeof candidate): { negative: boolean; fraction: boolean } | null => {
    const plan = evaluateSteps(problem.node);
    if (!plan.ok) return null;
    return {
      negative: plan.steps.some((step) => step.result.startsWith("-")),
      fraction: plan.steps.some((step) => /[/.]/.test(step.result))
    };
  };
  const from = partials(original);
  const to = partials(candidate);
  return from !== null && to !== null && (from.negative || !to.negative) && (from.fraction || !to.fraction);
}

const written = (problem: Problem): Node[] => (problem.kind === "equation" ? [problem.equation.left, problem.equation.right] : [problem.node]);

function leadingNumber(node: Node): bigint | null {
  if (node.kind === "neg") return leadingNumber(node.arg);
  if (node.kind === "mul") return leadingNumber(node.left);
  return node.kind === "num" && isInteger(node.value) ? abs(node.value).n : null;
}

/** Has a fraction like `9x/6` that a printed problem would write as `3x/2`. */
function hasLooseFraction(node: Node): boolean {
  if (node.kind === "num" || node.kind === "var") return false;
  if (node.kind === "neg") return hasLooseFraction(node.arg);
  if (node.kind === "div") {
    const top = leadingNumber(node.left);
    const bottom = leadingNumber(node.right);
    if (top && bottom && rat(top, bottom).d !== bottom) return true;
  }
  return hasLooseFraction(node.left) || hasLooseFraction(node.right);
}

function answerChecks(problem: Problem): boolean {
  if (problem.kind === "equation") {
    const plan = solve(problem.equation, problem.variable);
    if (!plan.ok || plan.outcome.kind !== "unique") return false;
    const left = evaluate(problem.equation.left, plan.outcome.value);
    const right = evaluate(problem.equation.right, plan.outcome.value);
    return left !== null && right !== null && eq(left, right);
  }
  if (problem.kind === "arithmetic") {
    const plan = evaluateSteps(problem.node);
    return plan.ok && eq(plan.answer.value, problem.value);
  }
  return [-3, 2, 7].every((at) => {
    const plan = simplify(problem.node, problem.variable);
    if (!plan.ok) return false;
    const result = readProblem(plan.result);
    if (result.status !== "ok" || result.problem.kind === "equation") return false;
    const before = evaluate(problem.node, rat(at));
    const after = evaluate(result.problem.node, rat(at));
    return before !== null && after !== null && eq(before, after);
  });
}

/**
 * A new problem with the same shape and the same solving steps as `problem`.
 * The answer is worked out by the solver and then confirmed by substitution.
 * Null when no suitable problem was found, in which case callers offer none.
 */
export function relatedProblem(problem: Problem, options: { seed: string; avoid?: string[] }): Problem | null {
  const original = problemAnswer(problem);
  if (problem.kind === "equation" && original === null) return null;
  const trail = ruleTrail(problem);
  if (trail === null) return null;
  const loose = written(problem).some(hasLooseFraction);
  const seen = new Set([problem.text, ...(options.avoid ?? [])]);
  const pick = random(`${options.seed}|${problem.text}`);
  for (let attempt = 0; attempt < ATTEMPTS; attempt += 1) {
    const text =
      problem.kind === "equation"
        ? formatEquation({ left: vary(problem.equation.left, pick), right: vary(problem.equation.right, pick) })
        : format(vary(problem.node, pick));
    if (seen.has(text)) continue;
    const read = readProblem(text);
    if (read.status !== "ok" || read.problem.kind !== problem.kind) continue;
    const candidate = read.problem;
    const answer = problemAnswer(candidate);
    if (original !== null && (answer === null || !friendly(answer.value, original.value))) continue;
    if (candidate.kind === "arithmetic" && original !== null && sign(original.value) >= 0 && sign(answer!.value) < 0) continue;
    const steps = ruleTrail(candidate);
    if (steps === null || steps.join() !== trail.join()) continue;
    if (!loose && written(candidate).some(hasLooseFraction)) continue;
    if (!sameNumberWorld(candidate, problem) || !answerChecks(candidate)) continue;
    return candidate;
  }
  return null;
}


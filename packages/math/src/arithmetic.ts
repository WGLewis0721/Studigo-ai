import { format, isFractionLiteral, negate, num, replaceNode, variablesIn, type Node } from "./ast.js";
import { evaluate } from "./linear.js";
import { abs, formatDecimal, isInteger, lcm, sign, type Rational } from "./rational.js";
import { answerOf, type Answer } from "./solve.js";
import { styleOf } from "./terms.js";

export type ArithmeticStep = {
  operation: "add" | "subtract" | "multiply" | "divide" | "negate" | "simplify";
  /** The piece being worked out, such as "3 * 4". */
  focus: string;
  result: string;
  before: string;
  after: string;
  /** For fractions with different denominators: the same piece rewritten over one denominator. */
  rewritten: string | null;
};

export type ArithmeticResult =
  | { ok: true; steps: ArithmeticStep[]; answer: Answer }
  | { ok: false; reason: "division_by_zero" | "has_variable" };

/** A written number: 5, -5, 3/4, -3/4, 2 1/3. */
export function isLiteral(node: Node): boolean {
  if (node.kind === "num" || isFractionLiteral(node)) return true;
  return node.kind === "neg" && (node.arg.kind === "num" || isFractionLiteral(node.arg));
}

type Pick = { node: Node; parens: number; rank: number };

function reducible(root: Node): Node | null {
  const found: Pick[] = [];
  const visit = (node: Node, parens: number): void => {
    const depth = parens + (node.paren ? 1 : 0);
    if (isLiteral(node) || node.kind === "var") return;
    if (node.kind === "neg") {
      if (isLiteral(node.arg)) found.push({ node, parens: depth, rank: 2 });
      else visit(node.arg, depth);
      return;
    }
    if (node.kind === "num") return;
    if (isLiteral(node.left) && isLiteral(node.right)) {
      found.push({ node, parens: depth, rank: node.kind === "mul" || node.kind === "div" ? 1 : 0 });
      return;
    }
    visit(node.left, depth);
    visit(node.right, depth);
  };
  visit(root, 0);
  if (found.length === 0) return null;
  let best = found[0]!;
  for (const pick of found) {
    if (pick.parens > best.parens || (pick.parens === best.parens && pick.rank > best.rank)) best = pick;
  }
  return best.node;
}

function literalFor(value: Rational, decimal: boolean, mixed: boolean): Node {
  const size = abs(value);
  const form = isInteger(size)
    ? "integer"
    : decimal && formatDecimal(size) !== null
      ? "decimal"
      : mixed && size.n > size.d
        ? "mixed"
        : "fraction";
  const node = num(size, form);
  return sign(value) < 0 ? negate(node) : node;
}

function rewrittenOver(node: Node): string | null {
  if (node.kind !== "add" && node.kind !== "sub") return null;
  const left = evaluate(node.left);
  const right = evaluate(node.right);
  if (!left || !right || sign(left) < 0 || sign(right) < 0) return null;
  if (left.d === right.d || (left.d === 1n && right.d === 1n)) return null;
  const bottom = lcm(left.d, right.d);
  const top = (value: Rational): string => `${(value.n * bottom) / value.d}/${bottom}`;
  return `${top(left)} ${node.kind === "add" ? "+" : "-"} ${top(right)}`;
}

const OPERATION = { add: "add", sub: "subtract", mul: "multiply", div: "divide", neg: "negate" } as const;

/** Works a numeric expression out one operation at a time, in the usual order of operations. */
export function evaluateSteps(root: Node): ArithmeticResult {
  if (variablesIn(root).size > 0) return { ok: false, reason: "has_variable" };
  const total = evaluate(root);
  if (total === null) return { ok: false, reason: "division_by_zero" };
  const decimal = styleOf([root]) === "decimal";
  let mixed = false;
  const scan = (node: Node): void => {
    if (node.kind === "num") mixed ||= node.form === "mixed";
    else if (node.kind === "neg") scan(node.arg);
    else if (node.kind !== "var") {
      scan(node.left);
      scan(node.right);
    }
  };
  scan(root);

  const steps: ArithmeticStep[] = [];
  let current = root;
  for (let guard = 0; guard < 400; guard += 1) {
    const target = reducible(current);
    if (!target) break;
    const value = evaluate(target)!;
    const replacement = literalFor(value, decimal, mixed);
    const next = replaceNode(current, target, replacement);
    steps.push({
      operation: OPERATION[target.kind as keyof typeof OPERATION],
      focus: format(target),
      result: format(replacement),
      before: format(current),
      after: format(next),
      rewritten: rewrittenOver(target)
    });
    current = next;
  }
  const tidy = format(literalFor(total, decimal, mixed));
  if (format(current) !== tidy) {
    steps.push({ operation: "simplify", focus: format(current), result: tidy, before: format(current), after: tidy, rewritten: null });
  }
  return { ok: true, steps, answer: answerOf(total) };
}

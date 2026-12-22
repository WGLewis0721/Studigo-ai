import type { Equation, Node } from "./ast.js";
import { add, div, eq, isZero, mul, neg, sub, ZERO, ONE, type Rational } from "./rational.js";

/** The expression a·x + b. */
export type Linear = { a: Rational; b: Rational };

export type LinearFailure = "nonlinear" | "division_by_zero" | "variable_in_denominator";
export type LinearResult = { ok: true; value: Linear } | { ok: false; reason: LinearFailure };

const fail = (reason: LinearFailure): LinearResult => ({ ok: false, reason });
const done = (a: Rational, b: Rational): LinearResult => ({ ok: true, value: { a, b } });

/** Reduces an expression in one variable to a·x + b, or says why it cannot be. */
export function toLinear(node: Node): LinearResult {
  switch (node.kind) {
    case "num":
      return done(ZERO, node.value);
    case "var":
      return done(ONE, ZERO);
    case "neg": {
      const inner = toLinear(node.arg);
      return inner.ok ? done(neg(inner.value.a), neg(inner.value.b)) : inner;
    }
    default: {
      const left = toLinear(node.left);
      if (!left.ok) return left;
      const right = toLinear(node.right);
      if (!right.ok) return right;
      const l = left.value;
      const r = right.value;
      if (node.kind === "add") return done(add(l.a, r.a), add(l.b, r.b));
      if (node.kind === "sub") return done(sub(l.a, r.a), sub(l.b, r.b));
      if (node.kind === "mul") {
        if (!isZero(l.a) && !isZero(r.a)) return fail("nonlinear");
        return isZero(l.a) ? done(mul(l.b, r.a), mul(l.b, r.b)) : done(mul(l.a, r.b), mul(l.b, r.b));
      }
      if (!isZero(r.a)) return fail("variable_in_denominator");
      if (isZero(r.b)) return fail("division_by_zero");
      return done(div(l.a, r.b), div(l.b, r.b));
    }
  }
}

export const sameLinear = (p: Linear, q: Linear): boolean => eq(p.a, q.a) && eq(p.b, q.b);

/** The value of an expression with the variable replaced by `x`. Null when it divides by zero. */
export function evaluate(node: Node, x: Rational | null = null): Rational | null {
  switch (node.kind) {
    case "num":
      return node.value;
    case "var":
      if (x === null) throw new Error("evaluate: the expression has a variable but no value was given");
      return x;
    case "neg": {
      const inner = evaluate(node.arg, x);
      return inner === null ? null : neg(inner);
    }
    default: {
      const left = evaluate(node.left, x);
      const right = evaluate(node.right, x);
      if (left === null || right === null) return null;
      if (node.kind === "add") return add(left, right);
      if (node.kind === "sub") return sub(left, right);
      if (node.kind === "mul") return mul(left, right);
      return isZero(right) ? null : div(left, right);
    }
  }
}

export type SolutionSet = { kind: "unique"; value: Rational } | { kind: "none" } | { kind: "all" };
export type SolutionResult = { ok: true; solutions: SolutionSet } | { ok: false; reason: LinearFailure };

export type Sides = { left: Linear; right: Linear };
export type SidesResult = { ok: true; value: Sides } | { ok: false; reason: LinearFailure };

export function equationSides(equation: Equation): SidesResult {
  const left = toLinear(equation.left);
  if (!left.ok) return left;
  const right = toLinear(equation.right);
  if (!right.ok) return right;
  return { ok: true, value: { left: left.value, right: right.value } };
}

export function solutionsOfSides(sides: Sides): SolutionSet {
  const a = sub(sides.left.a, sides.right.a);
  const b = sub(sides.right.b, sides.left.b);
  if (!isZero(a)) return { kind: "unique", value: div(b, a) };
  return isZero(b) ? { kind: "all" } : { kind: "none" };
}

export function solutionSet(equation: Equation): SolutionResult {
  const sides = equationSides(equation);
  return sides.ok ? { ok: true, solutions: solutionsOfSides(sides.value) } : sides;
}

export function sameSolutions(p: SolutionSet, q: SolutionSet): boolean {
  if (p.kind !== q.kind) return false;
  return p.kind !== "unique" || (q.kind === "unique" && eq(p.value, q.value));
}

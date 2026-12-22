import { binary, isFractionLiteral, negate, num, variable, walk, type Node } from "./ast.js";
import type { Linear } from "./linear.js";
import { abs, add, div, eq, formatDecimal, isInteger, isZero, mul, neg, ONE, rat, sign, ZERO, type Rational } from "./rational.js";

/** One additive piece of a side: a number, or a number times the variable. */
export type Term = { coef: Rational; x: boolean };

/** Whether non-integer results print as fractions or as decimals. Follows how the problem was written. */
export type Style = "fraction" | "decimal";

export function styleOf(nodes: Node[]): Style {
  let decimal = false;
  let fraction = false;
  for (const root of nodes) {
    walk(root, (node) => {
      if (node.kind === "div") fraction = true;
      if (node.kind === "num" && node.form === "decimal") decimal = true;
      if (node.kind === "num" && (node.form === "mixed" || node.form === "fraction")) fraction = true;
    });
  }
  return decimal && !fraction ? "decimal" : "fraction";
}

const constantOf = (terms: Term[]): Rational | null =>
  terms.some((term) => term.x) ? null : terms.reduce((sum, term) => add(sum, term.coef), ZERO);
const scale = (terms: Term[], by: Rational): Term[] => terms.map((term) => ({ coef: mul(term.coef, by), x: term.x }));

/**
 * Multiplies everything out without collecting like terms, so 2(x - 3) + 4
 * becomes [2x, -6, 4]. Null when the expression is not linear.
 */
export function flatten(node: Node): Term[] | null {
  switch (node.kind) {
    case "num":
      return [{ coef: node.value, x: false }];
    case "var":
      return [{ coef: ONE, x: true }];
    case "neg": {
      const inner = flatten(node.arg);
      return inner && scale(inner, neg(ONE));
    }
    default: {
      const left = flatten(node.left);
      const right = flatten(node.right);
      if (!left || !right) return null;
      if (node.kind === "add") return [...left, ...right];
      if (node.kind === "sub") return [...left, ...scale(right, neg(ONE))];
      const leftConstant = constantOf(left);
      const rightConstant = constantOf(right);
      if (node.kind === "mul") {
        if (leftConstant !== null && rightConstant !== null) return [{ coef: mul(leftConstant, rightConstant), x: false }];
        if (leftConstant !== null) return scale(right, leftConstant);
        if (rightConstant !== null) return scale(left, rightConstant);
        return null;
      }
      if (rightConstant === null || isZero(rightConstant)) return null;
      if (leftConstant !== null) return [{ coef: div(leftConstant, rightConstant), x: false }];
      return scale(left, div(ONE, rightConstant));
    }
  }
}

/** How many pieces the side has before anything is multiplied out. */
export function topCount(node: Node): number {
  if (node.kind === "add") return topCount(node.left) + topCount(node.right);
  if (node.kind === "sub") return topCount(node.left) + 1;
  return 1;
}

export function needsDistribution(node: Node): boolean {
  const terms = flatten(node);
  return terms !== null && terms.length > topCount(node);
}

export function hasLikeTerms(terms: Term[]): boolean {
  return terms.filter((term) => term.x).length > 1 || terms.filter((term) => !term.x).length > 1;
}

function isSimpleTerm(node: Node): boolean {
  if (node.kind === "num" || node.kind === "var") return true;
  if (node.kind === "neg") return isSimpleTerm(node.arg) && node.arg.kind !== "neg";
  if (isFractionLiteral(node)) return true;
  const coefficient = (side: Node): boolean => side.kind === "num" || isFractionLiteral(side);
  if (node.kind === "mul") return coefficient(node.left) && node.right.kind === "var";
  if (node.kind === "div") {
    const top = node.left;
    const variableTop = top.kind === "var" || (top.kind === "mul" && top.left.kind === "num" && top.right.kind === "var");
    return variableTop && node.right.kind === "num";
  }
  return false;
}

/** True when every piece of the side is already a plain number or a plain multiple of the variable. */
export function isSimpleSide(node: Node): boolean {
  if (node.kind === "add") return isSimpleSide(node.left) && isSimpleSide(node.right);
  if (node.kind === "sub") return isSimpleSide(node.left) && isSimpleTerm(node.right);
  return isSimpleTerm(node);
}

export function collect(terms: Term[]): Linear {
  let a = ZERO;
  let b = ZERO;
  for (const term of terms) {
    if (term.x) a = add(a, term.coef);
    else b = add(b, term.coef);
  }
  return { a, b };
}

export function styledNumber(value: Rational, style: Style): Node {
  if (isInteger(value)) return num(value, "integer");
  return num(value, style === "decimal" && formatDecimal(value) !== null ? "decimal" : "fraction");
}

/** The node for |coef| or |coef|·x. The sign is added by the caller. */
function magnitudeNode(term: Term, name: string, style: Style): Node {
  const size = abs(term.coef);
  if (!term.x) return styledNumber(size, style);
  if (eq(size, ONE)) return variable(name);
  if (style === "fraction" && !isInteger(size)) {
    const top = size.n === 1n ? variable(name) : binary("mul", num(rat(size.n)), variable(name), "");
    return binary("div", top, num(rat(size.d)), "/");
  }
  return binary("mul", styledNumber(size, style), variable(name), "");
}

/** Builds "2x - 6 + 4" from terms, in order, without collecting anything. */
export function termsNode(terms: Term[], name: string, style: Style): Node {
  const kept = terms.filter((term) => !isZero(term.coef));
  if (kept.length === 0) return num(ZERO);
  let node: Node | null = null;
  for (const term of kept) {
    const piece = magnitudeNode(term, name, style);
    if (node === null) node = sign(term.coef) < 0 ? negate(piece) : piece;
    else node = binary(sign(term.coef) < 0 ? "sub" : "add", node, piece, sign(term.coef) < 0 ? "-" : "+");
  }
  return node!;
}

/** The tidy form a·x + b. */
export function linearNode(linear: Linear, name: string, style: Style): Node {
  return termsNode(
    [
      { coef: linear.a, x: true },
      { coef: linear.b, x: false }
    ],
    name,
    style
  );
}

export function termText(term: Term, name: string, style: Style): Node {
  return magnitudeNode(term, name, style);
}

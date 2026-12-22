import { formatDecimal, formatFraction, formatMixed, type Rational } from "./rational.js";

export type Span = { start: number; end: number };

/** How a number was written, and how it prints. A value that cannot print in its form falls back to a fraction. */
export type NumberForm = "integer" | "decimal" | "mixed" | "fraction";

type Base = { span: Span; paren?: boolean };
export type Num = Base & { kind: "num"; value: Rational; form: NumberForm };
export type Var = Base & { kind: "var"; name: string };
export type Neg = Base & { kind: "neg"; arg: Node };
export type Binary = Base & {
  kind: "add" | "sub" | "mul" | "div";
  left: Node;
  right: Node;
  /** "/" is a fraction bar or slash, "÷" a division sign, "" an implied product such as 2x. */
  symbol: "+" | "-" | "*" | "/" | "÷" | "";
};
export type Node = Num | Var | Neg | Binary;
export type Equation = { left: Node; right: Node };

const NO_SPAN: Span = { start: 0, end: 0 };

export function num(value: Rational, form: NumberForm = "integer", span: Span = NO_SPAN): Num {
  return { kind: "num", value, form: form === "integer" && value.d !== 1n ? "fraction" : form, span };
}
export const variable = (name: string, span: Span = NO_SPAN): Var => ({ kind: "var", name, span });
export const negate = (arg: Node, span: Span = NO_SPAN): Neg => ({ kind: "neg", arg, span });
export const binary = (
  kind: Binary["kind"],
  left: Node,
  right: Node,
  symbol: Binary["symbol"],
  span: Span = NO_SPAN
): Binary => ({ kind, left, right, symbol, span });

type FractionLiteral = Binary & { kind: "div"; left: Num; right: Num };

/** A slash between two whole numbers is a fraction: a value in its own right, not a step to perform. */
export function isFractionLiteral(node: Node): node is FractionLiteral {
  return (
    node.kind === "div" &&
    node.symbol === "/" &&
    node.left.kind === "num" &&
    node.left.form === "integer" &&
    node.right.kind === "num" &&
    node.right.form === "integer" &&
    node.right.value.n !== 0n
  );
}

export function variablesIn(node: Node, found: Set<string> = new Set()): Set<string> {
  if (node.kind === "var") found.add(node.name);
  else if (node.kind === "neg") variablesIn(node.arg, found);
  else if (node.kind !== "num") {
    variablesIn(node.left, found);
    variablesIn(node.right, found);
  }
  return found;
}

export function numberText(node: Num): string {
  if (node.form === "decimal") return formatDecimal(node.value) ?? formatFraction(node.value);
  if (node.form === "mixed") return formatMixed(node.value);
  return formatFraction(node.value);
}

const isSum = (node: Node): boolean => node.kind === "add" || node.kind === "sub";
const isPlainNumber = (text: string): boolean => /^\d+(\.\d+)?$/.test(text);

function tight(node: Node): string {
  const text = format(node);
  if (node.kind === "var") return text;
  if (node.kind === "num" && isPlainNumber(text)) return text;
  return `(${text})`;
}

const isWrittenFraction = (node: Node): boolean =>
  isFractionLiteral(node) || (node.kind === "num" && /^\d+\/\d+$/.test(numberText(node)));

/** After × or ÷, a fraction reads as one number, so 1/2 ÷ 3/4 needs no parentheses. */
const spaced = (node: Node): string => (isWrittenFraction(node) ? format(node) : tight(node));

function leftOperand(node: Node, nextTo: "spaced" | "tight"): string {
  const text = format(node);
  if (isSum(node)) return `(${text})`;
  if (nextTo === "spaced") return node.kind === "div" && node.symbol === "/" && !isFractionLiteral(node) ? `(${text})` : text;
  if (node.kind === "neg" && !format(node.arg).startsWith("-")) return `-${leftOperand(node.arg, "tight")}`;
  const loose = node.kind === "div" || node.kind === "neg" || (node.kind === "mul" && node.symbol === "*");
  return loose || (node.kind === "num" && /[ /]/.test(text)) ? `(${text})` : text;
}

function formatProduct(node: Binary): string {
  const right = tight(node.right);
  if (node.symbol !== "*" && !/^\d/.test(right)) return `${leftOperand(node.left, "tight")}${right}`;
  return `${leftOperand(node.left, "spaced")} * ${spaced(node.right)}`;
}

/** Canonical ASCII text. Parsing the result gives back an expression with the same meaning. */
export function format(node: Node): string {
  switch (node.kind) {
    case "num":
      return numberText(node);
    case "var":
      return node.name;
    case "neg": {
      const text = format(node.arg);
      return isSum(node.arg) || text.startsWith("-") ? `-(${text})` : `-${text}`;
    }
    case "add": {
      const right = format(node.right);
      return `${format(node.left)} + ${right.startsWith("-") ? `(${right})` : right}`;
    }
    case "sub": {
      const right = format(node.right);
      return `${format(node.left)} - ${isSum(node.right) || right.startsWith("-") ? `(${right})` : right}`;
    }
    case "mul":
      return formatProduct(node);
    case "div":
      return node.symbol === "÷"
        ? `${leftOperand(node.left, "spaced")} ÷ ${spaced(node.right)}`
        : `${leftOperand(node.left, "tight")}/${tight(node.right)}`;
  }
}

export const formatEquation = (equation: Equation): string => `${format(equation.left)} = ${format(equation.right)}`;

/** Rebuilds `root` with the node `target` (matched by identity) replaced. */
export function replaceNode(root: Node, target: Node, replacement: Node): Node {
  if (root === target) return replacement;
  if (root.kind === "num" || root.kind === "var") return root;
  if (root.kind === "neg") {
    const arg = replaceNode(root.arg, target, replacement);
    return arg === root.arg ? root : { ...root, arg };
  }
  const left = replaceNode(root.left, target, replacement);
  const right = replaceNode(root.right, target, replacement);
  return left === root.left && right === root.right ? root : { ...root, left, right };
}

export function walk(node: Node, visit: (node: Node) => void): void {
  visit(node);
  if (node.kind === "neg") walk(node.arg, visit);
  else if (node.kind !== "num" && node.kind !== "var") {
    walk(node.left, visit);
    walk(node.right, visit);
  }
}

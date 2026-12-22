import {
  binary,
  format,
  isFractionLiteral,
  negate,
  num,
  variable,
  variablesIn,
  type Equation,
  type Node,
  type Num,
  type NumberForm,
  type Span
} from "./ast.js";
import { add, parseDecimal, rat, type Rational } from "./rational.js";

export const MAX_INPUT_LENGTH = 200;
export const MAX_DEPTH = 32;
export const MAX_DIGITS = 30;

/** "typed" is what a student entered. "recognized" came from OCR or extraction and gets extra checks. */
export type ParseSource = "typed" | "recognized";

export type UnsupportedClass =
  | "exponent"
  | "root"
  | "inequality"
  | "percent"
  | "absolute_value"
  | "function"
  | "irrational_constant"
  | "multiple_variables"
  | "multiple_equals";

export type AmbiguityReason =
  | "division_scope"
  | "power_or_product"
  | "times_or_variable"
  | "mixed_number_spacing"
  | "leading_dash"
  | "letter_or_digit";

export type InvalidReason =
  | "empty"
  | "too_long"
  | "too_deep"
  | "number_too_long"
  | "unexpected_character"
  | "words"
  | "adjacent_numbers"
  | "unbalanced_parentheses"
  | "incomplete"
  | "unexpected_token";

export type Reading = { text: string; description: string };

export type Parsed =
  | { kind: "expression"; node: Node; text: string; variable: string | null }
  | { kind: "equation"; equation: Equation; text: string; variable: string | null };

export type ParseResult =
  | ({ status: "ok" } & Parsed)
  | { status: "ambiguous"; reason: AmbiguityReason; readings: Reading[]; span: Span }
  | { status: "unsupported"; class: UnsupportedClass; detail: string; span: Span }
  | { status: "invalid"; reason: InvalidReason; detail: string; position: number };

type Failure = Exclude<ParseResult, { status: "ok" }>;

class Stop extends Error {
  constructor(readonly failure: Failure) {
    super(failure.status);
  }
}

const invalid = (reason: InvalidReason, detail: string, position: number): Stop =>
  new Stop({ status: "invalid", reason, detail, position });
const unsupported = (cls: UnsupportedClass, detail: string, start: number, end: number): Stop =>
  new Stop({ status: "unsupported", class: cls, detail, span: { start, end } });
const ambiguous = (reason: AmbiguityReason, readings: Reading[], start: number, end: number): Stop =>
  new Stop({ status: "ambiguous", reason, readings, span: { start, end } });

type Position = { start: number; end: number; space: boolean };
type Tok = Position &
  (
    | { t: "num"; value: Rational; form: NumberForm; vulgar: boolean }
    | { t: "var"; name: string; raw: string }
    | { t: "op"; op: "+" | "-" | "*" | "/" | "÷" }
    | { t: "(" | ")" | "=" | "end" }
  );

const MINUS = "-\u2212\u2013\u2014\u2010\u2011\uFE63\uFF0D";
const TIMES = "*\u00D7\u00B7\u22C5\u2219\u2715\u2716";
const SLASH = "/\u2215\u2044";
const SUPERSCRIPT = "\u2070\u00B9\u00B2\u00B3\u2074\u2075\u2076\u2077\u2078\u2079";
const VULGAR = new Map<string, [number, number]>(Object.entries({
  "\u00BD": [1, 2],
  "\u2153": [1, 3],
  "\u2154": [2, 3],
  "\u00BC": [1, 4],
  "\u00BE": [3, 4],
  "\u2155": [1, 5],
  "\u2156": [2, 5],
  "\u2157": [3, 5],
  "\u2158": [4, 5],
  "\u2159": [1, 6],
  "\u215A": [5, 6],
  "\u215B": [1, 8],
  "\u215C": [3, 8],
  "\u215D": [5, 8],
  "\u215E": [7, 8]
}));
const FUNCTIONS = new Map<string, UnsupportedClass>(Object.entries({
  sqrt: "root",
  abs: "absolute_value",
  sin: "function",
  cos: "function",
  tan: "function",
  log: "function",
  ln: "function",
  exp: "function",
  pi: "irrational_constant"
}));

const isDigit = (ch: string | undefined): boolean => ch !== undefined && ch >= "0" && ch <= "9";
const isLetter = (ch: string | undefined): boolean => ch !== undefined && /[A-Za-z]/.test(ch);

function tokenize(raw: string): Tok[] {
  const tokens: Tok[] = [];
  let i = 0;
  let space = false;
  const push = (token: Record<string, unknown>, start: number, end: number): void => {
    tokens.push({ ...token, start, end, space } as unknown as Tok);
    space = false;
    i = end;
  };

  while (i < raw.length) {
    const ch = raw[i]!;
    if (/\s/.test(ch)) {
      space = true;
      i += 1;
    } else if (isDigit(ch) || (ch === "." && isDigit(raw[i + 1]))) {
      const start = i;
      let j = i;
      let whole = "";
      while (isDigit(raw[j])) whole += raw[j++];
      if (whole.length >= 1 && whole.length <= 3) {
        while (raw[j] === "," && /^\d{3}$/.test(raw.slice(j + 1, j + 4)) && !isDigit(raw[j + 4])) {
          whole += raw.slice(j + 1, j + 4);
          j += 4;
        }
      }
      let fraction = "";
      let form: NumberForm = "integer";
      if (raw[j] === ".") {
        if (isDigit(raw[j + 1])) {
          j += 1;
          while (isDigit(raw[j])) fraction += raw[j++];
          form = "decimal";
        }
      }
      if (whole.length + fraction.length > MAX_DIGITS) {
        throw invalid("number_too_long", `Numbers can have at most ${MAX_DIGITS} digits.`, start);
      }
      push({ t: "num", value: parseDecimal(`${whole}.${fraction}`), form, vulgar: false }, start, j);
      // A full stop that ends the whole input is sentence punctuation, not a decimal point.
      if (raw[j] === "." && raw.slice(j + 1).trim() === "") i = raw.length;
    } else if (VULGAR.has(ch)) {
      const [n, d] = VULGAR.get(ch)!;
      push({ t: "num", value: rat(n, d), form: "fraction", vulgar: true }, i, i + 1);
    } else if (isLetter(ch)) {
      const start = i;
      let j = i;
      while (isLetter(raw[j])) j += 1;
      const word = raw.slice(start, j);
      const lower = word.toLowerCase();
      const fn = FUNCTIONS.get(lower);
      if (fn) throw unsupported(fn, word, start, j);
      const sameLetter = [...lower].every((letter) => letter === lower[0]);
      if (word.length > 2 && !sameLetter) {
        throw invalid("words", `"${word}" is not part of a math expression.`, start);
      }
      for (let k = start; k < j; k += 1) {
        push({ t: "var", name: raw[k]!.toLowerCase(), raw: raw[k]! }, k, k + 1);
      }
    } else if (MINUS.includes(ch)) push({ t: "op", op: "-" }, i, i + 1);
    else if (ch === "+" || ch === "\uFF0B") push({ t: "op", op: "+" }, i, i + 1);
    else if (ch === "*" && raw[i + 1] === "*") throw unsupported("exponent", "**", i, i + 2);
    else if (TIMES.includes(ch)) push({ t: "op", op: "*" }, i, i + 1);
    else if (SLASH.includes(ch)) push({ t: "op", op: "/" }, i, i + 1);
    else if (ch === "\u00F7") push({ t: "op", op: "÷" }, i, i + 1);
    else if (ch === "(" || ch === "[" || ch === "{") push({ t: "(" }, i, i + 1);
    else if (ch === ")" || ch === "]" || ch === "}") push({ t: ")" }, i, i + 1);
    else if (ch === "=" || ch === "\uFF1D") push({ t: "=" }, i, i + 1);
    else if (ch === "^" || SUPERSCRIPT.includes(ch)) throw unsupported("exponent", ch, i, i + 1);
    else if (ch === "\u221A" || ch === "\u221B") throw unsupported("root", ch, i, i + 1);
    else if ("<>\u2264\u2265\u2260".includes(ch)) throw unsupported("inequality", ch, i, i + 1);
    else if (ch === "%") throw unsupported("percent", ch, i, i + 1);
    else if (ch === "|") throw unsupported("absolute_value", ch, i, i + 1);
    else if (ch === "\u03C0") throw unsupported("irrational_constant", ch, i, i + 1);
    else throw invalid("unexpected_character", `"${ch}" is not something I can read in a math expression.`, i);
  }
  tokens.push({ t: "end", start: raw.length, end: raw.length, space });
  return tokens;
}

const cover = (left: Node, right: Node): Span => ({ start: left.span.start, end: right.span.end });

type Division = { left: Node; right: Node; symbol: "/" | "÷" };

/** The parts of a fraction written without parentheses around it, which something after it could still attach to. */
function openFraction(node: Node): { left: Num; right: Num; symbol: "/" } | null {
  if (node.paren) return null;
  if (node.kind === "neg") return openFraction(node.arg);
  return isFractionLiteral(node) ? { left: node.left, right: node.right, symbol: "/" } : null;
}

class Parser {
  private index = 0;

  constructor(
    private readonly raw: string,
    private readonly tokens: Tok[],
    private readonly source: ParseSource
  ) {}

  private peek(offset = 0): Tok {
    return this.tokens[Math.min(this.index + offset, this.tokens.length - 1)]!;
  }

  private next(): Tok {
    const token = this.peek();
    this.index += 1;
    return token;
  }

  private slice(span: Span): string {
    return this.raw.slice(span.start, span.end);
  }

  private splice(span: Span, replacement: string): string {
    return (this.raw.slice(0, span.start) + replacement + this.raw.slice(span.end)).trim();
  }

  parse(): Parsed {
    const left = this.expression(0);
    const token = this.next();
    if (token.t === "end") return this.finish({ kind: "expression", node: left });
    if (token.t === ")") throw invalid("unbalanced_parentheses", "There is a closing parenthesis without an opening one.", token.start);
    if (token.t !== "=") throw invalid("unexpected_token", `I did not expect "${this.slice(token)}" here.`, token.start);
    const right = this.expression(0);
    const after = this.next();
    if (after.t === "=") throw unsupported("multiple_equals", "more than one equals sign", after.start, after.end);
    if (after.t === ")") throw invalid("unbalanced_parentheses", "There is a closing parenthesis without an opening one.", after.start);
    if (after.t !== "end") throw invalid("unexpected_token", `I did not expect "${this.slice(after)}" here.`, after.start);
    return this.finish({ kind: "equation", equation: { left, right } });
  }

  private finish(shape: { kind: "expression"; node: Node } | { kind: "equation"; equation: Equation }): Parsed {
    const names = new Set<string>();
    if (shape.kind === "expression") variablesIn(shape.node, names);
    else {
      variablesIn(shape.equation.left, names);
      variablesIn(shape.equation.right, names);
    }
    if (names.size > 1) {
      throw unsupported("multiple_variables", [...names].sort().join(", "), 0, this.raw.length);
    }
    const name = names.size === 1 ? [...names][0]! : null;
    const text =
      shape.kind === "expression" ? format(shape.node) : `${format(shape.equation.left)} = ${format(shape.equation.right)}`;
    return { ...shape, text, variable: name };
  }

  private expression(depth: number): Node {
    let left = this.term(depth);
    for (;;) {
      const token = this.peek();
      if (token.t !== "op" || (token.op !== "+" && token.op !== "-")) return left;
      this.next();
      const right = this.term(depth);
      left = binary(token.op === "+" ? "add" : "sub", left, right, token.op, cover(left, right));
    }
  }

  private term(depth: number): Node {
    let left = this.factor(depth);
    let division: Division | null = openFraction(left);
    for (;;) {
      const token = this.peek();
      if (token.t === "op" && (token.op === "*" || token.op === "/" || token.op === "÷")) {
        this.next();
        const right = this.factor(depth);
        const fraction = openFraction(right);
        if (token.op === "/" && division?.symbol === "/") {
          const a = this.slice(division.left.span);
          const b = this.slice(division.right.span);
          const c = this.slice(right.span);
          this.scope(cover(division.left, right), [
            { text: `(${a}/${b})/${c}`, description: `${a}/${b}, then divided by ${c}` },
            { text: `${a}/(${b}/${c})`, description: `${a} divided by ${b}/${c}` }
          ]);
        }
        if (token.op === "÷" && fraction && fraction.left.value.n % fraction.right.value.n === 0n) {
          const a = this.slice(left.span);
          const b = this.slice(fraction.left.span);
          const c = this.slice(fraction.right.span);
          this.scope(cover(left, right), [
            { text: `(${a} ÷ ${b}) ÷ ${c}`, description: `${a} divided by ${b}, then by ${c}` },
            { text: `${a} ÷ (${b}/${c})`, description: `${a} divided by the fraction ${b}/${c}` }
          ]);
        }
        if (token.op === "*") {
          left = binary("mul", left, right, "*", cover(left, right));
          division = fraction;
        } else {
          division = fraction ?? { left, right, symbol: token.op };
          left = binary("div", left, right, token.op, cover(left, right));
        }
      } else if (token.t === "num" || token.t === "var" || token.t === "(") {
        this.checkImplicitProduct(left, token);
        if (division) {
          const rest = this.primary(depth);
          const a = this.slice(division.left.span);
          const b = this.slice(division.right.span);
          const c = this.slice(rest.span);
          this.scope(cover(division.left, rest), [
            { text: `(${a}/${b})${c}`, description: `(${a}/${b}) times ${c}` },
            { text: `${a}/(${b}${c})`, description: `${a} divided by ${b}${c}` }
          ]);
        }
        const right = this.primary(depth);
        left = binary("mul", left, right, "", cover(left, right));
      } else {
        return left;
      }
    }
  }

  private scope(span: Span, readings: Reading[]): never {
    throw ambiguous(
      "division_scope",
      readings.map((reading) => ({ ...reading, text: this.splice(span, reading.text) })),
      span.start,
      span.end
    );
  }

  /** `left` was just read and `token` starts something directly after it with no operator between. */
  private checkImplicitProduct(left: Node, token: Tok): void {
    const previous = this.tokens[this.index - 1]!;
    const lastPrimary: Span =
      previous.t === ")" ? this.lastGroup ?? left.span : { start: previous.start, end: previous.end };
    if (token.t === "num") {
      if (previous.t === "num") {
        throw invalid("adjacent_numbers", "Two numbers are next to each other with nothing between them.", token.start);
      }
      const base = this.slice(lastPrimary);
      const count = this.slice(token);
      const span = { start: lastPrimary.start, end: token.end };
      throw ambiguous(
        "power_or_product",
        [
          { text: this.splice(span, `${base}^${count}`), description: `${base} to the power ${count}` },
          { text: this.splice(span, `${count}${base}`), description: `${count} times ${base}` }
        ],
        span.start,
        span.end
      );
    }
    if (token.t === "var" && token.name === "x") {
      const following = this.peek(1);
      const numberBefore = previous.t === "num";
      const numberAfter = following.t === "num";
      const operandBefore = numberBefore || previous.t === ")";
      const operandAfter = numberAfter || following.t === "(";
      const spaced = token.space && following.space;
      if (operandBefore && operandAfter && ((numberBefore && numberAfter) || spaced)) {
        const before = this.raw.slice(0, token.start).trimEnd();
        const after = this.raw.slice(token.end).trimStart();
        const readings: Reading[] = [
          { text: `${before} * ${after}`.trim(), description: "x means times" },
          { text: `${before}x * ${after}`.trim(), description: "x is the unknown" }
        ];
        if (numberAfter) {
          const power = this.slice(following);
          const rest = this.raw.slice(following.end);
          readings.push({ text: `${before}x^${power}${rest}`.trim(), description: `x to the power ${power}` });
        }
        throw ambiguous("times_or_variable", readings, token.start, token.end);
      }
    }
  }

  private lastGroup: Span | null = null;

  private factor(depth: number): Node {
    const token = this.peek();
    if (token.t === "op" && (token.op === "-" || token.op === "+")) {
      if (depth >= MAX_DEPTH) throw invalid("too_deep", "This expression is nested too deeply.", token.start);
      this.next();
      const arg = this.factor(depth + 1);
      return token.op === "-" ? negate(arg, { start: token.start, end: arg.span.end }) : arg;
    }
    return this.primary(depth);
  }

  private primary(depth: number): Node {
    const token = this.next();
    if (token.t === "num") return this.number(token);
    if (token.t === "var") return variable(token.name, { start: token.start, end: token.end });
    if (token.t === "(") {
      if (depth >= MAX_DEPTH) throw invalid("too_deep", "This expression is nested too deeply.", token.start);
      const inner = this.expression(depth + 1);
      const close = this.next();
      if (close.t !== ")") {
        throw invalid("unbalanced_parentheses", "A parenthesis is opened but never closed.", token.start);
      }
      this.lastGroup = { start: token.start, end: close.end };
      return { ...inner, span: this.lastGroup, paren: true };
    }
    if (token.t === "end") throw invalid("incomplete", "The expression stops before it is finished.", token.start);
    if (token.t === ")") throw invalid("unexpected_token", "There is nothing inside the parentheses here.", token.start);
    throw invalid("unexpected_token", `I did not expect "${this.slice(token)}" here.`, token.start);
  }

  private number(token: Extract<Tok, { t: "num" }>): Node {
    const span = { start: token.start, end: token.end };
    if (token.form !== "integer" || token.vulgar) return num(token.value, token.form, span);
    const second = this.peek();
    if (second.t === "num" && second.vulgar) {
      this.next();
      return num(add(token.value, second.value), "mixed", { start: token.start, end: second.end });
    }
    const slash = this.peek(1);
    const third = this.peek(2);
    const mixed =
      second.t === "num" &&
      second.form === "integer" &&
      second.space &&
      slash.t === "op" &&
      slash.op === "/" &&
      !slash.space &&
      third.t === "num" &&
      third.form === "integer" &&
      !third.space &&
      third.value.n !== 0n &&
      second.value.n < third.value.n;
    if (!mixed) return this.fraction(token) ?? num(token.value, "integer", span);
    const whole = this.slice(token);
    const top = this.slice(second);
    const bottom = this.slice(third);
    const full = { start: token.start, end: third.end };
    if (this.source === "recognized") {
      throw ambiguous(
        "mixed_number_spacing",
        [
          { text: this.splice(full, `${whole} ${top}/${bottom}`), description: `the mixed number ${whole} and ${top}/${bottom}` },
          { text: this.splice(full, `${whole}${top}/${bottom}`), description: `the fraction ${whole}${top}/${bottom}` }
        ],
        full.start,
        full.end
      );
    }
    this.index += 3;
    const fraction = rat(second.value.n, third.value.n);
    return num(add(token.value, fraction), "mixed", full);
  }

  /** Whole numbers written tight around a slash, such as 3/4, are one number: 1/2 ÷ 3/4 divides by three quarters. */
  private fraction(top: Extract<Tok, { t: "num" }>): Node | null {
    const slash = this.peek();
    const bottom = this.peek(1);
    if (slash.t !== "op" || slash.op !== "/" || slash.space) return null;
    if (bottom.t !== "num" || bottom.form !== "integer" || bottom.vulgar || bottom.space || bottom.value.n === 0n) return null;
    this.index += 2;
    return binary(
      "div",
      num(top.value, "integer", { start: top.start, end: top.end }),
      num(bottom.value, "integer", { start: bottom.start, end: bottom.end }),
      "/",
      { start: top.start, end: bottom.end }
    );
  }
}

const LOOKALIKE = new Map([["l", "1"], ["I", "1"], ["O", "0"], ["o", "0"]]);

function recognizedChecks(raw: string, tokens: Tok[]): void {
  const dash = /^\s*[-\u2212\u2013\u2014]\s+\S/.exec(raw);
  if (dash) {
    const rest = raw.replace(/^\s*[-\u2212\u2013\u2014]\s+/, "");
    throw ambiguous(
      "leading_dash",
      [
        { text: rest, description: "the dash is a bullet, not a minus sign" },
        { text: `-${rest}`, description: "the expression starts with a negative" }
      ],
      0,
      dash[0].length - 1
    );
  }
  const lookalike = tokens.find((token) => token.t === "var" && LOOKALIKE.has(token.raw));
  if (lookalike && lookalike.t === "var") {
    const digit = LOOKALIKE.get(lookalike.raw)!;
    const swapped = [...raw]
      .map((ch, at) => {
        const token = tokens.find((candidate) => candidate.t === "var" && candidate.start === at);
        return token && token.t === "var" && LOOKALIKE.has(token.raw) ? LOOKALIKE.get(token.raw)! : ch;
      })
      .join("");
    throw ambiguous(
      "letter_or_digit",
      [
        { text: raw.trim(), description: `the letter ${lookalike.raw}` },
        { text: swapped.trim(), description: `the digit ${digit}` }
      ],
      lookalike.start,
      lookalike.end
    );
  }
}

/**
 * Reads one expression or one equation. The grammar is an allowlist: digits,
 * one variable, + - * / and parentheses. Anything else is reported as
 * unsupported or invalid, and notation with two sensible readings is returned
 * as ambiguous with each reading spelled out. Nothing is ever evaluated as code.
 */
export function parse(input: string, options: { source?: ParseSource } = {}): ParseResult {
  const source = options.source ?? "typed";
  if (typeof input !== "string" || input.trim() === "") {
    return { status: "invalid", reason: "empty", detail: "There is nothing to read.", position: 0 };
  }
  if (input.length > MAX_INPUT_LENGTH) {
    return {
      status: "invalid",
      reason: "too_long",
      detail: `Expressions can be at most ${MAX_INPUT_LENGTH} characters.`,
      position: MAX_INPUT_LENGTH
    };
  }
  try {
    const tokens = tokenize(input);
    if (source === "recognized") recognizedChecks(input, tokens);
    return { status: "ok", ...new Parser(input, tokens, source).parse() };
  } catch (error) {
    if (error instanceof Stop) return error.failure;
    throw error;
  }
}

/** Parses text this package produced itself. Throws if it does not read back cleanly. */
export function mustParse(text: string): Parsed {
  const result = parse(text);
  if (result.status !== "ok") throw new Error(`Internal: could not re-read "${text}" (${result.status})`);
  return result;
}

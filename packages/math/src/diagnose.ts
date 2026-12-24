import { format, formatEquation, isFractionLiteral, num, replaceNode, variablesIn, walk, type Equation, type Node } from "./ast";
import { isLiteral } from "./arithmetic";
import {
  equationSides,
  evaluate,
  sameLinear,
  sameSolutions,
  solutionsOfSides,
  toLinear,
  type Linear,
  type Sides
} from "./linear";
import { add, div, eq, isInteger, isZero, lcm, mul, neg, ONE, rat, sub, ZERO, type Rational } from "./rational";
import { solve } from "./solve";
import { collect, flatten, linearNode, styleOf, styledNumber, termsNode, termText, type Style, type Term } from "./terms";

/** The typed error taxonomy. `unclassified` means the line is wrong but matches no known pattern. */
export type ErrorKind =
  | "sign_error"
  | "distribution"
  | "fraction_operation"
  | "combining_like_terms"
  | "inverse_operation"
  | "arithmetic_slip"
  | "order_of_operations"
  | "unclassified";

export type Diagnosis = {
  kind: ErrorKind;
  /** A stable code for the specific mistake, such as "factor_not_applied_to_every_term". */
  pattern: string;
  /**
   * "exact": the student's line is exactly what the mistake produces.
   * "consistent": the line has the same solution as the mistaken form, so the mistake is likely but not shown.
   */
  match: "exact" | "consistent" | "none";
  /** Where to look: the piece of the previous line that went wrong, or for a slip the student's own wrong piece. Never the right value. */
  focus: string | null;
  /** What the step gives when done correctly, when the engine can state it. This gives work away: show it only as a revealed step. */
  expected: string | null;
};

const UNCLASSIFIED: Diagnosis = { kind: "unclassified", pattern: "unknown", match: "none", focus: null, expected: null };

type SideCandidate = { kind: ErrorKind; pattern: string; linear: Linear; focus: string | null; expected: Node | null };

const isSum = (node: Node): boolean => node.kind === "add" || node.kind === "sub";
const constantValue = (node: Node): Rational | null => (variablesIn(node).size === 0 ? evaluate(node) : null);
const scaleTerms = (terms: Term[], by: Rational): Term[] => terms.map((term) => ({ coef: mul(term.coef, by), x: term.x }));

function distributionCandidates(side: Node, name: string, style: Style): SideCandidate[] {
  const out: SideCandidate[] = [];
  walk(side, (node) => {
    let inner: Node | null = null;
    let factor: Rational | null = null;
    let pattern = "factor_not_applied_to_every_term";
    let lead: Term[] | null = [];
    if (node.kind === "mul") {
      const left = constantValue(node.left);
      const right = constantValue(node.right);
      if (left !== null && isSum(node.right)) [inner, factor] = [node.right, left];
      else if (right !== null && isSum(node.left)) [inner, factor] = [node.left, right];
    } else if (node.kind === "neg" && isSum(node.arg)) {
      [inner, factor, pattern] = [node.arg, neg(ONE), "negative_not_applied_to_every_term"];
    } else if (node.kind === "div" && isSum(node.left)) {
      const bottom = constantValue(node.right);
      if (bottom !== null && !isZero(bottom)) {
        [inner, factor, pattern] = [node.left, div(ONE, bottom), "division_not_applied_to_every_term"];
      }
    } else if (node.kind === "sub" && isSum(node.right)) {
      [inner, factor, pattern] = [node.right, neg(ONE), "negative_not_applied_to_every_term"];
      lead = flatten(node.left);
    }
    if (!inner || factor === null || lead === null) return;
    const terms = flatten(inner);
    if (!terms || terms.length < 2) return;
    const correct = scaleTerms(terms, factor);
    const expected = replaceNode(side, node, termsNode([...lead, ...correct], name, style));
    const candidate = (kind: ErrorKind, code: string, variant: Term[]): void => {
      const linear = toLinear(replaceNode(side, node, termsNode([...lead!, ...variant], name, style)));
      if (linear.ok) out.push({ kind, pattern: code, linear: linear.value, focus: format(node), expected });
    };
    for (let i = 0; i < terms.length; i += 1) {
      candidate("distribution", pattern, correct.map((term, at) => (at === i ? terms[at]! : term)));
    }
    candidate("distribution", pattern, terms.map((term, at) => (at === 0 ? correct[0]! : term)));
    for (let i = 0; i < terms.length; i += 1) {
      candidate(
        "sign_error",
        "sign_lost_while_distributing",
        correct.map((term, at) => (at === i ? { coef: neg(term.coef), x: term.x } : term))
      );
    }
  });
  return out;
}

type Written = { p: bigint; q: bigint };

function written(node: Node): Written | null {
  if (node.kind === "neg") {
    const inner = written(node.arg);
    return inner && { p: -inner.p, q: inner.q };
  }
  if (isFractionLiteral(node)) return { p: node.left.value.n, q: node.right.value.n };
  return node.kind === "num" ? { p: node.value.n, q: node.value.d } : null;
}

function fractionCandidates(side: Node): SideCandidate[] {
  const out: SideCandidate[] = [];
  const candidate = (node: Node, pattern: string, p: bigint, q: bigint, correct: Rational): void => {
    if (q === 0n) return;
    const wrong = rat(p, q);
    if (eq(wrong, correct)) return;
    const linear = toLinear(replaceNode(side, node, num(wrong)));
    if (linear.ok) {
      out.push({
        kind: "fraction_operation",
        pattern,
        linear: linear.value,
        focus: format(node),
        expected: replaceNode(side, node, num(correct))
      });
    }
  };
  walk(side, (node) => {
    if (node.kind === "num" && node.form === "mixed") {
      const whole = (node.value.n < 0n ? -node.value.n : node.value.n) / node.value.d;
      const top = (node.value.n < 0n ? -node.value.n : node.value.n) % node.value.d;
      candidate(node, "mixed_number_converted_wrong", whole + top, node.value.d, node.value);
      candidate(node, "mixed_number_converted_wrong", whole * top, node.value.d, node.value);
      return;
    }
    if (node.kind === "num" || node.kind === "var" || node.kind === "neg" || isFractionLiteral(node)) return;
    const left = written(node.left);
    const right = written(node.right);
    if (!left || !right || (left.q === 1n && right.q === 1n)) return;
    const correct = evaluate(node);
    if (correct === null) return;
    const { p, q } = left;
    const { p: r, q: s } = right;
    if (node.kind === "add") {
      candidate(node, "added_numerators_and_denominators", p + r, q + s, correct);
      candidate(node, "numerators_not_rescaled", p + r, q * s, correct);
      candidate(node, "numerators_not_rescaled", p + r, lcm(q, s), correct);
    } else if (node.kind === "sub") {
      candidate(node, "subtracted_numerators_and_denominators", p - r, q > s ? q - s : s - q, correct);
      candidate(node, "subtracted_numerators_and_denominators", p - r, q + s, correct);
      candidate(node, "numerators_not_rescaled", p - r, q * s, correct);
      candidate(node, "numerators_not_rescaled", p - r, lcm(q, s), correct);
    } else if (node.kind === "mul") {
      candidate(node, "cross_multiplied", p * s, q * r, correct);
      if (q === s) candidate(node, "denominator_kept_when_multiplying", p * r, q, correct);
    } else {
      candidate(node, "did_not_flip_when_dividing", p * r, q * s, correct);
      candidate(node, "flipped_the_wrong_fraction", q * r, p * s, correct);
    }
  });
  return out;
}

/** The value a student gets by working strictly left to right, ignoring the order of operations. */
function leftToRight(root: Node): Rational | null {
  const values: Rational[] = [];
  const operators: string[] = [];
  const read = (node: Node, top: boolean): boolean => {
    if (isLiteral(node)) {
      const value = evaluate(node);
      if (value === null) return false;
      values.push(value);
      return true;
    }
    if (node.kind === "num" || node.kind === "var" || node.kind === "neg" || (node.paren && !top)) return false;
    if (!read(node.left, false)) return false;
    operators.push(node.kind);
    return read(node.right, false);
  };
  if (!read(root, true) || operators.length < 2) return null;
  let total = values[0]!;
  for (let i = 0; i < operators.length; i += 1) {
    const value = values[i + 1]!;
    const operator = operators[i]!;
    if (operator === "add") total = add(total, value);
    else if (operator === "sub") total = sub(total, value);
    else if (operator === "mul") total = mul(total, value);
    else if (isZero(value)) return null;
    else total = div(total, value);
  }
  return total;
}

function orderCandidates(side: Node): SideCandidate[] {
  const out: SideCandidate[] = [];
  walk(side, (node) => {
    if (variablesIn(node).size > 0 || isLiteral(node)) return;
    const correct = evaluate(node);
    const naive = leftToRight(node);
    if (correct === null || naive === null || eq(correct, naive)) return;
    const linear = toLinear(replaceNode(side, node, num(naive)));
    if (linear.ok) {
      out.push({
        kind: "order_of_operations",
        pattern: "worked_left_to_right",
        linear: linear.value,
        focus: format(node),
        expected: replaceNode(side, node, num(correct))
      });
    }
  });
  return out;
}

function combineCandidates(side: Node, name: string, style: Style): SideCandidate[] {
  const terms = flatten(side);
  if (!terms) return [];
  const { a, b } = collect(terms);
  const expected = linearNode({ a, b }, name, style);
  const out: SideCandidate[] = [];
  const push = (pattern: string, linear: Linear): void => {
    out.push({ kind: "combining_like_terms", pattern, linear, focus: format(side), expected });
  };
  if (!isZero(a) && !isZero(b)) {
    push("unlike_terms_combined", { a: add(a, b), b: ZERO });
    push("unlike_terms_combined", { a: ZERO, b: add(a, b) });
  }
  const variables = terms.filter((term) => term.x);
  if (variables.length >= 2) {
    push("coefficients_multiplied", { a: variables.reduce((product, term) => mul(product, term.coef), ONE), b });
    push("variable_dropped", { a: ZERO, b: add(a, b) });
  }
  return out;
}

function signCandidates(side: Node, name: string, style: Style): SideCandidate[] {
  const terms = flatten(side);
  if (!terms) return [];
  return terms
    .filter((term) => !isZero(term.coef))
    .map((term) => {
      const flipped = terms.map((other) => (other === term ? { coef: neg(term.coef), x: term.x } : other));
      return {
        kind: "sign_error" as const,
        pattern: "sign_changed_on_a_term",
        linear: collect(flipped),
        focus: format(termText(term, name, style)),
        expected: null
      };
    });
}

function sideCandidates(side: Node, name: string, style: Style): SideCandidate[] {
  return [
    ...distributionCandidates(side, name, style),
    ...fractionCandidates(side),
    ...orderCandidates(side),
    ...combineCandidates(side, name, style),
    ...signCandidates(side, name, style)
  ];
}

type EquationCandidate = { kind: ErrorKind; pattern: string; sides: Sides; focus: string | null; expected: string | null };

const lin = (a: Rational, b: Rational): Linear => ({ a, b });

function inverseCandidates(given: Sides, name: string, style: Style): EquationCandidate[] {
  const { a, b } = given.left;
  const { a: c, b: d } = given.right;
  const out: EquationCandidate[] = [];
  const text = (sides: Sides): string =>
    formatEquation({ left: linearNode(sides.left, name, style), right: linearNode(sides.right, name, style) });
  const term = (coef: Rational, x: boolean): string => {
    const node = termText({ coef, x }, name, style);
    return coef.n < 0n ? `-${format(node)}` : format(node);
  };
  const push = (kind: ErrorKind, pattern: string, sides: Sides, expected: Sides | null, focus: string | null): void => {
    out.push({ kind, pattern, sides, expected: expected && text(expected), focus });
  };
  const moved = "term_moved_without_changing_sign";
  const oneSide = "operation_on_one_side_only";

  if (!isZero(b)) {
    push("inverse_operation", moved, { left: lin(a, ZERO), right: lin(c, add(d, b)) }, { left: lin(a, ZERO), right: lin(c, sub(d, b)) }, term(b, false));
  }
  if (!isZero(d)) {
    push("inverse_operation", moved, { left: lin(a, add(b, d)), right: lin(c, ZERO) }, { left: lin(a, sub(b, d)), right: lin(c, ZERO) }, term(d, false));
  }
  if (!isZero(c)) {
    push("inverse_operation", moved, { left: lin(add(a, c), b), right: lin(ZERO, d) }, { left: lin(sub(a, c), b), right: lin(ZERO, d) }, term(c, true));
  }
  if (!isZero(a)) {
    push("inverse_operation", moved, { left: lin(ZERO, b), right: lin(add(c, a), d) }, { left: lin(ZERO, b), right: lin(sub(c, a), d) }, term(a, true));
  }
  const toLeft: Sides = { left: lin(sub(a, c), ZERO), right: lin(ZERO, sub(d, b)) };
  if (!isZero(c)) push("inverse_operation", moved, { left: lin(add(a, c), ZERO), right: lin(ZERO, sub(d, b)) }, toLeft, term(c, true));
  if (!isZero(b)) push("inverse_operation", moved, { left: lin(sub(a, c), ZERO), right: lin(ZERO, add(d, b)) }, toLeft, term(b, false));
  if (!isZero(b) && !isZero(c)) push("inverse_operation", moved, { left: lin(add(a, c), ZERO), right: lin(ZERO, add(d, b)) }, toLeft, null);
  const toRight: Sides = { left: lin(ZERO, sub(b, d)), right: lin(sub(c, a), ZERO) };
  if (!isZero(a)) push("inverse_operation", moved, { left: lin(ZERO, sub(b, d)), right: lin(add(c, a), ZERO) }, toRight, term(a, true));
  if (!isZero(d)) push("inverse_operation", moved, { left: lin(ZERO, add(b, d)), right: lin(sub(c, a), ZERO) }, toRight, term(d, false));
  if (!isZero(a) && !isZero(d)) push("inverse_operation", moved, { left: lin(ZERO, add(b, d)), right: lin(add(c, a), ZERO) }, toRight, null);

  if (!isZero(b)) push("inverse_operation", oneSide, { left: lin(a, ZERO), right: lin(c, d) }, { left: lin(a, ZERO), right: lin(c, sub(d, b)) }, term(b, false));
  if (!isZero(d)) push("inverse_operation", oneSide, { left: lin(a, b), right: lin(c, ZERO) }, { left: lin(a, sub(b, d)), right: lin(c, ZERO) }, term(d, false));
  if (!isZero(c)) push("inverse_operation", oneSide, { left: lin(a, b), right: lin(ZERO, d) }, { left: lin(sub(a, c), b), right: lin(ZERO, d) }, term(c, true));
  if (!isZero(a)) push("inverse_operation", oneSide, { left: lin(ZERO, b), right: lin(c, d) }, { left: lin(ZERO, b), right: lin(sub(c, a), d) }, term(a, true));

  const bottom = [a, b, c, d].reduce((found, value) => lcm(found, value.d), 1n);
  if (bottom !== 1n) {
    const m = rat(bottom);
    const cleared: Sides = { left: lin(mul(a, m), mul(b, m)), right: lin(mul(c, m), mul(d, m)) };
    push("inverse_operation", oneSide, { left: cleared.left, right: given.right }, cleared, null);
    push("inverse_operation", oneSide, { left: given.left, right: cleared.right }, cleared, null);
    const parts = [a, b, c, d];
    for (let chosen = 1; chosen < 15; chosen += 1) {
      if (parts.some((value, at) => isZero(value) && (chosen >> at) & 1)) continue;
      const [p, q, r, s] = parts.map((value, at) => ((chosen >> at) & 1 ? mul(value, m) : value)) as [Rational, Rational, Rational, Rational];
      const missed = parts.findIndex((value, at) => !isZero(value) && !((chosen >> at) & 1));
      if (missed < 0) continue;
      push("fraction_operation", "not_every_term_multiplied", { left: lin(p, q), right: lin(r, s) }, cleared, term(parts[missed]!, missed % 2 === 0));
    }
  }

  const onLeft = isZero(c) && !isZero(a);
  const onRight = isZero(a) && !isZero(c);
  if (onLeft || onRight) {
    const coefficient = onLeft ? a : c;
    const beside = onLeft ? b : d;
    const other = onLeft ? d : b;
    const rest = sub(other, beside);
    const claim = (kind: ErrorKind, pattern: string, value: Rational): void => {
      push(kind, pattern, { left: lin(ONE, ZERO), right: lin(ZERO, value) }, { left: lin(ONE, ZERO), right: lin(ZERO, div(rest, coefficient)) }, term(coefficient, true));
    };
    if (!eq(coefficient, ONE)) {
      claim("inverse_operation", "wrong_inverse_of_coefficient", mul(rest, coefficient));
      claim("inverse_operation", "subtracted_the_coefficient", sub(rest, coefficient));
      if (!isZero(rest)) claim("inverse_operation", "divided_the_wrong_way", div(coefficient, rest));
      claim("sign_error", "sign_error_when_dividing", neg(div(rest, coefficient)));
      claim("inverse_operation", "coefficient_dropped", rest);
    }
    if (!isZero(beside)) claim("inverse_operation", moved, div(add(other, beside), coefficient));
  }
  return out;
}

const matches = (student: Sides, candidate: Sides): boolean =>
  (sameLinear(student.left, candidate.left) && sameLinear(student.right, candidate.right)) ||
  (sameLinear(student.left, candidate.right) && sameLinear(student.right, candidate.left));

type Form = { sides: Sides; text: string | null };

/** Lines a student could correctly reach from `previous` in about one move. */
function correctForms(previous: Equation, given: Sides, name: string): Form[] {
  const { a, b } = given.left;
  const { a: c, b: d } = given.right;
  const forms: Sides[] = [
    given,
    { left: lin(sub(a, c), b), right: lin(ZERO, d) },
    { left: lin(ZERO, b), right: lin(sub(c, a), d) },
    { left: lin(a, ZERO), right: lin(c, sub(d, b)) },
    { left: lin(a, sub(b, d)), right: lin(c, ZERO) },
    { left: lin(sub(a, c), ZERO), right: lin(ZERO, sub(d, b)) },
    { left: lin(ZERO, sub(b, d)), right: lin(sub(c, a), ZERO) }
  ];
  const bottom = [a, b, c, d].reduce((found, value) => lcm(found, value.d), 1n);
  if (bottom !== 1n) {
    const m = rat(bottom);
    for (const form of [...forms]) {
      forms.push({ left: lin(mul(form.left.a, m), mul(form.left.b, m)), right: lin(mul(form.right.a, m), mul(form.right.b, m)) });
    }
  }
  const named: Form[] = [];
  const plan = solve(previous, name);
  if (plan.ok) {
    for (const step of plan.steps) {
      const sides = equationSides(step.equation);
      if (!sides.ok) break;
      const same = named.findIndex((form) => matches(sides.value, form.sides));
      if (same >= 0) named.splice(same, 1);
      named.push({ sides: sides.value, text: step.after });
      if (!matches(sides.value, given)) break;
    }
  }
  return [...named, ...forms.map((sides) => ({ sides, text: null }))];
}

function slipAgainst(student: Sides, { sides: form, text }: Form, name: string, style: Style): Diagnosis | null {
  for (const candidate of [student, { left: student.right, right: student.left }]) {
    const pairs: [Rational, Rational, boolean][] = [
      [candidate.left.a, form.left.a, true],
      [candidate.left.b, form.left.b, false],
      [candidate.right.a, form.right.a, true],
      [candidate.right.b, form.right.b, false]
    ];
    const different = pairs.filter(([got, want]) => !eq(got, want));
    if (different.length !== 1) continue;
    const [got, want, isVariable] = different[0]!;
    if (isZero(want)) continue;
    const expected = text ?? formatEquation({ left: linearNode(form.left, name, style), right: linearNode(form.right, name, style) });
    const piece = format(termText({ coef: got, x: isVariable }, name, style));
    const focus = isZero(got) ? null : got.n < 0n ? `-${piece}` : piece;
    if (eq(got, neg(want))) {
      return { kind: "sign_error", pattern: "sign_changed_on_a_term", match: "exact", focus, expected };
    }
    return { kind: "arithmetic_slip", pattern: "one_number_miscalculated", match: "exact", focus, expected };
  }
  return null;
}

const isBareVariable = (side: Linear): boolean => eq(side.a, ONE) && isZero(side.b);
const isConstant = (side: Linear): boolean => isZero(side.a);

const claimsAnswer = ({ left, right }: Sides): boolean =>
  (isBareVariable(left) && isConstant(right)) || (isBareVariable(right) && isConstant(left));

const oneMoveFromAnswer = ({ left, right }: Sides): boolean =>
  (isConstant(right) && (isZero(left.b) || eq(left.a, ONE))) || (isConstant(left) && (isZero(right.b) || eq(right.a, ONE)));

/** Every common mistake a student could make on this line, structural ones first. */
function equationCandidates(previous: Equation, given: Sides, name: string, style: Style): EquationCandidate[] {
  const fromSide = (side: "left" | "right"): EquationCandidate[] =>
    sideCandidates(previous[side], name, style).map((candidate) => ({
      kind: candidate.kind,
      pattern: candidate.pattern,
      focus: candidate.focus,
      sides: side === "left" ? { left: candidate.linear, right: given.right } : { left: given.left, right: candidate.linear },
      expected:
        candidate.expected &&
        formatEquation(side === "left" ? { left: candidate.expected, right: previous.right } : { left: previous.left, right: candidate.expected })
    }));
  const sideLevel = [...fromSide("left"), ...fromSide("right")];
  const structural = sideLevel.filter((candidate) => candidate.pattern !== "sign_changed_on_a_term");
  const signFlips = sideLevel.filter((candidate) => candidate.pattern === "sign_changed_on_a_term");
  return [...structural, ...inverseCandidates(given, name, style), ...signFlips];
}

/** Explains a wrong equation line by testing it against the mistakes students commonly make from `previous`. */
export function diagnoseEquation(previous: Equation, current: Equation, name: string): Diagnosis {
  const given = equationSides(previous);
  const student = equationSides(current);
  if (!given.ok || !student.ok) return UNCLASSIFIED;
  const style = styleOf([previous.left, previous.right]);
  const ordered = equationCandidates(previous, given.value, name, style);

  const exact = ordered.find((candidate) => matches(student.value, candidate.sides));
  if (exact) return { kind: exact.kind, pattern: exact.pattern, match: "exact", focus: exact.focus, expected: exact.expected };

  if (claimsAnswer(student.value) && !oneMoveFromAnswer(given.value)) {
    return { ...UNCLASSIFIED, pattern: "wrong_answer_steps_skipped" };
  }
  for (const form of correctForms(previous, given.value, name)) {
    const slip = slipAgainst(student.value, form, name, style);
    if (slip) return slip;
  }

  const solutions = solutionsOfSides(student.value);
  if (solutions.kind === "unique") {
    const consistent = ordered.find((candidate) => sameSolutions(solutionsOfSides(candidate.sides), solutions));
    if (consistent) {
      return { kind: consistent.kind, pattern: consistent.pattern, match: "consistent", focus: consistent.focus, expected: consistent.expected };
    }
  }
  return UNCLASSIFIED;
}

type Replacement = { original: Node; given: Rational };

/** Where `current` has a single number in place of a piece of `previous`. Null when the two do not line up. */
function replacements(previous: Node, current: Node): Replacement[] | null {
  if (isLiteral(current)) {
    const given = evaluate(current);
    return given === null ? null : [{ original: previous, given }];
  }
  if (isLiteral(previous) || previous.kind !== current.kind) return null;
  if (previous.kind === "neg" && current.kind === "neg") return replacements(previous.arg, current.arg);
  if (previous.kind === "num" || previous.kind === "var" || current.kind === "num" || current.kind === "var") return null;
  if (previous.kind === "neg" || current.kind === "neg") return null;
  const left = replacements(previous.left, current.left);
  const right = replacements(previous.right, current.right);
  return left && right ? [...left, ...right] : null;
}

function describeValueMistake(original: Node, given: Rational, name: string, style: Style): Diagnosis {
  const correct = evaluate(original)!;
  const focus = format(original);
  const expected = format(styledNumber(correct, style));
  const known = sideCandidates(original, name, style).find(
    (candidate) => isZero(candidate.linear.a) && eq(candidate.linear.b, given) && candidate.pattern !== "sign_changed_on_a_term"
  );
  if (known) return { kind: known.kind, pattern: known.pattern, match: "exact", focus: known.focus ?? focus, expected };
  if (eq(given, neg(correct))) return { kind: "sign_error", pattern: "result_has_wrong_sign", match: "exact", focus, expected };
  if (isLiteral(original)) return { kind: "arithmetic_slip", pattern: "number_copied_wrong", match: "exact", focus, expected };
  const flipped = sideCandidates(original, name, style).find((candidate) => isZero(candidate.linear.a) && eq(candidate.linear.b, given));
  if (flipped) return { kind: flipped.kind, pattern: flipped.pattern, match: "exact", focus: flipped.focus ?? focus, expected };
  return { kind: "arithmetic_slip", pattern: "one_number_miscalculated", match: "exact", focus, expected };
}

/** Explains a wrong line in a chain of expressions (arithmetic, or simplifying a linear expression). */
export function diagnoseExpression(previous: Node, current: Node, name: string | null): Diagnosis {
  const given = toLinear(previous);
  const student = toLinear(current);
  if (!given.ok || !student.ok) return UNCLASSIFIED;
  const variableName = name ?? "x";
  const style = styleOf([previous]);
  const numeric = variablesIn(previous).size === 0 && variablesIn(current).size === 0;

  if (numeric) {
    const swapped = replacements(previous, current);
    if (swapped) {
      const wrong = swapped.filter((entry) => {
        const value = evaluate(entry.original);
        return value !== null && !eq(value, entry.given);
      });
      if (wrong.length === 1) return describeValueMistake(wrong[0]!.original, wrong[0]!.given, variableName, style);
    }
  }

  const candidates = sideCandidates(previous, variableName, style);
  const ordered = [
    ...candidates.filter((candidate) => candidate.pattern !== "sign_changed_on_a_term"),
    ...candidates.filter((candidate) => candidate.pattern === "sign_changed_on_a_term")
  ];
  const exact = ordered.find((candidate) => sameLinear(candidate.linear, student.value));
  if (exact) {
    return {
      kind: exact.kind,
      pattern: exact.pattern,
      match: "exact",
      focus: exact.focus,
      expected: exact.expected && format(exact.expected)
    };
  }
  if (!numeric) {
    const aDiffers = !eq(given.value.a, student.value.a);
    const bDiffers = !eq(given.value.b, student.value.b);
    if (aDiffers !== bDiffers) {
      const want = aDiffers ? given.value.a : given.value.b;
      const got = aDiffers ? student.value.a : student.value.b;
      const focus = format(termText({ coef: want, x: aDiffers }, variableName, style));
      const expected = format(linearNode(given.value, variableName, style));
      return !isZero(want) && eq(got, neg(want))
        ? { kind: "sign_error", pattern: "sign_changed_on_a_term", match: "exact", focus, expected }
        : { kind: "arithmetic_slip", pattern: "one_number_miscalculated", match: "exact", focus, expected };
    }
  }
  return UNCLASSIFIED;
}

export type Mistake = Pick<Diagnosis, "kind" | "pattern" | "focus"> & { value: Rational };

/** The answers a student would reach by making one common mistake on this line and doing the rest right. */
export function equationMistakes(equation: Equation, name: string): Mistake[] {
  const given = equationSides(equation);
  if (!given.ok) return [];
  return equationCandidates(equation, given.value, name, styleOf([equation.left, equation.right])).flatMap(({ kind, pattern, focus, sides }) => {
    const solutions = solutionsOfSides(sides);
    return solutions.kind === "unique" ? [{ kind, pattern, focus, value: solutions.value }] : [];
  });
}

/** The same for one line of arithmetic. */
export function arithmeticMistakes(node: Node): Mistake[] {
  return sideCandidates(node, "x", styleOf([node]))
    .filter((candidate) => isZero(candidate.linear.a))
    .map(({ kind, pattern, focus, linear }) => ({ kind, pattern, focus, value: linear.b }));
}

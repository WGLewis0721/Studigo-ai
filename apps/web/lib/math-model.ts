import { add, eq, formatDecimal, formatFraction, isInteger, lcm, parseDecimal, rat, type Rational } from "@studigo/math";

/**
 * Code-owned arithmetic pictures. The quantities are parsed and graded here.
 * Nothing in this file asks a model whether an answer is right.
 */
export type MathModel = {
  kind: "number-line" | "fraction-bar" | "area";
  prompt: string;
  labels: string[];
  examples: [string, string];
  answer: number;
};

const FRACTION_SUM = /^(\d)\s*\/\s*(\d)\s*\+\s*(\d)\s*\/\s*(\d)$/;
const DIGIT_SUM = /^(\d)\s*\+\s*(\d)$/;

function normalizePrompt(prompt: string): string {
  return prompt.trim().replace(/[?.!]+$/, "").trim();
}

/** Digits that actually appear, in order, including repeats. Nothing computed. */
function labelsFromPrompt(prompt: string): string[] {
  return prompt.match(/\d/g) ?? [];
}

/** "3/4, which is 0.75". A decimal that never ends is left out instead of being cut short. */
function sumText(sum: Rational): string {
  const decimal = formatDecimal(sum);
  return isInteger(sum) || decimal === null ? formatFraction(sum) : `${formatFraction(sum)}, which is ${decimal}`;
}

function fractionExamples(a: number, b: number, c: number, d: number): [string, string] {
  const common = Number(lcm(BigInt(b), BigInt(d)));
  const first = a * (common / b);
  const second = c * (common / d);
  const worked = `${a}/${b} + ${c}/${d}: ${a}/${b} is ${first}/${common} and ${c}/${d} is ${second}/${common}. ${first}/${common} + ${second}/${common} = ${sumText(rat(first + second, common))}.`;
  const shorter = `${a}/${b} + ${c}/${d}: ${a}/${b} is ${first}/${common}. What is ${first}/${common} + ${second}/${common}?`;
  return [worked, shorter];
}

function additionExamples(a: number, b: number): [string, string] {
  const sum = a + b;
  const worked = `${a} + ${b} on a number line from 0 to ${sum}: start at 0, jump ${a}, then jump ${b}. ${a} + ${b} = ${sum}.`;
  const shorter = `${a} + ${b} on a number line from 0: start at 0, jump ${a}, then jump ${b}. Where do you land?`;
  return [worked, shorter];
}

function exactAnswer(prompt: string): Rational | null {
  const normalized = normalizePrompt(prompt);
  const fractions = normalized.match(FRACTION_SUM);
  if (fractions) {
    const [a, b, c, d] = fractions.slice(1).map(Number);
    return b === 0 || d === 0 ? null : add(rat(a, b), rat(c, d));
  }
  const digits = normalized.match(DIGIT_SUM);
  return digits ? rat(Number(digits[1]) + Number(digits[2])) : null;
}

export function mathModelFromPrompt(prompt: string): MathModel | null {
  const normalized = normalizePrompt(prompt);
  const fractions = normalized.match(FRACTION_SUM);
  if (fractions) {
    const a = Number(fractions[1]);
    const b = Number(fractions[2]);
    const c = Number(fractions[3]);
    const d = Number(fractions[4]);
    if (b === 0 || d === 0) return null;
    return {
      kind: "fraction-bar",
      prompt: normalized,
      labels: labelsFromPrompt(normalized),
      examples: fractionExamples(a, b, c, d),
      answer: (a * d + c * b) / (b * d)
    };
  }

  const digits = normalized.match(DIGIT_SUM);
  if (digits) {
    const a = Number(digits[1]);
    const b = Number(digits[2]);
    return {
      kind: "number-line",
      prompt: normalized,
      labels: labelsFromPrompt(normalized),
      examples: additionExamples(a, b),
      answer: a + b
    };
  }

  return null;
}

/**
 * True only when the response contains the computed value.
 * Fractions may be simplified (3/4) or written as the decimal (0.75).
 */
export function gradeMath(model: MathModel, response: string): boolean {
  const target = exactAnswer(model.prompt);
  if (!target) return false;

  for (const match of response.matchAll(/(?<![0-9])(\d+)\s*\/\s*(\d+)(?![0-9])/g)) {
    const denominator = BigInt(match[2]);
    if (denominator !== 0n && eq(target, rat(BigInt(match[1]), denominator))) return true;
  }

  for (const match of response.matchAll(/(?<![0-9.])(\d*\.\d+|\d+)(?![0-9.])/g)) {
    if (eq(target, parseDecimal(match[1]))) return true;
  }

  return false;
}

/** True when a picture label was not one of the numbers in the prompt. */
export function rejectForeignLabel(model: MathModel, label: string): boolean {
  return !model.labels.includes(label);
}

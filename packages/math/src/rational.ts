/**
 * Exact rational numbers backed by BigInt. Every value is kept in lowest terms
 * with a positive denominator, so two equal numbers always have equal fields.
 * Nothing in this package uses floating point for a mathematical result.
 */
export type Rational = { readonly n: bigint; readonly d: bigint };

function gcd(a: bigint, b: bigint): bigint {
  let x = a < 0n ? -a : a;
  let y = b < 0n ? -b : b;
  while (y !== 0n) {
    [x, y] = [y, x % y];
  }
  return x === 0n ? 1n : x;
}

export function rat(n: bigint | number, d: bigint | number = 1n): Rational {
  const num = BigInt(n);
  const den = BigInt(d);
  if (den === 0n) throw new RangeError("Rational with zero denominator");
  const sign = den < 0n ? -1n : 1n;
  const divisor = gcd(num, den);
  return { n: (sign * num) / divisor, d: (sign * den) / divisor };
}

export const ZERO: Rational = rat(0);
export const ONE: Rational = rat(1);

export const add = (a: Rational, b: Rational): Rational => rat(a.n * b.d + b.n * a.d, a.d * b.d);
export const sub = (a: Rational, b: Rational): Rational => rat(a.n * b.d - b.n * a.d, a.d * b.d);
export const mul = (a: Rational, b: Rational): Rational => rat(a.n * b.n, a.d * b.d);
export const neg = (a: Rational): Rational => ({ n: -a.n, d: a.d });
export const isZero = (a: Rational): boolean => a.n === 0n;
export const isInteger = (a: Rational): boolean => a.d === 1n;
export const eq = (a: Rational, b: Rational): boolean => a.n === b.n && a.d === b.d;
export const sign = (a: Rational): -1 | 0 | 1 => (a.n === 0n ? 0 : a.n < 0n ? -1 : 1);
export const abs = (a: Rational): Rational => (a.n < 0n ? neg(a) : a);

/** Division. The caller must have checked that `b` is not zero. */
export function div(a: Rational, b: Rational): Rational {
  if (b.n === 0n) throw new RangeError("Division by zero");
  return rat(a.n * b.d, a.d * b.n);
}

export function compare(a: Rational, b: Rational): -1 | 0 | 1 {
  const left = a.n * b.d;
  const right = b.n * a.d;
  return left === right ? 0 : left < right ? -1 : 1;
}

export function lcm(a: bigint, b: bigint): bigint {
  const x = a < 0n ? -a : a;
  const y = b < 0n ? -b : b;
  return (x / gcd(x, y)) * y;
}

/** Parses digits with an optional decimal point ("12", "0.75", ".5") exactly. */
export function parseDecimal(text: string): Rational {
  const match = /^(\d*)(?:\.(\d*))?$/.exec(text);
  if (!match || (match[1] === "" && (match[2] ?? "") === "")) throw new SyntaxError(`Not a number: ${text}`);
  const whole = match[1] === "" ? "0" : match[1];
  const fraction = match[2] ?? "";
  return rat(BigInt(whole + fraction), 10n ** BigInt(fraction.length));
}

/** "7", "-3/4". Always lowest terms. */
export function formatFraction(a: Rational): string {
  return a.d === 1n ? a.n.toString() : `${a.n}/${a.d}`;
}

/** "3 1/4", "-2 1/3", "5", "3/4". */
export function formatMixed(a: Rational): string {
  if (a.d === 1n) return a.n.toString();
  const magnitude = a.n < 0n ? -a.n : a.n;
  const whole = magnitude / a.d;
  if (whole === 0n) return formatFraction(a);
  return `${a.n < 0n ? "-" : ""}${whole} ${magnitude % a.d}/${a.d}`;
}

/** The exact decimal form, or null when the decimal expansion does not terminate. */
export function formatDecimal(a: Rational): string | null {
  let rest = a.d;
  let twos = 0;
  let fives = 0;
  while (rest % 2n === 0n) {
    rest /= 2n;
    twos += 1;
  }
  while (rest % 5n === 0n) {
    rest /= 5n;
    fives += 1;
  }
  if (rest !== 1n) return null;
  const places = Math.max(twos, fives);
  const scaled = (a.n * 10n ** BigInt(places)) / a.d;
  const digits = (scaled < 0n ? -scaled : scaled).toString().padStart(places + 1, "0");
  const whole = digits.slice(0, digits.length - places);
  const fraction = digits.slice(digits.length - places);
  return `${scaled < 0n ? "-" : ""}${whole}${places > 0 ? `.${fraction}` : ""}`;
}

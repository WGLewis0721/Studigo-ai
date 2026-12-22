/** The math in a sentence: the longest run without words. Null when there is none. */
export function mathSegment(text: string): string | null {
  const segments = text
    .split(/[A-Za-z]{2,}|[?!:;]|,(?!\d)/)
    .map(trimSegment)
    .filter((segment) => /\d/.test(segment) && /[=+\-−–×*÷/^²³√<>≤≥]/.test(segment));
  return segments.sort((a, b) => b.length - a.length)[0] ?? null;
}

/** Drops a stray word such as "I" or "a" at either end, but keeps a letter that belongs to the math. */
function trimSegment(segment: string): string {
  const start = segment.replace(/^[\s'’.]*(?:[A-Za-z]\s+(?=[\d(]))?/, "");
  const end = start.replace(/[\s.'’]+$/, "");
  return /[=+\-−–×*÷/(]\s*[A-Za-z]$/.test(end) ? end : end.replace(/\s+[A-Za-z]$/, "");
}

const LETTER_TERM = /(^|[^a-z])[a-z]($|[^a-z])/i;
const YEARS = /\b1\d{3}\s*[-–—/]\s*(1\d{3}|\d{2})\b|\b20\d{2}\s*[-–—/]\s*\d{2,4}\b/;

/**
 * Is this text clearly a math problem? Study material is full of things that
 * only look like math (dates, page ranges, scores), so arithmetic needs an
 * operator that prose does not use, or a trailing equals sign.
 */
export function looksLikeProblem(text: string): boolean {
  if (YEARS.test(text)) return false;
  const math = mathSegment(text);
  if (!math) return false;
  if (/=\s*[?_]*\s*$/.test(math)) return true;
  if (math.includes("=")) return LETTER_TERM.test(math);
  return /[+×÷*²³^√]/.test(math);
}

const ASKS_FOR_MATH = /\b(?:solve|simplify|calculate|compute|work out|figure out|help|check|what(?:'s| is)|how (?:do|much))\b/i;

/** The same question for something a student typed. A plain "52 - 17" counts, and so does "what is 1/2 - 1/3". */
export function asksForMath(message: string): boolean {
  const line = message.split(/\r?\n/).find((part) => mathSegment(part) !== null);
  if (!line) return false;
  if (looksLikeProblem(line)) return true;
  if (YEARS.test(line)) return false;
  const math = mathSegment(line)!;
  const subtracts = /[\d)]\s*−\s*[\d(]|[\d)]\s+[-–]\s+[\d(]/.test(math);
  const pure = !/[A-Za-z]{2,}/.test(line);
  return (subtracts || (pure && /^\d+\s*[-–]\s*\d+$/.test(math))) && (pure || ASKS_FOR_MATH.test(line));
}

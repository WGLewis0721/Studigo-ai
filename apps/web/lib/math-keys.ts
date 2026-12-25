/** The math keys phones hide. `back` is how many letters to step back after typing one. */
export type MathKey = { label: string; name: string; insert: string; back?: number };

const KEYS: MathKey[] = [
  { label: "+", name: "plus", insert: " + " },
  { label: "−", name: "minus", insert: " − " },
  { label: "×", name: "times", insert: " × " },
  { label: "÷", name: "divided by", insert: " ÷ " },
  { label: "a⁄b", name: "fraction bar", insert: "/" },
  { label: "( )", name: "parentheses", insert: "()", back: 1 },
  { label: "=", name: "equals", insert: " = " }
];
export const NEW_LINE: MathKey = { label: "", name: "new line", insert: "\n" };

/** Equations get their letter in place of ÷, so the keys stay wide enough for small fingers on a small phone. */
export const mathKeys = (variable: string | null): MathKey[] => variable
  ? [{ label: variable, name: `the letter ${variable}`, insert: variable }, ...KEYS.filter((key) => key.name !== "divided by")]
  : KEYS;

/** What a key types after `before`. A minus at the start of a line is a sign, not a subtraction, so it gets no space. */
export function keyText(key: MathKey, before: string): string {
  const text = key.name === "minus" && /(^|[\n(=+−×÷]\s*)$/.test(before) ? "−" : key.insert;
  return /\s$/.test(before) ? text.replace(/^ /, "") : text;
}

/** The line after a key is pressed, and where the cursor is then. For a field that cannot be told to insert. */
export function pressKey(key: MathKey, value: string, start: number, end: number): { value: string; at: number } {
  const text = keyText(key, value.slice(0, start));
  return { value: value.slice(0, start) + text + value.slice(end), at: start + text.length - (key.back ?? 0) };
}

// The structured part of a math reply. Messages have only a text column, so it
// travels as a fenced block in front of the words, like `studigo-combo`.
// Safe for the browser: no engine and no answers in here.

export type MathLineMark = "ok" | "wrong" | "unclear" | "shown";
/** `note` says why, under a line Studigo wrote. Backticks in it are math. */
export type MathLine = { text: string; mark: MathLineMark; note?: string };
export type MathChip = { label: string; send: string };

export type MathView = {
  v: 1;
  stage: "confirm" | "choose" | "fix" | "work" | "solved" | "unsupported";
  problem: string | null;
  /** "Problem 3", or null for a problem the student typed. */
  label: string | null;
  /** Where it came from: "worksheet.pdf, page 1". Null when it is not from the student's material. */
  source: string | null;
  /** Made by the engine, not taken from the student's material. */
  practice: boolean;
  lines: MathLine[];
  chips: MathChip[];
  /** What just happened, for Studigo's reaction. */
  moment: "step" | "slip" | "solved" | null;
  /** True when the student should type steps next. */
  entry: boolean;
  variable: string | null;
};

const FENCE = /^```studigo-math\n([^\n]*)\n```\n*/;
const STAGES = ["confirm", "choose", "fix", "work", "solved", "unsupported"];
const MOMENTS = ["step", "slip", "solved", null];
const MARKS = ["ok", "wrong", "unclear", "shown"];

export function formatMathMessage(view: MathView, words: string): string {
  return `\`\`\`studigo-math\n${JSON.stringify(view)}\n\`\`\`\n\n${words}`;
}

const text = (value: unknown): value is string => typeof value === "string";
const optional = (value: unknown): value is string | null => value === null || typeof value === "string";

function isView(value: unknown): value is MathView {
  if (!value || typeof value !== "object") return false;
  const view = value as Partial<MathView>;
  return (
    view.v === 1 &&
    STAGES.includes(view.stage as string) &&
    MOMENTS.includes(view.moment as string | null) &&
    optional(view.problem) &&
    optional(view.label) &&
    optional(view.source) &&
    optional(view.variable) &&
    typeof view.practice === "boolean" &&
    typeof view.entry === "boolean" &&
    Array.isArray(view.lines) &&
    view.lines.every((line) => line && text(line.text) && MARKS.includes(line.mark) && (line.note === undefined || text(line.note))) &&
    Array.isArray(view.chips) &&
    view.chips.every((chip) => chip && text(chip.label) && text(chip.send))
  );
}

/** Null when the message is not a math reply. */
export function parseMathMessage(message: string): { view: MathView; words: string } | null {
  const match = message.match(FENCE);
  if (!match) return null;
  try {
    const view: unknown = JSON.parse(match[1]!);
    return isView(view) ? { view, words: message.slice(match[0].length).trim() } : null;
  } catch {
    return null;
  }
}

export type MathPiece =
  | { kind: "text"; text: string }
  | { kind: "fraction"; top: string; bottom: string };

const OPERAND = /^(\d+(?:\.\d+)?[a-z]?|[a-z])/;

/** End index of the operand that starts at `at`, or -1. Reads a parenthesized group or a simple term. */
function operandEnd(source: string, at: number): number {
  if (source[at] !== "(") {
    const match = source.slice(at).match(OPERAND);
    return match ? at + match[0].length : -1;
  }
  let depth = 0;
  for (let i = at; i < source.length; i += 1) {
    if (source[i] === "(") depth += 1;
    else if (source[i] === ")" && (depth -= 1) === 0) return i + 1;
  }
  return -1;
}

const bare = (operand: string): string => (operand.startsWith("(") && operand.endsWith(")") ? operand.slice(1, -1) : operand);
const symbols = (source: string): string => source.replace(/\u2060/g, "").replace(/-/g, "−").replace(/\s*\*\s*/g, " × ");

/**
 * `(2/3)x` needs its parentheses in plain text. Stacked, the bar already shows what belongs together.
 * They stay after a digit or a letter, where `2(1/3)` would turn into the mixed number 2 1/3.
 */
const LONE_FRACTION = /(^|[=+*-]\s*|^\s*)\((\d+\/\d+)\)(?=[a-z])/g;

/** Splits engine text into plain runs and stacked fractions. */
export function mathPieces(written: string): MathPiece[] {
  const source = written.replace(LONE_FRACTION, "$1$2\u2060");
  const pieces: MathPiece[] = [];
  let run = "";
  let at = 0;
  const flush = () => {
    if (run) pieces.push({ kind: "text", text: symbols(run) });
    run = "";
  };
  while (at < source.length) {
    const startsOperand = !/[a-z0-9.]/i.test(source[at - 1] ?? " ") || source[at] === "(";
    const end = startsOperand ? operandEnd(source, at) : -1;
    if (end > 0 && source[end] === "/") {
      const bottomEnd = operandEnd(source, end + 1);
      if (bottomEnd > 0) {
        flush();
        pieces.push({ kind: "fraction", top: symbols(bare(source.slice(at, end))), bottom: symbols(bare(source.slice(end + 1, bottomEnd))) });
        at = bottomEnd;
        continue;
      }
    }
    if (end > 0 && source[at] !== "(") {
      run += source.slice(at, end);
      at = end;
      continue;
    }
    run += source[at];
    at += 1;
  }
  flush();
  return pieces;
}

/** The file and page behind a lettered choice, from a line like "A) `x + 1 = 2` from worksheet.pdf, page 1". */
export function choicePlace(words: string, letter: string): string | null {
  return words.split("\n").find((line) => line.startsWith(`${letter}) `))?.match(/` from (.+)$/)?.[1] ?? null;
}

/** How a screen reader should say it. */
export function spokenMath(source: string): string {
  return mathPieces(source)
    .map((piece, at, all) => {
      if (piece.kind === "text") return speak(piece.text);
      // Out loud, "2 over 3 x" could be either (2/3)x or 2/(3x), so both get said in full.
      const over = piece.bottom.length > 1 && /[a-z]/i.test(piece.bottom) ? "all over" : "over";
      const after = all[at + 1];
      return ` ${speak(piece.top)} ${over} ${speak(piece.bottom)} ${after?.kind === "text" && /^[a-z(]/i.test(after.text) ? "times " : ""}`;
    })
    .join("")
    .replace(/\s+/g, " ")
    .trim();
}

function speak(run: string): string {
  return run
    .replace(/\+/g, " plus ")
    .replace(/(^|[(=+−×÷]\s*)−\s*(?=[\d(a-z]|$)/g, "$1 negative ")
    .replace(/−/g, " minus ")
    .replace(/×/g, " times ")
    .replace(/÷/g, " divided by ")
    .replace(/=/g, " equals ")
    .replace(/(\d)([a-z(])/g, "$1 $2")
    .replace(/\(/g, " open parenthesis ")
    .replace(/\)/g, " close parenthesis ");
}

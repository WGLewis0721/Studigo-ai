// The wording of math practice questions. Questions are saved as plain words,
// so prints and read-aloud need nothing special, and the screen finds the math
// again to draw it. Safe for the browser: no engine and no answers in here.

export type MathAsk = {
  lead: string;
  math: string;
  /** What stands in front of the blank, such as "x =". Null when there is no blank. */
  blank: string | null;
  /** The value a true-or-false question claims. */
  claim: string | null;
};

const BLANK = "____";
const SOLVE = /^(Solve for ([a-z]):) (.+?)(?:\. \2 = ____)?$/;
const WORK_OUT = /^(Work out:) (.+?)(?: = ____)?$/;
const CLAIM_SOLVE = /^(True or false\?) ([a-z] = -?[\d./ ]+) solves (.+)\.$/;
const CLAIM_WORK_OUT = /^(True or false\?) (.+) = (-?[\d./ ]+)$/;

export const askSolve = (math: string, variable: string, blank: boolean): string =>
  `Solve for ${variable}: ${math}${blank ? `. ${variable} = ${BLANK}` : ""}`;
export const askWorkOut = (math: string, blank: boolean): string => `Work out: ${math}${blank ? ` = ${BLANK}` : ""}`;
export const claimSolve = (math: string, claim: string): string => `True or false? ${claim} solves ${math}.`;
export const claimWorkOut = (math: string, claim: string): string => `True or false? ${math} = ${claim}`;

/** The type of problem, whatever its numbers: "3x + 5 = 20" and "7x + 2 = 9" are both "#x + # = #". */
export const mathShape = (math: string): string => math.replace(/\d+(?:\.\d+)?/g, "#").replace(/\s+/g, "");

export type MathStep = { word: string; math: string };
const STEP = /(?:^|\s)(Start with|First|Then|So) (.+?)\.(?=\s|$)/g;

/** The worked answer as steps to draw, and whatever is said after them. Null when it is not one. */
export function readMathSteps(explanation: string): { steps: MathStep[]; note: string } | null {
  const found = [...explanation.matchAll(STEP)];
  const last = found.at(-1);
  if (!last || found[0]!.index !== 0) return null;
  return { steps: found.map((match) => ({ word: match[1]!, math: match[2]! })), note: explanation.slice(last.index + last[0].length).trim() };
}

/** Null for every question that is not one of ours. */
export function readMathAsk(prompt: string): MathAsk | null {
  const solve = prompt.match(SOLVE);
  if (solve) return { lead: solve[1]!, math: solve[3]!, blank: prompt.endsWith(BLANK) ? `${solve[2]} =` : null, claim: null };
  const work = prompt.match(WORK_OUT);
  if (work) return { lead: work[1]!, math: work[2]!, blank: prompt.endsWith(BLANK) ? "=" : null, claim: null };
  const solves = prompt.match(CLAIM_SOLVE);
  if (solves) return { lead: solves[1]!, math: solves[3]!, blank: null, claim: solves[2]! };
  const equals = prompt.match(CLAIM_WORK_OUT);
  return equals ? { lead: equals[1]!, math: equals[2]!, blank: null, claim: equals[3]! } : null;
}

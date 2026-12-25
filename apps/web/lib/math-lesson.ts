import { checkWork, evaluateSteps, likelySlips, readProblem, relatedProblem, solve, type Diagnosis, type Problem } from "@studigo/math";
import { arithmeticWords, goalWords, pick, ruleWords, slipWhy } from "./math-coach-words";
import { answerable } from "./math-practice";

// ---------------------------------------------------------------------------
// The math part of a lesson: Studigo works one problem while the student
// watches, then they work one like it together. The engine makes the problems,
// every line, every wrong option and the reason it is wrong.
// ---------------------------------------------------------------------------

export type LessonChoice = {
  line: string;
  /** Why this line is wrong. Null on the right one. */
  why: string | null;
};
export type LessonMove = {
  /** The move, as he would say it. Math is in backticks. */
  say: string;
  why: string;
  /** The line it leads to. */
  line: string;
  /** Lines to choose from when the student does this move. Empty when he does it himself. */
  choices: LessonChoice[];
};
export type WorkedProblem = { goal: string; start: string; moves: LessonMove[] };
export type MathLesson = {
  /** The problem on the student's page that these are like. */
  like: { number: number; page: number | null };
  watch: WorkedProblem;
  together: WorkedProblem;
};

type Move = { say: string; why: string; before: string; after: string; ask: boolean; slip?: string };

const pretty = (math: string): string => math.replace(/\s*\*\s*/g, " × ");
const same = (a: string, b: string): boolean => a.replace(/\s+/g, "") === b.replace(/\s+/g, "");
const MOST_MOVES = 5;
const LEADING_MINUS = /(^|[=(])\s*-/;

function movesOf(problem: Problem): Move[] {
  if (problem.kind === "equation") {
    const plan = solve(problem.equation, problem.variable);
    if (!plan.ok || plan.outcome.kind !== "unique") return [];
    return plan.steps.map((step) => {
      const words = ruleWords(step.rule, step.operand, problem.variable);
      return { say: words.name, why: words.because.simpler, before: step.before, after: step.after, ask: step.rule !== "swap_sides" };
    });
  }
  if (problem.kind !== "arithmetic") return [];
  const work = evaluateSteps(problem.node);
  if (!work.ok) return [];
  return work.steps.flatMap((step, at): Move[] => {
    const words = arithmeticWords(step, at === work.steps.length - 1);
    const move = { say: words.name, why: words.because.simpler, before: step.before, after: step.after, ask: true };
    if (!step.rewritten || !step.focus.includes("/") || !step.before.includes(step.focus)) return [move];
    // Two fractions with different bottoms are two moves: make the pieces match, then count them.
    const matched = step.before.replace(step.focus, step.rewritten), tops = step.focus.match(/\d+(?=\/)/g) ?? [];
    return [
      { ...move, after: matched, slip: /\d \d+\//.test(step.focus) ? undefined : step.before.replace(step.focus, step.rewritten.replace(/\d+(?=\/)/g, () => tops.shift() ?? "1")) },
      { say: `Now the pieces match. ${step.operation === "subtract" ? "Subtract" : "Add"} the top numbers.`, why: "The bottom number is the size of a piece, so it stays.", before: matched, after: step.after, ask: true }
    ];
  });
}

/** Each number in the line, changed for one a student could get from the numbers in front of them. */
function nearLines(before: string, after: string): string[] {
  const seen = [...new Set((before.match(/\d+/g) ?? []).map(Number))];
  const pairs = seen.flatMap((a) => seen.flatMap((b) => a === b ? [] : [a + b, a - b, a * b, ...(b > 0 && a % b === 0 ? [a / b] : [])]));
  const values = [...new Set([...pairs.filter((value) => value > 0), ...seen])];
  const lines: string[] = [];
  for (const spot of after.matchAll(/\d+/g)) {
    const right = Number(spot[0]);
    const put = (text: string) => lines.push(after.slice(0, spot.index) + text + after.slice(spot.index + spot[0].length));
    const near = [...new Set([...values, right + 1, right - 1])].sort((a, b) => Math.abs(a - right) - Math.abs(b - right));
    for (const value of near) if (value > 0 && value !== right && value <= right * 10 + 20) put(String(value));
  }
  for (const spot of after.matchAll(/ ([+-]) /g)) lines.push(`${after.slice(0, spot.index)} ${spot[1] === "+" ? "-" : "+"} ${after.slice(spot.index + 3)}`);
  return lines;
}

/** Up to two wrong lines, each a different slip, each proved wrong by the engine and each with its own reason. */
function wrongLines(move: Move): LessonChoice[] {
  const read = readProblem(move.before);
  if (read.status !== "ok") return [];
  const problem = read.problem;
  const finished = problem.kind === "equation" ? new RegExp(`^${problem.variable} = `).test(move.after) : /^-?[\d./ ]+$/.test(move.after);
  const slips = finished ? likelySlips(problem).map(({ answer }) => {
    const value = /\d\.\d/.test(move.before) && answer.decimal ? answer.decimal : answer.fraction;
    return problem.kind === "equation" ? `${problem.variable} = ${value}` : value;
  }) : [];
  const found: Array<{ line: string; diagnosis: Diagnosis; rank: number }> = [];
  for (const line of [...(move.slip ? [move.slip] : []), ...slips, ...nearLines(move.before, move.after)]) {
    if (/\b1[a-z]/i.test(line) || same(line, move.after) || found.some((other) => same(other.line, line))) continue;
    const verdict = checkWork(problem, [line]).lines[0];
    if (verdict?.status !== "invalid" || verdict.rounded) continue;
    let diagnosis = verdict.diagnosis;
    // Halfway through, the engine only sees what a line adds up to, and two slips can add up to the same thing.
    // The line itself says which one it was.
    if (!finished && diagnosis.kind === "fraction_operation" && line !== move.slip) {
      const signs = (text: string) => text.replace(/[+-]/g, "±");
      diagnosis = same(signs(line), signs(move.after)) ? { ...diagnosis, kind: "sign_error", pattern: "sign_changed_on_a_term" } : { ...diagnosis, kind: "arithmetic_slip", pattern: "one_number_miscalculated" };
    }
    const { kind, match } = diagnosis;
    // The fraction reasons are about pieces. 24/4 is just six.
    if (kind === "fraction_operation" && ![...move.before.matchAll(/(\d+)\/(\d+)/g)].some(([, top, bottom]) => Number(top) % Number(bottom) !== 0)) continue;
    // A slip with a name teaches something. A number that is merely off fills in when there is nothing better.
    found.push({ line, diagnosis, rank: kind === "unclassified" ? 3 : kind === "arithmetic_slip" ? 2 : match === "exact" ? 0 : 1 });
  }
  // An option that stands out gives the answer away: the only fraction, the only minus, or a number far too big.
  const largest = (line: string) => Math.max(0, ...(line.match(/\d+/g) ?? []).map(Number));
  const odd = (line: string) => Number(/\d\/\d/.test(line) && !/\d\/\d/.test(move.after)) + Number(LEADING_MINUS.test(line) && !LEADING_MINUS.test(move.after) && !LEADING_MINUS.test(move.before))
    + Number(largest(line) > 3 * Math.max(largest(move.after), largest(move.before)));
  const ranked = found.map((entry, at) => ({ ...entry, at })).filter(({ rank }) => rank < 3).sort((a, b) => odd(a.line) - odd(b.line) || a.rank - b.rank || a.at - b.at);
  const chosen: typeof ranked = [];
  for (const fresh of [true, false]) {
    for (const entry of ranked) {
      if (chosen.length < 2 && !chosen.includes(entry) && (!fresh || !chosen.some((other) => other.diagnosis.pattern === entry.diagnosis.pattern))) chosen.push(entry);
    }
  }
  const divided = /^-?[a-z]\/\d+ =/i.test(move.before);
  return chosen.map(({ line, diagnosis }) => ({
    line: pretty(line), why: divided && diagnosis.pattern === "wrong_inverse_of_coefficient" ? "The letter is being divided. Undo that with times." : slipWhy(diagnosis, "simpler")
  }));
}

function worked(problem: Problem, seed: string | null): WorkedProblem | null {
  const moves = movesOf(problem);
  if (!moves.length || moves.length > MOST_MOVES) return null;
  return {
    goal: goalWords(problem.kind, problem.kind === "equation" ? problem.variable : null, "simpler"),
    start: pretty(problem.text),
    moves: moves.map((move, at) => {
      const wrong = seed !== null && move.ask ? wrongLines(move) : [];
      const spot = Number(pick(["0", "1", "2"].slice(0, wrong.length + 1), `${seed}:${at}:${move.after}`));
      return {
        say: pretty(move.say), why: pretty(move.why), line: pretty(move.after),
        choices: wrong.length ? [...wrong.slice(0, spot), { line: pretty(move.after), why: null }, ...wrong.slice(spot)] : []
      };
    })
  };
}

/** How many lines open with a minus or have one right after "=": the harder ones to follow. */
const rough = ({ start, moves }: WorkedProblem): number => [start, ...moves.map((move) => move.line)].filter((line) => LEADING_MINUS.test(line)).length;

/** The easiest to follow of a few problems like the printed one. */
function tidiest(problem: Problem, seed: string, avoid: string[], ask: string | null): { work: WorkedProblem; text: string } | null {
  const made = [0, 1, 2, 3].flatMap((round) => {
    const next = relatedProblem(problem, { seed: `${seed}:${round}`, avoid }), work = next && worked(next, ask);
    return next && work ? [{ work, text: next.text }] : [];
  });
  return made.sort((a, b) => rough(a.work) - rough(b.work))[0] ?? null;
}

/**
 * Two new problems like one on the student's pages. Never the printed one itself: that may be tonight's homework.
 * Null when the pages have no problem the engine can teach this way.
 */
export function mathLesson(printed: Array<{ problem: Problem; number: number; page: number | null }>, seed: string): MathLesson | null {
  const texts = printed.map(({ problem }) => problem.text);
  let backup: MathLesson | null = null;
  for (const { problem, number, page } of printed.filter((entry) => answerable(entry.problem)).slice(0, 12)) {
    const first = tidiest(problem, `${seed}:watch`, texts, null);
    const second = first && tidiest(problem, `${seed}:together`, [...texts, first.text], seed);
    if (!second || !second.work.moves.some((move) => move.choices.length)) continue;
    const watch = first.work, together = second.work;
    const lesson = { like: { number, page }, watch, together };
    if (watch.moves.length >= 2 && watch.moves.length <= 4 && together.moves.length <= 4) return lesson;
    backup ??= lesson;
  }
  return backup;
}

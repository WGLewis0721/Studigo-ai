import { checkWork, evaluateSteps, likelySlips, readProblem, relatedProblem, solve, type ArithmeticStep, type Diagnosis, type Problem, type RuleId } from "@studigo/math";
import { arithmeticWords, goalWords, pick, ruleWords, slipWhy } from "./math-coach-words";
import { answerable } from "./math-practice";

// ---------------------------------------------------------------------------
// The math part of a lesson: Studigo works one problem while the student
// watches, then they work one like it together. The engine makes the problems
// and proves every line right and every wrong option wrong. A wrong option is
// made from a slip students make, and its reason is about that slip.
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
export type WorkedProblem = {
  goal: string;
  start: string;
  moves: LessonMove[];
  /** The answer put back into the first line. Null when there is no letter, or the answer is not a whole number. */
  check: string | null;
};
export type MathLesson = {
  /** The problem on the student's page that these are like. */
  like: { number: number; page: number | null };
  watch: WorkedProblem;
  together: WorkedProblem;
};

type Slip = { line: string; why: string };
type Move = {
  say: string; why: string; before: string; after: string;
  slips?: Slip[];
  /** An equation move, and what it works with. */
  rule?: RuleId; operand?: string | null;
  /** The piece of an arithmetic line this move works out. */
  focus?: string;
};

const MOST_MOVES = 5;
const LEADING_MINUS = /(^|[=(])\s*-/;
const pretty = (math: string): string => math.replace(/\s*\*\s*/g, " × ");
const same = (a: string, b: string): boolean => a.replace(/\s+/g, "") === b.replace(/\s+/g, "");

const FLIPPED = "A plus turned into a minus, or a minus turned into a plus.";
const COPIED = "A number changed when it moved to the next line.";
const SLIPPED = "Good idea, right move. One number came out wrong.";
const again = (sum: string): string => `Work out \`${sum}\` again.`;

// ---- Fractions, one idea at a time ----------------------------------------

type Term = { text: string; whole: number; top: number; bottom: number; kind: "whole" | "fraction" | "mixed" };
const TERM = String.raw`(?:(\d+) )?(\d+)\/(\d+)|(\d+)`;
const FRACTION_WORK = new RegExp(`^(${TERM}) ([-+*÷]) (${TERM})$`);

function term([text, whole, top, bottom, plain]: Array<string | undefined>): Term {
  if (plain) return { text: text!, whole: 0, top: Number(plain), bottom: 1, kind: "whole" };
  return { text: text!, whole: Number(whole ?? 0), top: Number(whole ?? 0) * Number(bottom) + Number(top), bottom: Number(bottom), kind: whole ? "mixed" : "fraction" };
}
const over = (top: number, bottom: number): string => `${top}/${bottom}`;
const divide = (a: number, b: number): number => b ? divide(b, a % b) : a;

/** Null when the line is not two numbers with a fraction among them. */
function fractionMoves(step: ArithmeticStep): Move[] | null {
  const read = step.before === step.focus ? FRACTION_WORK.exec(step.focus) : null;
  if (!read) return null;
  const a = term(read.slice(1, 6)), op = read[6]!, b = term(read.slice(7, 12)), terms = [a, b];
  if (terms.every(({ kind }) => kind === "whole")) return null;
  const moves: Move[] = [];
  let line = step.before;
  const add = (move: Omit<Move, "before">) => { moves.push({ ...move, before: line }); line = move.after; };
  const both = (write: (part: Term) => string, sign = op) => `${write(a)} ${sign} ${write(b)}`;

  // 12/4 on a page of adding is a division, not pieces.
  if (terms.every(({ kind, top, bottom }) => kind !== "mixed" && top % bottom === 0)) {
    const first = terms.find(({ kind }) => kind === "fraction")!, count = (part: Term) => String(part.top / part.bottom);
    if (op !== "+" && op !== "-") return null;
    add({ say: `Do \`${first.text}\` first.`, why: "Times and divide go before plus and minus.", after: both(count), focus: first.text });
    add({ say: `Work out \`${line}\`.`, why: "Only one thing left to work out.", after: step.after, focus: line });
    return moves;
  }

  const mixed = terms.filter(({ kind }) => kind === "mixed");
  const plain = (part: Term) => part.kind === "whole" ? part.text : over(part.top, part.bottom);
  if (mixed.length) {
    add({
      say: mixed.length > 1 ? "Make each mixed number one fraction." : `Make \`${mixed[0]!.text}\` one fraction.`,
      why: "Count all the pieces, even the ones in the whole number.",
      after: both(plain),
      slips: [
        { line: both((part) => part.kind === "mixed" ? over(part.whole + part.top - part.whole * part.bottom, part.bottom) : part.text), why: "Times the whole number by the bottom first. Then add the top." },
        { line: both((part) => part.kind === "mixed" ? over(part.whole * part.bottom, part.bottom) : part.text), why: "You counted the wholes. Now add the pieces on top too." }
      ]
    });
  }

  let top: number, bottom: number;
  if (op === "+" || op === "-") {
    bottom = (a.bottom * b.bottom) / divide(a.bottom, b.bottom);
    const scaled = (part: Term) => part.top * (bottom / part.bottom);
    if (a.bottom !== b.bottom) {
      add({
        say: `Rewrite both so the bottom number is \`${bottom}\`.`, why: "Pieces have to be the same size before you count them.",
        after: both((part) => over(scaled(part), bottom)),
        slips: [
          { line: both((part) => over(part.top, bottom)), why: "The new bottom number is good. The top numbers have to change too." },
          { line: both((part) => over(part.top + bottom - part.bottom, bottom)), why: "That's plus. Multiply the top by the same number as the bottom." }
        ]
      });
    }
    const sum = `${scaled(a)} ${op} ${scaled(b)}`, other = Math.abs(op === "+" ? scaled(a) - scaled(b) : scaled(a) + scaled(b));
    top = op === "+" ? scaled(a) + scaled(b) : scaled(a) - scaled(b);
    if (top <= 0) return null;
    add({
      say: `${moves.length ? "Now the pieces match." : "The pieces already match."} ${op === "+" ? "Add" : "Subtract"} the top numbers.`, why: "The bottom number is the size of a piece, so it stays.",
      after: over(top, bottom),
      slips: [
        { line: over(top, bottom * 2), why: "The bottom number is the size of a piece. It stays the same." },
        ...(other ? [{ line: over(other, bottom), why: op === "+" ? "That's minus. This one is plus." : "That's plus. This one is minus." }] : []),
        { line: over(top + 1, bottom), why: again(sum) }
      ]
    });
  } else {
    let second = b;
    if (op === "÷") {
      second = { ...b, top: b.bottom, bottom: b.top, kind: "fraction" };
      add({
        say: "Flip the second number, and change ÷ to ×.", why: "Dividing by a number is the same as times its flip.",
        after: `${plain(a)} * ${over(second.top, second.bottom)}`,
        slips: [
          { line: `${over(a.bottom, a.top)} * ${plain(b)}`, why: "You flipped the first one. Flip the second one." },
          { line: `${plain(a)} * ${plain(b)}`, why: "The sign is right. Now flip the second one too." }
        ]
      });
    }
    top = a.top * second.top; bottom = a.bottom * second.bottom;
    const wholes = [a, second].filter(({ kind }) => kind === "whole");
    add(wholes.length ? {
      say: `Multiply the top by \`${wholes[0]!.top}\`.`, why: "You get more pieces. Each piece stays the same size.",
      after: over(top, bottom),
      slips: [
        { line: over(top, bottom * wholes[0]!.top), why: "Only the top grows. The pieces stay the same size." },
        { line: over(a.top + second.top, bottom), why: "That's plus. This one is times." }
      ]
    } : {
      say: "Multiply top with top, and bottom with bottom.", why: "For times, you go straight across.",
      after: over(top, bottom),
      slips: [
        { line: over(a.top * second.bottom, a.bottom * second.top), why: "That's corner to corner. For times, go straight across." },
        { line: over(a.top + second.top, a.bottom + second.bottom), why: "That's plus. This one is times." }
      ]
    });
  }

  if (!same(line, step.after)) {
    const done = /^(?:(\d+) )?(\d+)\/(\d+)$/.exec(step.after), fits = `Count how many \`${bottom}\`s fit in \`${top}\`.`, wholes = Math.floor(top / bottom);
    const say = "Make it as simple as you can.";
    if (!done) add({ say, why: `\`${bottom}\` pieces make one whole.`, after: step.after, slips: [{ line: String(wholes + 1), why: fits }, { line: String(top - bottom), why: "That's minus. Share them into wholes instead." }] });
    else if (done[1]) {
      const [left, size] = [Number(done[2]), Number(done[3])];
      add({ say, why: `\`${bottom}\` pieces make one whole.`, after: step.after, slips: [{ line: `${wholes + 1} ${over(left, size)}`, why: fits }, { line: `${wholes} ${over(size - left, size)}`, why: "The pieces left over go on top." }] });
    } else add({
      say, why: "Fewer, bigger pieces. It's the same amount.", after: step.after,
      slips: [{ line: over(Number(done[2]), bottom), why: "The top got smaller. The bottom has to as well." }, { line: over(top, Number(done[3])), why: "The bottom got smaller. The top has to as well." }]
    });
  }
  return moves;
}

// ---- Every other move -----------------------------------------------------

/** The right numbers with the wrong sign between them. */
function wrongSign({ before, focus }: ArithmeticStep): Slip[] {
  const read = /^([\d.]+) ([-+*÷]) ([\d.]+)$/.exec(focus);
  if (!read) return [];
  const [a, sign, b] = [Number(read[1]), read[2]!, Number(read[3])];
  const [value, did, asked] = sign === "+" ? [Math.abs(a - b), "minus", "plus"] : sign === "-" ? [a + b, "plus", "minus"] : sign === "*" ? [a + b, "plus", "times"] : [a * b, "times", "divide"];
  const line = before.replace(before.includes(`(${focus})`) ? `(${focus})` : focus, String(Math.round(value * 1e6) / 1e6));
  return [{ line, why: `That's ${did}. This one is ${asked}.` }];
}

/** The classic slips with the order of a line: going left to right, and forgetting the parentheses. */
function orderSlips({ before, focus }: ArithmeticStep): Slip[] {
  const flat = /^(\d+) ([-+]) (\d+) (\*) (\d+)$/.exec(before), grouped = /^(\d+) \* \((\d+) ([-+]) (\d+)\)$/.exec(before);
  const [, x, sign, y, , z] = flat ?? [];
  if (flat && same(focus, `${y} * ${z}`)) return [{ line: `${sign === "+" ? Number(x) + Number(y) : Number(x) - Number(y)} * ${z}`, why: sign === "+" ? "Times goes before plus." : "Times goes before minus." }];
  return grouped ? [{ line: `${Number(grouped[1]) * Number(grouped[2])} ${grouped[3]} ${grouped[4]}`, why: "The parentheses go first." }] : [];
}

/** Which kinds of terms this move joins, so he never talks about letters when only numbers move. */
function joinWords(before: string, after: string, variable: string): Pick<Move, "say" | "why"> {
  const ends = after.split("="), side = before.split("=").find((part, at) => !same(part, ends[at] ?? "")) ?? before;
  const letters = side.split(variable).length - 1, plain = side.trim().split(/ [-+] /).filter((part) => !part.includes(variable)).length;
  const why = "Only the same kind of thing can join up.";
  if (letters < 2) return { say: "Put the plain numbers together.", why };
  return { say: plain < 2 ? `Put the \`${variable}\`'s together.` : `Put the \`${variable}\`'s together. Then the plain numbers.`, why };
}

function movesOf(problem: Problem): Move[] {
  if (problem.kind === "equation") {
    const plan = solve(problem.equation, problem.variable);
    if (!plan.ok || plan.outcome.kind !== "unique") return [];
    return plan.steps.map(({ rule, operand, before, after }) => {
      const words = ruleWords(rule, operand, problem.variable);
      return { say: words.name, why: words.because.simpler, ...(rule === "combine_like_terms" ? joinWords(before, after, problem.variable) : {}), before, after, rule, operand };
    });
  }
  if (problem.kind !== "arithmetic") return [];
  const work = evaluateSteps(problem.node);
  if (!work.ok) return [];
  return work.steps.flatMap((step, at): Move[] => {
    const words = arithmeticWords(step, at === work.steps.length - 1);
    return fractionMoves(step) ?? [{ say: words.name, why: words.because.simpler, before: step.before, after: step.after, focus: step.focus, slips: [...orderSlips(step), ...wrongSign(step)] }];
  });
}

/** The line with one sign or one number changed: `was` is the right number, `now` the wrong one. */
type Change = { line: string; was: number; now: number } | { line: string; was?: undefined };

/** Each number in the line, changed for one a student could get from the numbers in front of them. */
function nearLines({ before, after, operand }: Move): Change[] {
  const seen = [...new Set((`${before} ${operand ?? ""}`.match(/\d+/g) ?? []).map(Number))];
  const pairs = seen.flatMap((a) => seen.flatMap((b) => a === b ? [] : [a + b, a - b, a * b, ...(b > 0 && a % b === 0 ? [a / b] : [])]));
  const lines: Change[] = [];
  for (const spot of after.matchAll(/\d+/g)) {
    const was = Number(spot[0]);
    const near = [...new Set([...pairs, ...seen, was + 1, was - 1])].filter((now) => now > 0 && now !== was && now <= was * 10 + 20).sort((a, b) => Math.abs(a - was) - Math.abs(b - was));
    for (const now of near) lines.push({ line: after.slice(0, spot.index) + now + after.slice(spot.index + spot[0].length), was, now });
  }
  for (const spot of after.matchAll(/ ([+-]) /g)) lines.push({ line: `${after.slice(0, spot.index)} ${spot[1] === "+" ? "-" : "+"} ${after.slice(spot.index + 3)}` });
  return lines;
}

const BOTH_SIDES: Partial<Record<RuleId, (operand: string) => string>> = {
  add_both_sides: (operand) => `You took \`${operand}\` away. Add it instead.`,
  subtract_both_sides: (operand) => `You added \`${operand}\`. Take it away instead.`,
  multiply_both_sides: () => "The letter is being divided. Undo that with times.",
  divide_both_sides: () => "The number in front means times. Undo it with divide."
};

/**
 * What went wrong on a changed line, and how good a lesson it is (0 is best). On a move done to both sides the engine
 * knows the slip. On any other, two slips can add up to the same thing, so the change itself says which one it was.
 */
function reason(move: Move, change: Change | null, { kind, pattern, match }: Diagnosis, opposite = false): { why: string; rank: number } | null {
  const undo = move.rule && BOTH_SIDES[move.rule];
  if (undo) {
    if (opposite) return { why: "The number is right. The sign is not.", rank: 0 };
    if (pattern === "operation_on_one_side_only") return { why: "You did that to one side only. Do it to both.", rank: 0 };
    if (pattern === "term_moved_without_changing_sign" || pattern === "wrong_inverse_of_coefficient") return { why: undo(move.operand ?? ""), rank: 0 };
    if (kind === "unclassified") return null;
    if (kind === "arithmetic_slip" || (kind === "sign_error" && pattern !== "result_has_wrong_sign" && change?.was !== undefined)) return { why: SLIPPED, rank: 3 };
    return { why: slipWhy({ kind, pattern, match, focus: null, expected: null }, "simpler"), rank: match === "exact" ? 1 : 2 };
  }
  if (!change) return null;
  if (change.was === undefined) return { why: FLIPPED, rank: 1 };
  const { was, now } = change, from = (`${move.before} ${move.rule === "clear_fractions" ? move.operand : ""}`.match(/\d+/g) ?? []).map(Number);
  if (move.rule === "distribute" || move.rule === "clear_fractions") {
    const [a, b] = from.flatMap((x, at) => from.flatMap((y, other) => at < other && x > 1 && y > 1 && x * y === was ? [[x, y]] : []))[0] ?? [];
    if (!a || !b) return { why: SLIPPED, rank: 3 };
    if (now !== a && now !== b) return { why: again(`${a} * ${b}`), rank: 2 };
    return { why: move.rule === "distribute" ? "The number in front goes to everyone inside. Nobody gets left out." : `Everyone gets multiplied by \`${move.operand}\`. Nobody gets left out.`, rank: 0 };
  }
  if (move.focus) return from.includes(was) && !/^-?[\d.]+$/.test(move.after) ? { why: COPIED, rank: 4 } : { why: again(move.focus), rank: 2 };
  return { why: SLIPPED, rank: 3 };
}

/** Up to two wrong lines, each a different slip, each proved wrong by the engine and each with its own reason. */
function wrongLines(move: Move): LessonChoice[] {
  const read = readProblem(move.before);
  if (read.status !== "ok" || move.rule === "swap_sides") return [];
  const problem = read.problem, found: Array<Slip & { rank: number }> = [];
  const consider = (line: string, say: (diagnosis: Diagnosis) => { why: string; rank: number } | null) => {
    if (/\b1[a-z]/i.test(line) || same(line, move.after) || found.some((other) => same(other.line, line))) return;
    const verdict = checkWork(problem, [line]).lines[0];
    const said = verdict?.status === "invalid" && !verdict.rounded ? say(verdict.diagnosis) : null;
    if (said) found.push({ line, ...said });
  };
  move.slips?.forEach(({ line, why }, at) => consider(line, () => ({ why, rank: at / 10 })));
  const last = problem.kind === "equation" && move.after.startsWith(`${problem.variable} = `);
  const right = move.after.split("= ").at(-1)!;
  if (last) for (const { answer } of likelySlips(problem)) consider(`${problem.variable} = ${answer.fraction}`, (diagnosis) => reason(move, null, diagnosis, same(`-${answer.fraction}`, right) || same(answer.fraction, `-${right}`)));
  // The fraction moves bring their own slips. Any other number there would be a guess.
  if (!move.slips || move.focus) for (const change of nearLines(move)) consider(change.line, (diagnosis) => reason(move, change, diagnosis));

  // An option that stands out gives the answer away: the only fraction, the only minus, or a number far too big.
  const largest = (line: string) => Math.max(0, ...(line.match(/\d+/g) ?? []).map(Number));
  const odd = ({ line }: Slip) => Number(/\d\/\d/.test(line) && !/\d\/\d/.test(move.after)) + Number(LEADING_MINUS.test(line) && !LEADING_MINUS.test(move.after) && !LEADING_MINUS.test(move.before))
    + Number(largest(line) > 3 * Math.max(largest(move.after), largest(move.before)));
  const ranked = found.map((slip, at) => ({ ...slip, at })).sort((a, b) => odd(a) - odd(b) || a.rank - b.rank || a.at - b.at), chosen: typeof ranked = [];
  for (const fresh of [true, false]) {
    for (const slip of ranked) if (chosen.length < 2 && !chosen.includes(slip) && (!fresh || !chosen.some(({ why }) => why === slip.why))) chosen.push(slip);
  }
  return chosen.map(({ line, why }) => ({ line: pretty(line), why: pretty(why) }));
}

function answerCheck(problem: Problem, last: string): string | null {
  const answer = problem.kind === "equation" ? new RegExp(`^${problem.variable} = (-?\\d+)$`).exec(last)?.[1] : undefined;
  if (problem.kind !== "equation" || !answer) return null;
  const value = answer.startsWith("-") ? `(${answer})` : answer;
  return pretty(problem.text.replace(new RegExp(`(\\d|\\))?${problem.variable}`, "g"), (_, front?: string) => front ? `${front} * ${value}` : value));
}

function worked(problem: Problem, seed: string | null): WorkedProblem | null {
  const moves = movesOf(problem);
  if (!moves.length || moves.length > MOST_MOVES) return null;
  return {
    goal: goalWords(problem.kind, problem.kind === "equation" ? problem.variable : null, "simpler"),
    start: pretty(problem.text),
    check: answerCheck(problem, moves.at(-1)!.after),
    moves: moves.map((move, at) => {
      const wrong = seed === null ? [] : wrongLines(move);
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
  const made = [0, 1, 2, 3, 4, 5].flatMap((round) => {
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

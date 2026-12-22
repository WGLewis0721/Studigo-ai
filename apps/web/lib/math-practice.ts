import type { QuestionKind } from "@studigo/ai";
import { checkWork, evaluateSteps, likelySlips, problemAnswer, readProblem, relatedProblem, solve, type Answer, type LikelySlip, type Problem } from "@studigo/math";
import { looksLikeProblem, mathSegment } from "./math-segment";
import { KIND_NAMES, pick, slipNext, slipWhy } from "./math-coach-words";
import { askSolve, askWorkOut, claimSolve, claimWorkOut, readMathAsk } from "./math-question";

// ---------------------------------------------------------------------------
// Math questions for quizzes and tests. The engine works out every answer, the
// wrong options are mistakes students really make, and the engine grades.
// ---------------------------------------------------------------------------

export type MathQuestion = {
  kind: QuestionKind;
  prompt: string;
  choices: string[];
  correctChoice: number | null;
  expectedAnswer: string;
  acceptedAnswers: string[];
  explanation: string;
};

const plain = (words: string): string => words.replace(/`/g, "");
const pretty = (math: string): string => math.replace(/\s*\*\s*/g, " × ");
/** Coach words this for two lines of work. Here the student gave one answer. */
const QUIZ_WHY: Record<string, string> = { sign_changed_on_a_term: "A plus or a minus got flipped along the way." };
const isWhole = (answer: Answer): boolean => answer.value.d === 1n;
const shown = (answer: Answer, problem: Problem): string => (/\d\.\d/.test(problem.text) && answer.decimal ? answer.decimal : answer.fraction);

/** Can the engine work out one exact answer to this? */
export function answerable(problem: Problem): boolean {
  return problem.kind !== "simplify" && problemAnswer(problem) !== null;
}

/** Up to three wrong options: each from a different mistake, and as neat as the right answer. */
function wrongAnswers(problem: Problem, right: Answer): string[] {
  const slips = likelySlips(problem);
  const negative = right.value.n < 0n || /(^|[=(*/+-]\s*)-/.test(problem.text);
  const neat = (slip: LikelySlip) => (isWhole(right) && !isWhole(slip.answer) ? 1 : 0) + (!negative && slip.answer.value.n < 0n ? 2 : 0);
  const ranked = slips.filter((slip) => neat(slip) < 2 || problem.kind === "equation").sort((a, b) => neat(a) - neat(b));
  const chosen: LikelySlip[] = [];
  for (const allowRepeat of [false, true]) {
    for (const slip of ranked) {
      if (chosen.length < 3 && !chosen.includes(slip) && (allowRepeat || !chosen.some((other) => other.pattern === slip.pattern))) chosen.push(slip);
    }
  }
  const options = [...new Set(chosen.map((slip) => shown(slip.answer, problem)))].filter((text) => text !== shown(right, problem));
  // A very plain problem has few classic mistakes, so near misses fill the rest.
  for (const step of [1n, -1n, 2n, 10n]) {
    if (options.length >= 3) break;
    const near = readProblem(`${right.value.n + step * right.value.d}/${right.value.d}`);
    const answer = near.status === "ok" ? problemAnswer(near.problem) : null;
    if (answer && !options.includes(shown(answer, problem))) options.push(shown(answer, problem));
  }
  return options.slice(0, 3);
}

/** The steps in order, all checked by the engine. */
export function workedAnswer(problem: Problem): string {
  const lines: string[] = [];
  if (problem.kind === "equation") {
    const plan = solve(problem.equation, problem.variable);
    lines.push(problem.text, ...(plan.ok ? plan.steps.map((step) => step.after) : []));
  } else {
    const work = evaluateSteps(problem.node);
    const steps = work.ok ? work.steps : [];
    lines.push(...steps.map((step) => [step.focus, step.rewritten, step.result].filter(Boolean).join(" = ")));
    if (!lines.length) lines.push(`${problem.text} = ${problemAnswer(problem)!.fraction}`);
  }
  const opening = problem.kind === "equation" ? "Start with" : "First";
  return lines.map((line, at) => `${at === lines.length - 1 ? "So" : at === 0 ? opening : "Then"} ${pretty(line)}.`).join(" ");
}

/** One question about one problem. Null when the engine cannot make a fair one. */
export function mathQuestion(problem: Problem, kind: QuestionKind, seed: string): MathQuestion | null {
  const math = pretty(problem.text);
  const right = answerable(problem) ? problemAnswer(problem) : null;
  if (!right) return null;
  const answer = shown(right, problem);
  const variable = problem.kind === "equation" ? problem.variable : null;
  const base = {
    expectedAnswer: variable ? `${variable} = ${answer}` : answer,
    explanation: workedAnswer(problem)
  };
  const wrong = wrongAnswers(problem, right);
  if (kind === "multiple_choice") {
    if (wrong.length < 3) return null;
    const at = Number(pick(["0", "1", "2", "3"], `${seed}:${problem.text}`));
    const choices = [...wrong.slice(0, at), answer, ...wrong.slice(at)];
    return { ...base, kind, prompt: variable ? askSolve(math, variable, false) : askWorkOut(math, false), choices, correctChoice: at, acceptedAnswers: [] };
  }
  if (kind === "true_false") {
    const honest = pick(["yes", "no"], `${seed}:${problem.text}:claim`) === "yes" || !wrong.length;
    const claim = honest ? answer : wrong[0]!;
    return {
      ...base, kind, choices: ["True", "False"], correctChoice: honest ? 0 : 1, acceptedAnswers: [],
      prompt: variable ? claimSolve(math, `${variable} = ${claim}`) : claimWorkOut(math, claim)
    };
  }
  if (kind !== "fill_blank") return null;
  return {
    ...base, kind, choices: [], correctChoice: null,
    prompt: variable ? askSolve(math, variable, true) : askWorkOut(math, true),
    acceptedAnswers: [...new Set([right.fraction, right.mixed, right.decimal].filter((text): text is string => Boolean(text)))]
  };
}

/** New problems like the ones on the student's pages, never one they have already seen. */
export function practiceLike<T extends { problem: Problem }>(sources: T[], options: { count: number; seed: string; seen: string[] }): Array<{ problem: Problem; from: T }> {
  const usable = sources.filter((source) => answerable(source.problem));
  const made: Array<{ problem: Problem; from: T }> = [];
  const avoid = [...options.seen, ...usable.map((source) => source.problem.text)];
  for (let round = 0; made.length < options.count && round < options.count; round += 1) {
    for (const from of usable) {
      if (made.length >= options.count) break;
      const problem = relatedProblem(from.problem, { seed: `${options.seed}:${round}`, avoid });
      if (!problem) continue;
      avoid.push(problem.text);
      made.push({ problem, from });
    }
    if (!usable.length) break;
  }
  return made;
}

type Asked = { kind: string; prompt: string; choices: string[] | null; correct_choice: number | null; expected_answer: string | null };
export type MathGrade = { score: number; isCorrect: boolean; feedback: string } | { unreadable: string };

/** The problem behind a saved question, but only when the engine agrees with its answer key. */
function askedProblem(question: Asked): { problem: Problem; right: Answer } | null {
  const ask = readMathAsk(question.prompt);
  if (!ask) return null;
  const read = readProblem(ask.math);
  const right = read.status === "ok" ? problemAnswer(read.problem) : null;
  if (read.status !== "ok" || !right) return null;
  const solves = (text: string): boolean => checkWork(read.problem, [read.problem.kind === "equation" && !text.includes("=") ? `${read.problem.variable} = ${text}` : text]).solved;
  if (question.kind === "multiple_choice" && !solves(question.choices?.[question.correct_choice ?? -1] ?? "")) return null;
  if (question.kind === "fill_blank" && !solves(question.expected_answer ?? "")) return null;
  if (question.kind === "short_answer") return null;
  if (question.kind === "true_false" && (ask.claim === null || solves(ask.claim) !== (question.correct_choice === 0))) return null;
  return { problem: read.problem, right };
}

const RIGHT = ["Yes! That's it.", "Nailed it.", "You got it!", "That's the one!"];
const WRONG = ["Good try.", "Not this time.", "That was a tricky one."];
/** Only when the answer is one known slip away from the right one. */
const ALMOST = ["Ooh, almost.", "So close."];

/** Grades a math question with the engine. Null when it is not one, so the usual grader takes it. */
export function gradeMathAnswer(question: Asked, response: string, selectedChoice: number | null): MathGrade | null {
  const asked = askedProblem(question);
  if (!asked) return null;
  const { problem, right } = asked;
  const seed = `${question.prompt}:${response}:${selectedChoice}`;
  if (question.kind === "true_false") {
    if (selectedChoice === null) return null;
    const isCorrect = selectedChoice === question.correct_choice;
    return { isCorrect, score: isCorrect ? 100 : 0, feedback: pick(isCorrect ? RIGHT : WRONG, seed) };
  }
  const given = question.kind === "multiple_choice" ? question.choices?.[selectedChoice ?? -1] ?? "" : response;
  if (!given.trim()) return null;
  const line = problem.kind === "equation" && !given.includes("=") ? `${problem.variable} = ${given}` : given;
  const work = checkWork(problem, [line]);
  const verdict = work.lines[0];
  if (work.solved) {
    const typed = given.replace(/^[a-z]\s*=\s*/i, "").replace(/\s+/g, "");
    const simpler = /^-?\d+\/\d+$/.test(typed) && typed !== right.fraction ? ` You can also write it as ${right.fraction}.` : "";
    return { isCorrect: true, score: 100, feedback: `${pick(RIGHT, seed)}${simpler}` };
  }
  if (verdict?.status !== "invalid") return { unreadable: "I couldn't read that as an answer. Type a number, like 5 or 2/3." };
  if (verdict.diagnosis.pattern === "rounded_answer") {
    return { isCorrect: false, score: 0, feedback: plain(`${slipWhy(verdict.diagnosis, "standard")} ${slipNext(verdict.diagnosis)}`) };
  }
  const value = readProblem(line.replace(/^.*=\s*/, ""));
  const got = value.status === "ok" ? problemAnswer(value.problem) : null;
  const slip = got && likelySlips(problem).find((candidate) => candidate.answer.fraction === got.fraction);
  if (!slip) return { isCorrect: false, score: 0, feedback: `${pick(WRONG, seed)} Here is how it goes.` };
  const diagnosis = { ...slip, match: "consistent" as const, expected: null };
  const name = KIND_NAMES[slip.kind];
  return { isCorrect: false, score: 0, feedback: plain(`${pick(ALMOST, seed)}${name ? ` That looks like ${name}.` : ""} ${QUIZ_WHY[slip.pattern] ?? slipWhy(diagnosis, "standard")}`) };
}

/** The problem in one of our questions, in the engine's own spelling. */
export function problemAsked(prompt: string): Problem | null {
  const ask = readMathAsk(prompt);
  const read = ask ? readProblem(ask.math) : null;
  return read?.status === "ok" ? read.problem : null;
}

const NUMBER_ANSWER = /^\W*(?:[a-z]\s*=\s*)?-?[$€£]?\d[\d.,/ ]*\s*(?:%|[a-z]+\W*)?$/i;

/**
 * Checks the math in a question a model wrote. "wrong" means the engine can
 * work it out and the answer key disagrees. "unproven" means it asks for math
 * the engine cannot check. In a math topic, that includes a word problem
 * whose answer is a number.
 */
export function modelMathVerdict(question: { kind: string; prompt: string; choices: string[]; correctChoice: number | null; expectedAnswer: string | null; acceptedAnswers: string[] }, mathTopic = false): "none" | "agrees" | "wrong" | "unproven" {
  if (!looksLikeProblem(question.prompt)) {
    const answer = question.kind === "multiple_choice" ? question.choices[question.correctChoice ?? -1] : question.expectedAnswer;
    const statement = question.kind === "true_false" && /\d/.test(question.prompt);
    return mathTopic && (statement || NUMBER_ANSWER.test(answer ?? "")) ? "unproven" : "none";
  }
  const segment = mathSegment(question.prompt.replace(/____+/g, "?"));
  const read = segment ? readProblem(segment, { source: "recognized" }) : null;
  if (read?.status !== "ok" || !answerable(read.problem)) return "unproven";
  const { problem } = read;
  const solves = (text: string | null | undefined): boolean => {
    const value = text ? (mathSegment(text) ?? text).trim() : "";
    return value !== "" && checkWork(problem, [problem.kind === "equation" && !value.includes("=") ? `${problem.variable} = ${value}` : value]).solved;
  };
  if (question.kind === "multiple_choice") {
    const right = question.choices.map(solves);
    if (!right.some(Boolean)) return "unproven";
    return right.every((ok, at) => ok === (at === question.correctChoice)) ? "agrees" : "wrong";
  }
  if (question.kind === "true_false") return "unproven";
  return [question.expectedAnswer, ...question.acceptedAnswers].some(solves) ? "agrees" : "wrong";
}

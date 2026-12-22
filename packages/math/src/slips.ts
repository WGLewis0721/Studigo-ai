import { arithmeticMistakes, equationMistakes, type Mistake } from "./diagnose";
import { eq } from "./rational";
import { answerOf, solve, type Answer } from "./solve";
import { problemAnswer, type Problem } from "./verify";

export type LikelySlip = Pick<Mistake, "kind" | "pattern" | "focus"> & { answer: Answer };

const MAX_BOTTOM = 12n;

/**
 * Wrong answers a student would really get, each with the mistake that leads to
 * it. Mistakes on the first line come first. Never contains the right answer.
 */
export function likelySlips(problem: Problem): LikelySlip[] {
  const right = problemAnswer(problem);
  if (!right) return [];
  const found: Mistake[] = [];
  if (problem.kind === "arithmetic") found.push(...arithmeticMistakes(problem.node));
  if (problem.kind === "equation") {
    found.push(...equationMistakes(problem.equation, problem.variable));
    const plan = solve(problem.equation, problem.variable);
    if (plan.ok) for (const step of plan.steps.slice(0, -1)) found.push(...equationMistakes(step.equation, problem.variable));
  }
  const size = (value: bigint): bigint => (value < 0n ? -value : value);
  const limit = (size(right.value.n) / right.value.d + 1n) * 10n + 100n;
  const kept: Mistake[] = [];
  for (const mistake of found) {
    const { n, d } = mistake.value;
    if (eq(mistake.value, right.value) || (d > MAX_BOTTOM && d > right.value.d) || size(n) / d > limit) continue;
    if (!kept.some((other) => eq(other.value, mistake.value))) kept.push(mistake);
  }
  return kept.map(({ kind, pattern, focus, value }) => ({ kind, pattern, focus, answer: answerOf(value) }));
}

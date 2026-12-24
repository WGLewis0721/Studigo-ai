import { readMathAsk, readMathSteps } from "./math-question";
import { spokenMath } from "./math-view";

/** Learner-selectable question types shared by Quiz and full Practice Test. */
export const ASSESSMENT_MODES = ["multiple_choice", "fill_blank", "true_false"] as const;
export type AssessmentMode = (typeof ASSESSMENT_MODES)[number];
/** Reject invalid explicit selections instead of silently replacing them with unrequested formats. */
export function parseAssessmentModes(input: unknown): AssessmentMode[] | null {
  if (!Array.isArray(input) || input.length === 0 || input.length > ASSESSMENT_MODES.length) return null;
  if (!input.every(value => typeof value === "string" && (ASSESSMENT_MODES as readonly string[]).includes(value))) return null;
  const selected = input as AssessmentMode[];
  if (new Set(selected).size !== selected.length) return null;
  return ASSESSMENT_MODES.filter(mode => selected.includes(mode));
}

export const QUIZ_QUESTION_COUNTS = [3, 5, 10] as const;
export const TEST_QUESTION_COUNTS = [6, 10, 15, 20] as const;

export const ASSESSMENT_LABELS: Record<AssessmentMode, string> = {
  multiple_choice: "Multiple Choice",
  fill_blank: "Fill in the Blank",
  true_false: "True or False"
};

/** Nothing is inferred about an answer: speech gets only the question and its visible choices. */
export function spokenQuestion(question: {
  kind: string;
  prompt: string;
  choices: string[];
}): string {
  const math = readMathAsk(question.prompt);
  const prompt = math ? spokenAsk(math) : question.prompt.replace(/____/g, "blank").replace(/\s+/g, " ").trim();
  if (question.kind !== "multiple_choice" && question.kind !== "true_false") return prompt;
  const options = question.choices.map((choice, index) =>
    `Option ${String.fromCharCode(65 + index)}: ${math && question.kind === "multiple_choice" ? spokenMath(choice) : choice}.`
  ).join(" ");
  return `${prompt} ${options}`.trim();
}

function spokenAsk(ask: NonNullable<ReturnType<typeof readMathAsk>>): string {
  const problem = spokenMath(ask.math);
  if (ask.claim) return ask.claim.includes("=") ? `${ask.lead} ${spokenMath(ask.claim)} solves ${problem}.` : `${ask.lead} ${problem} equals ${spokenMath(ask.claim)}.`;
  return `${ask.lead} ${problem}.`;
}

/** A worked answer read the way a person would say it. */
export function spokenExplanation(explanation: string): string {
  const worked = readMathSteps(explanation);
  return worked ? [...worked.steps.map((step) => `${step.word} ${spokenMath(step.math)}.`), worked.note].filter(Boolean).join(" ") : explanation;
}

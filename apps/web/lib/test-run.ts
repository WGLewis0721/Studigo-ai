// The pure parts of a practice test in the game view: where it picks up, what is still open, and what
// the end says. No React and no fetch in here, so each part is tested on its own.

import { countWord, isAnswered, ofWords, type RunCitation, type RunQuestion } from "./quiz-run";

export type TestQuestion = RunQuestion;
export type TestAnswer = { selectedChoice: number | null; response: string };
export type TestAnswers = Record<string, TestAnswer>;
export type TestReview = TestQuestion & {
  is_correct: boolean; score: number; feedback: string; explanation: string; expected_answer: string | null; correct_choice: number | null;
  citations: RunCitation[]; response: string | null; selected_choice: number | null;
};
export type TestResult = { score: number; questionCount: number; topics: Array<{ topic_id: string; title: string; questions: number; score: number; misses: number }>; reviews: TestReview[] };

/** Every topic gets asked about. One or two topics do not have ten good questions in them. */
export const testCount = (topics: number): 6 | 10 => (topics < 3 ? 6 : 10);

const done = (question: TestQuestion, answers: TestAnswers) => isAnswered(question, answers[question.id]?.selectedChoice ?? null, answers[question.id]?.response ?? "");

/** The places of the questions without an answer yet. */
export const openOnes = (questions: ReadonlyArray<TestQuestion>, answers: TestAnswers): number[] => questions.flatMap((question, at) => (done(question, answers) ? [] : [at]));

export const firstOpen = (questions: ReadonlyArray<TestQuestion>, answers: TestAnswers): number => openOnes(questions, answers)[0] ?? Math.max(0, questions.length - 1);

/** Where Next goes. Going back over the open ones, it skips the ones already done. */
export function nextPlace(index: number, total: number, open: ReadonlyArray<number>, sweeping: boolean): number | "check" {
  const next = sweeping ? open.find((at) => at > index) : index + 1;
  return next === undefined || next >= total ? "check" : next;
}

export type Gate = { kind: "new"; count: number } | { kind: "going"; done: number; total: number } | { kind: "again"; right: number; total: number };

/** What he says before a test. He says how it goes, and nothing about how fast or how well. */
export function gateLine(gate: Gate): string {
  if (gate.kind === "going" && gate.done) return `You've done ${gate.done} of ${gate.total}. Let's pick up right there.`;
  if (gate.kind === "again") {
    const away = gate.total - gate.right;
    return `${ofWords(gate.right, gate.total)} last time. ${away === 0 ? "Want a new one?" : gate.right === 0 ? "Let's go get them." : `Let's go get the other ${countWord(away)}.`}`;
  }
  return `${gate.kind === "new" ? gate.count : gate.total} questions, just like the real thing. I'll keep quiet until the end.`;
}

export const rightOf = (result: TestResult): number => result.reviews.filter((review) => review.is_correct).length;
export const misses = (result: TestResult): TestReview[] => result.reviews.filter((review) => !review.is_correct);

/** The topic that got away most, for the size it had in the test. */
export function toLearn(result: TestResult): TestResult["topics"][number] | null {
  const away = result.topics.filter((topic) => topic.misses > 0 && topic.questions > 0);
  return away.sort((a, b) => b.misses / b.questions - a.misses / a.questions || b.misses - a.misses)[0] ?? null;
}

export function testLines(result: TestResult): string {
  const away = misses(result).length;
  if (!away) return "Every one. On a whole test!";
  if (away === result.reviews.length) return "Tough test. And now we know just where to look.";
  const count = countWord(away);
  return `${count[0]!.toUpperCase()}${count.slice(1)} got away. Let's go get ${away === 1 ? "it" : "them"}.`;
}

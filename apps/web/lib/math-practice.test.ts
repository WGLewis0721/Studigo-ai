import { test } from "node:test";
import assert from "node:assert/strict";
import { problemAnswer, readProblem, type Problem } from "@studigo/math";
import { gradeMathAnswer, mathQuestion, modelMathVerdict, practiceLike, problemAsked, workedAnswer, type MathQuestion } from "./math-practice";
import { mathShape, readMathAsk, readMathSteps } from "./math-question";

const read = (text: string): Problem => {
  const result = readProblem(text);
  if (result.status !== "ok") throw new Error(`${text}: ${result.status}`);
  return result.problem;
};
const sources = ["3x + 5 = 20", "2(x - 3) + 4 = 3x/2 - 1", "5x - 3 = 2x + 9", "x/2 = 7", "1/2 + 1/3", "3 + 4 * 2", "0.5x + 1 = 3", "x + 4 = 9", "7 + 8", "1/2 ÷ 3/4"];
const row = (question: MathQuestion) => ({ kind: question.kind, prompt: question.prompt, choices: question.choices, correct_choice: question.correctChoice, expected_answer: question.expectedAnswer });
const ask = (text: string, kind: MathQuestion["kind"], seed = "s") => mathQuestion(read(text), kind, seed)!;
const grade = (question: MathQuestion, response: string, choice: number | null = null) => {
  const result = gradeMathAnswer(row(question), response, choice);
  if (!result || "unreadable" in result) throw new Error(`not graded: ${JSON.stringify(result)}`);
  return result;
};

test("Every question made from every source has exactly one right answer, and the engine agrees", () => {
  let made = 0;
  for (const text of sources) {
    for (const { problem } of practiceLike([{ problem: read(text) }], { count: 6, seed: "check", seen: [] })) {
      for (const kind of ["multiple_choice", "true_false", "fill_blank"] as const) {
        const question = mathQuestion(problem, kind, "check");
        assert.ok(question, `${problem.text} ${kind}`);
        made += 1;
        assert.equal(problemAsked(question.prompt)?.text, problem.text, question.prompt);
        assert.ok(readMathSteps(question.explanation), question.explanation);
        if (kind === "fill_blank") {
          for (const accepted of question.acceptedAnswers) assert.ok(grade(question, accepted).isCorrect, `${question.prompt} ${accepted}`);
          continue;
        }
        const right = question.choices.filter((_, at) => grade(question, "", at).isCorrect);
        assert.equal(right.length, 1, `${question.prompt} ${question.choices.join(" | ")}`);
        assert.ok(grade(question, "", question.correctChoice).isCorrect);
        assert.equal(new Set(question.choices).size, question.choices.length);
      }
    }
  }
  assert.ok(made > 150, `only ${made}`);
});

test("Practice is new every time: never the printed problem, never one already asked", () => {
  const source = [{ problem: read("3x + 5 = 20") }];
  const first = practiceLike(source, { count: 4, seed: "a", seen: [] }).map((entry) => entry.problem.text);
  assert.equal(new Set(first).size, 4);
  assert.ok(!first.includes("3x + 5 = 20"));
  const second = practiceLike(source, { count: 4, seed: "a", seen: first }).map((entry) => entry.problem.text);
  assert.ok(second.every((text) => !first.includes(text)));
});

test("Problems take turns, so one worksheet line does not fill the quiz", () => {
  const made = practiceLike(["3x + 5 = 20", "x/2 = 7"].map((text) => ({ problem: read(text) })), { count: 4, seed: "a", seen: [] });
  assert.deepEqual(made.map((entry) => entry.from.problem.text), ["3x + 5 = 20", "x/2 = 7", "3x + 5 = 20", "x/2 = 7"]);
});

test("Any way of writing the right number counts", () => {
  const equation = ask("3x + 5 = 20", "fill_blank");
  for (const answer of ["5", "x = 5", "5.0", "10/2", " 5 ", "X=5"]) assert.ok(grade(equation, answer).isCorrect, answer);
  const fraction = ask("1/2 + 1/3", "fill_blank");
  assert.ok(grade(fraction, "5/6").isCorrect);
  assert.match(grade(fraction, "10/12").feedback, /also write it as 5\/6/);
});

test("A wrong answer names the mistake, and never hands over the answer", () => {
  const slip = grade(ask("1/2 + 1/3", "fill_blank"), "2/5");
  assert.equal(slip.isCorrect, false);
  assert.match(slip.feedback, /looks like/);
  assert.doesNotMatch(slip.feedback, /5\/6|`/);
  assert.match(grade(ask("1/2 + 1/3", "fill_blank"), "0.83").feedback, /rounded/);
  assert.equal(grade(ask("3x + 5 = 20", "fill_blank"), "77").isCorrect, false);
});

test("Something that is not a number is asked again, not marked wrong", () => {
  const result = gradeMathAnswer(row(ask("3x + 5 = 20", "fill_blank")), "five", null);
  assert.ok(result && "unreadable" in result);
});

test("Ordinary questions, and any whose answer key the engine disagrees with, are left to the usual grader", () => {
  assert.equal(gradeMathAnswer({ kind: "fill_blank", prompt: "The ____ makes laws.", choices: [], correct_choice: null, expected_answer: "Congress" }, "5", null), null);
  const question = row(ask("3x + 5 = 20", "multiple_choice"));
  assert.equal(gradeMathAnswer({ ...question, correct_choice: (question.correct_choice! + 1) % 4 }, "", 0), null);
  assert.equal(gradeMathAnswer({ ...row(ask("3x + 5 = 20", "fill_blank")), expected_answer: "x = 6" }, "6", null), null);
});

test("The worked answer ends on the answer", () => {
  assert.match(workedAnswer(read("3x + 5 = 20")), /^Start with 3x \+ 5 = 20\. .*So x = 5\.$/);
  assert.match(workedAnswer(read("1/2 + 1/3")), /^So 1\/2 \+ 1\/3 = 3\/6 \+ 2\/6 = 5\/6\.$/);
  assert.equal(workedAnswer(read("3 + 4 * 2")), "First 4 × 2 = 8. So 3 + 8 = 11.");
  assert.equal(problemAnswer(read("3x + 5 = 20"))!.fraction, "5");
});

test("The screen can find the math in a question and draw the worked steps", () => {
  assert.deepEqual(readMathAsk("Solve for x: 3x + 5 = 20. x = ____"), { lead: "Solve for x:", math: "3x + 5 = 20", blank: "x =", claim: null });
  assert.deepEqual(readMathAsk("Work out: 1/2 + 1/3 = ____"), { lead: "Work out:", math: "1/2 + 1/3", blank: "=", claim: null });
  assert.equal(readMathAsk(ask("x/2 = 7", "true_false").prompt)?.lead, "True or false?");
  assert.equal(readMathAsk("True or false? The Senate makes laws."), null);
  assert.deepEqual(readMathSteps("First 4 × 2 = 8. So 3 + 8 = 11. This is a practice problem like number 4 in your pages."), {
    steps: [{ word: "First", math: "4 × 2 = 8" }, { word: "So", math: "3 + 8 = 11" }], note: "This is a practice problem like number 4 in your pages."
  });
  assert.deepEqual(readMathSteps("So 0.5 + 1.25 = 1.75. Nice.")?.steps, [{ word: "So", math: "0.5 + 1.25 = 1.75" }]);
  assert.equal(readMathSteps("The guide says so."), null);
  assert.equal(mathShape("3x + 5 = 20"), mathShape("7x + 2 = 9.5"));
  assert.notEqual(mathShape("3x + 5 = 20"), mathShape("3x - 5 = 20"));
});

test("A model's math question is kept only when its answer key is proved right", () => {
  const base = { kind: "multiple_choice", choices: ["3", "5", "7", "9"], expectedAnswer: "5", acceptedAnswers: [] };
  assert.equal(modelMathVerdict({ ...base, prompt: "Solve 3x + 5 = 20", correctChoice: 1 }), "agrees");
  assert.equal(modelMathVerdict({ ...base, prompt: "Solve 3x + 5 = 20", correctChoice: 2 }), "wrong");
  assert.equal(modelMathVerdict({ ...base, prompt: "Solve 3x + 5 = 21", correctChoice: 1 }), "unproven");
  assert.equal(modelMathVerdict({ ...base, prompt: "Solve x^2 = 25", correctChoice: 1 }), "unproven");
  assert.equal(modelMathVerdict({ ...base, prompt: "Which branch makes the laws?", correctChoice: 1 }), "none");
  assert.equal(modelMathVerdict({ kind: "fill_blank", prompt: "Solve 3x + 5 = 20", choices: [], correctChoice: null, expectedAnswer: "6", acceptedAnswers: [] }), "wrong");
});

import { test } from "node:test";
import assert from "node:assert/strict";
import { spokenExplanation, spokenQuestion } from "./practice-assessment";
import { comebackIntro, comebackResult, comebacksWaiting, whenItWas } from "./practice-comeback";

const now = new Date(2026, 11, 22, 16, 0);
const ago = (days: number, hour = 16) => new Date(2026, 11, 22 - days, hour, 0).toISOString();
const note = { missedAt: ago(1), guessed: false, similar: false };

test("Days are the student's own calendar days", () => {
  assert.equal(whenItWas(ago(0, 9), now), "earlier today");
  assert.equal(whenItWas(ago(1, 23), now), "yesterday");
  assert.equal(whenItWas(ago(3), now), "on Saturday");
  assert.equal(whenItWas(ago(8), now), "last week");
  assert.equal(whenItWas(ago(30), now), "a while ago");
});

test("A comeback says why it is back", () => {
  assert.equal(comebackIntro(note, now), "You missed this one yesterday. Here's another shot at it.");
  assert.match(comebackIntro({ ...note, similar: true }, now), /missed one like this yesterday\. New numbers, same idea\./);
  assert.match(comebackIntro({ ...note, guessed: true }, now), /You guessed this one yesterday/);
});

test("Beating it is a win, and missing it again is never scolded", () => {
  assert.equal(comebackResult(note, true, now), "You missed it yesterday. Not today!");
  assert.match(comebackResult({ ...note, guessed: true }, true, now), /No guessing/);
  assert.match(comebackResult(note, false, now), /bring it back/);
});

test("The setup screen only mentions comebacks when there are some", () => {
  assert.equal(comebacksWaiting(0), null);
  assert.match(comebacksWaiting(1)!, /^One question/);
  assert.match(comebacksWaiting(3)!, /^3 questions/);
});

test("Read-aloud says math in words, and never gives the answer away", () => {
  const spoken = spokenQuestion({ kind: "multiple_choice", prompt: "Solve for x: 3x + 5 = 20", choices: ["1/2", "5"] });
  assert.match(spoken, /3 x plus 5 equals 20/);
  assert.match(spoken, /Option A: 1 over 2/);
  assert.equal(spokenQuestion({ kind: "fill_blank", prompt: "Work out: 1/2 + 1/3 = ____", choices: [] }), "Work out: 1 over 2 plus 1 over 3.");
  assert.match(spokenQuestion({ kind: "true_false", prompt: "True or false? x = 5 solves 3x + 5 = 20.", choices: ["True", "False"] }), /x equals 5 solves 3 x plus 5 equals 20\./);
  assert.equal(spokenQuestion({ kind: "fill_blank", prompt: "The ____ makes laws.", choices: [] }), "The blank makes laws.");
  assert.equal(spokenExplanation("First 4 × 2 = 8. So 3 + 8 = 11. Nice."), "First 4 times 2 equals 8. So 3 plus 8 equals 11. Nice.");
  assert.equal(spokenExplanation("The guide says so."), "The guide says so.");
});

import assert from "node:assert/strict";
import test from "node:test";
import {
  SURE_WRONG_LINE, attemptBody, bandMarks, buildBody, choiceForKey, countWord, endLines, isAnswered, ofWords,
  oneLine, whyLines, plainFailure, resultHeading, summarize, usesChoices, type RunAnswer
} from "./quiz-run";

const answer = (isCorrect: boolean, confidence: number | null, comeback = false): RunAnswer => ({ score: isCorrect ? 100 : 0, confidence, isCorrect, comeback });

test("the band shows a done, missed or waiting tooth for each question", () => {
  assert.deepEqual(bandMarks([answer(true, 3), answer(false, 1)], 5), ["done", "missed", "left", "left", "left"]);
  assert.deepEqual(bandMarks([], 3), ["left", "left", "left"]);
});

test("the end says the count in words and never as a percentage", () => {
  assert.equal(ofWords(4, 5), "Four of five");
  assert.equal(ofWords(5, 5), "Five of five");
  assert.equal(ofWords(0, 5), "Zero of five");
  assert.equal(countWord(3), "three");
});

test("a set with nothing sure or lucky says that every answer is saved", () => {
  assert.deepEqual(endLines(summarize([answer(false, 2), answer(false, 2)])), ["Every answer is saved."]);
});

test("a perfect set gets a plain line of praise with no numbers", () => {
  const lines = endLines(summarize([answer(true, 2), answer(true, 3), answer(true, 2)]));
  assert.deepEqual(lines, ["Every one right. Your files are paying off."]);
});

test("at most two true lines, beaten first, then a sure miss, then a lucky guess", () => {
  const set = [answer(true, 2, true), answer(false, 3), answer(true, 1), answer(false, 2)];
  const lines = endLines(summarize(set));
  assert.equal(lines.length, 2);
  assert.equal(lines[0], "You beat a question that got you last time.");
  assert.equal(lines[1], "A sure answer that missed is worth a second look.");
});

test("a lucky guess is named only when nothing above it is", () => {
  const lines = endLines(summarize([answer(true, 1), answer(false, 2)]));
  assert.deepEqual(lines, ["A guess that landed is worth one more look before it counts as known."]);
});

test("the sure-and-wrong line is the one the child reads, with no verdict in it", () => {
  assert.equal(SURE_WRONG_LINE, "You were sure about that one. Good. Now it'll stick.");
});

test("the result heading is kind in both cases", () => {
  assert.equal(resultHeading(true), "Got it.");
  assert.equal(resultHeading(false), "Not yet.");
});

test("one line of why keeps whole sentences and stops before it gets long", () => {
  assert.equal(oneLine("The cell is the unit of life. Every living thing has one."), "The cell is the unit of life. Every living thing has one.");
  assert.equal(oneLine("A rate is 3.5 km per hour. Speed is the same idea."), "A rate is 3.5 km per hour. Speed is the same idea.");
  assert.equal(oneLine("A short sentence. " + "x".repeat(200) + "."), "A short sentence.");
  assert.equal(oneLine("  spaced\n\nout  "), "spaced out");
});

test("a choice is attempted with its number and no text, and a written answer with no number", () => {
  assert.deepEqual(JSON.parse(attemptBody({ id: "q1", kind: "multiple_choice" }, 2, "", 3)), { questionId: "q1", selectedChoice: 2, response: null, confidence: 3 });
  assert.deepEqual(JSON.parse(attemptBody({ id: "q2", kind: "fill_blank" }, null, " seven ", 1)), { questionId: "q2", selectedChoice: null, response: " seven ", confidence: 1 });
});

test("the build asks for the same topics and count, with every question kind", () => {
  assert.deepEqual(JSON.parse(buildBody("room-1", ["t1", "t2"], 5, ["multiple_choice", "fill_blank", "true_false"])), {
    roomId: "room-1", topicIds: ["t1", "t2"], count: 5, kinds: ["multiple_choice", "fill_blank", "true_false"]
  });
});

test("only choice questions take a choice, and only a choice or typed text counts as an answer", () => {
  assert.equal(usesChoices("true_false"), true);
  assert.equal(usesChoices("short_answer"), false);
  assert.equal(isAnswered({ kind: "multiple_choice" }, null, "typed"), false);
  assert.equal(isAnswered({ kind: "multiple_choice" }, 0, ""), true);
  assert.equal(isAnswered({ kind: "fill_blank" }, null, "   "), false);
  assert.equal(isAnswered({ kind: "fill_blank" }, null, "5"), true);
});

test("a failure says what happened in plain words and never blames the child", () => {
  assert.match(plainFailure("build", null), /connection dropped/);
  assert.match(plainFailure("grade", null), /still here/);
  assert.match(plainFailure("build", 202), /still being written/);
  assert.match(plainFailure("grade", 409), /still being checked/);
  assert.match(plainFailure("grade", 500), /could not check that answer/);
  assert.match(plainFailure("build", 500), /could not write this set/);
});

test("number keys and letters pick a choice, and T and F pick a true or false answer", () => {
  assert.equal(choiceForKey("1", 4, false), 0);
  assert.equal(choiceForKey("4", 4, false), 3);
  assert.equal(choiceForKey("5", 4, false), null);
  assert.equal(choiceForKey("b", 4, false), 1);
  assert.equal(choiceForKey("E", 4, false), null);
  assert.equal(choiceForKey("t", 2, true), 0);
  assert.equal(choiceForKey("F", 2, true), 1);
  assert.equal(choiceForKey("Enter", 2, true), null);
});

test("worked math always reaches its answer", () => {
  const steps = "Start with 2(x - 6) + 7 = 7x/4 - 7. Then 2x - 12 + 7 = 7x/4 - 7. Then 2x - 5 = 7x/4 - 7. Then x/4 - 5 = -7. So x = -8. This is a practice problem like number 4 in your pages.";
  assert.deepEqual(whyLines(steps, true), ["So x = -8."]);
  assert.equal(whyLines(steps, false).length, 5);
  assert.equal(whyLines(steps, false).at(-1), "So x = -8.");
  assert.equal(whyLines("Leaves make food from sunlight.", false).length, 1);
});

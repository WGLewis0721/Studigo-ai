import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { detectTurnIntent, type CoachState } from "@studigo/ai";
import { readProblem } from "@studigo/math";
import {
  openAnother,
  openPrinted,
  openTyped,
  parseMathState,
  referencedNumber,
  respond,
  saveMathState,
  workLines,
  type MathContext,
  type MathNeed,
  type MathTurn
} from "./math-coach";
import { COVERED_PATTERNS, KIND_NAMES, slipNext, slipWhy } from "./math-coach-words";
import { numberedLines, readPrinted } from "./math-material";
import { asksForMath, looksLikeProblem, mathSegment } from "./math-segment";
import { formatMathMessage, mathPieces, parseMathMessage, spokenMath } from "./math-view";
import { programFlag } from "./program-flags";

const PENDING = { kind: "awaiting_answer", question: "x" } as unknown as CoachState;
const WORKSHEET = "2(x − 3) + 4 = 3x/2 − 1";
const COACH: MathContext = { mode: "coach", level: "standard" };

function open(text = WORKSHEET): MathTurn {
  const source = { chunkId: "c1", documentId: "d1", documentName: "worksheet.pdf", page: "page 1", number: 3 };
  return openPrinted({ text, read: readPrinted(text), source }, { id: "seed", done: [] });
}

function say(from: MathTurn, message: string, context = COACH): MathTurn {
  const next = tell(from, message, context);
  assert.ok(!("need" in next), `expected a reply, got ${JSON.stringify(next)}`);
  return next;
}

function tell(from: MathTurn, message: string, context = COACH): MathTurn | MathNeed {
  assert.ok(from.state);
  return respond(from.state, message, detectTurnIntent(message, PENDING), context);
}

const talk = (messages: string[], context = COACH, text = WORKSHEET): MathTurn =>
  messages.reduce((turn, message) => say(turn, message, context), open(text));

test("the reading is confirmed before any help is given", () => {
  const first = open();
  assert.equal(first.view.stage, "confirm");
  assert.equal(first.view.problem, "2(x - 3) + 4 = 3x/2 - 1");
  assert.equal(first.view.source, "worksheet.pdf, page 1");
  assert.match(first.words, /Did I read it right\?/);
  assert.deepEqual(first.evidence, {});
});

test("Coach me names the wrong line, its kind and one next action, and does not give the line away", () => {
  const slip = talk(["yes", "2x − 3 + 4 = 3x/2 − 1"]);
  assert.match(slip.words, /Line 1 has a distributing slip/);
  assert.match(slip.words, /Go back to `2\(x - 3\)`/);
  assert.doesNotMatch(slip.words, /2x - 6/);
  assert.equal(slip.view.lines.at(-1)?.mark, "wrong");
  assert.deepEqual(slip.evidence, { attempt: "incorrect", support: { result: "help", level: 2 } });
  assert.ok(slip.quote);

  const fixed = say(slip, "2x - 6 + 4 = 3x/2 - 1");
  assert.deepEqual(fixed.view.lines, [{ text: "2x - 6 + 4 = 3x/2 - 1", mark: "ok" }]);
  assert.deepEqual(fixed.evidence, {});
});

test("a solved problem proves the answer by putting it back in, then offers a related one", () => {
  const solved = talk(["yes", "2x - 6 + 4 = 3x/2 - 1\n2x - 2 = 3x/2 - 1\nx/2 = 1\nx = 2"]);
  assert.equal(solved.view.stage, "solved");
  assert.match(solved.words, /Put 2 back in and both sides make 2/);
  assert.deepEqual(solved.evidence, { attempt: "correct" });
  assert.deepEqual(tell(solved, "Give me one like it"), { need: "another" });
  const next = openAnother(solved.state!, COACH, "seed-2");
  assert.ok(next?.state);
  assert.equal(next.view.practice, true);
  assert.equal(next.view.label, "Practice");
  assert.equal(next.view.source, null);
  assert.match(next.words, /isn't from your pages/);
  assert.notEqual(next.state.text, solved.state!.text);
});

test("Show me goes first and gives the corrected line; Challenge me gives neither", () => {
  const show = talk(["yes"], { mode: "show", level: "standard" });
  assert.equal(show.view.lines[0]?.mark, "shown");
  assert.deepEqual(show.evidence, { support: { result: "help", level: 3 } });
  const shown = say(show, "2x - 2 = 3x/2 + 1", { mode: "show", level: "standard" });
  assert.match(shown.words, /That line should be/);

  const challenge = talk(["yes"], { mode: "challenge", level: "standard" });
  assert.deepEqual(challenge.evidence, {});
  assert.deepEqual(challenge.view.lines, []);
  const slip = say(challenge, "2x - 3 + 4 = 3x/2 - 1", { mode: "challenge", level: "standard" });
  assert.match(slip.words, /Can you find it and fix that line\?/);
  assert.doesNotMatch(slip.words, /multiplies every term|Go back to/);
  assert.equal(slip.quote, undefined);
});

test("a corrected line explains why it is right, never what the old wrong line did", () => {
  const show: MathContext = { mode: "show", level: "standard" };
  const fixed = say(talk(["yes"], show), "2x - 2 = 3x/2 + 1", show);
  assert.match(fixed.words, /switched its sign/);
  const answer = say(fixed, "Show me the answer", show);
  assert.equal(answer.view.stage, "solved");
  const line = answer.view.lines.find((entry) => entry.text === "2x - 2 = 3x/2 - 1");
  assert.equal(line?.mark, "shown");
  assert.match(line?.note ?? "", /join each other/);
  for (const entry of answer.view.lines) assert.doesNotMatch(entry.note ?? "", /switched|slip|these two lines/);
});

test("hints climb one rung at a time, and asking for the answer counts as revealed", () => {
  const one = talk(["yes", "Give me a hint"]);
  const two = say(one, "Give me a hint");
  const three = say(two, "Give me a hint");
  assert.deepEqual([one, two, three].map((turn) => turn.evidence.support?.level), [1, 2, 3]);
  assert.equal(three.view.lines.at(-1)?.mark, "shown");
  const reveal = say(three, "Show me the answer");
  assert.deepEqual(reveal.evidence, { support: { result: "revealed", level: 5 } });
  assert.equal(reveal.view.lines.at(-1)?.text, "x = 2");
  assert.equal(reveal.view.stage, "solved");
});

test("everyday ways of asking for help are answered by the engine", () => {
  for (const ask of ["what do i do next", "whats next", "this is hard", "im stuck", "how do i start", "ok so now what"]) {
    assert.deepEqual(talk(["yes", ask]).evidence.support, { result: "help", level: 1 }, ask);
  }
  for (const ask of ["Show me the next step", "next step please", "show me how", "can you do it for me"]) {
    const turn = talk(["yes", ask]);
    assert.equal(turn.view.lines.at(-1)?.mark, "shown", ask);
    assert.deepEqual(turn.evidence.support, { result: "help", level: 3 }, ask);
  }
  const show: MathContext = { mode: "show", level: "simpler" };
  assert.equal(talk(["yes", "next"], show).view.lines.length, 2);
  assert.deepEqual(tell(talk(["yes"]), "next"), { need: "next" });
  assert.equal(talk(["yes", "show me the next step"], { mode: "challenge", level: "standard" }).view.lines.length, 0);
});

test("math the engine cannot check gets a plain no, not a guess", () => {
  const turn = open("x² = 9");
  assert.equal(turn.view.stage, "unsupported");
  assert.match(turn.words, /can't check powers like squares yet, so I won't guess/);
  assert.deepEqual(turn.evidence, {});
  const midway = talk(["yes", "x² = 4"]);
  assert.equal(midway.view.lines.at(-1)?.mark, "unclear");
  assert.deepEqual(midway.evidence, {});
});

test("an ambiguous reading is offered as choices and never picked for the student", () => {
  const turn = open("2/3x = 4");
  assert.equal(turn.view.stage, "choose");
  assert.ok(turn.view.chips.length >= 2);
  const chosen = say(turn, "A");
  assert.equal(chosen.view.stage, "work");
  assert.equal(chosen.begins, true);
  // Reading B puts x under the fraction bar, which the engine cannot check.
  assert.equal(say(turn, "B").view.stage, "unsupported");
});

test("a rejected reading is retyped by the student and no longer credited to the page", () => {
  const retyped = talk(["Not quite", "2x + 6 = 10"]);
  assert.equal(retyped.state?.credit, false);
  assert.equal(retyped.view.source, null);
  assert.equal(retyped.state?.text, "2x + 6 = 10");
});

test("work sent before the reading is confirmed is kept, then checked", () => {
  const held = talk(["2x - 3 + 4 = 3x/2 - 1"]);
  assert.equal(held.view.stage, "confirm");
  const checked = say(held, "yes");
  assert.equal(checked.view.lines.at(-1)?.mark, "wrong");
  assert.equal(talk(["2x - 6 + 4 = 3x/2 - 1"]).view.stage, "work");
});

test("checking the answer after solving is not marked as a wrong step", () => {
  assert.equal(talk(["yes", "x = 2, 2(2 - 3) + 4 = 2"]).view.stage, "solved");
});

test("lines of work are found inside a child's message, and questions are not", () => {
  const read = readProblem("2x + 6 = 10");
  assert.ok(read.status === "ok");
  assert.deepEqual(workLines("step 1: 2x = 4\nso x = 2", read.problem), ["2x = 4", "x = 2"]);
  assert.deepEqual(workLines("i got x = 2 is that right?", read.problem), ["x = 2"]);
  assert.deepEqual(workLines("why is it 2x = 4", read.problem), []);
  assert.deepEqual(workLines("do i take away 6 first", read.problem), []);
  const sum = readProblem("3 + 4 * 2");
  assert.ok(sum.status === "ok");
  assert.deepEqual(workLines("3 + 8 = 11", sum.problem), ["3 + 8", "11"]);
});

test("problem numbers are read from requests, not from numbers in the work", () => {
  assert.equal(referencedNumber("can you help me with problem 3"), 3);
  assert.equal(referencedNumber("#7 please"), 7);
  assert.equal(referencedNumber("number 4"), 4);
  assert.equal(referencedNumber("x = 3"), null);
  assert.equal(referencedNumber("I think the number 3 has to go on the other side of the equals sign first"), null);
});

test("numbered problems are found in printed text, one per line or several", () => {
  assert.deepEqual(numberedLines("1. 3x + 5 = 20\nWork it out.\n2) x/4 = 3   3) −3x = 12"), [
    { number: 1, text: "3x + 5 = 20" },
    { number: 2, text: "x/4 = 3" },
    { number: 3, text: "−3x = 12" }
  ]);
});

test("a number inside a problem is not taken for the next problem", () => {
  const read = (text: string) => numberedLines(text).map((line) => [line.number, line.text]);
  assert.deepEqual(read("1. 2(x − 3) + 4 = 3x/2 − 1"), [[1, "2(x − 3) + 4 = 3x/2 − 1"]]);
  assert.deepEqual(read("2. 5(x + 4) = 30   3. 2(x − 7) = 8"), [[2, "5(x + 4) = 30"], [3, "2(x − 7) = 8"]]);
  assert.deepEqual(read("1) (8 − 2) + 5 =   2) 6 − 1 ="), [[1, "(8 − 2) + 5 ="], [2, "6 − 1 ="]]);
  assert.deepEqual(read("1. x + 5 = 9. 2. 4x = 8"), [[1, "x + 5 = 9."], [2, "4x = 8"]]);
  assert.deepEqual(read("1. 3x = 6   3. 4x = 8"), [[1, "3x = 6"], [3, "4x = 8"]]);
});

test("a problem number alone on its line belongs to the line under it", () => {
  assert.deepEqual(numberedLines("6.\n(1/2)/3 =\n7.\n8. x + 1 = 2"), [{ number: 6, text: "(1/2)/3 =" }, { number: 8, text: "x + 1 = 2" }]);
});

test("dates, ranges and lone fractions are not math problems", () => {
  for (const prose of ["The war was from 1861-1865 in America", "Read pages 12-15", "9/11 changed travel", "A 3/4 majority is needed", "1914–1918"]) {
    assert.equal(looksLikeProblem(prose), false, prose);
    assert.equal(asksForMath(prose), false, prose);
  }
  for (const math of ["3x + 5 = 20", "1/2 + 1/3 =", "help me solve 2x = 8", "what is 52 - 17", "52-17"]) {
    assert.equal(asksForMath(math), true, math);
  }
  assert.equal(mathSegment("can you help me with 3x + 5 = 20 please"), "3x + 5 = 20");
  assert.equal(openTyped("x = 4", COACH, { id: "s", done: [] }), null);
});

test("every mistake the engine can name has its own words", () => {
  const source = readFileSync(new URL("../../../packages/math/src/diagnose.ts", import.meta.url), "utf8");
  const patterns = [...new Set([...source.matchAll(/["']([a-z]+(?:_[a-z]+)+)["']/g)].map((match) => match[1]!))].filter((name) => !(name in KIND_NAMES));
  assert.ok(patterns.length > 20);
  assert.deepEqual(patterns.filter((pattern) => !COVERED_PATTERNS.includes(pattern)), []);
});

test("explanations stay short and plain at every level", () => {
  for (const pattern of COVERED_PATTERNS) {
    const diagnosis = { kind: "arithmetic_slip" as const, pattern, match: "exact" as const, focus: "2(x - 3)", expected: null };
    const texts = [slipWhy(diagnosis, "simpler"), slipWhy(diagnosis, "standard"), slipWhy(diagnosis, "deeper"), slipNext(diagnosis)];
    for (const text of texts) {
      assert.doesNotMatch(text, /—|coefficient|operand|expression|inverse/i, text);
      for (const sentence of text.split(/(?<=[.?!])\s+/)) assert.ok(sentence.split(/\s+/).length <= 24, `${pattern}: ${sentence}`);
    }
  }
});

test("state survives a save, and damaged state is refused", () => {
  const state = talk(["yes", "2x - 6 + 4 = 3x/2 - 1"]).state!;
  assert.deepEqual(parseMathState(JSON.parse(JSON.stringify(saveMathState(state)))), state);
  assert.equal(parseMathState({ ...state, lines: "nope" }), null);
  assert.equal(parseMathState({ ...state, text: "x² = 9" }), null);
  assert.equal(parseMathState(undefined), null);
});

test("the view travels in the message and comes back unchanged", () => {
  const turn = open();
  const message = formatMathMessage(turn.view, turn.words);
  assert.deepEqual(parseMathMessage(message), { view: turn.view, words: turn.words });
  assert.equal(parseMathMessage("Just words"), null);
  assert.equal(parseMathMessage("```studigo-math\n{\"v\":1}\n```\n\nhi"), null);
});

test("fractions are stacked and read aloud in words", () => {
  assert.deepEqual(mathPieces("2(x - 3) + 4 = 3x/2 - 1"), [
    { kind: "text", text: "2(x − 3) + 4 = " },
    { kind: "fraction", top: "3x", bottom: "2" },
    { kind: "text", text: " − 1" }
  ]);
  assert.deepEqual(mathPieces("(x + 1)/2"), [{ kind: "fraction", top: "x + 1", bottom: "2" }]);
  assert.deepEqual(mathPieces("(2/3)x = 4"), [{ kind: "fraction", top: "2", bottom: "3" }, { kind: "text", text: "x = 4" }]);
  assert.equal(mathPieces("2(1/3)x")[0]?.kind, "text");
  assert.equal(spokenMath("(2/3)x = 4"), "2 over 3 times x equals 4");
  assert.equal(spokenMath("2/(3x) = 4"), "2 all over 3 x equals 4");
  assert.equal(spokenMath("(-2/3)x = 1"), "open parenthesis negative 2 over 3 close parenthesis x equals 1");
  assert.equal(spokenMath("-3x = 12"), "negative 3 x equals 12");
  assert.equal(spokenMath("1/2 + 3 * 4"), "1 over 2 plus 3 times 4");
});

test("the flag is off in production until it is set to 1, and 0 turns it off anywhere", () => {
  assert.equal(programFlag("STUDIGO_MATH_COACH", { VERCEL_ENV: "production" }), false);
  assert.equal(programFlag("STUDIGO_MATH_COACH", { VERCEL_ENV: "production", STUDIGO_MATH_COACH: "1" }), true);
  assert.equal(programFlag("STUDIGO_MATH_COACH", { VERCEL_ENV: "preview" }), true);
  assert.equal(programFlag("STUDIGO_MATH_COACH", { STUDIGO_MATH_COACH: "0" }), false);
});

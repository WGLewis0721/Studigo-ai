import assert from "node:assert/strict";
import { test } from "node:test";
import { exchanges, movesFor, newsFor, readFrames, splitChoices, spokenTable, starters, tableOf, talkFailure, wipeMs, type Said } from "./coach-talk";
import { detectTurnIntent, IDLE_COACH_STATE, type CoachState } from "@studigo/ai";
import { formatMathMessage, type MathView } from "./math-view";
import { isOwnQuestion, NOT_IN_THE_PAGES } from "./own-question";
import { ANOTHER_ONE, splitOffer, tryOne } from "./practice-offer";

const said = (id: string, role: Said["role"], content: string): Said => ({ id, role, content, citations: [] });
const ASKED = "What makes a cloud form [1]?", Q = "What makes a cloud form?";

test("a chat is read as exchanges, and words that never got an answer drop out once something else is said", () => {
  const talk = [said("1", "user", "why does it rain"), said("2", "assistant", "Drops get heavy."), said("3", "user", "lost"), said("4", "user", "yes")];
  assert.deepEqual(exchanges(talk).map((item) => [item.said, item.reply?.content ?? null]), [["why does it rain", "Drops get heavy."], ["yes", null]]);
  assert.deepEqual(exchanges([said("9", "assistant", "Hi.")]).map((item) => item.said), [""]);
});

test("his offer becomes a key, and every way he words it is caught", () => {
  for (const offer of [tryOne("Condensation"), tryOne(), tryOne("What is a cell?")]) assert.deepEqual(splitOffer(`Cold air makes drops.\n\n${offer}`), { words: "Cold air makes drops.", offer: "Yes, try one" });
  assert.deepEqual(splitOffer(`Nice, that's it! ${ANOTHER_ONE}`), { words: "Nice, that's it!", offer: "Another one" });
  assert.deepEqual(splitOffer("Do you want to try one on your own?"), { words: "Do you want to try one on your own?", offer: null });
});

test("an answer to their own question shows the answer, with the page numbers taken out", () => {
  const table = tableOf(`Cold air turns vapor into tiny drops [1]. That is condensation [1][2].\n\n${tryOne("Condensation")}`, null);
  assert.equal(table.words, "Cold air turns vapor into tiny drops. That is condensation.");
  assert.deepEqual(movesFor(table), { go: { label: "Yes, try one", send: "yes" }, quiet: [{ label: "Make it simpler", send: "Make it simpler" }, { label: "Show me an example", send: "Show me an example" }] });
});

test("when the pages do not say, he offers no simpler way to say nothing", () => {
  const table = tableOf(`${NOT_IN_THE_PAGES}\n\n${tryOne()}`, null);
  assert.equal(table.missing, true);
  assert.deepEqual(movesFor(table), { go: { label: "Yes, try one", send: "yes" }, quiet: [] });
});

test("the open question is shown once, and stays through hints and tries", () => {
  assert.deepEqual([tableOf(ASKED, ASKED).words, tableOf(ASKED, ASKED).question], ["", Q]);
  const cases: [string, string][] = [
    ["Think about what cold does to vapor [1].", "Think about what cold does to vapor."],
    [`Not quite. Warm air rises first. ${ASKED}`, "Not quite. Warm air rises first."],
    [`Vapor is water as a gas [1].\n\nNow, back to the question: ${ASKED}`, "Vapor is water as a gas."],
    [`Answer: cold air.\n\nYour turn is still: ${ASKED}`, "Answer: cold air."]
  ];
  for (const [reply, words] of cases) assert.deepEqual([tableOf(reply, ASKED).words, tableOf(reply, ASKED).question], [words, Q]);
  assert.deepEqual(movesFor(tableOf(cases[0]![0], ASKED)).quiet.map((move) => move.label), ["Hint", "Make it simpler", "Skip it"]);
});

test("a question with its own answers can be tapped", () => {
  const asked = "Which one is a gas?\nA) Water vapor\nB) Sea ice\n\nPick A or B.";
  assert.deepEqual(splitChoices(asked), { ask: "Which one is a gas?", choices: ["A) Water vapor", "B) Sea ice"] });
  assert.deepEqual(splitChoices("Which is a gas: A) vapor B) ice C) snow"), { ask: "Which is a gas:", choices: ["A) vapor", "B) ice", "C) snow"] });
  assert.deepEqual(splitChoices("Why is vitamin A) not here?").choices, []);
  assert.deepEqual(splitChoices("What does plan A mean?").choices, []);
  assert.deepEqual(tableOf(asked, asked).choices, ["A) Water vapor", "B) Sea ice"]);
});

test("every key sends words Coach already understands", () => {
  const open = { version: 1, kind: "awaiting_answer", question: Q, topicId: null, expectedConcepts: [], sourceChunkIds: [], askedAt: "2026-12-24T00:00:00Z" } as unknown as CoachState;
  const offered = { version: 1, kind: "awaiting_control", action: "more_practice", topicId: null, sourceChunkIds: [] } as unknown as CoachState;
  assert.deepEqual(movesFor(tableOf(ASKED, ASKED)).quiet.map((move) => detectTurnIntent(move.send, open)), ["help_request", "simplify", "conversation_control"]);
  assert.deepEqual([movesFor(tableOf(`Yes. ${ANOTHER_ONE}`, null)).go!, ...movesFor(tableOf(`So.\n\n${tryOne()}`, null)).quiet].map((move) => detectTurnIntent(move.send, offered)), ["conversation_control", "simplify", "example"]);
  const [tell, ask] = starters("The Water Cycle");
  assert.deepEqual([isOwnQuestion(tell!.send), isOwnQuestion(ask!.send)], [true, false]);
  assert.equal(detectTurnIntent(ask!.send, IDLE_COACH_STATE), "answer");
});

const view: MathView = { v: 1, stage: "work", problem: "2x + 3 = 11", label: "Problem 3", source: "sheet.pdf, page 1", practice: false, lines: [], chips: [{ label: "Hint", send: "Give me a hint" }], moment: "slip", entry: true, variable: "x" };

test("math keeps its own view, its own keys and its own news", () => {
  const table = tableOf(formatMathMessage(view, "Check `2x = 14` again."), "2x + 3 = 11");
  assert.equal(table.question, null);
  assert.deepEqual(movesFor(table).quiet.map((move) => move.label), ["Hint", "Make it simpler"]);
  assert.equal(newsFor("incorrect", table), "cardMiss");
  assert.match(spokenTable(table), /^2 x plus 3 equals 11\. Check 2 x equals 14 again\.$/);
});

test("he reacts to how an answer went, and to nothing else", () => {
  const table = tableOf("Sure.", null);
  assert.deepEqual((["correct", "partial", "incorrect", null] as const).map((went) => newsFor(went, table)), ["correct", "cardGood", "wrong", null]);
});

test("read aloud, the question comes after his words and nothing is spelled out", () => {
  assert.equal(spokenTable(tableOf(`**Close.** Think colder [1]. ${ASKED}`, ASKED)), `Close. Think colder.\n${Q}`);
});

test("events are read whole, however the network cuts them", () => {
  const sent = 'data: {"type":"start","conversationId":"c"}\n\ndata: {"type":"done","text":"Hi","question":null,"went":"correct"}\n\n';
  let rest = "";
  const seen: string[] = [];
  for (const letter of sent) { const read = readFrames(rest + letter); rest = read.rest; seen.push(...read.events.map((event) => event.type)); }
  assert.deepEqual([seen, rest], [["start", "done"], ""]);
});

test("a failure is in his words, and he only offers to try again when that can help", () => {
  assert.deepEqual([talkFailure(429, "Today's study limit is reached. It resets tomorrow.").again, talkFailure(429, "Another one is running.").again, talkFailure(500).again, talkFailure(null).again, talkFailure(401).again], [false, true, true, true, false]);
});

test("his words never take longer than two seconds to appear", () => {
  assert.deepEqual([wipeMs("Yes."), wipeMs("word ".repeat(400))], [320, 1800]);
});

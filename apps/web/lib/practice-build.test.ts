import { test } from "node:test";
import assert from "node:assert/strict";
import type { GeneratedQuestion, RetrievedChunk } from "@studigo/ai";
import { readPrinted } from "./math-material";
import { gradeMathAnswer, problemAsked } from "./math-practice";
import { buildSmartQuiz, comebacksReady, questionWriter, takeTurns, writeShares, type PracticeHistory, type QuestionRow } from "./practice-build";
import type { AskedQuestion } from "./practice-plan";
import type { Topic } from "./rooms";

const DAY = 86_400_000;
const now = Date.parse("2026-12-22T16:00:00Z");
const at = (daysAgo: number) => new Date(now - daysAgo * DAY).toISOString();
const topic = (id: string, title: string): Topic => ({
  id, room_id: "room", title, objective: null, key_terms: [], priority: 50, order_index: 0, origin: "study_guide",
  mastery_score: 0, status: "not_started", last_practiced_at: null, learner_edited: false
});
const equations = topic("eq", "Solving linear equations");
const branches = topic("gov", "Three branches of government");
const chunk = (id: string): RetrievedChunk => ({ id, documentId: "doc", documentName: "worksheet.pdf", content: id, similarity: 1, pageNumber: 2, pageLabel: "page" });
const none: PracticeHistory = { asked: [], evidence: [], prompts: [] };

const page = (texts: string[], doubts: string[] = []) => ({
  all: async () => texts.map((text, index) => {
    const read = readPrinted(text);
    if (read.status !== "ok") throw new Error(text);
    return { number: index + 1, text, picture: doubts.length > 0, doubts, read, chunk: chunk("page-2") };
  })
});
const written = (prompt: string, overrides: Partial<GeneratedQuestion> = {}): GeneratedQuestion => ({
  kind: "multiple_choice", prompt, choices: ["Congress", "The president", "The courts", "The mayor"], correctChoice: 0, expectedAnswer: null,
  acceptedAnswers: [], explanation: "The guide says so.", difficulty: "core", sourceMarkers: [1], ...overrides
});
const model = (questions: GeneratedQuestion[]) => {
  const calls: Array<{ count: number; avoidPrompts?: string[] }> = [];
  return { calls, generate: async (args: { count: number; avoidPrompts?: string[] }) => { calls.push(args); return questions; } };
};
const writer = (args: Partial<Parameters<typeof questionWriter>[0]> = {}) => questionWriter({
  topics: [equations, branches], history: none, seed: "s", reader: page(["3x + 5 = 20", "x/2 = 7"]), retrieve: async () => [chunk("guide")],
  generate: model([]).generate, ...args
});

test("A math topic gets problems like the ones on the page, with the page they came from", async () => {
  const { generate, calls } = model([written("What does it mean to solve an equation?")]);
  const rows = await (await writer({ generate })).write({ topic: equations, count: 3, kinds: null });
  assert.equal(rows.length, 3);
  assert.equal(calls.length, 1);
  const math = rows.filter((row) => problemAsked(row.prompt));
  assert.equal(math.length, 2);
  for (const row of math) {
    assert.ok(!["3x + 5 = 20", "x/2 = 7"].includes(problemAsked(row.prompt)!.text));
    assert.equal(row.citations[0]?.pageNumber, 2);
    assert.match(row.explanation!, /practice problem like number [12] in your pages/);
    assert.ok(["recall", "core", "stretch"].includes(row.difficulty));
  }
});

test("If the model is down, a math topic still fills its quiz", async () => {
  const down = { generate: async () => { throw new Error("The model is down."); } };
  const rows = await (await writer(down)).write({ topic: equations, count: 5, kinds: null });
  assert.equal(rows.length, 5);
  assert.equal(new Set(rows.map((row) => problemAsked(row.prompt)!.text)).size, 5);
  await assert.rejects((await writer(down)).write({ topic: branches, count: 1, kinds: null }), /model is down/);
});

test("A model's math question with a wrong key never reaches the student", async () => {
  const bad = written("Solve 3x + 5 = 20", { choices: ["4", "5", "6", "7"], correctChoice: 0 });
  const good = written("What do you do first to solve an equation?");
  const rows = await (await writer({ generate: model([bad, good]).generate })).write({ topic: equations, count: 3, kinds: null });
  assert.ok(!rows.some((row) => row.prompt === bad.prompt));
  assert.ok(rows.some((row) => row.prompt === good.prompt));
});

test("A page the camera was unsure of is not used to make problems", async () => {
  const unsure = await writer({ reader: page(["3x + 5 = 20"], ["5"]) });
  assert.equal(unsure.hasMath(equations), false);
  assert.equal((await writer()).hasMath(equations), true);
  assert.equal((await writer()).hasMath(branches), false);
});

test("Only the kinds the student picked are written", async () => {
  const rows = await (await writer({ generate: async () => [] })).write({ topic: equations, count: 4, kinds: ["fill_blank"] });
  assert.deepEqual([...new Set(rows.map((row) => row.kind))], ["fill_blank"]);
});

test("Questions already asked are not written again, until there is nothing new left", async () => {
  const old = written("Which branch makes the laws?");
  const fresh = written("Who can veto a bill?");
  const history = { ...none, prompts: [{ topicId: "gov", prompt: old.prompt }] };
  const first = await (await writer({ history, generate: model([old, fresh]).generate })).write({ topic: branches, count: 1, kinds: null });
  assert.deepEqual(first.map((row) => row.prompt), [fresh.prompt]);
  const thin = await (await writer({ history, generate: model([old]).generate })).write({ topic: branches, count: 1, kinds: null });
  assert.deepEqual(thin.map((row) => row.prompt), [old.prompt]);
});

test("A test question must name its page", async () => {
  const generate = model([written("Which branch makes the laws?", { sourceMarkers: [] })]).generate;
  await assert.rejects((await writer({ generate })).write({ topic: branches, count: 1, kinds: null, needsSource: true }), /couldn't build enough/);
});

test("A topic with no pages hands its share to the others", async () => {
  const words = ["laws", "courts", "president", "voting", "taxes", "army", "treaties", "judges"];
  const generate = model(words.map((word) => written(`Who is in charge of ${word}?`))).generate;
  const rights = topic("rights", "The Bill of Rights"), empty = topic("empty", "Nothing filed yet");
  const make = await writer({ topics: [branches, empty, rights], generate, retrieve: async (asked) => asked.id === "empty" ? [] : [chunk(asked.id)] });
  const sets = await writeShares([{ topic: branches, count: 2 }, { topic: empty, count: 2 }, { topic: rights, count: 2 }],
    ({ topic: asked, count }, already: QuestionRow[]) => make.write({ topic: asked, count, kinds: null, already, fewer: true }));
  assert.deepEqual(sets.map((rows) => rows.length), [3, 0, 3]);
  assert.ok(sets[0]!.every((row) => row.topic_id === "gov") && sets[2]!.every((row) => row.topic_id === "rights"));
  assert.equal(new Set(sets[0]!.map((row) => row.prompt)).size, 3, "making up the rest never asks the same thing again");
});

test("A thin topic gives what it has, and nothing is asked for twice when every topic filled its share", async () => {
  const asked: number[] = [];
  const give = (most: Record<string, number>) => async ({ id, count }: { id: string; count: number }) => { asked.push(count); return Array.from({ length: Math.min(count, most[id]!) }, (_, at) => `${id}${at}`); };
  assert.deepEqual((await writeShares([{ id: "a", count: 3 }, { id: "b", count: 3 }], give({ a: 1, b: 9 }))).map((rows) => rows.length), [1, 5]);
  asked.length = 0;
  await writeShares([{ id: "a", count: 2 }, { id: "b", count: 1 }], give({ a: 9, b: 9 }));
  assert.deepEqual(asked, [2, 1]);
});

test("When no topic can write anything, the reason is the first one", async () => {
  await assert.rejects(writeShares([{ count: 1 }, { count: 1 }], async () => { throw new Error("The model is down."); }), /model is down/);
  await assert.rejects(writeShares([{ count: 1 }], async () => []), /couldn't build enough/);
});

const missedRow = (overrides: Partial<QuestionRow> = {}): QuestionRow & { id: string } => ({
  id: "q1", topic_id: "gov", kind: "multiple_choice", prompt: "Which branch makes the laws?", choices: ["Congress", "The president", "The courts", "The mayor"],
  correct_choice: 0, expected_answer: null, accepted_answers: [], explanation: "The guide says so.", difficulty: "core", citations: [], ...overrides
});
const asked = (overrides: Partial<AskedQuestion> = {}): AskedQuestion => ({
  questionId: "q1", topicId: "gov", kind: "multiple_choice", prompt: "Which branch makes the laws?", isCorrect: false, confidence: 2, answeredAt: at(1), ...overrides
});
const quiz = async (rows: Array<QuestionRow & { id: string }>, history: AskedQuestion[], count = 4, kinds: Parameters<typeof buildSmartQuiz>[0]["kinds"] = null) => {
  const past: PracticeHistory = { ...none, asked: history, prompts: history.map(({ topicId, prompt }) => ({ topicId, prompt })) };
  const generate = model(["one", "two", "three", "four", "five"].map((word) => written(`Question number ${word} about ${word}?`))).generate;
  return buildSmartQuiz({
    topics: [equations, branches], count, kinds, history: past, seed: "s", now,
    writer: await writer({ history: past, generate }), loadRows: async (ids) => rows.filter((row) => ids.includes(row.id))
  });
};

test("A missed question returns with its options moved, and the right one still right", async () => {
  const set = await quiz([missedRow()], [asked()]);
  assert.equal(set.length, 4);
  assert.equal(set[0]!.comeback, null);
  const back = set.find((entry) => entry.comeback)!;
  assert.equal(back.row.prompt, "Which branch makes the laws?");
  assert.notEqual(back.row.correct_choice, 0);
  assert.equal(back.row.choices[back.row.correct_choice!], "Congress");
  assert.deepEqual(back.comeback, { missedAt: at(1), guessed: false, similar: false });
  assert.ok(!("id" in back.row));
});

test("A missed math problem returns with new numbers", async () => {
  const prompt = "Solve for x: 3x + 5 = 20. x = ____";
  const row = missedRow({ topic_id: "eq", kind: "fill_blank", prompt, choices: [], correct_choice: null, expected_answer: "x = 5", accepted_answers: ["5"] });
  const set = await quiz([row], [asked({ topicId: "eq", kind: "fill_blank", prompt })]);
  const back = set.find((entry) => entry.comeback)!;
  assert.equal(back.comeback!.similar, true);
  assert.notEqual(back.row.prompt, prompt);
  const answer = back.row.accepted_answers[0]!;
  const grade = gradeMathAnswer(back.row, answer, null);
  assert.ok(grade && "isCorrect" in grade && grade.isCorrect);
});

test("A question whose pages are gone, or whose kind was not picked, does not come back", async () => {
  assert.ok((await quiz([], [asked()])).every((entry) => !entry.comeback));
  const set = await quiz([missedRow({ topic_id: "eq" })], [asked({ topicId: "eq" })], 2, ["fill_blank"]).catch((error: Error) => error);
  assert.ok(set instanceof Error || set.every((entry) => !entry.comeback));
});

test("Options that point at each other are left in place", async () => {
  const row = missedRow({ choices: ["Congress", "The courts", "The mayor", "None of these"], correct_choice: 0 });
  const back = (await quiz([row], [asked()])).find((entry) => entry.comeback)!;
  assert.deepEqual(back.row.choices, row.choices);
});

test("Topics take turns, and comebacks are counted by topic", () => {
  assert.deepEqual(takeTurns([["a1", "a2", "a3"], ["b1"], ["c1", "c2"]]), ["a1", "b1", "c1", "a2", "c2", "a3"]);
  const history = { ...none, asked: [asked(), asked({ questionId: "q2", prompt: "Who can veto a bill?" }), asked({ questionId: "q3", topicId: "eq", answeredAt: at(0.1) })] };
  assert.deepEqual(comebacksReady(history, now), { gov: 2 });
});

test("A comeback and a new question in one quiz never ask the same problem", async () => {
  const fractions = topic("fr", "Adding fractions");
  const missed: QuestionRow & { id: string } = {
    id: "missed", topic_id: "fr", kind: "fill_blank", prompt: "Work out: 3/4 + 2/3 = ____", choices: [], correct_choice: null, expected_answer: "17/12",
    accepted_answers: ["17/12"], explanation: null, difficulty: "core", citations: [{ documentId: "doc", documentName: "worksheet.pdf", pageNumber: 2 } as QuestionRow["citations"][number]]
  };
  const history: PracticeHistory = {
    asked: [{ questionId: "missed", topicId: "fr", kind: "fill_blank", prompt: missed.prompt, isCorrect: false, confidence: 2, answeredAt: at(1) }],
    evidence: [], prompts: [{ topicId: "fr", prompt: missed.prompt }]
  };
  for (let seed = 0; seed < 60; seed += 1) {
    const quiz = await buildSmartQuiz({
      topics: [fractions], count: 5, kinds: ["fill_blank"], history, seed: `s${seed}`, now, loadRows: async () => [missed],
      writer: await writer({ topics: [fractions], history, seed: `s${seed}`, reader: page(["1/2 + 1/3 ="]) })
    });
    const prompts = quiz.map(({ row }) => row.prompt);
    assert.equal(new Set(prompts).size, prompts.length, prompts.join(" | "));
  }
});

test("When the pages have run out of new questions, a comeback is still asked only once", async () => {
  const history: PracticeHistory = {
    asked: [asked()], evidence: [],
    prompts: [{ topicId: "gov", prompt: "Which branch makes the laws?" }, { topicId: "gov", prompt: "Who signs a bill?" }]
  };
  const { generate } = model([written("Which branch makes the laws?"), written("Who signs a bill?")]);
  const quiz = await buildSmartQuiz({
    topics: [branches], count: 2, kinds: null, history, seed: "s", now, loadRows: async () => [missedRow()], writer: await writer({ history, generate })
  });
  assert.deepEqual(quiz.map(({ row }) => row.prompt), ["Who signs a bill?", "Which branch makes the laws?"]);
});

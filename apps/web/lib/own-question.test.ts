import assert from "node:assert/strict";
import test from "node:test";
import type { RetrievedChunk } from "@studigo/ai";
import { isOwnQuestion, ownQuestion } from "./own-question";
import { MIN_SIMILARITY, retrieveForQuestion, type retrieveForRoom } from "./retrieval";

test("a student's own question is heard as one, however it is typed", () => {
  for (const said of [
    "Why do clouds form? I dont get it", "why do clouds form", "What is evaporation?", "whats transpiration mean", "ok but how does rain happen",
    "I don't get why it rains", "I don’t understand how clouds form", "Explain photosynthesis to me", "tell me about the three branches", "Is hail the same as snow?", "Who won the 1998 World Cup?",
    "How are you supposed to add fractions?", "how do I check my answer when I divide", "How would you work out the area of a circle?"
  ]) assert.equal(isOwnQuestion(said), true, said);
});

test("asking to practice still opens a question", () => {
  for (const said of [
    "Coach me through: Evaporation. Explain how water turns into vapor.", "Coach me across these selected topics: Rain, Snow. Which is colder?", "quiz me on evaporation", "Can you quiz me on clouds?",
    "Can we do evaporation?", "Give me another question", "Give me another practice question on this.", "What should I study next?", "what do I do now?", "Let's talk about tides", "Move on to the next question."
  ]) assert.equal(isOwnQuestion(said), false, said);
});

test("small talk and one-word replies are left alone", () => {
  for (const said of ["How are you?", "who are you", "What's your name?", "what's up dude", "why?", "yes", "evaporation", "I dont get it", ""]) assert.equal(isOwnQuestion(said), false, said);
});

test("the buttons under his answer work on that answer", () => {
  const intent = (text: string) => ({ "Make it simpler": "simplify", "Show me an example": "example", "Give me a hint": "help_request" })[text] ?? "answer";
  const asked = ["quiz me on rain", "Why do clouds form?"];
  assert.equal(ownQuestion("Make it simpler", intent, asked)?.question, "Why do clouds form?");
  const twice = ownQuestion("Show me an example", intent, [...asked, "Make it simpler", "Show me an example"]);
  assert.equal(twice?.question, "Why do clouds form?");
  assert.match(twice!.again!, /example/);
  assert.equal(ownQuestion("Make it simpler", intent, [...asked, "quiz me on rain"]), null, "after a question of his, they are about that question");
  assert.equal(ownQuestion("yes", intent, asked), null);
});

test("when no page is a sure match, the closest few are read; when one is, only the sure ones", async () => {
  const page = (id: string, similarity: number) => ({ id, similarity }) as RetrievedChunk;
  const asked: Array<number | undefined> = [];
  const from = (pages: RetrievedChunk[]) => (async (args) => { asked.push(args.minSimilarity); return pages; }) as typeof retrieveForRoom;
  const look = async (pages: RetrievedChunk[]) => (await retrieveForQuestion({ supabase: null as never, roomId: "r", query: "why does it snow" }, from(pages))).map((item) => item.id);
  assert.deepEqual(await look([page("a", .27), page("b", .2), page("c", .15), page("d", .14), page("e", .12)]), ["a", "b", "c", "d"]);
  assert.deepEqual(await look([page("a", MIN_SIMILARITY + .1), page("b", .2)]), ["a"]);
  assert.deepEqual(await look([]), []);
  assert.ok(asked.every((floor) => floor !== undefined && floor < MIN_SIMILARITY));
  process.env.STUDIGO_OWN_QUESTIONS = "0";
  try { await look([]); assert.equal(asked.at(-1), undefined); } finally { delete process.env.STUDIGO_OWN_QUESTIONS; }
});

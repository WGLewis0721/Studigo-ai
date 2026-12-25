process.env.OPENAI_API_KEY = "sk-test-not-a-real-key";
delete process.env.AI_GATEWAY_API_KEY;
delete process.env.OLLAMA_BASE_URL;
delete process.env.OPENAI_BASE_URL;

import assert from "node:assert/strict";
import { test } from "node:test";

type Reply = { keep_back?: string[]; feedback: string } | "down";
let replies: Reply[] = [], asked: Array<{ fields: string[]; user: string }> = [];
globalThis.fetch = (async (_url: unknown, init?: RequestInit) => {
  const body = JSON.parse(String(init?.body));
  asked.push({ fields: Object.keys(body.text.format.schema.properties), user: body.input[1].content });
  const reply = replies.shift()!;
  if (reply === "down") return new Response("{}", { status: 400, headers: { "content-type": "application/json" } });
  return Response.json({ id: "r", object: "response", created_at: 0, status: "completed", model: body.model, parallel_tool_calls: false, tool_choice: "auto", tools: [],
    output: [{ type: "message", id: "m", role: "assistant", status: "completed", content: [{ type: "output_text", text: JSON.stringify(reply), annotations: [] }] }] });
}) as typeof fetch;

const { generateCoachFeedback, givenAway } = await import("./coach");
const say = async (step: "clue" | "stronger" | "tell" | undefined, ...given: Reply[]) => {
  replies = given; asked = [];
  return generateCoachFeedback({
    question: "What has to happen to water vapor before a cloud can form?", learnerResponse: "the sun makes it hot", outcome: "incorrect", ...(step ? { step } : {}), evaluated: [], chunks: [],
    expectedConcepts: [{ id: "cool", description: "The vapor cools into tiny drops", weight: 1, critical: false }]
  });
};

test("a clue that says the answer is written again, once", async () => {
  const gives = { keep_back: ["cools", "drops"], feedback: "High up it gets cooler and turns into drops." }, keeps = { keep_back: ["cools", "drops"], feedback: "Picture your breath on a window in winter." };
  assert.equal(await say("clue", gives, keeps), keeps.feedback);
  assert.equal(asked.length, 2);
  assert.match(asked[1]!.user, /gave the answer away/);
  assert.equal(await say("stronger", keeps), keeps.feedback);
  assert.equal(asked.length, 1, "a good clue costs one call");
});

test("if the second try is no better, or never comes, the first clue still helps", async () => {
  const gives = { keep_back: ["drops"], feedback: "It turns into drops." };
  assert.equal(await say("clue", gives, { keep_back: ["drops"], feedback: "Drops, drops." }), gives.feedback);
  assert.equal(await say("clue", gives, "down"), gives.feedback);
});

test("telling the answer is one plain call, with nothing kept back", async () => {
  for (const step of ["tell", undefined] as const) {
    assert.equal(await say(step, { feedback: "It cools into tiny drops." }), "It cools into tiny drops.");
    assert.deepEqual([asked.length, asked[0]!.fields], [1, ["feedback"]]);
  }
});

test("a giveaway is caught however the word ends, unless the learner already has it", () => {
  assert.deepEqual(givenAway("It is cooling up there.", ["cools"], "What happens to vapor?"), ["cools"]);
  assert.deepEqual(givenAway("The vapor is on the move.", ["vapor"], "What happens to vapor?"), []);
  assert.deepEqual(givenAway("Think about supper power.", ["all the power", "up"], ""), []);
});

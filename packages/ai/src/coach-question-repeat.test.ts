process.env.OPENAI_API_KEY = "sk-test-not-a-real-key";
delete process.env.AI_GATEWAY_API_KEY;
delete process.env.OLLAMA_BASE_URL;
delete process.env.OPENAI_BASE_URL;

import assert from "node:assert/strict";
import { test } from "node:test";

let replies: string[] = [], asked: string[] = [];
globalThis.fetch = (async (_url: unknown, init?: RequestInit) => {
  const body = JSON.parse(String(init?.body));
  asked.push(body.input[1].content);
  const text = JSON.stringify({ question: replies.shift(), expected_concepts: [{ id: "a", description: "Says why", weight: 1, critical: false }], source_markers: [1] });
  return Response.json({ id: "r", object: "response", created_at: 0, status: "completed", model: body.model, parallel_tool_calls: false, tool_choice: "auto", tools: [],
    output: [{ type: "message", id: "m", role: "assistant", status: "completed", content: [{ type: "output_text", text, annotations: [] }] }] });
}) as typeof fetch;

const { generateCoachQuestion, sameQuestion } = await import("./coach");
const chunk = { id: "c1", documentId: "d", content: "The sun heats water. Vapor cools into drops.", documentTitle: "Water", pageNumber: 1, similarity: 1 } as never;
const sun = "How does the sun cause water in lakes to turn into water vapor?", clouds = "Why do drops form high in the sky?";
const ask = async (alreadyAsked: string[] | undefined, ...given: string[]) => { replies = given; asked = []; return (await generateCoachQuestion({ topicTitle: "Water", objective: null, chunks: [chunk], ...(alreadyAsked ? { alreadyAsked } : {}) })).question; };

test("a question he just asked is asked for again, once", async () => {
  assert.equal(await ask([sun], "How does the Sun cause lake water to turn into water vapor?", clouds), clouds);
  assert.equal(asked.length, 2);
  assert.match(asked[0]!, /How does the sun cause water/);
  assert.equal(await ask([sun], clouds), clouds);
  assert.equal(asked.length, 1, "a new question costs one call");
  assert.equal(await ask([sun], sun, sun), sun, "one page may only have one question in it");
  assert.equal(asked.length, 2);
});

test("nothing asked yet leaves the request as it was", async () => {
  assert.equal(await ask(undefined, sun), sun);
  assert.doesNotMatch(asked[0]!, /alreadyAsked/);
});

test("the same question is known by its words, not its order or endings", () => {
  assert.ok(sameQuestion(sun, "How does the sun turn lake water into water vapor?"));
  assert.ok(!sameQuestion(sun, clouds));
  assert.ok(!sameQuestion("What happens when two north poles meet?", "What happens when a north and a south pole meet?") );
});

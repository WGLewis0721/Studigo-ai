// Through the real OpenAI SDK with a fake network: how much room each kind of answer gets,
// and what a student is told when an answer still does not fit.
process.env.OPENAI_API_KEY = "sk-test-not-a-real-key";
process.env.STUDIGO_AI_ADMISSION = "1";
delete process.env.AI_GATEWAY_API_KEY;
delete process.env.OLLAMA_BASE_URL;
delete process.env.STUDIGO_MAX_OUTPUT_TOKENS;

import assert from "node:assert/strict";
import test from "node:test";
import type { RetrievedChunk } from "./grounding";
import { withProviderWorkBudget } from "./provider-budget";
import { extractTopicMap, generateFlashcards, generateQuizQuestions, gradeShortAnswer } from "./study";

let limit = 0;
let answer = "{}";
let cutOff = false;
globalThis.fetch = (async (_url: unknown, init?: RequestInit) => {
  limit = JSON.parse(String(init?.body)).max_output_tokens;
  return Response.json({
    id: "resp_1", object: "response", created_at: 0, model: "gpt-4.1-mini",
    status: cutOff ? "incomplete" : "completed", incomplete_details: cutOff ? { reason: "max_output_tokens" } : null,
    output: [{ type: "message", id: "msg_1", role: "assistant", status: "completed", content: [{ type: "output_text", text: answer, annotations: [] }] }],
    parallel_tool_calls: false, tool_choice: "auto", tools: []
  });
}) as typeof fetch;

const chunks = [{ id: "c1", documentId: "d1", documentName: "Guide", pageNumber: 1, content: "Mars is red." }] as unknown as RetrievedChunk[];
const inBudget = <T>(run: () => Promise<T>) => withProviderWorkBudget("topic-regenerate", new AbortController().signal, run);
const guide = { materialText: "Know the planets.", sourceLabel: "Guide", isTeacherStudyGuide: true };

test("a long list of topics, questions or cards gets room to finish", async () => {
  answer = '{"topics":[]}';
  await inBudget(() => extractTopicMap(guide));
  // Sixty topics is the most a map keeps, at roughly 68 tokens each.
  assert.ok(limit >= 60 * 68, `topic map: ${limit}`);

  answer = '{"questions":[]}';
  await inBudget(() => generateQuizQuestions({ chunks, count: 10 }));
  // About 126 tokens for an ordinary multiple choice question, so allow for wordy ones.
  assert.ok(limit >= 10 * 200, `ten questions: ${limit}`);

  answer = '{"cards":[]}';
  await inBudget(() => generateFlashcards({ chunks, count: 20 }));
  assert.ok(limit >= 20 * 80, `twenty cards: ${limit}`);
});

test("no answer may pass the hard cap, and short ones keep the small limit", async () => {
  answer = '{"questions":[]}';
  await inBudget(() => generateQuizQuestions({ chunks, count: 60 }));
  assert.equal(limit, 4096);
  await inBudget(() => generateQuizQuestions({ chunks, count: 1 }));
  assert.equal(limit, 1200);
  answer = '{"score":1,"feedback":"Yes."}';
  await inBudget(() => gradeShortAnswer({ question: "Which planet is red?", expectedAnswer: "Mars", learnerAnswer: "The red one, I think" }));
  assert.equal(limit, 1200);
});

test("an operator's own limit still wins", async () => {
  process.env.STUDIGO_MAX_OUTPUT_TOKENS = "900";
  answer = '{"questions":[]}';
  try {
    await inBudget(() => generateQuizQuestions({ chunks, count: 10 }));
    assert.equal(limit, 900);
  } finally {
    delete process.env.STUDIGO_MAX_OUTPUT_TOKENS;
  }
});

test("an answer that was cut off says so in words a student can act on", async () => {
  cutOff = true;
  try {
    // Cut off halfway, and cut off at a spot that happens to parse: neither may pass as whole.
    for (answer of ['{"topics":[{"title":"Mars","obj', '{"topics":[]}']) {
      await assert.rejects(inBudget(() => extractTopicMap(guide)), (error: Error) => {
        assert.match(error.message, /smaller/i);
        assert.doesNotMatch(error.message, /JSON|token|studigo_/i);
        return true;
      });
    }
    answer = '{"questions":[{"kind"';
    await assert.rejects(inBudget(() => generateQuizQuestions({ chunks, count: 10 })), /too long to finish/i);
  } finally {
    cutOff = false;
  }
});

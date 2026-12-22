// Its own file because the model client keeps the first fetch it was made with.
process.env.OPENAI_API_KEY = "synthetic-offline-test-key";
delete process.env.STUDIGO_AI_ADMISSION;

import assert from "node:assert/strict";
import test from "node:test";
import { ocrImage, ocrPagePdf } from "./ocr";

const prompts: string[] = [];
globalThis.fetch = (async (_url: unknown, init?: RequestInit) => {
  prompts.push(JSON.parse(String(init?.body)).input[0].content[0].text);
  return Response.json({
    id: "r", object: "response", status: "completed", error: null,
    output: [{ type: "message", id: "m", role: "assistant", status: "completed", content: [{ type: "output_text", text: "1. 3x = 6", annotations: [] }] }]
  });
}) as typeof fetch;

test("math rules reach the page reader only when math reading is on", async () => {
  const photo = { bytes: new Uint8Array(10), mimeType: "image/png" };
  await ocrImage(photo);
  await ocrImage({ ...photo, math: true });
  await ocrPagePdf({ pdf: new Uint8Array([37, 80, 68, 70]), filename: "page.pdf", math: true });
  assert.doesNotMatch(prompts[0]!, /math problem|\[\?\]|Handwritten/);
  assert.match(prompts[1]!, /math problem on one line.*\[\?\].*Handwritten:/);
  assert.equal(prompts[2], prompts[1]);
});

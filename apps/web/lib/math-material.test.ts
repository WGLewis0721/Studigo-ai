import assert from "node:assert/strict";
import test from "node:test";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { RetrievedChunk } from "@studigo/ai";
import { materialReader } from "./math-material";

/** Two tables that answer whatever filters they are given with fixed rows. */
function room(pages: Array<{ id: string; document: string; content: string; revision?: number; ocr?: boolean }>, documents: Record<string, number>) {
  const answers = (rows: unknown[]) => {
    const query: Record<string, unknown> = { then: (done: (value: unknown) => unknown) => Promise.resolve({ data: rows, error: null }).then(done) };
    for (const step of ["select", "eq", "in", "filter", "order", "limit"]) query[step] = () => query;
    return query;
  };
  const supabase = {
    from: (table: string) => answers(table === "documents"
      ? Object.entries(documents).map(([id, active_revision]) => ({ id, active_revision }))
      : pages.map((page, at) => ({ id: page.id, document_id: page.document, revision: page.revision ?? 1, chunk_index: at, ocr: page.ocr })))
  } as unknown as SupabaseClient;
  return materialReader({
    supabase, roomId: "room",
    fetchChunks: async (_client, _room, ids) => pages.filter((page) => ids.includes(page.id))
      .map((page) => ({ id: page.id, documentId: page.document, documentName: `${page.document}.pdf`, content: page.content, pageNumber: 1 }) as unknown as RetrievedChunk)
  });
}

test("Every printed problem the engine can read is found, in order, with its page", async () => {
  const found = await room([
    { id: "p1", document: "worksheet", content: "Practice\n1. x + 7 = 12\n2. 3x + 5 = 20\n3. x^2 = 9" },
    { id: "p2", document: "worksheet", content: "4. 1/2 + 1/3 =" }
  ], { worksheet: 1 }).all();
  assert.deepEqual(found.map((problem) => problem.number), [1, 2, 4]);
  assert.deepEqual(found.map((problem) => problem.chunk.id), ["p1", "p1", "p2"]);
});

test("An answer key and an old copy of a file are not practice material", async () => {
  const found = await room([
    { id: "old", document: "worksheet", content: "1. x + 1 = 2", revision: 1 },
    { id: "new", document: "worksheet", content: "1. x + 9 = 12", revision: 2 },
    { id: "key", document: "answers", content: "1. x = 3" }
  ], { worksheet: 2, answers: 1 }).all();
  assert.deepEqual(found.map((problem) => problem.chunk.id), ["new"]);
});

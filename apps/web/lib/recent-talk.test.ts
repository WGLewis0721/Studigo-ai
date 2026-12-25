import assert from "node:assert/strict";
import { test } from "node:test";
import type { SupabaseClient } from "@supabase/supabase-js";
import { recentTalk } from "./recent-talk";

/** A messages table that really orders and really stops at the limit. */
function table(count: number) {
  const rows = Array.from({ length: count }, (_, i) => ({ conversation_id: "c", role: i % 2 ? "assistant" : "user", content: `line ${i + 1}`, created_at: i }));
  let picked = rows;
  const query = {
    select: () => query,
    eq: (_: string, id: string) => { picked = picked.filter((row) => row.conversation_id === id); return query; },
    order: (_: string, { ascending }: { ascending: boolean }) => { picked = [...picked].sort((a, b) => ascending ? a.created_at - b.created_at : b.created_at - a.created_at); return query; },
    limit: async (n: number) => ({ data: picked.slice(0, n), error: null })
  };
  return { from: () => query } as unknown as SupabaseClient;
}

test("a long talk gives him the latest lines, oldest first", async () => {
  const lines = (await recentTalk(table(50), "c")).map((line) => line.content);
  assert.deepEqual([lines.length, lines[0], lines.at(-1)], [20, "line 31", "line 50"]);
});

test("a short talk comes whole, and a new one is empty", async () => {
  assert.deepEqual((await recentTalk(table(3), "c")).map((line) => line.content), ["line 1", "line 2", "line 3"]);
  assert.deepEqual(await recentTalk(table(0), "c"), []);
});

import assert from "node:assert/strict";
import test from "node:test";
import type { SupabaseClient } from "@supabase/supabase-js";
import { assembleRestoredThreads, savePointer, type ThreadPointer } from "./thread-restore";

const owner = "11111111-1111-4111-8111-111111111111";
const roomId = "22222222-2222-4222-8222-222222222222";
const chat = "33333333-3333-4333-8333-333333333333";
const topic = "44444444-4444-4444-8444-444444444444";
const coach = { ownerId: owner, roomId, surface: "coach" as const };

/** Upserts the way Postgres does: a new row gets the defaults, an old row changes only in the columns sent. */
function pointerTable(error: { message: string } | null = null) {
  const rows = new Map<string, ThreadPointer>();
  const client = {
    from: (table: string) => {
      assert.equal(table, "chat_thread_pointers");
      return {
        upsert: async (row: ThreadPointer, options: { onConflict: string }) => {
          assert.equal(options.onConflict, "owner_id,room_id,surface");
          if (error) return { error };
          const key = `${row.owner_id} ${row.room_id} ${row.surface}`;
          rows.set(key, { ...(rows.get(key) ?? { conversation_id: null, cursor_index: 0, topic_ids: [] }), ...row });
          return { error: null };
        }
      };
    }
  } as unknown as SupabaseClient;
  const reload = () => assembleRestoredThreads({
    requesterId: owner, roomId, roomOwnerId: owner, pointers: [...rows.values()],
    conversations: [{ id: chat, owner_id: owner, room_id: roomId, surface: "coach", archived_at: null }],
    messagesByConversation: { [chat]: [
      { id: "b", role: "assistant", content: "Did I read it right?", created_at: "2026-12-22T12:00:01Z" },
      { id: "a", role: "user", content: "Can you help me with problem 3?", created_at: "2026-12-22T12:00:00Z" }
    ] }
  }).coach;
  return { client, reload };
}

test("a chat is there on reload as soon as the server knows about it", async () => {
  const { client, reload } = pointerTable();
  assert.equal(reload().messages.length, 0);
  assert.equal(await savePointer(client, coach, { conversationId: chat }), true);
  assert.deepEqual(reload().messages.map((message) => message.content), ["Can you help me with problem 3?", "Did I read it right?"]);
});

test("saving the topics leaves the saved chat alone, and saving the chat leaves the topics alone", async () => {
  const { client, reload } = pointerTable();
  await savePointer(client, coach, { cursorIndex: 2, topicIds: [topic] });
  await savePointer(client, coach, { conversationId: chat });
  assert.deepEqual([reload().conversationId, reload().cursorIndex, reload().topicIds], [chat, 2, [topic]]);
  await savePointer(client, coach, { conversationId: undefined, cursorIndex: 0, topicIds: [] });
  assert.deepEqual([reload().conversationId, reload().cursorIndex, reload().topicIds], [chat, 0, []]);
});

test("starting a new chat forgets the old one", async () => {
  const { client, reload } = pointerTable();
  await savePointer(client, coach, { conversationId: chat });
  await savePointer(client, coach, { conversationId: null, cursorIndex: 0, topicIds: [] });
  assert.equal(reload().conversationId, null);
});

test("a save that fails says so", async () => {
  assert.equal(await savePointer(pointerTable({ message: "down" }).client, coach, { conversationId: chat }), false);
});

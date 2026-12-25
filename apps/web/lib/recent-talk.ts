import type { SupabaseClient } from "@supabase/supabase-js";
import { parseMathMessage } from "./math-view";

export type TalkLine = { role: "user" | "assistant"; content: string };

/** The latest lines of a talk, oldest first: what he and the learner just said. */
export async function recentTalk(supabase: SupabaseClient, conversationId: string, lines = 20): Promise<TalkLine[]> {
  const { data } = await supabase
    .from("messages")
    .select("role, content")
    .eq("conversation_id", conversationId)
    .order("created_at", { ascending: false })
    .limit(lines);
  return ((data ?? []) as Array<{ role: string; content: string }>)
    .reverse()
    .filter((line) => line.role === "user" || line.role === "assistant")
    .map((line) => ({ role: line.role as TalkLine["role"], content: parseMathMessage(line.content)?.words ?? line.content }));
}

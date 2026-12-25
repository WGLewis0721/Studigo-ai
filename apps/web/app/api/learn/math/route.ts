import { requireApiUser } from "@/lib/auth";
import { isUuid } from "@/lib/ids";
import { mathLesson } from "@/lib/math-lesson";
import { materialReader, topicForProblem } from "@/lib/math-material";
import { programFlag } from "@/lib/program-flags";
import { assertRoomAccess, fetchChunksByIds } from "@/lib/retrieval";
import { TOPIC_COLUMNS, type Topic } from "@/lib/rooms";

export const runtime = "nodejs";
const headers = { "Cache-Control": "no-store" };

/** The math part of a topic's lesson: two new problems like one on the student's own pages. No model is asked, and nothing is saved. */
export async function GET(request: Request) {
  const { supabase, user, unauthorized } = await requireApiUser();
  if (!user) return unauthorized;
  const query = new URL(request.url).searchParams, roomId = query.get("roomId") ?? "", topicId = query.get("topicId") ?? "", take = Number(query.get("take") ?? 0);
  if (!isUuid(roomId) || !isUuid(topicId) || !Number.isSafeInteger(take) || take < 0 || take > 999) return Response.json({ error: "Invalid lesson" }, { status: 400, headers });
  if (!programFlag("STUDIGO_MATH_COACH")) return Response.json({ math: null }, { headers });
  if (!await assertRoomAccess(supabase, roomId)) return Response.json({ error: "Room not found" }, { status: 404, headers });
  try {
    const { data, error } = await supabase.from("topics").select(TOPIC_COLUMNS).eq("room_id", roomId).eq("active", true);
    if (error) throw error;
    const topics = (data ?? []) as Topic[];
    const printed = (await materialReader({ supabase, roomId, fetchChunks: fetchChunksByIds }).all())
      .filter(({ read, doubts }) => !doubts.length && topicForProblem(topics, read.problem)?.id === topicId)
      .map(({ read, number, chunk }) => ({ problem: read.problem, number, page: chunk.pageNumber ?? null }));
    return Response.json({ math: mathLesson(printed, `${topicId}:${new Date().toISOString().slice(0, 10)}:${take}`) }, { headers });
  } catch {
    return Response.json({ error: "Could not read the problems on these pages." }, { status: 503, headers });
  }
}

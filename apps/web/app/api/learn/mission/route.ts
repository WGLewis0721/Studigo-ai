import { requireApiUser } from "@/lib/auth";
import { isUuid } from "@/lib/ids";
import { isQuestionNumber } from "@/lib/learn-journey";
import { findLessonPassage, readJourney, saveQuestion } from "@/lib/learn-journey-store";
import { programFlag } from "@/lib/program-flags";
import { createServiceSupabaseClient } from "@/lib/supabase/service";

export const runtime = "nodejs";
const headers = { "Cache-Control": "no-store" };

// The mission API is available to authenticated learners in all rooms.
// SQL verifies p_owner/p_room, source revision, authorized topic and receipts.
// Only the server service role can execute these RPCs.

type Lesson = { mission: { topic_id: string; phase: string; paused: boolean } | null };

/** With the journey on, every answer also says what is finished and which question comes back. */
async function withJourney(service: ReturnType<typeof createServiceSupabaseClient>, owner: string, room: string, lesson: Lesson) {
  if (!programFlag("STUDIGO_GUIDED_JOURNEY")) return Response.json(lesson, { headers });
  try {
    return Response.json({ ...lesson, journey: await readJourney(service, owner, room, lesson.mission) }, { headers });
  } catch {
    return Response.json({ error: "Could not read your place in this guide." }, { status: 503, headers });
  }
}

export async function GET(request: Request) {
  const { user, unauthorized } = await requireApiUser();
  if (!user) return unauthorized;
  const roomId = new URL(request.url).searchParams.get("roomId") ?? "";
  if (!isUuid(roomId)) return Response.json({ error: "Invalid room" }, { status: 400, headers });
  const service = createServiceSupabaseClient();
  const result = await service.rpc("read_learn_mission", { p_owner: user.id, p_room: roomId });
  if (result.error) return Response.json({ error: result.error.code === "42501" ? "Room not found" : "Could not read this mission" }, { status: result.error.code === "42501" ? 404 : 503, headers });
  return withJourney(service, user.id, roomId, result.data as Lesson);
}

export async function POST(request: Request) {
  const { supabase, user, unauthorized } = await requireApiUser();
  if (!user) return unauthorized;
  if (Number(request.headers.get("content-length") ?? 0) > 2048) return Response.json({ error: "Request too large" }, { status: 413, headers });
  const body = await request.json().catch(() => null) as Record<string, unknown> | null;
  const roomId = body?.roomId;
  const topicId = body?.topicId;
  const requestId = body?.requestId;
  const expected = body?.expectedRevision;
  const action = body?.action;
  const reflection = body?.reflection ?? null;
  let chunkId = body?.chunkId ?? null;
  const journey = programFlag("STUDIGO_GUIDED_JOURNEY");
  if (typeof roomId !== "string" || !isUuid(roomId) || typeof topicId !== "string" || !isUuid(topicId)
    || typeof requestId !== "string" || !isUuid(requestId) || !Number.isSafeInteger(expected) || (expected as number) < 0
    || !["start", "restart", "advance", "back", "pause", "resume", ...(journey ? ["question"] : [])].includes(String(action))
    || (action === "question" && !isQuestionNumber(body?.question))
    || ((action === "start" || action === "restart") && !(journey && chunkId === null) ? typeof chunkId !== "string" || !isUuid(chunkId) : chunkId !== null)
    || (reflection !== null && reflection !== "ready" && reflection !== "review")) {
    return Response.json({ error: "Invalid mission action" }, { status: 400, headers });
  }
  const service = createServiceSupabaseClient();
  if (action === "question") {
    const read = await service.rpc("read_learn_mission", { p_owner: user.id, p_room: roomId });
    if (read.error) return Response.json({ error: read.error.code === "42501" ? "Room not found" : "Could not save your place." }, { status: read.error.code === "42501" ? 404 : 503, headers });
    const mission = (read.data as Lesson).mission as (Lesson["mission"] & { revision: number }) | null;
    if (!mission || mission.topic_id !== topicId || mission.revision !== expected || mission.paused || mission.phase === "done") {
      return Response.json({ error: "The mission or its source changed. Reload to continue." }, { status: 409, headers });
    }
    const saved = await saveQuestion(service, { requestId, owner: user.id, room: roomId, mission, question: body?.question as number });
    return Response.json(saved ? { saved: true } : { error: "Could not save your place." }, { status: saved ? 200 : 503, headers });
  }
  if ((action === "start" || action === "restart") && chunkId === null) {
    try {
      chunkId = await findLessonPassage(supabase, roomId, topicId);
    } catch {
      return Response.json({ error: "I couldn't open your pages just now. Try again." }, { status: 503, headers });
    }
    if (!chunkId) return Response.json({ error: "I can't find this topic in your files yet. Add a page about it, or pick another topic." }, { status: 422, headers });
  }
  const result = await service.rpc("commit_learn_mission", {
    p_owner: user.id, p_room: roomId, p_topic: topicId, p_request: requestId,
    p_expected: expected, p_action: action, p_reflection: reflection, p_chunk: chunkId
  });
  if (result.error) {
    const code = result.error.code;
    return Response.json({ error: code === "40001" ? "The mission or its source changed. Reload to continue."
      : code === "42501" ? "Room not found" : code === "22023" ? "This action or source is unavailable."
      : code === "23505" ? "This request ID was already used for another action." : "Could not save the mission." },
      { status: code === "40001" || code === "23505" ? 409 : code === "42501" ? 404 : code === "22023" ? 422 : 503, headers });
  }
  return withJourney(service, user.id, roomId, result.data as Lesson);
}

import type { SupabaseClient } from "@supabase/supabase-js";
import { testDateOf } from "@/components/grown-ups/plan-choices";
import { requireApiUser } from "@/lib/auth";
import { familyPlan, type FamilyPlan } from "@/lib/family-plan";
import { loadReadingGuideEdition } from "@/lib/guide-reading";
import { programFlag } from "@/lib/program-flags";
import { assertRoomAccess } from "@/lib/retrieval";
import { listTopics } from "@/lib/rooms";
import { revisionStamp, selectCurrentBlocks } from "@/lib/source-freshness";
import { buildStudyPack, parsePackQuery, type PackQuestionSource } from "@/lib/study-pack";
import { buildStudyPackPdf } from "@/lib/study-pack-pdf";
import { createServiceSupabaseClient } from "@/lib/supabase/service";

export const runtime = "nodejs";
export const maxDuration = 60;

const PRIVATE = "private, no-store";
const LOOKUP_BATCH = 100;

function deny(error: string, status: number) {
  return Response.json({ error }, { status, headers: { "Cache-Control": PRIVATE } });
}

function filename(title: string): string {
  const slug = title
    .normalize("NFKD")
    .replace(/[^a-zA-Z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80) || "Studigo";
  return `${slug}-Study-Pack.pdf`;
}

function chunkIdsOf(citations: unknown): string[] {
  if (!Array.isArray(citations)) return [];
  return citations.flatMap((item) => {
    const chunkId = (item as { chunkId?: unknown } | null)?.chunkId;
    return typeof chunkId === "string" && chunkId ? [chunkId] : [];
  });
}

async function currentChunkIds(
  supabase: SupabaseClient,
  roomId: string,
  documents: Array<{ id: string; revision: number | null }>,
  chunkIds: string[]
): Promise<Set<string> | null> {
  const current = new Set<string>();
  for (let offset = 0; offset < chunkIds.length; offset += LOOKUP_BATCH) {
    const batch = chunkIds.slice(offset, offset + LOOKUP_BATCH);
    const read = await supabase.from("document_chunks").select("id, document_id, revision").eq("room_id", roomId).in("id", batch);
    if (read.error) return null;
    const rows = (read.data ?? []).map((chunk) => ({
      id: String(chunk.id),
      documentId: String(chunk.document_id),
      revision: revisionStamp(chunk.revision) ?? -1
    }));
    for (const chunk of selectCurrentBlocks(documents, rows)) current.add(chunk.id);
  }
  return current;
}

export async function GET(request: Request) {
  if (!programFlag("STUDIGO_GROWN_UPS")) return deny("Not found", 404);

  const { supabase, user, unauthorized } = await requireApiUser();
  if (!user) return unauthorized;

  const query = parsePackQuery(new URL(request.url).searchParams);
  if (!query.ok) return deny(query.message, 400);
  const { roomId, days, minutes, page, format, zone } = query.value;

  const room = await assertRoomAccess(supabase, roomId);
  if (!room) return deny("Study Room not found", 404);

  const roomRead = await supabase.from("study_rooms").select("title, subject, test_date").eq("id", roomId).maybeSingle();
  if (roomRead.error || !roomRead.data) return deny("Could not load this Study Room.", 409);
  const testDate = testDateOf(roomRead.data.test_date);

  const topics = await listTopics(roomId).catch(() => null);
  if (!topics) return deny("Could not load the study scope.", 409);

  const guide = await loadReadingGuideEdition(supabase, roomId);
  if ("error" in guide) return deny("Could not load the study guide.", 409);

  const [documentRead, blockRead, attemptRead, questionRead] = await Promise.all([
    supabase.from("documents").select("id, active_revision").eq("room_id", roomId),
    supabase.from("source_blocks").select("block_key, revision, document_id").eq("room_id", roomId),
    supabase.from("quiz_attempts").select("question_id").eq("room_id", roomId).order("created_at", { ascending: false }),
    // Answer keys are hidden from a student's own login, so the server reads them for the owner checked above.
    createServiceSupabaseClient().from("quiz_questions")
      .select("id, topic_id, kind, prompt, choices, correct_choice, expected_answer, explanation, citations")
      .eq("room_id", roomId).eq("owner_id", user.id)
      .order("created_at", { ascending: false })
  ]);
  if (documentRead.error || blockRead.error) return deny("Could not verify study sources.", 409);
  if (attemptRead.error || questionRead.error) return deny("Could not load your saved questions.", 409);

  const documents = (documentRead.data ?? []).map((document) => ({
    id: String(document.id),
    revision: revisionStamp(document.active_revision)
  }));
  const blockKeys = new Set(selectCurrentBlocks(documents, (blockRead.data ?? []).map((block) => ({
    blockKey: String(block.block_key),
    documentId: String(block.document_id),
    revision: revisionStamp(block.revision) ?? -1
  }))).map((block) => block.blockKey));

  // Only questions already answered: their answers have been shown. The rest would give a quiz away.
  const shown = new Set((attemptRead.data ?? []).map((attempt) => attempt.question_id));
  const rows = ((questionRead.data ?? []) as Array<Record<string, unknown>>).filter((row) => shown.has(row.id)).reverse();
  const chunkIds = await currentChunkIds(supabase, roomId, documents, [...new Set(rows.flatMap((row) => chunkIdsOf(row.citations)))]);
  if (!chunkIds) return deny("Could not verify study sources.", 409);

  const questions: PackQuestionSource[] = rows.map((row) => ({
    id: String(row.id),
    topicId: row.topic_id ? String(row.topic_id) : null,
    kind: String(row.kind ?? "multiple_choice"),
    prompt: row.prompt,
    choices: row.choices,
    correctChoice: typeof row.correct_choice === "number" ? row.correct_choice : null,
    expectedAnswer: typeof row.expected_answer === "string" ? row.expected_answer : null,
    explanation: typeof row.explanation === "string" ? row.explanation : null,
    citations: row.citations
  }));

  let plan: FamilyPlan;
  try {
    plan = familyPlan({ topics, testDate, days, minutes, now: Date.now(), zone });
  } catch {
    return deny("The plan could not be worked out for this class.", 409);
  }

  const pack = buildStudyPack({
    roomId,
    classTitle: roomRead.data.title,
    subject: roomRead.data.subject,
    testDate,
    days,
    minutes,
    createdAt: new Date().toISOString(),
    topics: topics.map((topic) => ({
      id: topic.id,
      title: topic.title,
      objective: topic.objective,
      keyTerms: Array.isArray(topic.key_terms) ? topic.key_terms : []
    })),
    guide: guide.content,
    questions,
    source: { blockKeys, chunkIds },
    plan
  });

  if (format === "json") {
    return Response.json(pack, { headers: { "Cache-Control": PRIVATE } });
  }
  const file = await buildStudyPackPdf(pack, { page });
  return new Response(Buffer.from(file), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${filename(roomRead.data.title)}"`,
      "Cache-Control": PRIVATE
    }
  });
}

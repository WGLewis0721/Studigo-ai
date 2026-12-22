import type { SupabaseClient } from "@supabase/supabase-js";
import { isPageCitable, type PageCoverageEntry } from "@studigo/documents";
import { chooseLessonPassage, savedQuestion, topicSearchWords, type Journey, type LessonPassage } from "./learn-journey";

type Mission = { topic_id: string; phase: string; paused: boolean };

/**
 * What the student has finished and where they stopped, read from the receipts the lesson already
 * keeps for every move. Learning only: nothing here is a grade.
 */
export async function readJourney(service: SupabaseClient, owner: string, room: string, mission: Mission | null): Promise<Journey> {
  const receipts = () => service.from("learn_mission_receipts");
  const [finished, latest] = await Promise.all([
    receipts().select("topic:snapshot->mission->>topic_id").eq("owner_id", owner).eq("room_id", room).eq("snapshot->mission->>phase", "done"),
    receipts().select("fingerprint").eq("owner_id", owner).eq("room_id", room)
      .in("fingerprint->>action", ["start", "restart", "advance", "back", "question"])
      .order("created_at", { ascending: false }).limit(1).maybeSingle()
  ]);
  if (finished.error || latest.error) throw new Error("Could not read the journey.");
  const done = (finished.data as unknown as Array<{ topic: string | null }>).flatMap((row) => row.topic ?? []);
  return { done: [...new Set(done)], question: savedQuestion(latest.data?.fingerprint as Record<string, unknown> | undefined, mission) };
}

/** Remembers which question of the current step the student is on. */
export async function saveQuestion(service: SupabaseClient, args: { requestId: string; owner: string; room: string; mission: Mission; question: number }): Promise<boolean> {
  const { error } = await service.from("learn_mission_receipts").insert({
    request_id: args.requestId, owner_id: args.owner, room_id: args.room, snapshot: {},
    fingerprint: { action: "question", topic: args.mission.topic_id, phase: args.mission.phase, question: args.question }
  });
  // The same request sent twice is the same place saved once.
  return !error || error.code === "23505";
}

/** Finds the passage a topic's lesson teaches from, using only the student's own current files. */
export async function findLessonPassage(supabase: SupabaseClient, room: string, topicId: string): Promise<string | null> {
  const [topicRead, pagesRead, documentsRead] = await Promise.all([
    supabase.from("topics").select("title, objective, key_terms, source_document_ids").eq("id", topicId).eq("room_id", room).eq("active", true).maybeSingle(),
    supabase.from("topic_source_memberships").select("evidence").eq("topic_id", topicId).eq("active", true),
    supabase.from("documents").select("id, status, active_revision, page_coverage").eq("room_id", room).in("status", ["ready", "partial"])
  ]);
  if (topicRead.error || pagesRead.error || documentsRead.error) throw new Error("Could not read the materials for this topic.");
  if (!topicRead.data) return null;
  const sources = (topicRead.data.source_document_ids ?? []) as string[];
  const documents = new Map((documentsRead.data as Array<{ id: string; active_revision: number; page_coverage: PageCoverageEntry[] | null }>)
    .filter((document) => !sources.length || sources.includes(document.id)).map((document) => [document.id, document]));
  if (!documents.size) return null;

  const topic = { title: topicRead.data.title as string, objective: topicRead.data.objective as string | null, keyTerms: (topicRead.data.key_terms ?? []) as string[] };
  const matched = (pagesRead.data as Array<{ evidence: Array<{ documentId: string; pageNumber: number | null }> | null }>)
    .flatMap((row) => row.evidence ?? []).filter((page) => documents.has(page.documentId));
  const passages = () => supabase.from("document_chunks").select("id, document_id, page_number, chunk_index, revision, content")
    .eq("room_id", room).in("document_id", [...documents.keys()]).order("chunk_index").limit(200);
  const pageNumbers = [...new Set(matched.flatMap((page) => page.pageNumber ?? []))];
  const search = topicSearchWords(topic);
  const reads = await Promise.all([
    ...(pageNumbers.length ? [passages().in("page_number", pageNumbers)] : []),
    ...(search.length ? [passages().or(search.map((word) => `content.ilike.%${word}%`).join(","))] : [])
  ]);
  if (reads.some((read) => read.error)) throw new Error("Could not read the materials for this topic.");
  const current = reads.flatMap((read) => read.data ?? []).filter((row) => {
    const document = documents.get(row.document_id);
    return document && row.revision === document.active_revision && isPageCitable(document.page_coverage, row.page_number);
  });
  const unique = new Map(current.map((row): [string, LessonPassage] => [row.id, { id: row.id, documentId: row.document_id, pageNumber: row.page_number, chunkIndex: row.chunk_index, content: row.content }]));
  return chooseLessonPassage(topic, [...unique.values()], matched)?.id ?? null;
}

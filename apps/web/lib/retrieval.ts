import { embedText, rerankByOverlap, type RetrievedChunk } from "@studigo/ai";
import { isPageCitable, type PageCoverageEntry } from "@studigo/documents";
import type { SupabaseClient } from "@supabase/supabase-js";
import { toRetrievedChunks } from "@/lib/ingest";
import { programFlag } from "@/lib/program-flags";
import { writeStudyTrace } from "@/lib/study-trace";

export const MAX_RETRIEVAL_CHUNKS = Number(process.env.STUDIGO_MAX_RETRIEVAL_CHUNKS || 8);
export const MIN_SIMILARITY = Number(process.env.STUDIGO_MIN_SIMILARITY || 0.35);

/** Same magnitude as the old inline `source_priority / 1000` term. SQL calls `teacher_source_boost`. */
export const SOURCE_PRIORITY_BOOST_DIVISOR = 1000;

function hybridEnabled() {
  return process.env.STUDIGO_HYBRID_RETRIEVAL === "1";
}

/**
 * Retrieval is always scoped to one Study Room and one owner: a question about
 * biology can never be answered out of last term's history notes.
 */
export async function retrieveForRoom(args: {
  supabase: SupabaseClient;
  roomId: string;
  query: string;
  matchCount?: number;
  minSimilarity?: number;
  ownerId?: string;
  traceRoute?: string;
}): Promise<RetrievedChunk[]> {
  const started = Date.now();
  const embedding = await embedText(args.query);
  const matchCount = args.matchCount ?? MAX_RETRIEVAL_CHUNKS;
  const minSimilarity = args.minSimilarity ?? MIN_SIMILARITY;
  const { data, error } = hybridEnabled()
    ? await args.supabase.rpc("match_study_chunks_hybrid", {
        p_room_id: args.roomId,
        p_query_embedding: embedding as unknown as string,
        p_query: args.query,
        p_match_count: matchCount,
        p_min_similarity: minSimilarity,
        p_owner_id: null
      })
    : await args.supabase.rpc("match_study_chunks", {
        p_room_id: args.roomId,
        p_query_embedding: embedding as unknown as string,
        p_match_count: matchCount,
        p_min_similarity: minSimilarity,
        p_owner_id: null
      });

  if (error) throw new Error(`Retrieval failed: ${error.message}`);
  const chunks = toRetrievedChunks((data ?? []) as Array<Record<string, unknown>>);
  const ranked = process.env.STUDIGO_RERANK === "1"
    ? rerankChunks(args.query, chunks)
    : chunks;
  writeStudyTrace({
    route: args.traceRoute ?? "retrieval",
    ownerId: args.ownerId ?? "",
    chunkIds: ranked.map((chunk) => chunk.id),
    cutoff: minSimilarity,
    tokenEstimate: Math.ceil(ranked.reduce((sum, chunk) => sum + chunk.content.length, 0) / 4),
    latencyMs: Date.now() - started
  });
  return ranked;
}

/** A child's short question can score low against the very page that answers it. Below this nothing is worth a look. */
const WORTH_A_LOOK = 0.1;

/**
 * The pages for a student's own question. When none is a sure match, the closest few are
 * still read: the answer rules refuse what those pages do not say, and an answer with no
 * source is never shown.
 */
export async function retrieveForQuestion(args: Parameters<typeof retrieveForRoom>[0], retrieve: typeof retrieveForRoom = retrieveForRoom): Promise<RetrievedChunk[]> {
  if (!programFlag("STUDIGO_OWN_QUESTIONS")) return retrieve(args);
  const near = await retrieve({ ...args, minSimilarity: WORTH_A_LOOK });
  const sure = near.filter((chunk) => chunk.similarity >= MIN_SIMILARITY);
  return sure.length ? sure : near.slice(0, 4);
}

function rerankChunks(query: string, chunks: RetrievedChunk[]) {
  const order = rerankByOverlap(query, chunks.map((chunk) => ({ id: chunk.id, content: chunk.content })));
  const byId = new Map(chunks.map((chunk) => [chunk.id, chunk]));
  return order.map((item) => byId.get(item.id)).filter((chunk): chunk is RetrievedChunk => Boolean(chunk));
}

/**
 * Re-fetches specific chunks by id, scoped to the room, under the same RLS
 * boundary as any other read. Used to re-ground a pending Coach question
 * against its original source material at grading time, instead of trusting
 * a cached copy of chunk content that may have been edited or deleted since
 * the question was asked. Missing ids (deleted, or never accessible to this
 * caller) are silently dropped rather than erroring, so the caller can detect
 * "some/all source material is gone" from a shorter result and invalidate
 * the pending state accordingly.
 */
export async function fetchChunksByIds(
  supabase: SupabaseClient,
  roomId: string,
  chunkIds: string[]
): Promise<RetrievedChunk[]> {
  if (!chunkIds.length) return [];

  // Re-fetch the chunk rows first, without embedding `documents`. This table
  // has more than one foreign-key path to `documents`, so an implicit
  // PostgREST embed can be ambiguous. A two-step read avoids that ambiguity
  // and, just as importantly, lets database/API failures surface as failures
  // instead of pretending the source material disappeared.
  const { data: chunkData, error: chunkError } = await supabase
    .from("document_chunks")
    .select("id, document_id, content, page_number, page_label")
    .in("id", chunkIds)
    .eq("room_id", roomId);

  if (chunkError) {
    throw new Error(`Could not re-fetch Coach source chunks: ${chunkError.message}`);
  }

  type ChunkRow = {
    id: string;
    document_id: string;
    content: string;
    page_number: number | null;
    page_label: string | null;
  };

  type DocumentRow = {
    id: string;
    name: string;
    source_type: string | null;
    page_label: string | null;
    source_priority: number | null;
  };

  const chunkRows = (chunkData ?? []) as unknown as ChunkRow[];
  const documentIds = [...new Set(chunkRows.map((row) => row.document_id))];
  const documentsById = new Map<string, DocumentRow>();

  if (documentIds.length) {
    const { data: documentData, error: documentError } = await supabase
      .from("documents")
      .select("id, name, source_type, page_label, source_priority, status, page_coverage")
      .in("id", documentIds)
      .eq("room_id", roomId);

    if (documentError) {
      throw new Error(`Could not re-fetch Coach source document metadata: ${documentError.message}`);
    }

    for (const row of (documentData ?? []) as unknown as Array<DocumentRow & { status?: string; page_coverage?: PageCoverageEntry[] | null }>) {
      if (row.status === "ready" || row.status === "partial") documentsById.set(row.id, row);
    }
  }

  const byId = new Map<string, RetrievedChunk>(
    chunkRows.filter((row) => {
      const document = documentsById.get(row.document_id) as (DocumentRow & { page_coverage?: PageCoverageEntry[] | null }) | undefined;
      return Boolean(document && isPageCitable(document.page_coverage, row.page_number));
    }).map((row) => {
      const document = documentsById.get(row.document_id);
      return [
        row.id,
        {
          id: row.id,
          documentId: row.document_id,
          documentName: document?.name ?? "Unknown document",
          content: row.content,
          similarity: 1,
          sourceType: document?.source_type ?? null,
          pageNumber: row.page_number ?? null,
          pageLabel: row.page_label || document?.page_label || "page",
          priority: document?.source_priority ?? null
        }
      ];
    })
  );

  // `.in()` does not preserve the caller's id order. Coach citation markers
  // do, so rebuild the result in the exact persisted sourceChunkIds order.
  // Missing chunk rows are intentionally dropped so the router can distinguish
  // genuine source loss from a healthy re-fetch.
  return chunkIds
    .map((id) => byId.get(id))
    .filter((chunk): chunk is RetrievedChunk => chunk !== undefined);
}

/** Confirms the room belongs to the caller before any generation work starts. */
export async function assertRoomAccess(supabase: SupabaseClient, roomId: string) {
  const { data, error } = await supabase
    .from("study_rooms")
    .select("id, title")
    .eq("id", roomId)
    .maybeSingle();

  if (error || !data) return null;
  return data as { id: string; title: string };
}

export function markersToCitations(
  markers: number[],
  chunks: RetrievedChunk[]
) {
  return markers
    .map((marker) => chunks[marker - 1])
    .filter(Boolean)
    .map((chunk) => ({
      chunkId: chunk.id,
      documentId: chunk.documentId,
      documentName: chunk.documentName,
      pageNumber: chunk.pageNumber ?? null,
      pageLabel: chunk.pageLabel || "page"
    }));
}

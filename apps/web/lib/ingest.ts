import {
  embedTexts,
  extractTopicMap,
  ocrImage,
  ocrPagePdf,
  type RetrievedChunk
} from "@studigo/ai";
import {
  blockKeyForChunk,
  chunkPages,
  deriveSourceBlocks,
  extractDocument,
  isImageMimeType,
  pagesNeedingOcr,
  recoverPdfPagesAllowingGaps,
  assessPageCoverage,
  type ExtractedPage,
  type ExtractionResult
} from "@studigo/documents";
import { samplePageTopics } from "./first-run";
import { hasNoGuide, keepPracticed, openPlaces, readKnownTopics, returnPracticed } from "./own-pages";
import { programFlag } from "./program-flags";
import { createServiceSupabaseClient } from "@/lib/supabase/service";
import { indexDocumentLocally, retrievalServiceConfigured } from "@/lib/retrieval-client";

import { assertIngestLimit, MAX_OCR_PAGES, MAX_CHUNKS_PER_DOCUMENT } from "@/lib/validation";
import { reindexCooldownMs } from "@/lib/ai-budget";
const MAX_ATTEMPTS = 3;

export type IngestResult = {
  documentId: string;
  status: "ready" | "partial" | "failed" | "skipped";
  chunkCount?: number;
  ocrPageCount?: number;
  topicsCreated?: number;
  error?: string;
  /** True when a failed refresh left the previous searchable revision in place. */
  preserved?: boolean;
};

/**
 * Runs one document from stored original to retrievable chunks.
 *
 * The claim update is conditional on the document still being in a startable
 * state, so a double-click or a retry racing the first run cannot ingest the
 * same file twice.
 */
export async function processDocument(args: {
  documentId: string;
  userId: string;
  /** Manual refresh path: reread a ready document and rebuild derived state. */
  force?: boolean;
}): Promise<IngestResult> {
  const supabase = createServiceSupabaseClient();

  const { data: document, error: loadError } = await supabase
    .from("documents")
    .select("id, room_id, owner_id, name, mime_type, storage_path, source_type, status, attempts, processing_started_at, last_forced_reindex_at")
    .eq("id", args.documentId)
    .eq("owner_id", args.userId)
    .maybeSingle();

  if (loadError || !document) {
    return { documentId: args.documentId, status: "failed", error: "Document not found" };
  }

  // Claim cooldown and process ownership in one database transition. Never
  // reset a queued/processing row before a claim: concurrent refreshes must
  // not produce duplicate OCR work or competing writes.
  let claimed: boolean;
  let publishToken: string | null = null;
  let stagedRevision = 1;
  let priorStatus = document.status as string;
  if (args.force) {
    const cooldownSeconds = Math.min(86400, Math.max(900, Math.ceil(reindexCooldownMs() / 1000)));
    const { data, error } = await supabase.rpc("claim_forced_studigo_reindex", {
      p_document_id: document.id,
      p_owner_id: args.userId,
      p_cooldown_seconds: cooldownSeconds
    });
    if (error) return { documentId: document.id, status: "failed", error: "Reindex claim failed" };
    const claim = data as { claimed?: boolean; reason?: string; token?: string; revision?: number; prior_status?: string } | null;
    if (!claim?.claimed) return {
      documentId: document.id,
      status: "skipped",
      error: claim?.reason === "cooldown" ? "reindex_cooldown"
        : claim?.reason === "processing" ? "reindex_processing" : "reindex_unavailable"
    };
    publishToken = claim.token ?? null;
    stagedRevision = Number(claim.revision ?? 1);
    priorStatus = claim.prior_status ?? priorStatus;
    claimed = true;
  } else {
    const { data, error } = await supabase.rpc("claim_document", {
      p_document_id: document.id, p_owner_id: args.userId
    });
    if (error) return { documentId: document.id, status: "failed", error: error.message };
    claimed = Boolean(data);
    if (claimed) {
      const { data: fence } = await supabase
        .from("documents")
        .select("publish_token, active_revision, refresh_prior_status")
        .eq("id", document.id)
        .eq("owner_id", args.userId)
        .maybeSingle();
      publishToken = (fence?.publish_token as string | null) ?? null;
      stagedRevision = Number(fence?.active_revision ?? 1) + 1;
      priorStatus = (fence?.refresh_prior_status as string | null) ?? priorStatus;
    }
  }
  if (!claimed) return { documentId: document.id, status: "skipped" };

  try {
    const { data: file, error: downloadError } = await supabase.storage
      .from("study-materials")
      .download(document.storage_path);

    if (downloadError || !file) {
      throw new Error(`Could not read the stored file: ${downloadError?.message ?? "missing"}`);
    }

    const buffer = await file.arrayBuffer();
    const math = programFlag("STUDIGO_DOCUMENT_MATH");
    const extraction = await extractDocument({ mimeType: document.mime_type, buffer, math });
    const covered = await applyOcr({
      extraction,
      buffer,
      mimeType: document.mime_type,
      filename: document.name,
      math
    });
    if (covered.status === "failed") {
      throw new Error(covered.limitation ?? "No readable text could be extracted. If this is a scan or a photo, try a clearer copy.");
    }

    const chunks = chunkPages(covered.publishable, {
      documentName: document.name,
      sourceType: document.source_type,
      pageLabel: covered.pageLabel,
      math
    });
    assertIngestLimit(chunks.length, MAX_CHUNKS_PER_DOCUMENT, "text chunks");

    if (!chunks.length) {
      throw new Error(
        "No readable text could be extracted. If this is a scan or a photo, try a clearer copy."
      );
    }

    const blocks = deriveSourceBlocks(covered.publishable);
    const linked = chunks.map((chunk) => ({
      ...chunk,
      metadata: { ...chunk.metadata, blockKey: blockKeyForChunk(blocks, chunk.pageNumber, chunk.content) }
    }));

    const embeddings = await embedTexts(linked.map((chunk) => chunk.content));

    if (blocks.length) {
      const { error: blockError } = await supabase.from("source_blocks").insert(blocks.map((block) => ({
        document_id: document.id,
        room_id: document.room_id,
        owner_id: document.owner_id,
        revision: stagedRevision,
        block_key: block.blockKey,
        kind: block.kind,
        page_number: block.pageNumber,
        reading_order: block.readingOrder,
        raw_text: block.rawText,
        normalized_text: block.text,
        coverage: block.coverage,
        fingerprint: block.fingerprint
      })));
      if (blockError) throw new Error(`Storing source blocks failed: ${blockError.message}`);
    }

    for (let start = 0; start < linked.length; start += 200) {
      const batch = linked.slice(start, start + 200).map((chunk, offset) => ({
        document_id: document.id,
        room_id: document.room_id,
        owner_id: document.owner_id,
        chunk_index: chunk.chunkIndex,
        page_number: chunk.pageNumber,
        page_label: covered.pageLabel,
        content: chunk.content,
        token_count: chunk.tokenCount,
        metadata: chunk.metadata,
        embedding: embeddings[start + offset] as unknown as string,
        revision: stagedRevision,
        block_key: typeof chunk.metadata.blockKey === "string" ? chunk.metadata.blockKey : null
      }));

      const { error: insertError } = await supabase.from("document_chunks").insert(batch);
      if (insertError) throw new Error(`Storing chunks failed: ${insertError.message}`);
    }

    const activated = await supabase.rpc("activate_document_revision", {
      p_document_id: document.id,
      p_owner_id: args.userId,
      p_token: publishToken,
      p_revision: stagedRevision
    });
    if (activated.error || !(activated.data as { published?: boolean } | null)?.published) {
      throw new Error("The refresh was no longer the active attempt.");
    }

    let topicsCreated = 0;
    const definesObjectives = document.source_type === "study_guide" || document.source_type === "teacher_material";
    const addsSupport = document.source_type === "student_notes" || document.source_type === "presentation" || document.source_type === "worksheet";
    if (definesObjectives || addsSupport) {
      topicsCreated = await buildTopicMap({
        roomId: document.room_id,
        ownerId: document.owner_id,
        documentId: document.id,
        documentName: document.name,
        isTeacherStudyGuide: definesObjectives,
        pages: covered.publishable
      });
    }

    const committed = await supabase.rpc("commit_document_revision", {
      p_document_id: document.id,
      p_owner_id: args.userId,
      p_token: publishToken,
      p_revision: stagedRevision,
      p_status: covered.status,
      p_page_count: covered.pageCount,
      p_page_label: covered.pageLabel,
      p_ocr_page_count: covered.ocrPageCount,
      p_chunk_count: chunks.length,
      p_page_coverage: covered.coverage,
      p_error_message: covered.limitation
    });
    if (committed.error || !(committed.data as { published?: boolean } | null)?.published) {
      throw new Error("The refresh could not be published.");
    }
    await supabase.from("source_blocks").delete().eq("document_id", document.id).neq("revision", stagedRevision);

    if (retrievalServiceConfigured()) {
      try {
        await indexDocumentLocally({
          roomId: document.room_id,
          documentId: document.id,
          documentName: document.name,
          pages: covered.publishable.map((page) => ({ page_number: page.pageNumber, text: page.text }))
        });
      } catch {
        // Swallowed deliberately: the local retrieval service is optional.
      }
    }

    return {
      documentId: document.id,
      status: covered.status,
      chunkCount: chunks.length,
      ocrPageCount: covered.ocrPageCount,
      topicsCreated
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Processing failed";
    await supabase.rpc("abort_document_revision", {
      p_document_id: document.id,
      p_owner_id: args.userId,
      p_token: publishToken,
      p_error: message
    });
    await supabase.from("source_blocks").delete().eq("document_id", document.id).eq("revision", stagedRevision);
    const restoredStatus = priorStatus === "partial" ? "partial" : priorStatus === "ready" ? "ready" : null;
    return {
      documentId: document.id,
      status: restoredStatus ?? "failed",
      preserved: restoredStatus !== null,
      error: message
    };
  }
}

export function canRetry(document: { status: string; attempts?: number | null }) {
  return document.status === "failed" && (document.attempts ?? 0) < MAX_ATTEMPTS;
}

/**
 * Fills in pages that arrived without a usable text layer. A scanned page is
 * OCR'd on its own so its transcription keeps its original page number, which
 * is what a citation has to point at.
 */
async function applyOcr(args: {
  extraction: ExtractionResult;
  buffer: ArrayBuffer;
  mimeType: string;
  filename: string;
  math: boolean;
}) {
  const qualityOcrEnabled = process.env.STUDIGO_QUALITY_OCR_ENABLED === "1"
    && process.env.STUDIGO_AI_ADMISSION === "1";
  const configuredDuration = Number(process.env.STUDIGO_OCR_TOTAL_TIMEOUT_MS ?? 180_000);
  const maxDurationMs = Number.isFinite(configuredDuration) ? Math.max(1_000, Math.min(configuredDuration, 240_000)) : 180_000;
  const deadline = Date.now() + maxDurationMs;
  const remainingTime = () => {
    const remaining = Math.min(60_000, deadline - Date.now());
    if (remaining <= 0) throw new Error("OCR time limit reached; this file has not been marked ready.");
    return remaining;
  };
  const cover = (extraction: ExtractionResult, failedPages: number[] = [], pdfQuality = false) => {
    const assessment = assessPageCoverage(extraction.pages, failedPages, { pdfQuality, math: args.math });
    return { ...extraction, ...assessment };
  };

  if (isImageMimeType(args.mimeType)) {
    try {
      const text = await ocrImage({
        bytes: new Uint8Array(args.buffer),
        mimeType: args.mimeType,
        timeoutMs: remainingTime(),
        math: args.math
      });
      return cover({ ...args.extraction, pages: [{ pageNumber: 1, text, ocr: true }], ocrPageCount: text ? 1 : 0 }, [], true);
    } catch {
      return cover(args.extraction, [1], true);
    }
  }

  if (args.mimeType !== "application/pdf") return cover(args.extraction);

  const targets = pagesNeedingOcr(args.extraction, { includeQuality: qualityOcrEnabled, math: args.math });
  assertIngestLimit(targets.length, MAX_OCR_PAGES, "OCR pages");
  if (!targets.length) return cover(args.extraction, [], true);

  const recovered = await recoverPdfPagesAllowingGaps({
    extraction: args.extraction,
    buffer: args.buffer,
    targetPages: targets,
    transcribePage: ({ pdf, pageNumber }) =>
      ocrPagePdf({ pdf, filename: `${args.filename}-p${pageNumber}`, timeoutMs: remainingTime(), math: args.math })
  });
  return cover(recovered.extraction, recovered.failedPages, true);
}

/**
 * Study-guide intelligence: read what the teacher says is testable, then link
 * each topic back to the passages in this room that support it.
 */
export async function buildTopicMap(args: {
  roomId: string;
  ownerId: string;
  documentId: string;
  documentName: string;
  isTeacherStudyGuide: boolean;
  pages: ExtractedPage[];
}): Promise<number> {
  const supabase = createServiceSupabaseClient();
  const materialText = args.pages.map((page) => page.text).join("\n\n").trim();
  if (!materialText) throw new Error("No study-guide text available");

  const found = samplePageTopics(materialText) ?? await extractTopicMap({
    materialText,
    sourceLabel: args.documentName,
    isTeacherStudyGuide: args.isTeacherStudyGuide
  });
  // The game view never asks what kind of file it was given, so a class with no guide gets its places from what is there.
  const ownPages = programFlag("STUDIGO_PLAY_FIRST");
  const opened = ownPages && !args.isTeacherStudyGuide && await hasNoGuide(supabase, args.roomId)
    ? await openPlaces(supabase, args, found) : 0;
  const before = ownPages && args.isTeacherStudyGuide ? await readKnownTopics(supabase, args.roomId) : [];
  const topics = keepPracticed(found, before);

  const evidence = await findTopicEvidence({
    roomId: args.roomId, ownerId: args.ownerId,
    topics: topics.map((topic) => `${topic.title}. ${topic.objective}`)
  });
  const { data, error } = await supabase.rpc("refresh_topic_map", {
    p_room_id: args.roomId, p_owner_id: args.ownerId, p_document_id: args.documentId,
    p_is_guide: args.isTeacherStudyGuide,
    p_topics: topics.map((topic, index) => ({ ...topic, evidence: evidence[index] ?? [] }))
  });
  if (error) throw new Error(`Refreshing study topics failed: ${error.message}`);
  await returnPracticed(supabase, args.roomId, before);
  return opened + Number(data ?? 0);
}

function normalizeTitle(title: string) {
  return title.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

/** Points each topic at the passages that actually support it. */
async function findTopicEvidence(args: {
  roomId: string;
  ownerId: string;
  topics: string[];
}): Promise<Array<Array<{ documentId: string; documentName: string; pageNumber: number | null }>>> {
  const supabase = createServiceSupabaseClient();
  const embeddings = await embedTexts(args.topics);

  return Promise.all(
    embeddings.map(async (embedding) => {
      const { data } = await supabase.rpc("match_study_chunks", {
        p_room_id: args.roomId,
        p_query_embedding: embedding as unknown as string,
        p_match_count: 3,
        p_min_similarity: 0.3,
        p_owner_id: args.ownerId
      });

      return ((data ?? []) as Array<Record<string, unknown>>).map((row) => ({
        documentId: String(row.document_id),
        documentName: String(row.document_name),
        pageNumber: row.page_number == null ? null : Number(row.page_number)
      }));
    })
  );
}

export function toRetrievedChunks(rows: Array<Record<string, unknown>>): RetrievedChunk[] {
  return rows.map((row) => ({
    id: String(row.chunk_id),
    documentId: String(row.document_id),
    documentName: String(row.document_name),
    content: String(row.content),
    similarity: Number(row.similarity),
    sourceType: row.source_type ? String(row.source_type) : null,
    pageNumber: row.page_number == null ? null : Number(row.page_number),
    pageLabel: row.page_label ? String(row.page_label) : "page",
    priority: row.priority == null ? null : Number(row.priority)
  }));
}

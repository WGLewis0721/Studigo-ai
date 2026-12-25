import type { ExtractionResult, ReadingOptions } from "./types";
import {
  extractDocx,
  extractPdf,
  extractPlainText,
  extractPptx
} from "./extract";
import { assertSafeZip } from "./file-safety";

export * from "./types";
export * from "./upload-rules";
export * from "./chunk";
export { recoverPdfPages, recoverPdfPagesAllowingGaps, PdfOcrPageError } from "./ocr-recovery";
export { assertContentMatchesType, assertSafeZip, UnsafeFileError, ZIP_LIMITS } from "./file-safety";
export {
  extractDocx,
  extractPdf,
  extractPlainText,
  extractPptx,
  extractSinglePagePdf,
  normalizeText,
  pagesNeedingOcr,
  pdfPageQualityIssues,
  pageWithOcrTranscription,
  OCR_TEXT_THRESHOLD
} from "./extract";

export {
  assessPageCoverage,
  coverageLimitation,
  isPageCitable,
  type PageCoverageAssessment,
  type PageCoverageEntry,
  type PageCoverageReason,
  type PageCoverageState
} from "./page-coverage";

export { deriveSourceBlocks, blockKeyForChunk, type SourceBlock, type SourceBlockKind } from "./source-blocks";

export function sanitizeFilename(name: string) {
  return (
    name
      .normalize("NFKD")
      .replace(/[^a-zA-Z0-9._-]+/g, "-")
      .replace(/-+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 180) || "document"
  );
}

export function buildDocumentStoragePath(args: {
  userId: string;
  roomId: string;
  documentId: string;
  filename: string;
}) {
  return `${args.userId}/${args.roomId}/${args.documentId}-${sanitizeFilename(args.filename)}`;
}

export function isImageMimeType(mimeType: string) {
  return mimeType.startsWith("image/");
}

/**
 * Routes a file to its extractor. Images have no text layer at all, so they
 * come back as a single empty page that the ingestion worker sends to OCR.
 */
export async function extractDocument(args: {
  mimeType: string;
  buffer: ArrayBuffer;
} & ReadingOptions): Promise<ExtractionResult> {
  switch (args.mimeType) {
    case "application/pdf":
      return extractPdf(args.buffer, args);
    case "application/vnd.openxmlformats-officedocument.wordprocessingml.document":
      assertSafeZip(args.buffer);
      return extractDocx(args.buffer, args);
    case "application/vnd.openxmlformats-officedocument.presentationml.presentation":
      assertSafeZip(args.buffer);
      return extractPptx(args.buffer, args);
    case "text/plain":
    case "text/markdown":
      return extractPlainText(new TextDecoder().decode(args.buffer), args);
    default:
      if (isImageMimeType(args.mimeType)) {
        return { pages: [{ pageNumber: 1, text: "" }], pageCount: 1, pageLabel: "page", ocrPageCount: 0 };
      }
      throw new Error(`No extractor for ${args.mimeType}`);
  }
}

export async function sha256Hex(buffer: ArrayBuffer) {
  const digest = await crypto.subtle.digest("SHA-256", buffer);
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

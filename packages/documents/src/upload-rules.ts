import { ALLOWED_MIME_TYPES, MAX_UPLOAD_BYTES } from "./types";

// What may be added to a class. On its own, so the phone app can ask without carrying the file readers.

/**
 * Browsers often send an empty or wrong MIME type for DOCX/PPTX, so the file
 * extension is treated as authoritative when the declared type is unusable.
 */
export function resolveMimeType(file: { type?: string | null; name: string }) {
  const declared = (file.type || "").toLowerCase();
  if (ALLOWED_MIME_TYPES.has(declared)) return declared;

  const extension = file.name.split(".").pop()?.toLowerCase() ?? "";
  const byExtension: Record<string, string> = {
    pdf: "application/pdf",
    docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    txt: "text/plain",
    md: "text/markdown",
    markdown: "text/markdown",
    png: "image/png",
    jpg: "image/jpeg",
    jpeg: "image/jpeg",
    webp: "image/webp"
  };

  return byExtension[extension] ?? declared;
}

export function assertUploadAllowed(file: { type: string; size: number; name: string }) {
  const mimeType = resolveMimeType(file);
  if (!ALLOWED_MIME_TYPES.has(mimeType)) {
    throw new Error("Studigo can't open that kind of file yet. Try a PDF, Word file, slides, a text file, or a JPG or PNG photo.");
  }
  if (file.size <= 0) throw new Error("That file is empty.");
  if (file.size > MAX_UPLOAD_BYTES) {
    throw new Error(`That file is over ${Math.round(MAX_UPLOAD_BYTES / (1024 * 1024))} MB. Try splitting it into smaller files.`);
  }
  return mimeType;
}

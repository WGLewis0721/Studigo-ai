import { assertUploadAllowed, resolveMimeType, type SourceType } from "@studigo/documents";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import { operationHeaders, type createGestureBook } from "./ai-operation-client";

type Gestures = ReturnType<typeof createGestureBook>;

async function readUploadReply(response: Response, fallback: string): Promise<Record<string, any>> {
  const payload = await response.json().catch(() => null) as Record<string, any> | null;
  if (response.ok) return payload ?? {};
  if (response.status === 413) {
    throw new Error("Upload request was too large for the server. This file needs direct Storage upload.");
  }
  if (response.status === 401) {
    throw new Error("Your sign-in expired. Please sign in again.");
  }
  throw new Error(payload?.error || `${fallback} (HTTP ${response.status}).`);
}

/** Sends one file straight to private storage and returns the id of its document. */
export async function uploadMaterial({ roomId, sourceType, file, gestures }: { roomId: string; sourceType: SourceType; file: File; gestures: Gestures }): Promise<string> {
  const mimeType = assertUploadAllowed({
    name: file.name, size: file.size, type: resolveMimeType(file)
  });
  const body = JSON.stringify({ roomId, sourceType, name: file.name, size: file.size, type: mimeType });
  const slot = `prepare:${file.name}:${file.size}:${mimeType}`;
  const attempt = gestures.begin(slot, body);
  if (!attempt.started) throw new Error("That file is already being prepared.");
  let prepare: Response;
  try {
    prepare = await fetch("/api/documents/upload/prepare", {
      method: "POST",
      headers: operationHeaders(attempt.id),
      body
    });
    gestures.finish(slot, prepare.status);
  } catch (error) {
    gestures.abort(slot);
    throw error;
  }
  if (prepare.status === 202 || prepare.status === 409) {
    const denied = await prepare.json().catch(() => ({}));
    throw new Error(denied.error || "Could not prepare the upload");
  }
  const prepared = await readUploadReply(prepare, "Could not prepare the upload");
  if (!prepared?.upload?.path || !prepared?.upload?.token || !prepared?.document?.id) {
    throw new Error("Could not obtain a secure upload destination.");
  }

  // The signed token authorizes this one private user-owned Storage path.
  // Never send file bytes to a Vercel API route.
  const { error: storageError } = await createBrowserSupabaseClient().storage
    .from("study-materials")
    .uploadToSignedUrl(prepared.upload.path, prepared.upload.token, file, { contentType: mimeType });
  if (storageError) {
    // Remove the pending metadata and schedule Storage cleanup if needed.
    await fetch(`/api/documents/${prepared.document.id}`, { method: "DELETE" }).catch(() => null);
    throw new Error(`Supabase Storage rejected the file: ${storageError.message || "Unknown storage error"}.`);
  }

  const finalize = await fetch("/api/documents/upload/complete", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ documentId: prepared.document.id })
  });
  const payload = await readUploadReply(finalize, "Could not confirm the uploaded file");

  const documentId = payload.document?.id;
  if (typeof documentId !== "string" || !documentId) {
    throw new Error("Upload response did not include a document ID.");
  }
  return documentId;
}

/** Asks the server to read a stored file. */
export async function readMaterial(documentId: string, gestures: Gestures): Promise<{ jobId: string; status: "queued" } | { chunkCount?: number; topicsCreated?: number; status?: string }> {
  const body = JSON.stringify({ documentId });
  const slot = `process:${documentId}`;
  const attempt = gestures.begin(slot, body);
  if (!attempt.started) throw new Error("That file is already being read.");
  try {
    const response = await fetch("/api/documents/process", {
      method: "POST",
      headers: operationHeaders(attempt.id),
      body
    });
    gestures.finish(slot, response.status);
    const payload = await response.json().catch(() => ({}));
    if (response.status === 202 && payload.jobId && payload.status === "queued") {
      return payload as { jobId: string; status: "queued" };
    }
    if (response.status === 202 || response.status === 409 || !response.ok) {
      throw new Error(payload.error || "Processing failed");
    }
    return payload as { chunkCount?: number; topicsCreated?: number; status?: string };
  } catch (error) {
    gestures.abort(slot);
    throw error;
  }
}

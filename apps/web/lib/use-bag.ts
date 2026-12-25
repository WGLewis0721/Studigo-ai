"use client";

import { useEffect, useRef, useState } from "react";
import { assertUploadAllowed } from "@studigo/documents";
import { createGestureBook } from "./ai-operation-client";
import { readMaterial, uploadMaterial } from "./material-upload";
import { createBoundedUploadQueue } from "./materials-upload-queue";
import { LINES, bagFiles, fileKind, type BagUpload } from "./play-first";
import type { StudyDocument } from "./rooms";

const LOOK_AGAIN = 3000;
/** Four minutes. After that the child can come back, and the page asks once more on its own. */
const LOOKS = 80;
const LEFT_BEHIND = 120_000;

/** The class's files, with the ones on their way in. Nothing is asked about a file; its kind comes from its name. */
export function useBag({ roomId, documents, onChanged }: { roomId: string; documents: StudyDocument[]; onChanged: () => void }) {
  const [uploads, setUploads] = useState<BagUpload[]>([]);
  const [problem, setProblem] = useState<string | null>(null);
  const gestures = useRef(createGestureBook());
  const queue = useRef<ReturnType<typeof createBoundedUploadQueue> | null>(null);
  const nextKey = useRef(0);
  const looks = useRef(0);
  queue.current ??= createBoundedUploadQueue(1);
  const files = bagFiles(documents, uploads);
  const reading = files.some((file) => file.status === "reading");

  function add(picked: File[]) {
    looks.current = 0;
    setProblem(null);
    for (const file of picked) {
      try {
        assertUploadAllowed(file);
      } catch (error) {
        setProblem(error instanceof Error ? error.message : LINES.bagLost);
        continue;
      }
      const key = `new-${nextKey.current += 1}`;
      const update = (change: Partial<BagUpload>) => setUploads((all) => all.map((item) => (item.key === key ? { ...item, ...change } : item)));
      setUploads((all) => [...all.filter((item) => !(item.stuck && item.name === file.name)), { key, name: file.name }]);
      queue.current!.enqueue(async () => {
        try {
          const documentId = await uploadMaterial({ roomId, sourceType: fileKind(file.name), file, gestures: gestures.current });
          update({ documentId });
          onChanged();
          await readMaterial(documentId, gestures.current);
        } catch {
          update({ stuck: true });
          setProblem(LINES.bagLost);
        }
        onChanged();
      });
    }
  }

  /** Takes a file out for good. One that never arrived just leaves the list. */
  async function takeOut(id: string): Promise<boolean> {
    setProblem(null);
    const own = uploads.find((item) => item.key === id || item.documentId === id), documentId = own ? own.documentId : id;
    if (documentId) {
      const response = await fetch(`/api/documents/${documentId}`, { method: "DELETE" }).catch(() => null);
      if (!response?.ok && response?.status !== 404) { setProblem(LINES.bagKept); return false; }
    }
    setUploads((all) => all.filter((item) => item !== own && item.key !== own?.key));
    onChanged();
    return true;
  }

  const again = useRef(onChanged);
  useEffect(() => { again.current = onChanged; });
  useEffect(() => {
    // A file that was stored but never read, because the page closed too soon, is read now.
    for (const file of documents) {
      if ((file.status === "queued" || file.status === "uploaded") && Date.now() - Date.parse(file.created_at) > LEFT_BEHIND) {
        void readMaterial(file.id, gestures.current).catch(() => undefined).finally(() => again.current());
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, for what was there when the bag opened
  }, []);
  useEffect(() => {
    if (!reading) return;
    const timer = setInterval(() => {
      if (looks.current >= LOOKS) return;
      looks.current += 1;
      again.current();
    }, LOOK_AGAIN);
    return () => clearInterval(timer);
  }, [reading]);

  return { files, add, takeOut, problem };
}

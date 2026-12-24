"use client";

import "./bag.css";
import { useState, type DragEvent } from "react";
import { STATUS_WORD, bagLine, type BagDocument, type BagStatus } from "@/lib/play-first";
import { Says } from "./kit";

const ACCEPT = ".pdf,.docx,.pptx,.txt,.md,.png,.jpg,.jpeg,.webp,application/pdf,text/plain,text/markdown,image/png,image/jpeg,image/webp";

/** Each state has its own shape and its own word. Color only adds to them. */
function StateMark({ status }: { status: BagStatus }) {
  return (
    <i className="pBagMark" aria-hidden="true">
      <svg viewBox="0 0 24 24">
        {status === "reading" && <circle cx="12" cy="12" r="8" strokeDasharray="4 3.2" />}
        {status === "ready" && <path d="M7 12.6 10.4 16 17 8.6" />}
        {status === "partial" && <><circle cx="12" cy="12" r="8" /><path d="M12 4a8 8 0 0 1 0 16z" fill="currentColor" /></>}
        {status === "stuck" && <><circle cx="12" cy="12" r="8" /><path d="m13.4 7.5-2.6 4.4 2.8 1.6-2.4 4.2" /></>}
      </svg>
    </i>
  );
}

/** My stuff: one class's files. One big drop spot, one line from him, each file with its state. */
export function Bag({ documents, onAdd, onOpenAll, busy = false, problem = null }: {
  documents: BagDocument[];
  onAdd: (files: File[]) => void;
  onOpenAll: () => void;
  busy?: boolean;
  problem?: string | null;
}) {
  const [over, setOver] = useState(false);

  function take(list: FileList | null) {
    const files = Array.from(list ?? []);
    if (files.length && !busy) onAdd(files);
  }
  function drop(event: DragEvent<HTMLElement>) {
    event.preventDefault();
    setOver(false);
    take(event.dataTransfer.files);
  }

  return (
    <section
      className="pTablet pBag"
      aria-labelledby="pBagTitle"
      aria-busy={busy || undefined}
      data-over={over || undefined}
      onDragOver={(event) => { event.preventDefault(); setOver(true); }}
      onDragLeave={() => setOver(false)}
      onDrop={drop}
    >
      <h2 className="pTitle" id="pBagTitle">My stuff</h2>
      <Says tail={false}>{bagLine(documents)}</Says>

      <div className="pBagDrop">
        <label className="pKey pBagAdd" data-size="big" data-slant data-busy={busy || undefined}>
          <span>Add a page, photo or file</span>
          <input
            type="file"
            multiple
            accept={ACCEPT}
            disabled={busy}
            onChange={(event) => {
              take(event.currentTarget.files);
              event.currentTarget.value = "";
            }}
          />
        </label>
        <p className="pBagHint">Drop files here, or tap the key.</p>
      </div>

      {problem && <p className="pBagProblem" role="alert">{problem}</p>}

      {documents.length > 0 && (
        <ul className="pBagList" aria-label="Your files">
          {documents.map((file) => (
            <li key={file.id} className="pBagItem" data-status={file.status}>
              <StateMark status={file.status} />
              <span className="pBagName">{file.name}</span>
              <span className="pBagState">{STATUS_WORD[file.status]}</span>
            </li>
          ))}
        </ul>
      )}

      <button type="button" className="pBagMore" onClick={onOpenAll}>Remove files or see details</button>
    </section>
  );
}

"use client";

import { useEffect, useState } from "react";
import { formatPackDate } from "@/lib/study-pack";
import { listPacks, removePack, type StoredPack } from "@/lib/study-pack-store";
import { PackReader } from "./PackReader";
import "./pack.css";

export function PackLibrary() {
  const [packs, setPacks] = useState<StoredPack[] | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    listPacks()
      .then(setPacks)
      .catch(() => {
        setPacks([]);
        setMessage("This device cannot read saved packs.");
      });
  }, []);

  const open = packs?.find((item) => item.id === openId);
  if (open) return <PackReader pack={open.pack} onBack={() => setOpenId(null)} />;

  async function remove(id: string) {
    try {
      await removePack(id);
      setPacks((current) => (current ?? []).filter((item) => item.id !== id));
      setMessage("The pack was removed from this device.");
    } catch {
      setMessage("The pack could not be removed. Try again.");
    }
  }

  return (
    <section className="pack-panel" aria-labelledby="pack-library-title">
      <h2 id="pack-library-title" className="pack-heading">Saved on this device</h2>
      <p className="pack-note">Practice here works with no internet. It does not count toward progress until you practice it in the app.</p>
      <p className="pack-status" role="status" aria-live="polite">{message}</p>

      {packs === null ? <p className="pack-meta">Loading saved packs</p> : null}
      {packs !== null && packs.length === 0 ? (
        <p className="pack-meta">No packs are saved on this device yet. Save one from a class and it will wait here.</p>
      ) : null}

      {packs !== null && packs.length > 0 ? (
        <ul className="pack-library">
          {packs.map((item) => (
            <li key={item.id} className="pack-library-item">
              <div>
                <p className="pack-library-title">{item.classTitle}</p>
                <p className="pack-meta">
                  {formatPackDate(item.testDate, true) ? `Test: ${formatPackDate(item.testDate, true)}` : "No test date saved"}
                  {formatPackDate(item.savedAt.slice(0, 10)) ? ` · Saved ${formatPackDate(item.savedAt.slice(0, 10))}` : ""}
                </p>
              </div>
              <div className="pack-library-actions">
                <button type="button" className="pack-button" onClick={() => setOpenId(item.id)}>
                  Open<span className="pack-visually-hidden"> {item.classTitle}</span>
                </button>
                <button type="button" className="pack-button pack-button-quiet" onClick={() => remove(item.id)}>
                  Remove<span className="pack-visually-hidden"> {item.classTitle}</span>
                </button>
              </div>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

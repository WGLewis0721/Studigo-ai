"use client";

import Link from "next/link";
import { useState } from "react";
import { isStudyPack } from "@/lib/study-pack";
import { keepPackPage, savePack } from "@/lib/study-pack-store";

type Status =
  | { kind: "idle" }
  | { kind: "saving" }
  | { kind: "saved"; offline: boolean }
  | { kind: "error"; message: string };

function errorMessage(body: unknown, status: number): string {
  const error = (body as { error?: unknown } | null)?.error;
  return typeof error === "string" ? error : `This pack could not be saved (error ${status}).`;
}

export function SavePack({ roomId, days, minutes, zone = 0 }: { roomId: string; days: number[]; minutes: number; zone?: number }) {
  const [status, setStatus] = useState<Status>({ kind: "idle" });

  async function save() {
    setStatus({ kind: "saving" });
    try {
      const params = new URLSearchParams({ roomId, days: days.join(","), minutes: String(minutes), zone: String(zone), format: "json" });
      const response = await fetch(`/api/study-pack?${params.toString()}`, { cache: "no-store", credentials: "same-origin" });
      const body: unknown = await response.json().catch(() => null);
      if (!response.ok) throw new Error(errorMessage(body, response.status));
      if (!isStudyPack(body)) throw new Error("This pack came back in a form this device cannot keep.");
      await savePack(body);
      setStatus({ kind: "saved", offline: await keepPackPage() });
    } catch (error) {
      setStatus({ kind: "error", message: error instanceof Error ? error.message : "This pack could not be saved." });
    }
  }

  return (
    <div className="guSave">
      <button type="button" className="guButton guButtonQuiet" onClick={save} disabled={status.kind === "saving"}>
        {status.kind === "saving" ? "Saving" : "Save for offline"}
      </button>
      <p className="guNote" role="status" aria-live="polite">
        {status.kind === "saved" ? (
          <>
            {status.offline ? "Saved. It opens with no internet. " : "Saved, but this browser needs internet to open it. "}
            <Link className="guLink" href="/pack" prefetch={false}>Open saved packs</Link>
          </>
        ) : null}
        {status.kind === "error" ? status.message : null}
      </p>
    </div>
  );
}

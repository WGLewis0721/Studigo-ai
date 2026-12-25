"use client";

import { useRef, useState, type FormEvent } from "react";
import { DELETE_WORDS } from "@/lib/delete-account";
import { clearPacks } from "@/lib/study-pack-store";

/** Behind the grown-ups' door, and behind the password as well. */
export function DeleteAccount({ password }: { password: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null), [typed, setTyped] = useState(""), [busy, setBusy] = useState(false), [problem, setProblem] = useState<string | null>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true); setProblem(null);
    const response = await fetch("/api/v1/account", { method: "DELETE", headers: { "content-type": "application/json" }, body: JSON.stringify({ password: typed }) }).catch(() => null);
    if (response?.ok) {
      await clearPacks().catch(() => undefined);
      window.location.assign("/login");
      return;
    }
    const { error } = await response?.json().catch(() => ({})) as { error?: string } ?? {};
    setProblem(error ?? DELETE_WORDS.failed); setBusy(false);
  }

  return (
    <>
      <button type="button" className="guButton guButtonQuiet" onClick={() => dialog.current?.showModal()}>Delete this account</button>
      <dialog ref={dialog} className="guDialog" aria-labelledby="grown-ups-delete" onClose={() => { setTyped(""); setProblem(null); }}>
        <form className="guDoorForm" onSubmit={submit}>
          <h2 className="guSectionTitle" id="grown-ups-delete">Delete this account?</h2>
          <p className="guBody">{DELETE_WORDS.what}</p>
          {password && (
            <>
              <label className="guDoorLabel" htmlFor="grown-ups-delete-password">{DELETE_WORDS.password}</label>
              <input id="grown-ups-delete-password" className="guInput" type="password" autoComplete="current-password" value={typed} onChange={(event) => setTyped(event.target.value)} />
            </>
          )}
          {problem && <p className="guNote" role="alert">{problem}</p>}
          <button type="button" className="guButton" onClick={() => dialog.current?.close()}>Keep it</button>
          <button type="submit" className="guButton guButtonQuiet" disabled={busy || (password && !typed)}>{busy ? "Deleting" : "Delete everything"}</button>
        </form>
      </dialog>
    </>
  );
}

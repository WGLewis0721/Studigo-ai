"use client";

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { doorQuestion, isDoorAnswer, type DoorQuestion } from "./door-check";

const UNLOCKED_KEY = "studigo.grownUps.unlocked";

/** Lasts until this tab closes. Storage can be blocked, so a failure just means the check comes back. */
function readUnlocked(): boolean {
  try {
    return window.sessionStorage.getItem(UNLOCKED_KEY) === "1";
  } catch {
    return false;
  }
}

function writeUnlocked() {
  try {
    window.sessionStorage.setItem(UNLOCKED_KEY, "1");
  } catch {
    // Blocked storage: the parent answers the check again next time.
  }
}

export function GrownUpsGate({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    setOpen(readUnlocked());
  }, []);
  if (open) return children;
  return <Door onPass={() => setOpen(true)} />;
}

function Door({ onPass }: { onPass: () => void }) {
  const [question, setQuestion] = useState<DoorQuestion | null>(null);
  const [typed, setTyped] = useState("");
  const [missed, setMissed] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setQuestion(doorQuestion());
  }, []);

  useEffect(() => {
    if (question) inputRef.current?.focus();
  }, [question]);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!question) return;
    if (isDoorAnswer(question, typed)) {
      writeUnlocked();
      onPass();
      return;
    }
    setMissed(true);
    setTyped("");
    setQuestion(doorQuestion(Math.random, question.answer));
  }

  return (
    <main className="guDoor">
      <div className="guDoorCard">
        <p className="guKicker">Grown-ups</p>
        <h1 className="guDoorTitle">Grown-ups only, for a moment.</h1>
        <p className="guBody">
          Answer this to open the grown-up area. It keeps children from wandering in. It is not a lock, and passing it lasts until this tab closes.
        </p>
        <form className="guDoorForm" onSubmit={submit}>
          <label className="guDoorLabel" htmlFor="grown-ups-answer">
            {question ? question.prompt : "Getting the check ready"}
          </label>
          <div className="guDoorRow">
            <input
              id="grown-ups-answer"
              ref={inputRef}
              className="guInput"
              inputMode="numeric"
              autoComplete="off"
              value={typed}
              disabled={!question}
              onChange={(event) => setTyped(event.target.value)}
            />
            <button className="guButton" type="submit" disabled={!question}>
              Open
            </button>
          </div>
          {missed && <p className="guNote" role="status">Not quite. Here is a new one.</p>}
        </form>
      </div>
    </main>
  );
}

"use client";

import "./finds.css";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { StudigoFigure } from "@/components/companion/figure";
import { playSound } from "@/lib/play-sound";
import { PlayKey, Says, SoundKey } from "./kit";

/** Eight things that turn up on their own when something real happens. The reason is always true. */
export const FINDS = [
  { id: "boomerang", name: "Boomerang", why: "Beat a question that got you before.", says: "That question came back for a rematch. You won the rematch." },
  { id: "fossil", name: "Fossil", why: "Still knew it after a long rest.", says: "A long nap, and it was still in there. Brains are tougher than they look." },
  { id: "jar", name: "Mended jar", why: "Were sure, were wrong, then fixed it.", says: "Cracked, mended, and still holds water. Like you." },
  { id: "prism", name: "Prism", why: "One topic, all three stamps.", says: "One topic, three stamps. Look at it sparkle. Show off." },
  { id: "map", name: "Treasure map", why: "Finished a whole guide on your own.", says: "A whole guide, solo. I did not even have to point." },
  { id: "compass", name: "Compass", why: "Said it was a guess, then got it alone.", says: "You said it was a guess. Then you got it right alone. Who is the guesser now?" },
  { id: "stones", name: "Stone stack", why: "Three topics in a row, no help.", says: "Three in a row, no help. Nobody knocked this stack over." },
  { id: "firefly", name: "Firefly lantern", why: "Came back to one that got away.", says: "That one got away once. You went back for it. That is the whole trick." }
] as const;
export type FindInfo = (typeof FINDS)[number];
export type FindId = FindInfo["id"];
export const findInfo = (id: FindId): FindInfo => FINDS.find((find) => find.id === id) ?? FINDS[0];

export type FoundFind = { id: FindId; foundAt: string | null };
const WORDS = ["None", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight"] as const;

function formatDay(value: string): string | null {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" });
}

function FindCard({ find, foundAt, onClose }: { find: FindInfo; foundAt: string | null; onClose: () => void }) {
  const day = foundAt ? formatDay(foundAt) : null;
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="pFindOpen">
      <section className="pTablet pFindCard" role="dialog" aria-modal="true" aria-labelledby="find-name">
        {/* eslint-disable-next-line @next/next/no-img-element -- small, pre-sized art */}
        <img className="pFindArt" src={`/play/finds/${find.id}.webp`} width={220} height={220} alt="" decoding="async" draggable={false} />
        <h2 id="find-name" className="pTitle">{find.name}</h2>
        {day && <p className="pText">Found on {day}.</p>}
        <p className="pText"><b>Why it turned up:</b> {find.why}</p>
        <Says tail={false}>{find.says}</Says>
        <PlayKey size="big" slant autoFocus sound="tap" onClick={onClose}>Put it back</PlayKey>
      </section>
    </div>
  );
}

/** Studigo's finds: eight alcoves in a stone wall. Found ones are lit and open; the rest stay dark. */
export function Finds({ finds, backHref }: { finds: ReadonlyArray<FoundFind>; backHref: string }) {
  const [open, setOpen] = useState<FindId | null>(null);
  const alcoves = useRef<Partial<Record<FindId, HTMLButtonElement | null>>>({});
  const foundAt = new Map<FindId, string | null>();
  for (const find of finds) if (find.foundAt !== null) foundAt.set(find.id, find.foundAt);
  const count = FINDS.filter((find) => foundAt.has(find.id)).length;

  const close = () => {
    const id = open;
    setOpen(null);
    if (id) alcoves.current[id]?.focus();
  };

  return (
    <main className="play pWorld pFinds">
      <div className="pSky" aria-hidden="true" />
      <h1 className="srOnly">Your finds</h1>

      <header className="pFindsTop">
        <Link className="pRound" href={backHref} aria-label="Back" title="Back">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M14.5 6 8.5 12l6 6" /></svg>
        </Link>
        <SoundKey />
      </header>

      <div className="pFindsHead">
        <StudigoFigure pose={count > 0 ? "celebrate" : "center"} size={150} />
        <Says tail={false}>{count === 0 ? "Things turn up here on their own. No need to look for them." : count === FINDS.length ? "Every single one. Tap one to remember it." : `${WORDS[count]} so far. They turn up on their own.`}</Says>
      </div>

      <section className="pFindsWall" aria-label="Alcoves in the wall">
        <ul className="pFindsGrid">
          {FINDS.map((find) => {
            const found = foundAt.has(find.id);
            return (
              <li key={find.id}>
                {found ? (
                  <button type="button" className="pAlcove" data-lit="" ref={(node) => { alcoves.current[find.id] = node; }}
                    onClick={() => { playSound("tap"); setOpen(find.id); }}>
                    {/* eslint-disable-next-line @next/next/no-img-element -- small, pre-sized art */}
                    <img className="pAlcoveArt" src={`/play/finds/${find.id}.webp`} width={120} height={120} alt="" loading="lazy" decoding="async" draggable={false} />
                    <span className="pName pAlcoveName">{find.name}</span>
                  </button>
                ) : (
                  <span className="pAlcove" data-dark="">
                    <span className="pAlcoveQ" aria-hidden="true">?</span>
                    <span className="srOnly">Not found yet</span>
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      </section>

      {open && <FindCard find={findInfo(open)} foundAt={foundAt.get(open) ?? null} onClose={close} />}
    </main>
  );
}

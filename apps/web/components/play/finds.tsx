"use client";

import "./finds.css";
import Link from "next/link";
import { useEffect, useState, type CSSProperties } from "react";
import { FIND_IDS, type FindId } from "@studigo/learning";
import { FINDS, wallLine } from "@/lib/finds";
import { playSound } from "@/lib/play-sound";
import { useFreshFinds } from "@/lib/use-seen-finds";
import { Says, SoundKey } from "./kit";
import { PlayStudigo } from "./studigo";

// eslint-disable-next-line @next/next/no-img-element -- small, pre-sized art; the files are already compressed
const Thing = ({ id }: { id: FindId }) => <img src={`/play/finds/${id}.webp`} width={256} height={256} alt="" decoding="async" draggable={false} />;

/** The eight alcoves drawn on Home, with what has turned up standing in them. The link to the wall lies over it. */
export function HomeWall({ found }: { found: FindId[] }) {
  const fresh = useFreshFinds(found, false);
  return (
    <span className="pHomeWall" aria-hidden="true">
      {FIND_IDS.map((id, index) => found.includes(id) && <span key={id} data-row={index < 4 ? "top" : "low"} data-fresh={fresh.includes(id) || undefined} style={{ "--n": index % 4 } as CSSProperties}><Thing id={id} /></span>)}
    </span>
  );
}

/** His wall. Eight alcoves: lit when something has turned up, dark with a clue when it has not. */
export function Finds({ found, backHref }: { found: FindId[]; backHref: string }) {
  const [picked, setPicked] = useState<FindId | null>(null), [watch, setWatch] = useState<Element | null>(null), [aside, setAside] = useState<string | null>(null);
  const fresh = useFreshFinds(found, true);
  const info = picked && FINDS[picked];
  useEffect(() => { if (fresh.length) playSound("find"); }, [fresh.length]);

  return (
    <main className="play pWorld pFinds">
      <div className="pSky" aria-hidden="true" />
      <header className="pFindsTop">
        <Link className="pRound" href={backHref} aria-label="Back to your island" title="Back to your island" onClick={() => playSound("next")}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M14.5 6 8.5 12l6 6" /></svg>
        </Link>
        <h1 className="pName">Your finds</h1>
        <SoundKey />
      </header>

      <div className="pFindsHost">
        <PlayStudigo pose={found.length ? "celebrate" : "center"} size={150} news={fresh.length ? "achievement" : null} watch={watch} onSays={setAside} />
        <Says tail={false}>{info ? found.includes(picked) ? info.says : info.clue : aside ?? wallLine(found.length, fresh.length)}</Says>
      </div>

      <ul className="pFindsWall" aria-label="The wall">
        {FIND_IDS.map((id, index) => {
          const has = found.includes(id);
          return (
            <li key={id}>
              <button type="button" className="pAlcove" data-has={has || undefined} data-picked={picked === id || undefined} data-fresh={fresh.includes(id) || undefined}
                style={{ "--late": `${Math.max(0, fresh.indexOf(id)) * 260 + 300}ms` } as CSSProperties}
                aria-pressed={picked === id} aria-label={has ? FINDS[id].name : `Dark alcove ${index + 1}. Get a clue`}
                onClick={(event) => { playSound(has ? "pop" : "tap", has ? index : 0); setPicked(id); setWatch(event.currentTarget); }}>
                {/* eslint-disable-next-line @next/next/no-img-element -- pre-sized art */}
                <img className="pAlcoveStone" src="/play/finds/alcove.webp" width={440} height={486} alt="" draggable={false} />
                {has ? <span key={picked === id ? "up" : "still"} className="pAlcoveThing"><Thing id={id} /></span> : <b className="pAlcoveClue" aria-hidden="true">?</b>}
                {has && <span className="pName">{FINDS[id].name}</span>}
              </button>
            </li>
          );
        })}
      </ul>
    </main>
  );
}

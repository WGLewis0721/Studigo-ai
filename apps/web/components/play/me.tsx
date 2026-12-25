"use client";

import "./home.css";
import "./first-class.css";
import "./me.css";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { LIKES, LONGEST_NAME, MOST_LIKES, recallLines, type AboutMe } from "@studigo/learning";
import { StudigoStage, type StageHandle } from "@/components/companion/stage";
import { useAboutMeEditor } from "@/components/memory/use-about-me";
import { useToday } from "@/components/memory/use-today";
import type { RememberedRoom } from "@/lib/companion-memory";
import { playSound } from "@/lib/play-sound";
import { PlayKey, Says, SoundKey } from "./kit";

/** Everything Studigo remembers, in the game. A name, three things they like, and what they did together. */
export function AboutMeScreen({ about: saved, rooms }: { about: AboutMe; rooms: RememberedRoom[] }) {
  const now = useToday(), router = useRouter();
  const stage = useRef<StageHandle>(null);
  const [asking, setAsking] = useState(false);
  const { about, typed, says, nameProblem, full, anything, type, saveName, pick, forget } = useAboutMeEditor(saved, () => { stage.current?.celebrate(); router.refresh(); });
  const did = rooms.filter((room) => room.unread || room.recall);

  return (
    <main className="play pWorld pFirst pMe">
      <div className="pSky" aria-hidden="true" />
      <header className="pTop">
        <div>
          <Link className="pRound" href="/app" aria-label="Back to the island" onClick={() => playSound("tap")}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>
          </Link>
        </div>
        <div><SoundKey /></div>
      </header>
      <div className="pFirstAsk">
        <div className="pFirstHead">
          <StudigoStage ref={stage} size={140} />
          <Says tail={false}>{says}</Says>
        </div>
        <section className="pTablet pFirstCard" aria-labelledby="pMeTitle">
          <h1 className="pTitle" id="pMeTitle">About me</h1>
          <form className="pMeName" onSubmit={saveName}>
            <label htmlFor="memory-name">What should I call you?</label>
            <div>
              <input id="memory-name" className="pFirstField" value={typed} maxLength={LONGEST_NAME} autoComplete="off" spellCheck={false} enterKeyHint="done"
                aria-invalid={nameProblem || undefined} aria-describedby={nameProblem ? "pMeNameProblem" : undefined} onChange={(event) => type(event.target.value)} />
              {(typed.trim() || about.name) && typed.trim() !== (about.name ?? "") && <PlayKey type="submit" size="small" tone="gem">Save</PlayKey>}
            </div>
            {nameProblem && <p id="pMeNameProblem" className="pFirstProblem" role="alert">Just letters, please. No numbers or links.</p>}
          </form>

          <fieldset className="pMeLikes">
            <legend>{full ? `That's ${MOST_LIKES}. Tap one to swap.` : `Pick up to ${MOST_LIKES} things you love.`}</legend>
            <div>
              {LIKES.map(({ id, word }) => {
                const on = about.likes.includes(id);
                return (
                  <PlayKey key={id} size="small" wide tone={on ? "gem" : "stone"} aria-pressed={on} disabled={full && !on} sound="pick" onClick={() => pick(id, !on)}>{word}</PlayKey>
                );
              })}
            </div>
          </fieldset>

          {did.length > 0 && (
            <div className="pMeDid">
              <h2>What I remember</h2>
              <ul>
                {did.map((room) => <li key={room.id}><b>{room.title}</b>{room.unread ? "I can't read this one right now." : recallLines(room.recall!, now).happened}</li>)}
              </ul>
            </div>
          )}

          <p className="pMeSmall">That&apos;s everything I keep. Your name never goes to the AI. The things you love do, so it can make up better examples.</p>
          {asking ? (
            <div className="pMeWipe" role="group" aria-label="Forget what I told you">
              <p>Wipe your name and your picks?</p>
              <PlayKey size="small" tone="gold" autoFocus onClick={() => { setAsking(false); forget(); }}>Yes, forget it</PlayKey>
              <PlayKey size="small" tone="stone" onClick={() => setAsking(false)}>Keep it</PlayKey>
            </div>
          ) : anything && <button type="button" className="pMeForget" onClick={() => setAsking(true)}>Forget what I told you</button>}
        </section>
      </div>
    </main>
  );
}

"use client";

import "./memory.css";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { LIKES, LONGEST_NAME, MOST_LIKES, recallLines, type AboutMe } from "@studigo/learning";
import { StudigoStage, type StageHandle } from "@/components/companion/stage";
import type { RememberedRoom } from "@/lib/companion-memory";
import { useAboutMeEditor } from "./use-about-me";
import { useToday } from "./use-today";

/** Everything Studigo remembers, on one page, where the student can change it or wipe it. */
export function Memory({ about: saved, rooms, more }: { about: AboutMe; rooms: RememberedRoom[]; more: number }) {
  const now = useToday(), router = useRouter();
  const stage = useRef<StageHandle>(null);
  const [asking, setAsking] = useState(false);
  const { about, typed, says, nameProblem, full, anything, type, saveName, pick, talk, forget } = useAboutMeEditor(saved, () => { stage.current?.celebrate(); router.refresh(); });

  return (
    <div className="memory">
      <Link className="memoryBack" href="/app"><span aria-hidden="true">‹</span> All rooms</Link>
      <header className="memoryHead">
        <h1 className="pageTitle">What I remember</h1>
        <p className="pageLede">This is the whole list. Change it or wipe it any time.</p>
      </header>
      <div className="memoryStudigo">
        <div className="stageScreen"><StudigoStage ref={stage} size={210} /><span className="stageSill" aria-hidden="true"><span className="railLed" /><span className="railBrand">studigo</span></span></div>
        <p aria-live="polite">{says}</p>
      </div>

      <div className="memoryList">
        <section aria-labelledby="memory-told">
          <h2 id="memory-told">You told me</h2>
          <form className="memoryName" onSubmit={saveName}>
            <label htmlFor="memory-name">What should I call you?</label>
            <p id="memory-name-hint">A first name or a nickname. It stays on your screens. The AI never gets it.</p>
            <div>
              <input id="memory-name" value={typed} maxLength={LONGEST_NAME} autoComplete="off" spellCheck={false} aria-invalid={nameProblem || undefined}
                aria-describedby={`memory-name-hint${nameProblem ? " memory-name-problem" : ""}`} onChange={(event) => type(event.target.value)} />
              <button type="submit" className="buttonPrimary">Save name</button>
            </div>
            {nameProblem && <p id="memory-name-problem" className="formError" role="alert">Just letters, please. No numbers or links.</p>}
          </form>

          <fieldset className="memoryLikes" aria-describedby="memory-likes-hint">
            <legend>What are you into?</legend>
            <p id="memory-likes-hint">{full ? "That's 3. Unpick one to swap." : `Pick up to ${MOST_LIKES}. The AI gets these, so examples can be about stuff you like.`}</p>
            <div>
              {LIKES.map(({ id, word }) => {
                const on = about.likes.includes(id);
                return (
                  <label key={id} data-on={on || undefined}>
                    <input type="checkbox" checked={on} disabled={full && !on} onChange={(event) => pick(id, event.target.checked)} />
                    {on && <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M3 8.6 6.5 12 13 4.6" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" /></svg>}
                    {word}
                  </label>
                );
              })}
            </div>
          </fieldset>

          <label className="cmpToggle memoryTalk">
            <b>Speech bubbles</b>
            <small>I say a short line now and then, in every room. You can still turn me down in one room.</small>
            <input type="checkbox" checked={about.talk} onChange={(event) => talk(event.target.checked)} />
          </label>

          {asking ? (
            <div className="memoryWipe" role="group" aria-label="Forget what I told you">
              <p>Wipe your name, your picks and the speech bubbles?</p>
              <button type="button" className="buttonPrimary" autoFocus onClick={() => { setAsking(false); forget(); }}>Yes, forget it</button>
              <button type="button" className="ghostButton" onClick={() => setAsking(false)}>Keep it</button>
            </div>
          ) : anything && <button type="button" className="ghostButton memoryForget" onClick={() => setAsking(true)}>Forget what I told you</button>}
        </section>

        <section aria-labelledby="memory-did">
          <h2 id="memory-did">We did this</h2>
          {rooms.length ? (
            <ul className="memoryRooms">
              {rooms.map((room) => (
                <li key={room.id}>
                  <h3>{room.title}</h3>
                  <p>{room.unread ? "I can't read this one right now." : room.recall ? recallLines(room.recall, now).happened : "We haven't practiced in here yet."}</p>
                  <Link href={`/app/rooms/${room.id}?mode=mastery`}>{room.stamps ? `${room.stamps} ${room.stamps === 1 ? "stamp" : "stamps"}. ` : ""}See Progress<span className="srOnly"> for {room.title}</span></Link>
                </li>
              ))}
            </ul>
          ) : <p>Nothing yet. Make a room and we&apos;ll fix that.</p>}
          <p className="memoryNote">{more > 0 ? `Your ${more === 1 ? "other room has its" : `other ${more} rooms have their`} own Progress page. ` : ""}I get this from your answers. Delete a room and I forget what you did in it.</p>
        </section>

        <section aria-labelledby="memory-not">
          <h2 id="memory-not">I don&apos;t keep</h2>
          <ul className="memoryNever">
            <li><b>Secrets, feelings or stories.</b> What you say in a chat stays in that chat. It never goes on this list.</li>
            <li><b>Where you live or who&apos;s in your family.</b> I won&apos;t ask.</li>
            <li><b>How long you were gone.</b> Come back whenever.</li>
          </ul>
          <p className="memoryNote">If something is really bothering you, tell a grown-up you trust. They can help in ways a cartoon dragon can&apos;t.</p>
        </section>
      </div>
    </div>
  );
}

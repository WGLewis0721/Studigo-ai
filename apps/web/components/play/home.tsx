"use client";

import "./home.css";
import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { AboutMe, Recall } from "@studigo/learning";
import { StudigoStage, type StageHandle } from "@/components/companion/stage";
import { announceLeap, LEAP_EVENT } from "@/components/app-home";
import { homeHello, type HomeMood } from "@/lib/play-home";
import { playSound } from "@/lib/play-sound";
import type { IslandName } from "@/lib/play-world";
import { IslandArt, PlayLink, Says, SoundKey } from "./kit";

export type HomeIsland = { id: string; title: string; island: IslandName };
export type HomePlay = {
  /** What he says on his island. One line. */
  line: string;
  mood: HomeMood;
  /** The one thing to do now. */
  go: { label: string; note: string; href: string };
};

/** What Studigo was told, and the last thing they did together. */
export type HomeHello = { about: AboutMe; recall: Recall | null };

const HELLO_DAY = "studigo:hello-day";
/** True once a day on this device. A hello every time Home opens would wear thin. */
function firstToday(now: Date): boolean {
  try {
    const day = now.toDateString();
    if (localStorage.getItem(HELLO_DAY) === day) return false;
    localStorage.setItem(HELLO_DAY, day);
    return true;
  } catch {
    return false;
  }
}

type Box = { left: number; top: number; width: number; height: number };

/** The start of the game: him, one big key, and everywhere else you can go. */
export function PlayHome({ play, hello = null, islands, newHref = "/app/new", closetHref, findsHref, wall, grownUpsHref }: {
  play: HomePlay;
  /** Null when he is not remembering anything. */
  hello?: HomeHello | null;
  islands: HomeIsland[];
  newHref?: string;
  /** Places that are not open yet have no plate, so nothing on the island is a dead end. */
  closetHref?: string;
  findsHref?: string;
  /** What stands in the alcoves. */
  wall?: ReactNode;
  grownUpsHref?: string;
}) {
  const stage = useRef<StageHandle>(null);
  const greeted = useRef(false);
  const [line, setLine] = useState(play.line);
  /** What he blurts out when he is poked. Then it is back to the line that matters. */
  const [aside, setAside] = useState<string | null>(null);

  useEffect(() => {
    stage.current?.react("wave", 1700);
    const onLeap = (event: Event) => { void stage.current?.leapTo((event as CustomEvent<Box>).detail); };
    window.addEventListener(LEAP_EVENT, onLeap);
    return () => window.removeEventListener(LEAP_EVENT, onLeap);
  }, []);

  // The server does not know what day it is where they live.
  useEffect(() => {
    if (!hello || greeted.current) return;
    greeted.current = true;
    const now = new Date();
    if (firstToday(now)) setLine(homeHello(play.line, play.mood, hello.about.name, hello.recall, now));
  }, [hello, play.line, play.mood]);

  return (
    <main className="play pWorld pHome">
      <h1 className="srOnly">Studigo's island</h1>
      <div className="pScene">
        <picture>
          <source media="(min-aspect-ratio: 1/1)" srcSet="/play/home-wide.webp" width={1536} height={1024} />
          {/* eslint-disable-next-line @next/next/no-img-element -- art direction needs <picture>; the files are already sized and compressed */}
          <img src="/play/home-tall.webp" width={1024} height={1536} alt="" fetchPriority="high" draggable={false} />
        </picture>
        <span className="pPortal" aria-hidden="true" />
        {wall}
        {findsHref && <Link className="pPlace" data-at="finds" href={findsHref} onClick={() => playSound("tap")}><span className="pName">Your finds</span></Link>}
        {closetHref && <Link className="pPlace" data-at="closet" href={closetHref} onClick={() => playSound("tap")}><span className="pName">Closet</span></Link>}
        <div className="pStand">
          <Says>{aside ?? line}</Says>
          <StudigoStage ref={stage} size={196} onSays={setAside} />
        </div>
      </div>

      <header className="pTop">
        <div>
          <SoundKey />
          {hello && <Link className="pRound" href="/app/memory" aria-label="About me" title="About me" onClick={() => playSound("tap")}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M8.4 14.2c.8 1.4 2.1 2.2 3.6 2.2s2.8-.8 3.6-2.2" /><path d="M9 9.4v.6M15 9.4v.6" strokeWidth="3" /></svg>
          </Link>}
        </div>
        <div>{grownUpsHref && <Link className="pRound" href={grownUpsHref} aria-label="For grown-ups" title="For grown-ups">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="8.6" cy="7.4" r="3.4" /><path d="M2.8 20c0-4 2.4-6.4 5.8-6.4 1.7 0 3.1.6 4.1 1.6" /><circle cx="17" cy="12.6" r="2.3" /><path d="M13.4 20c.2-2.4 1.6-3.8 3.6-3.8s3.4 1.4 3.6 3.8" /></svg>
        </Link>}</div>
      </header>

      <div className="pGo">
        <PlayLink size="big" slant sound="portal" href={play.go.href} onClick={(event) => announceLeap(event.currentTarget)}>
          {play.go.label}<small>{play.go.note}</small>
        </PlayLink>
        <nav aria-label="Your classes" style={{ width: "100%" }}>
          <ul className="pIsles">
            {islands.map((item) => (
              <li key={item.id}>
                <Link className="pIsle" href={`/app/rooms/${item.id}`} onClick={(event) => { playSound("next"); announceLeap(event.currentTarget); }}>
                  <IslandArt name={item.island} /><span className="pName"><span>{item.title}</span></span>
                </Link>
              </li>
            ))}
            <li>
              <Link className="pIsle" data-new href={newHref} onClick={() => playSound("pick")}>
                <i aria-hidden="true"><svg viewBox="0 0 64 64" fill="none" stroke="currentColor" strokeWidth="5" strokeLinecap="round"><path d="M32 6 54 19v26L32 58 10 45V19z" strokeDasharray="9 9" /><path d="M32 23v18M23 32h18" /></svg></i>
                <span className="pName">New class</span>
              </Link>
            </li>
          </ul>
        </nav>
      </div>
    </main>
  );
}

"use client";

import "./home.css";
import "./first-class.css";
import { useEffect, useRef } from "react";
import { StudigoStage, type StageHandle } from "@/components/companion/stage";
import { PlayLink, Says, SoundKey } from "./kit";

/** The free class is in use. No price and no pitch here: that is for the grown-up, behind their own door. */
export function AskGrownUp() {
  const stage = useRef<StageHandle>(null);
  useEffect(() => { stage.current?.react("wave", 1700); }, []);
  return (
    <main className="play pWorld pFirst" data-step="full">
      <div className="pSky" aria-hidden="true" />
      <header className="pTop"><div><SoundKey /></div></header>
      <div className="pFirstAsk">
        <div className="pFirstHead">
          <StudigoStage size={200} />
          <Says tail={false}>I can&apos;t open more islands by myself. Trust me, I tried. Ours isn&apos;t going anywhere.</Says>
        </div>
        <h1 className="pTitle pFullTitle">This one needs a grown-up</h1>
        <PlayLink size="big" slant sound="portal" href="/app">Back to my island</PlayLink>
        <PlayLink tone="stone" href="/app/grown-ups#membership">I&apos;m the grown-up</PlayLink>
      </div>
    </main>
  );
}

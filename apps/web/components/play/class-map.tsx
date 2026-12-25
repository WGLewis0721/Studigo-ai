"use client";

import "./class-map.css";
import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { mapPath, padLine } from "@/lib/play-map";
import { playSound } from "@/lib/play-sound";
import type { MapTopic } from "@/lib/play-class";
import type { IslandName, PadState } from "@/lib/play-world";
import { IslandArt, PlayKey, Says, SoundKey } from "./kit";
import { ItemArt } from "./item-art";
import { PlayStudigo } from "./studigo";

export type ClassMapProps = {
  title: string;
  island: IslandName;
  topics: MapTopic[];
  /** The topic Studigo stands on. Null when nothing is chosen yet: he stands on the first pad. */
  nowId: string | null;
  go: { label: string; note: string };
  /** What Studigo says. One line. */
  line: string;
  onGo: () => void;
  onLearn: (topicId: string) => void;
  onPractice: (topicId: string) => void;
  onAsk: () => void;
  onBag: () => void;
  onTest: () => void;
  backHref: string;
  settingsButton?: ReactNode;
  /** Test day, with its date when there is one. The gate is the last thing on the trail. */
  testLabel?: string;
};

// eslint-disable-next-line @next/next/no-img-element -- small, pre-sized art; the files are already compressed
const PadArt = ({ state }: { state: PadState | "gate" }) => <img src={`/play/pads/${state}.webp`} width={128} height={128} alt="" decoding="async" draggable={false} />;

/** A class is an island. Every topic is a pad on the trail, and Studigo stands on the one to do now. */
export function ClassMap({ title, island, topics, nowId, go, line, onGo, onLearn, onPractice, onAsk, onBag, onTest, backHref, settingsButton, testLabel }: ClassMapProps) {
  const scroller = useRef<HTMLDivElement>(null);
  const sheet = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const [pickedId, setPickedId] = useState<string | null>(null);
  /** Gems that were already on the map when it opened sit still; a gem that arrives later drops in once. */
  const [arrived] = useState(() => new Set(topics.filter((topic) => topic.gem).map((topic) => topic.id)));

  const spots = mapPath(topics.length);
  const at = topics.findIndex((topic) => topic.id === nowId);
  const known = at >= 0;
  const here = known ? at : 0;
  const hereY = spots[here].y;
  const newest = topics.map((topic) => Boolean(topic.gem) && !arrived.has(topic.id)).lastIndexOf(true), wonY = newest < 0 ? null : spots[newest].y;
  const last = spots[spots.length - 1];
  const empty = topics.length === 0;
  const picked = topics.find((topic) => topic.id === pickedId);
  const dots = topics.flatMap((_, i) => [0.83, 0.9, 0.96].map((f) => ({
    key: `${i}-${f}`,
    x: spots[i].x + (spots[i + 1].x - spots[i].x) * f,
    y: spots[i].y + (spots[i + 1].y - spots[i].y) * f,
    ahead: known && i >= here,
  })));

  useEffect(() => {
    const box = scroller.current;
    if (!box) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    // a gem that has just been won lands where they can see it, with him still in the picture
    box.scrollTo({ top: Math.max(0, (wonY === null ? hereY : (wonY + hereY) / 2) + 66 - box.clientHeight / 2), behavior: reduced ? "auto" : "smooth" });
  }, [hereY, wonY]);
  useEffect(() => { if (wonY !== null) playSound("pop", 2); }, [wonY]);

  useEffect(() => {
    const dialog = sheet.current;
    if (!dialog) return;
    if (pickedId && !dialog.open) dialog.showModal();
    if (!pickedId && dialog.open) dialog.close();
  }, [pickedId]);

  const closeSheet = () => {
    setPickedId(null);
    opener.current?.focus();
  };

  const primaryLearn = picked?.state === "asleep";

  return (
    <main className="play pWorld pMap">
      <div className="pSky" aria-hidden="true" />

      <header className="pMapTop">
        <Link className="pRound" href={backHref} aria-label="Back to your islands" title="Back to your islands" onClick={() => playSound("next")}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M14.5 6 8.5 12l6 6" /></svg>
        </Link>
        <h1 className="pName pMapClass"><IslandArt name={island} size={40} /><span>{title}</span></h1>
        <div className="pMapEnd">
          <SoundKey />
          {settingsButton}
        </div>
      </header>

      <div className="pMapScroll" ref={scroller}>
        <div className="pMapTrail" style={{ height: (empty ? hereY : last.y) + 250 }}>
          {dots.map((dot) => (
            <span key={dot.key} className="pMapDot" data-ahead={dot.ahead ? "" : undefined} style={{ left: `${dot.x}%`, top: dot.y }} aria-hidden="true" />
          ))}

          <ol className="pMapPads" aria-label="Topics">
            {empty && (
              <li className="pMapSpot" style={{ left: `${spots[0].x}%`, top: spots[0].y }}>
                <div className="pMapPad" data-state="asleep" aria-hidden="true"><PadArt state="asleep" /></div>
              </li>
            )}
            {topics.map((topic, i) => (
              <li key={topic.id} className="pMapSpot" style={{ left: `${spots[i].x}%`, top: spots[i].y }}>
                <button
                  type="button"
                  className="pMapPad"
                  data-state={topic.state}
                  data-ahead={known && i > here ? "" : undefined}
                  data-now={known && i === here ? "" : undefined}
                  aria-current={known && i === here ? "step" : undefined}
                  aria-label={`${topic.title}${topic.gem ? ", with its gem" : ""}. ${padLine(topic.state)}`}
                  title={topic.title}
                  onClick={(event) => {
                    playSound("tap");
                    opener.current = event.currentTarget;
                    setPickedId(topic.id);
                  }}
                >
                  {topic.gem && (
                    <>
                      <span className="pMapGemShade" aria-hidden="true" />
                      <span className="pMapGem" data-drop={arrived.has(topic.id) ? undefined : ""} aria-hidden="true"><ItemArt item={topic.gem} size={44} /></span>
                    </>
                  )}
                  <PadArt state={topic.state} />
                  <span className="pName pMapLabel"><span>{topic.title}</span></span>
                </button>
              </li>
            ))}
            {!empty && (
              <li className="pMapSpot" style={{ left: `${last.x}%`, top: last.y }}>
                {topics.length > 1 ? (
                  <button type="button" className="pMapPad pMapGate" data-ahead={known ? "" : undefined} aria-label={`Test day${testLabel ? `, ${testLabel.toLowerCase()}` : ""}. Try a practice test.`}
                    onClick={() => { playSound("pick"); onTest(); }}>
                    <PadArt state="gate" />
                    <span className="pName pMapLabel">Test day<small>{testLabel ?? "Try it out"}</small></span>
                  </button>
                ) : (
                  <span className="pMapPad pMapGate" data-ahead="">
                    <PadArt state="gate" />
                    <span className="pName pMapLabel">Test day<small>{testLabel ?? "Up ahead"}</small></span>
                  </span>
                )}
              </li>
            )}
          </ol>

          <div className="pMapHere" style={{ left: `${spots[here].x}%`, top: hereY + 46 }} aria-hidden="true">
            <span key={here} className="pMapHop"><PlayStudigo pose="center" size={96} forShow /></span>
          </div>
        </div>
      </div>

      <footer className="pMapBottom">
        <Says>{line}</Says>
        {empty ? (
          <PlayKey className="pMapGo" size="big" slant sound="pick" onClick={onBag}>Add something to learn from</PlayKey>
        ) : (
          <div className="pMapDock">
            <button type="button" className="pRound" aria-label="Ask Studigo" title="Ask Studigo" onClick={() => { playSound("tap"); onAsk(); }}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 5.5h16v10H10l-4.5 3.5v-3.5H4z" /></svg>
            </button>
            <PlayKey className="pMapGo" size="big" slant sound="pick" onClick={onGo}>{go.label}<small>{go.note}</small></PlayKey>
            <button type="button" className="pRound" aria-label="My stuff" title="My stuff" onClick={onBag}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3.5 7.5a2 2 0 0 1 2-2h4l2 2h7a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z" /></svg>
            </button>
          </div>
        )}
      </footer>

      <dialog ref={sheet} className="pMapSheet" aria-labelledby="pMapSheetTitle" onClose={closeSheet} onClick={(event) => { if (event.target === event.currentTarget) event.currentTarget.close(); }}>
        {picked && (
          <div className="pTablet pMapTablet">
            <div className="pMapHead">
              {picked.gem && <ItemArt item={picked.gem} size={92} label />}
              <h2 id="pMapSheetTitle" className="pTitle">{picked.title}</h2>
            </div>
            <p className="pText">{padLine(picked.state)}</p>
            <div className="pMapKeys">
              {primaryLearn ? (
                <>
                  <PlayKey slant wide onClick={() => onLearn(picked.id)}>Show me how</PlayKey>
                  <PlayKey tone="gem" wide onClick={() => onPractice(picked.id)}>Try it myself</PlayKey>
                </>
              ) : (
                <>
                  <PlayKey slant wide onClick={() => onPractice(picked.id)}>Try it myself</PlayKey>
                  <PlayKey tone="gem" wide onClick={() => onLearn(picked.id)}>Show me how</PlayKey>
                </>
              )}
            </div>
          </div>
        )}
      </dialog>
    </main>
  );
}

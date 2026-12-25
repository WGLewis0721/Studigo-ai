"use client";

import "./closet.css";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useWear, useWorn } from "@/components/companion/live-studigo";
import { FIRST, NEXT, ON_LINES, PART_NAMES, TABS, firstLine, shelves, type Choice, type ClosetCounts, type Worn } from "@/lib/closet";
import { playSound } from "@/lib/play-sound";
import { itemKey, itemName, paintSkin, plainRound, type Skin } from "@/lib/skins";
import { ItemArt } from "./item-art";
import { PlayLink, Says, SoundKey } from "./kit";
import { PlayStudigo } from "./studigo";

const SIZE = 120;

function Swatch({ skin }: { skin: Skin }) {
  const ref = useRef<HTMLCanvasElement>(null), { palette, pattern, finish } = skin;
  useEffect(() => { ref.current?.getContext("2d")?.putImageData(new ImageData(paintSkin(plainRound(SIZE), SIZE, SIZE, { palette, pattern, finish }), SIZE, SIZE), 0, 0); }, [palette, pattern, finish]);
  return <canvas ref={ref} width={SIZE} height={SIZE} aria-hidden="true" />;
}

/**
 * Inside his tower. Tap something and he has it on: there is nothing to confirm, and a change that
 * could not be saved goes back the way it was.
 */
export function Closet({ counts, backHref }: { counts: ClosetCounts; backHref: string }) {
  const worn = useWorn(), wear = useWear(), open = shelves(counts);
  const [tab, setTab] = useState<Choice>("palette");
  const [says, setSays] = useState(firstLine(open.goggles, Boolean(worn)));
  const [news, setNews] = useState<"achievement" | null>(null), [seen, setSeen] = useState<Element | null>(null), [aside, setAside] = useState<string | null>(null);
  const last = useRef<Worn>(worn ?? FIRST), kept = useRef<Worn | null>(worn), turn = useRef(0), told = useRef(0), figure = useRef<HTMLDivElement>(null);
  const skin = worn ?? last.current;

  async function put(next: Worn | null) {
    const mine = ++turn.current;
    if (next) last.current = next;
    wear?.(next);
    const saved = await fetch("/api/closet", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ worn: next && itemKey(next) }) }).then((response) => response.ok, () => false);
    if (saved) kept.current = next;
    else if (mine === turn.current) { wear?.(kept.current); if (kept.current) last.current = kept.current; setAside(null); setSays("That didn't save. Tap it again."); }
  }
  function toggle() {
    setAside(null);
    if (!open.goggles) { playSound("notYet"); return setSays("Win your first gem and these are ours."); }
    playSound(worn ? "next" : "pick");
    setNews(worn ? null : "achievement");
    setSays(worn ? "Fine. Wind in the ears." : "Goggles on. Let's go.");
    void put(worn ? null : last.current);
  }
  function choose(id: string) {
    playSound("pick"); setAside(null);
    const next = { ...skin, [tab]: id } as Worn;
    setNews(worn ? null : "achievement");
    setSays(`${PART_NAMES[tab](id)}! ${ON_LINES[told.current++ % ON_LINES.length]}`);
    void put(next);
  }
  function locked(target: Element) { playSound("notYet"); setAside(null); setSeen(target); setSays(NEXT[tab]); }

  const ids: readonly string[] = tab === "palette" ? open.palettes : tab === "pattern" ? open.patterns : open.finishes;
  return (
    <main className="play pWorld pCloset">
      <div className="pClosetView">
        <div className="pClosetArt">
          <div className="pClosetHim" ref={figure}><PlayStudigo pose="center" size={300} news={news} watch={seen} onSays={setAside} /></div>
          <span className="pClosetStand" aria-hidden="true"><ItemArt item={skin} size="100%" shadow={!open.goggles} /></span>
        </div>
        <header className="pClosetTop">
          <Link className="pRound" href={backHref} aria-label="Back to your island" title="Back to your island" onClick={() => playSound("next")}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M14.5 6 8.5 12l6 6" /></svg>
          </Link>
          <h1 className="pName">Closet</h1>
          <SoundKey />
        </header>
        <div className="pClosetSays"><Says>{aside ?? says}</Says></div>
      </div>

      <section className="pTablet pClosetPanel" aria-label="What he wears">
        <div className="pClosetTop2">
          <button type="button" className="pClosetThing" aria-pressed={Boolean(worn)} aria-label={open.goggles ? `${itemName(skin)}, ${worn ? "on" : "off"}` : "Goggles. Win a gem to open them"} onClick={toggle}>
            <ItemArt item={skin} size="100%" shadow={!open.goggles} />
          </button>
          {open.goggles && (
            <div className="pClosetTabs" role="group" aria-label="What to change">
              {TABS.map(({ id, label }) => <button key={id} type="button" aria-pressed={tab === id} onClick={() => { playSound("tap"); setTab(id); }}>{label}</button>)}
            </div>
          )}
        </div>
        {open.goggles ? (
          <div className="pClosetRow" role="group" aria-label={TABS.find((item) => item.id === tab)!.label}>
            {ids.map((id) => (
              <button key={id} type="button" className="pClosetPick" aria-pressed={skin[tab] === id} aria-label={PART_NAMES[tab](id)} title={PART_NAMES[tab](id)} onClick={() => choose(id)}>
                <Swatch skin={{ ...skin, [tab]: id } as Skin} />
              </button>
            ))}
            {open.more[tab] && <button type="button" className="pClosetPick" data-next="" aria-label="The next one. How do I get it?" onClick={(event) => locked(event.currentTarget)}>?</button>}
          </div>
        ) : <PlayLink href={backHref} slant sound="next">Win a gem</PlayLink>}
      </section>
    </main>
  );
}

"use client";

import "./closet.css";
import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { WORN, putOn, slotOf, takeOff } from "@/lib/dress";
import { playSound } from "@/lib/play-sound";
import { itemKey, itemName, paintSkin, skeletonName, type Item, type SkeletonId, type Skin } from "@/lib/skins";
import { shelf, unlocked, type Counts, type Gate, type Shelf } from "@/lib/unlocks";
import { Dressed } from "./dressed";
import { ItemArt } from "./item-art";
import { Says, SoundKey } from "./kit";

const PLAIN: Skin = { palette: "ember", pattern: "plain", finish: "cloth" };
const TABS = [{ id: "palette", label: "Color" }, { id: "pattern", label: "Pattern" }, { id: "finish", label: "Material" }] as const;
type Tab = (typeof TABS)[number]["id"];

const discs = new Map<number, Uint8ClampedArray<ArrayBuffer>>();
/** A flat red round, shaded a little, so paintSkin gives each sample its real look. */
function disc(px: number): Uint8ClampedArray<ArrayBuffer> {
  let pixels = discs.get(px);
  if (!pixels) {
    pixels = new Uint8ClampedArray(px * px * 4);
    for (let y = 0; y < px; y += 1) for (let x = 0; x < px; x += 1) {
      const dx = ((x + 0.5) / px - 0.5) * 2, dy = ((y + 0.5) / px - 0.5) * 2;
      const r = Math.hypot(dx, dy), edge = Math.min(1, Math.max(0, (0.98 - r) / 0.02)), shade = 1 - 0.32 * r * r;
      pixels.set([211 * shade, 30 * shade, 30 * shade, 255 * edge], (y * px + x) * 4);
    }
    discs.set(px, pixels);
  }
  return pixels;
}

/** A round sample painted in a skin, so it shows what the color, pattern or material does without words. */
export function Sample({ skin, size, px = 96 }: { skin: Skin; size: number; px?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const { palette, pattern, finish } = skin;
  useEffect(() => {
    const pixels = paintSkin(disc(px), px, px, { palette, pattern, finish });
    ref.current?.getContext("2d")?.putImageData(new ImageData(pixels, px, px), 0, 0);
  }, [palette, pattern, finish, px]);
  return <canvas ref={ref} width={px} height={px} className="pSample" style={{ width: size, height: size }} aria-hidden="true" />;
}

const Lock = () => <svg className="pClosetLock" viewBox="0 0 20 20" aria-hidden="true"><path d="M6.5 9V6.5a3.5 3.5 0 0 1 7 0V9" fill="none" stroke="currentColor" strokeWidth="2.2" /><rect x="4" y="9" width="12" height="8.5" rx="2.4" fill="currentColor" /></svg>;

function Choice({ gate, on, round, children, onPick }: { gate: Gate<string, string>; on: boolean; round?: boolean; children: ReactNode; onPick: () => void }) {
  return (
    <button type="button" className="pClosetPick" data-round={round || undefined} data-locked={gate.open ? undefined : ""} aria-pressed={gate.open ? on : undefined}
      aria-label={gate.open ? gate.name : `${gate.name}. Locked. ${gate.how}`} title={gate.name} onClick={onPick}>
      {children}
      {!gate.open && <Lock />}
    </button>
  );
}

/**
 * Tap a thing and he has it on. Nothing to confirm: every change saves itself, and one that
 * could not be saved goes back the way it was.
 */
export function Closet({ counts, outfit: saved, onIsland, onWear, onPlace, backHref, line }: {
  counts: Counts;
  /** What he has on, at most one thing for each part of him. */
  outfit: readonly Item[];
  /** What stands on his island. */
  onIsland: Item | null;
  onWear: (outfit: Item[]) => Promise<boolean>;
  onPlace: (item: Item | null) => Promise<boolean>;
  backHref: string;
  /** What he says when it opens. One short line. */
  line: string;
}) {
  const unlock = unlocked(counts);
  const [which, setWhich] = useState<Shelf>("wear");
  const [tab, setTab] = useState<Tab>("palette");
  const [outfit, setOutfit] = useState<Item[]>([...saved]);
  const [placed, setPlaced] = useState<Item | null>(onIsland);
  const [chosen, setChosen] = useState<SkeletonId | null>(saved.at(-1)?.skeleton ?? null);
  const [says, setSays] = useState(line);
  const [turn, setTurn] = useState(0);
  const latest = useRef(0);

  const editing: Item | null = which === "isle" ? placed : outfit.find((item) => item.skeleton === chosen) ?? null;
  const skin: Skin = editing ?? PLAIN;

  async function keep(next: () => Promise<boolean>, undo: () => void) {
    const mine = ++latest.current;
    const ok = await next().catch(() => false);
    if (!ok && mine === latest.current) { undo(); setSays("That didn't save. Tap it again."); }
  }
  function wear(next: Item[]) {
    const before = outfit;
    setOutfit(next); setTurn((n) => n + 1);
    void keep(() => onWear(next), () => setOutfit(before));
  }
  function place(next: Item | null) {
    const before = placed;
    setPlaced(next); setTurn((n) => n + 1);
    void keep(() => onPlace(next), () => setPlaced(before));
  }
  function locked(gate: Gate<string, string>) { playSound("notYet"); setSays(gate.how ?? line); }

  function pickShape(gate: Gate<"item", SkeletonId>) {
    if (!gate.open) return locked(gate);
    playSound("pick");
    if (which === "isle") {
      if (placed?.skeleton === gate.id) { setSays(`The ${skeletonName(gate.id)} is put away.`); return place(null); }
      const item = { ...skin, skeleton: gate.id };
      setSays(`${itemName(item)}.`);
      return place(item);
    }
    if (outfit.some((item) => item.skeleton === gate.id)) {
      if (chosen !== gate.id) { setChosen(gate.id); return; }
      setSays(`Off ${gate.id === "boots" || gate.id === "gloves" || gate.id === "goggles" || gate.id === "glasses" || gate.id === "headphones" ? "they come" : "it comes"}.`);
      setChosen(outfit.findLast((item) => item.skeleton !== gate.id)?.skeleton ?? null);
      return wear(takeOff(outfit, gate.id));
    }
    const same = outfit.find((item) => slotOf(item.skeleton) === slotOf(gate.id));
    const item: Item = { ...(same ?? skin), skeleton: gate.id };
    setChosen(gate.id);
    setSays(`${itemName(item)}.`);
    wear(putOn(outfit, item));
  }

  function pickSkin(gate: Gate<string, string>) {
    if (!gate.open) return locked(gate);
    if (!editing) return setSays(which === "wear" ? "Put something on me first." : "Pick something for the island first.");
    playSound("pick");
    const item = { ...editing, [tab]: gate.id } as Item;
    setSays(`${itemName(item)}.`);
    if (which === "isle") place(item);
    else wear(outfit.map((worn) => (worn.skeleton === item.skeleton ? item : worn)));
  }

  const paints = tab === "palette" ? unlock.palettes : tab === "pattern" ? unlock.patterns : unlock.finishes;
  const open = paints.filter((gate) => gate.open), next = paints.filter((gate) => !gate.open).slice(0, 2);

  return (
    <main className="play pWorld pCloset">
      <h1 className="srOnly">Studigo&apos;s closet</h1>
      <div className="pClosetRoom" aria-hidden="true"><span className="pClosetWall" /><span className="pClosetCurtain" /><span className="pClosetFloor" /></div>

      <header className="pClosetTop">
        <Link className="pRound" href={backHref} aria-label="Back" title="Back">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M14.5 6 8.5 12l6 6" /></svg>
        </Link>
        <SoundKey />
      </header>

      <section className="pClosetStage" aria-label="Studigo" data-with-item={which === "isle" && placed ? "" : undefined}>
        <Says>{says}</Says>
        <div className="pClosetSpot">
          <span key={which === "wear" ? turn : "still"} className="pClosetTurn"><Dressed outfit={outfit} size="100%" lively label={outfit.length ? `Studigo wearing ${outfit.map(itemName).join(", ")}` : "Studigo"} /></span>
          {which === "isle" && placed && <span key={itemKey(placed)} className="pClosetThing"><ItemArt item={placed} size="100%" label /></span>}
        </div>
      </section>

      <section className="pClosetPanel" aria-label="What to change">
        <div className="pClosetTabs" role="group" aria-label="Where it goes">
          {(["wear", "isle"] as const).map((id) => (
            <button key={id} type="button" aria-pressed={which === id} onClick={() => { playSound("tap"); setWhich(id); }}>{id === "wear" ? "On me" : "On my island"}</button>
          ))}
        </div>
        <div className="pClosetRow" role="group" aria-label={which === "wear" ? "Things he wears" : "Things for the island"} key={which}>
          {shelf(which, counts).map((gate) => {
            const mine = which === "isle" ? (placed?.skeleton === gate.id ? placed : null) : outfit.find((item) => item.skeleton === gate.id) ?? null;
            return (
              <Choice key={gate.id} gate={gate} on={mine !== null} onPick={() => pickShape(gate)}>
                <ItemArt item={mine ?? { ...PLAIN, skeleton: gate.id }} size={66} shadow={!gate.open} />
              </Choice>
            );
          })}
        </div>
        <div className="pClosetTabs" data-small="" role="group" aria-label="What to change about it">
          {TABS.map((item) => (
            <button key={item.id} type="button" aria-pressed={tab === item.id} onClick={() => { playSound("tap"); setTab(item.id); }}>{item.label}</button>
          ))}
        </div>
        <div className="pClosetRow" role="group" aria-label={TABS.find((item) => item.id === tab)!.label} key={tab}>
          {[...open, ...next].map((gate) => (
            <Choice key={gate.id} gate={gate} round on={editing?.[tab] === gate.id} onPick={() => pickSkin(gate)}>
              {gate.open ? <Sample skin={{ ...skin, ...(tab === "palette" ? { pattern: "plain", finish: "cloth" } : {}), [tab]: gate.id } as Skin} size={54} /> : <i className="pClosetDark" />}
            </Choice>
          ))}
        </div>
      </section>
    </main>
  );
}

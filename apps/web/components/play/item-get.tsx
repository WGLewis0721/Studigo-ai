"use client";

import "./item-get.css";
import { useEffect, useState, type ReactNode } from "react";
import { putOn, slotOf } from "@/lib/dress";
import { itemName, PALETTES, PATTERNS, FINISHES, type FinishId, type Item, type PaletteId, type PatternId } from "@/lib/skins";
import { playSound } from "@/lib/play-sound";
import { ItemArt } from "./item-art";
import { Dressed } from "./dressed";
import { findInfo, type FindId } from "./finds";
import { PlayKey, Says } from "./kit";

/** Something just won. `how` is one true line, from the rule that gave it. */
export type Thing =
  | { kind: "item"; item: Item; how: string }
  | { kind: "color"; palette: PaletteId; how: string }
  | { kind: "pattern"; pattern: PatternId; palette?: PaletteId; how: string }
  | { kind: "material"; finish: FinishId; palette?: PaletteId; pattern?: PatternId; how: string }
  | { kind: "find"; find: FindId };

const SHOWN = 3;
const BIG = 190;
/** New paint is shown on something he already has, never as a bare circle. */
const SHOWPIECE: Item = { skeleton: "goggles", palette: "ember", pattern: "plain", finish: "cloth" };

function describe(thing: Thing, outfit: readonly Item[]): { label: string; title: string; how: string; says: string; sound: "won" | "find"; visual: ReactNode; wears?: Item } {
  const own = outfit.at(-1) ?? SHOWPIECE;
  const painted = (item: Item) => ({ visual: <ItemArt item={item} size={BIG} />, wears: item, sound: "won" as const });
  switch (thing.kind) {
    case "item":
      return { label: "New shape", title: itemName(thing.item), how: thing.how, says: slotOf(thing.item.skeleton) ? "Oh, that suits me." : "That goes right by the door.", ...painted(thing.item) };
    case "color":
      return { label: "New color", title: PALETTES[thing.palette].name, how: thing.how, says: "Now that is a color.", ...painted({ ...own, palette: thing.palette }) };
    case "pattern":
      return { label: "New pattern", title: PATTERNS[thing.pattern].name, how: thing.how, says: "Loud, in the good way.", ...painted({ ...own, palette: thing.palette ?? own.palette, pattern: thing.pattern }) };
    case "material":
      return { label: "New material", title: FINISHES[thing.finish].name, how: thing.how, says: "Fancy. I like it.", ...painted({ ...own, palette: thing.palette ?? own.palette, pattern: thing.pattern ?? own.pattern, finish: thing.finish }) };
    case "find": {
      const find = findInfo(thing.find);
      // eslint-disable-next-line @next/next/no-img-element -- small, pre-sized art
      return { label: "Something turned up", title: find.name, how: find.why, says: find.says, sound: "find", visual: <img src={`/play/finds/${find.id}.webp`} width={BIG} height={BIG} alt="" decoding="async" draggable={false} /> };
    }
  }
}

/** The moment something is won. Up to three, one after another, then how many more went to the closet. One key. */
export function ItemGet({ things, outfit = [], onDone }: { things: Thing[]; /** What he has on now. */ outfit?: readonly Item[]; onDone: () => void }) {
  const shown = things.slice(0, SHOWN);
  const more = things.length - shown.length;
  const [at, setAt] = useState(0);
  const current = shown[at];
  const sound = current?.kind === "find" ? "find" : "won";
  const last = at >= shown.length - 1;

  useEffect(() => {
    if (!current) return;
    playSound(sound);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- one landing per step, keyed by `at`
  }, [at, sound]);

  if (!current) {
    return <main className="play pWorld pGet"><div className="pSky" aria-hidden="true" /><PlayKey size="big" slant onClick={onDone}>All done</PlayKey></main>;
  }

  const it = describe(current, outfit);
  const onHim = it.wears !== undefined && slotOf(it.wears.skeleton) !== null;
  return (
    <main className="play pWorld pGet">
      <div className="pSky" aria-hidden="true" />
      <div className="pGetRays" aria-hidden="true" />

      <div className="pGetStudigo">
        <Says>{it.says}</Says>
        <div key={at} className="pGetSpot" data-beside={onHim ? undefined : ""}>
          <span className="pGetJump"><Dressed pose="celebrate" size="100%" outfit={onHim ? putOn(outfit, it.wears!) : outfit} /></span>
          {!onHim && <span className="pGetThing">{it.visual}</span>}
        </div>
      </div>

      <section className="pTablet pGetCard" aria-live="polite">
        <span className="pName pGetKind">{it.label}</span>
        <h1 className="pTitle">{it.title}</h1>
        <p className="pText">{it.how}</p>
        {last && more > 0 && <p className="pText pGetMore">and {more} more in your closet</p>}
        <PlayKey key={at} size="big" slant autoFocus onClick={() => (last ? onDone() : setAt(at + 1))}>
          {last ? "All done" : "Next"}
        </PlayKey>
      </section>
    </main>
  );
}

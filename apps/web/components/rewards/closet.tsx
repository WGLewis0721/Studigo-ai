"use client";

import "./rewards.css";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { StudigoStage, type StageHandle } from "@/components/companion/stage";
import { windowSprite } from "@/lib/companion-outfit";
import { itemLine, type WardrobeItem } from "@/lib/wardrobe";
import { useWardrobe } from "./wardrobe-provider";

function Picture({ id }: { id: string | null }) {
  // eslint-disable-next-line @next/next/no-img-element -- small, pre-sized drawings
  return <span className="closetPicture" aria-hidden="true"><img src={windowSprite("center", id)} width={400} height={400} alt="" loading="lazy" decoding="async" /></span>;
}

function Choice({ id, name, worn, onPick }: { id: string | null; name: string; worn: boolean; onPick: (id: string | null) => void }) {
  return (
    <label className="closetItem" data-on={worn || undefined}>
      <input type="radio" name="outfit" value={id ?? "none"} checked={worn} onChange={() => onPick(id)} />
      <Picture id={id} />
      <b>{name}</b>
      <small>{worn ? "Wearing it" : "Put it on"}</small>
    </label>
  );
}

function Locked({ item }: { item: WardrobeItem }) {
  return (
    <li className="closetItem closetLocked">
      <Picture id={item.id} />
      <b>{item.name}</b>
      <small>{item.how}</small>
      {item.need > 1 && (
        <span className="closetCount">
          <span className="closetBar" aria-hidden="true"><i style={{ width: `${(item.have / item.need) * 100}%` }} /></span>
          {item.have} of {item.need}
        </span>
      )}
    </li>
  );
}

/** Studigo's closet: try on what has been won, and see how to win the rest. */
export function Closet({ backTo }: { backTo: string }) {
  const { wardrobe, outfit, wear } = useWardrobe();
  const stage = useRef<StageHandle>(null);
  const [problem, setProblem] = useState(false);
  const shown = useRef(outfit);
  useEffect(() => {
    if (shown.current === outfit) return;
    shown.current = outfit;
    stage.current?.celebrate();
  }, [outfit]);
  if (!wardrobe) return <p className="pageLede">The closet is stuck shut. Try again in a bit.</p>;
  const owned = wardrobe.items.filter((item) => item.owned), locked = wardrobe.items.filter((item) => !item.owned);
  const pick = async (id: string | null) => { setProblem(false); setProblem(!await wear(id)); };

  return (
    <div className="closet">
      <Link className="closetBack" href={backTo}><span aria-hidden="true">‹</span> {backTo === "/app" ? "All rooms" : "Back to your room"}</Link>
      <header className="closetHead">
        <h1 className="pageTitle">Studigo&apos;s closet</h1>
        <p className="pageLede">{owned.length ? "You do the learning, I get the outfits. Best deal ever." : "It's a bit empty in here. Get one topic right on your own and I'll look a lot cooler."}</p>
      </header>
      <div className="closetMirror">
        <div className="stageScreen"><StudigoStage ref={stage} size={240} bust /><span className="stageSill" aria-hidden="true"><span className="railLed" /><span className="railBrand">studigo</span></span></div>
        <p className="closetLine" aria-live="polite">{problem ? "That didn't save. Try it again." : itemLine(outfit)}</p>
      </div>
      <div className="closetRacks">
        {owned.length > 0 && (
          <fieldset className="closetRack">
            <legend>Yours to wear</legend>
            <Choice id={null} name="Just me" worn={outfit === null} onPick={pick} />
            {owned.map((item) => <Choice key={item.id} id={item.id} name={item.name} worn={outfit === item.id} onPick={pick} />)}
          </fieldset>
        )}
        {locked.length > 0 ? (
          <section aria-labelledby="closet-locked">
            <h2 id="closet-locked">{owned.length ? "Still to win" : "What you can win"}</h2>
            <ul className="closetRack">{locked.map((item) => <Locked key={item.id} item={item} />)}</ul>
          </section>
        ) : <p className="closetAll">You won every single thing. I don&apos;t even know what to say. (That never happens.)</p>}
      </div>
    </div>
  );
}

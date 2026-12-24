"use client";

import "./rewards.css";
import { useEffect, useRef } from "react";
import { windowSprite } from "@/lib/companion-outfit";
import { itemLine, wonLine, type WardrobeItem } from "@/lib/wardrobe";

/** The moment something is won. It says what the student did, then what he got for it. */
export function RewardReveal({ item, onClose }: { item: WardrobeItem; onClose: (putOn: boolean) => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const node = dialog.current;
    if (node && !node.open) node.showModal();
  }, []);
  return (
    <dialog ref={dialog} className="reveal" aria-labelledby="reveal-title" aria-describedby="reveal-why" onCancel={(event) => { event.preventDefault(); onClose(false); }}>
      <div className="revealStage" aria-hidden="true">
        {/* eslint-disable-next-line @next/next/no-img-element -- a small, pre-sized drawing */}
        <img src={windowSprite("celebrate", item.id)} width={400} height={400} alt="" />
      </div>
      <div className="revealSay">
        <p id="reveal-why" className="revealWhy">{wonLine(item.id)}</p>
        <h2 id="reveal-title">{item.name}, unlocked!</h2>
        <p>{itemLine(item.id)}</p>
        <div className="revealActions">
          <button type="button" className="buttonPrimary" onClick={() => onClose(true)}>Put it on him</button>
          <button type="button" className="ghostButton" onClick={() => onClose(false)}>Save it for later</button>
        </div>
      </div>
    </dialog>
  );
}

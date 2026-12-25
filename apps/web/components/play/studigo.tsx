"use client";

import { useEffect, useRef } from "react";
import type { LearningEvent } from "@studigo/character";
import { StudigoFigure } from "@/components/companion/figure";
import { useLiveStudigo } from "@/components/companion/live-studigo";
import { StudigoStage, type StageHandle } from "@/components/companion/stage";
import { STALLS } from "@/lib/companion-logic";

type News = Exclude<LearningEvent["name"], "stall"> | "achievement";

/** Studigo on a game screen. A drawing in one pose, or with the 3D character on, him: he reacts, and can be poked and petted. */
export function PlayStudigo({ pose, size, news = null, thinking = false, working = false, company = false, behind = false, forShow = false, watch = null, onSays }: {
  pose: "celebrate" | "wave" | "read" | "center";
  size: number;
  /** What the app has just saved. He reacts when it changes. */
  news?: News | null;
  thinking?: boolean;
  working?: boolean;
  /** A question is open. If nothing happens for a while he comes closer. */
  company?: boolean;
  /** A panel covers his feet, so he can come closer on a small screen. */
  behind?: boolean | "cheer";
  /** He stands on something that has to be tapped, so he leaves taps and focus to it. */
  forShow?: boolean;
  /** Something that has just appeared. He looks at it. */
  watch?: Element | null;
  /** The page shows his words itself. Null when he is done. */
  onSays?: (words: string | null) => void;
}) {
  const live = useLiveStudigo(), stage = useRef<StageHandle>(null);

  useEffect(() => { stage.current?.mind({ thinking, working }); }, [live, thinking, working]);
  useEffect(() => {
    if (!watch) return;
    const box = watch.getBoundingClientRect();
    stage.current?.look({ x: box.left + box.width / 2, y: box.top + box.height / 2 });
  }, [live, watch]);
  useEffect(() => { if (news) stage.current?.tell(news === "achievement" ? { name: news, id: "gem", tier: "small" } : { name: news }); }, [live, news]);
  useEffect(() => {
    if (!live || !company) return;
    const over = new AbortController();
    let timers: number[] = [];
    const wait = () => {
      timers.forEach(window.clearTimeout);
      timers = STALLS.map((ms, index) => window.setTimeout(() => stage.current?.tell({ name: "stall", level: index === 0 ? 1 : 2 }), ms));
    };
    wait();
    window.addEventListener("pointerdown", wait, { signal: over.signal });
    window.addEventListener("keydown", wait, { signal: over.signal });
    return () => { over.abort(); timers.forEach(window.clearTimeout); };
  }, [live, company]);

  return live ? <StudigoStage ref={stage} size={size} rest={pose} className="studigoFigure" behind={behind} forShow={forShow} onSays={onSays} /> : <StudigoFigure pose={pose} size={size} />;
}

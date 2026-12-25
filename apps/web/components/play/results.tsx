"use client";

import "./results.css";
import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { partItem, partWords } from "@/lib/closet";
import { FINDS } from "@/lib/finds";
import { playSound } from "@/lib/play-sound";
import { ofWords } from "@/lib/quiz-run";
import { blockBeats, roundBeats, type Beat, type Block } from "@/lib/results";
import { ItemArt } from "./item-art";
import { Says } from "./kit";
import { PlayStudigo } from "./studigo";

/** Plays a list of beats on its own clock, or all of them at once. Returns how many have happened. */
function useBeats(beats: Beat[] | null, now: boolean, onBeat: (beat: Beat) => void): number {
  const [passed, setPassed] = useState(0), hear = useRef(onBeat);
  useEffect(() => { hear.current = onBeat; });
  useEffect(() => {
    if (!beats) return;
    if (now) { setPassed(beats.length); return; }
    const timers = beats.map((beat, index) => window.setTimeout(() => { setPassed(index + 1); hear.current(beat); }, beat.at));
    return () => timers.forEach(window.clearTimeout);
  }, [beats, now]);
  return passed;
}

/** A number that runs up to where it is, with a tick for each one. */
function Climb({ from, to, run, now }: { from: number; to: number; run: boolean; now: boolean }) {
  const [at, setAt] = useState(from);
  useEffect(() => {
    if (!run || at >= to) return;
    if (now) { setAt(to); return; }
    const timer = window.setTimeout(() => { setAt(at + 1); playSound("count", at + 1 - from); }, Math.min(120, 600 / Math.max(1, to - from)));
    return () => window.clearTimeout(timer);
  }, [run, now, at, to, from]);
  return <b key={at} data-moved={at > from || undefined}>{at}</b>;
}

const SHARDS = Array.from({ length: 34 }, (_, i) => {
  const turn = (i * 137.5) % 360, far = 0.55 + ((i * 7) % 10) / 18;
  return { "--x": `${(Math.cos(turn) * far * 44).toFixed(2)}vmin`, "--up": `${-(18 + ((i * 13) % 26))}vmin`, "--spin": `${(i % 2 ? 1 : -1) * (300 + ((i * 53) % 420))}deg`, "--late": `${(i * 11) % 160}ms`, "--c": ["var(--gem)", "var(--gold)", "var(--ember)", "var(--cream)", "#ff5fa2"][i % 5] } as CSSProperties;
});
const Shards = ({ many }: { many: boolean }) => <span className="pResShards" aria-hidden="true">{SHARDS.slice(0, many ? 34 : 16).map((style, i) => <i key={i} style={style} />)}</span>;

const picture = (file: string) => <img src={`/play/finds/${file}.webp`} width={96} height={96} alt="" decoding="async" draggable={false} />; // eslint-disable-line @next/next/no-img-element -- small, pre-sized art

function told(block: Block, shown: boolean, now: boolean): { art: ReactNode; name: string; note: string } {
  switch (block.kind) {
    case "alone": return { art: <Climb from={block.from} to={block.to} run={shown} now={now} />, name: "Right by yourself", note: "So far in this class" };
    case "beaten": return { art: picture("boomerang"), name: "Rematch won", note: block.count === 1 ? "It got you before" : `${block.count} that got you before` };
    case "back": return { art: picture("firefly"), name: "Got it back", note: block.title };
    case "richer": return { art: <ItemArt item={block.item} size="100%" />, name: block.item.finish === "prism" ? "It shines now" : "It glows now", note: block.title };
    case "closet": return { art: <ItemArt item={partItem(block.part)} size="100%" />, ...partWords(block.part) };
    case "find": return { art: picture(block.id), name: FINDS[block.id].name, note: FINDS[block.id].why };
    case "gem": return { art: <ItemArt item={block.item} size="100%" />, name: "New gem", note: block.title };
    case "next": return {
      art: <><ItemArt item={block.item} size="100%" shadow={block.item.finish !== "glow"} />{block.half && <span className="pResHalf"><ItemArt item={block.item} size="100%" /></span>}</>,
      name: block.name, note: block.how
    };
  }
}

/**
 * The end of a round, one thing at a time: the plate lands, the banner drops, the right answers are counted up,
 * and then what they won arrives block by block. One tap anywhere shows it all at once.
 */
export function Results({ title, heading, score, won, line, children }: {
  title: string;
  /** The whole result in one sentence, for someone who hears the screen. */
  heading: string;
  /** Counted up when there are right answers, otherwise a few words. */
  score: { right: number; total: number } | string;
  /** Undefined while the server is still being asked what the round proved. */
  won: Block[] | undefined;
  /** What Studigo says about it. */
  line: string;
  /** The keys. They come last. */
  children: ReactNode;
}) {
  const [skipped, setSkipped] = useState(false), [aside, setAside] = useState<string | null>(null), [news, setNews] = useState<"setDone" | "achievement" | null>(null), [watch, setWatch] = useState<Element | null>(null);
  const root = useRef<HTMLElement>(null), head = useRef<HTMLHeadingElement>(null);
  const total = typeof score === "string" ? 0 : score.total, right = typeof score === "string" ? 0 : score.right;
  const round = useMemo(() => roundBeats(right), [right]);
  const cheer = () => setNews((was) => was ?? "setDone");

  const first = useBeats(round, skipped, (beat) => {
    playSound(beat.name === "count" ? "tick" : beat.name === "score" ? "stamp" : beat.name === "plate" ? "plate" : "cloth", beat.name === "count" ? beat.index : 0);
    if (beat.name === "score") cheer();
  });
  const second = useMemo(() => first >= round.length && won ? blockBeats(won) : null, [first, round, won]);
  const later = useBeats(second, skipped, (beat) => {
    if (beat.name !== "block") return;
    const { kind } = won![beat.index]!, big = kind === "gem" || kind === "find";
    playSound(big ? kind : "pop", big ? 0 : beat.index);
    if (big) setNews("achievement");
    setWatch(root.current?.querySelectorAll(".pResBlock")[beat.index] ?? null);
  });
  const came = (name: Beat["name"], index = 0) => {
    const at = (list: Beat[] | null) => (list?.findIndex((beat) => beat.name === name && beat.index === index) ?? -1) + 1 || Infinity;
    return at(round) <= first || at(second) <= later || undefined;
  };
  const done = came("keys");
  const gem = won?.some((block, index) => block.kind === "gem" && came("block", index)) ?? false;

  useEffect(() => {
    head.current?.focus();
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) { setSkipped(true); playSound("won"); }
  }, []);
  useEffect(() => {
    if (done || skipped) return;
    const skip = () => { setSkipped(true); cheer(); playSound("won"); };
    const onKey = (event: KeyboardEvent) => { if (["Enter", " ", "Escape"].includes(event.key) && !(event.target instanceof Element && event.target.closest("a, button"))) { event.preventDefault(); skip(); } };
    const node = root.current;
    node?.addEventListener("click", skip); window.addEventListener("keydown", onKey);
    return () => { node?.removeEventListener("click", skip); window.removeEventListener("keydown", onKey); };
  }, [done, skipped]);

  return (
    <section ref={root} className="pResult" aria-labelledby="pResHead" data-done={done} data-gem={gem || undefined} data-lit={came("score")} data-now={skipped || undefined}>
      <h2 id="pResHead" ref={head} tabIndex={-1} className="srOnly">{heading}</h2>
      <div className="pResRays" aria-hidden="true" />

      <div className="pResHost">
        <PlayStudigo pose="celebrate" size={190} behind="cheer" news={news} watch={watch} onSays={setAside} />
        <span className="pResLine" data-in={came("score")}><Says tail={false}>{aside ?? line}</Says></span>
      </div>

      <div className="pResBanner" aria-hidden="true">
        <div className="pResPlate" data-in={came("plate")} data-long={title.length > 24 || undefined}>
          {/* eslint-disable-next-line @next/next/no-img-element -- pre-sized art */}
          <img src="/play/results/plate.webp" width={1000} height={365} alt="" draggable={false} />
          <span>{title}</span>
        </div>
        {came("plate") && !skipped && <Shards key="small" many={false} />}
        {gem && !skipped && <Shards key="big" many />}
        <div className="pResCloth" data-in={came("cloth")}>
          <p className="pResScore" data-in={came("score")} data-words={!total || undefined}>
            {typeof score === "string" ? score : <><b>{came("score") ? right : round.slice(0, first).filter((beat) => beat.name === "count").length}</b><small>of {total}</small></>}
          </p>
        </div>
      </div>

      <div className="pResSlot" data-wait={!won || undefined}><ul className="pResBlocks" aria-label="What you won">
        {won?.map((block, index) => {
          const shown = Boolean(came("block", index)), { art, name, note } = told(block, shown, skipped);
          return (
            <li key={index} className="pResBlock" data-kind={block.kind} data-in={shown || undefined}>
              <i className="pResArt">{art}</i>
              <span><b>{name}</b><small>{note}</small></span>
            </li>
          );
        })}
      </ul></div>

      <div className="pResKeys" data-in={done}>{children}</div>
    </section>
  );
}

/** "Checks and balances. Four of five." */
export const spokenResult = (title: string, right: number, total: number) => `${title.replace(/[.!?]+$/, "")}. ${ofWords(right, total)}.`;

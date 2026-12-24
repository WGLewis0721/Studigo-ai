"use client";

import "./play.css";
import Link from "next/link";
import type { ButtonHTMLAttributes, ComponentProps, ReactNode } from "react";
import { playSound, setSoundOn, useSoundOn, type SoundName } from "@/lib/play-sound";
import type { IslandName } from "@/lib/play-world";

type KeyLook = { tone?: "ember" | "gem" | "gold" | "stone"; size?: "big" | "small"; slant?: boolean; wide?: boolean; sound?: SoundName };

const look = ({ tone, size, slant, wide }: KeyLook) => ({ "data-tone": tone, "data-size": size, "data-slant": slant || undefined, "data-wide": wide || undefined });

/** The one kind of button. `slant` is for the single most important key on a screen. */
export function PlayKey({ tone, size, slant, wide, sound = "tap", onClick, className, children, ...rest }: KeyLook & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button type="button" {...rest} {...look({ tone, size, slant, wide })} className={className ? `pKey ${className}` : "pKey"}
      onClick={(event) => { playSound(sound); onClick?.(event); }}>
      <span>{children}</span>
    </button>
  );
}

export function PlayLink({ tone, size, slant, wide, sound = "tap", onClick, className, children, ...rest }: KeyLook & ComponentProps<typeof Link>) {
  return (
    <Link {...rest} {...look({ tone, size, slant, wide })} className={className ? `pKey ${className}` : "pKey"}
      onClick={(event) => { playSound(sound); onClick?.(event); }}>
      <span>{children}</span>
    </Link>
  );
}

/** What he says. One short line. It is read out by screen readers when it changes. */
export function Says({ children, tail = true }: { children: ReactNode; tail?: boolean }) {
  return <p className="pSays" data-tail={tail ? undefined : "none"} role="status">{children}</p>;
}

/** Progress through a set, one tooth for each question. */
export function Band({ marks, now }: { marks: ReadonlyArray<"done" | "missed" | "left">; now: number }) {
  return (
    <div className="pBand" role="img" aria-label={`Question ${Math.min(now + 1, marks.length)} of ${marks.length}`}>
      {marks.map((mark, index) => <i key={index} data-is={index === now ? "now" : mark} />)}
    </div>
  );
}

export function SoundKey() {
  const on = useSoundOn();
  return (
    <button type="button" className="pRound" aria-label={on ? "Turn sound off" : "Turn sound on"} title={on ? "Sound is on" : "Sound is off"}
      onClick={() => { setSoundOn(!on); if (!on) playSound("pick"); }}>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z" fill="currentColor" />
        {on ? <path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11" /> : <path d="m16 9.5 5 5m0-5-5 5" />}
      </svg>
    </button>
  );
}

export function IslandArt({ name, size = 132 }: { name: IslandName; size?: number }) {
  // eslint-disable-next-line @next/next/no-img-element -- a small, pre-sized piece of art
  return <img src={`/play/islands/${name}.webp`} width={size} height={size} alt="" decoding="async" draggable={false} />;
}

"use client";

import "./companion.css";
import type { AchievementEvent, LearningEvent } from "@studigo/character";
import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";
import { MIRRORED, STAGE_POSES, dirPose, type GazePose, type StagePose } from "@/lib/companion-logic";
import type { Worn } from "@/lib/closet";
import { onSoundChange, soundOn } from "@/lib/play-sound";
import { SPRITES } from "./engine";
import { useLiveStudigo, useWorn } from "./live-studigo";
import type { Live } from "./live";
import { canSummon, summonLive } from "./summon";

/* Studigo full body, standing in the page: on Home, in first-run setup and on
   the sign-in pages. He looks toward the pointer, can be poked and petted, and
   can leap to a spot on the page (into a room card when one is opened).

   With `live` on he is the 3D character, who idles, looks and reacts by himself.
   His drawings show until it has loaded, and stay on a device that can't draw it. */

export type StageHandle = {
  /** A pose he holds until told otherwise (waving on a welcome, reading a file). */
  hold(pose: StagePose): void;
  /** A reaction that outranks gaze and idle until it runs out. */
  react(pose: StagePose, ms: number): void;
  celebrate(): void;
  /** One leap from where he stands to a box on the page (viewport pixels). Resolves when he has landed. */
  leapTo(target: { left: number; top: number; width: number; height: number }): Promise<void>;
  /** Something the app has just saved about their learning. Only the live character reacts. */
  tell(event: LearningEvent | AchievementEvent): void;
  /** What is going on. While they work he keeps to breathing, blinking and looking. */
  mind(now: { thinking: boolean; working: boolean }): void;
  /** Something on the page worth a look, in viewport pixels. */
  look(at: { x: number; y: number }): void;
};
type Stage = StageHandle & { wear(item: Worn | null): void };

const SPARK = '<svg viewBox="0 0 16 16" aria-hidden="true"><path fill="currentColor" d="M8 0c.6 4.2 3.8 7.4 8 8-4.2.6-7.4 3.8-8 8-.6-4.2-3.8-7.4-8-8 4.2-.6 7.4-3.8 8-8Z"/></svg>';
const HEART = '<svg viewBox="0 0 16 16" aria-hidden="true"><path fill="currentColor" d="M8 14.2 2.6 8.9a3.5 3.5 0 0 1 5-4.9l.4.4.4-.4a3.5 3.5 0 0 1 5 4.9Z"/></svg>';
const now = () => performance.now();
/** His words stay up this long. */
const SAID_MS = 2600;
/** News that is older than this when he arrives is no longer news. */
const NEWS_MS = 4000;

export const StudigoStage = forwardRef<StageHandle, {
  /** Width and height in CSS pixels. */
  size?: number;
  rest?: StagePose;
  onTouch?: (kind: "poke" | "pet") => void;
  label?: string;
  /** The 3D character, behind STUDIGO_COMPANION_3D. In the game he is always live when that is on. */
  live?: boolean;
  className?: string;
  /** He stands behind a panel that covers his feet, so on a small screen he can come closer. "cheer" leaves him room to jump. */
  behind?: boolean | "cheer";
  /** Seen and never touched. The page hides him from screen readers as well. */
  forShow?: boolean;
  /** Where his words go when the page has its own bubble for him. Null when he is done. He stays silent there until the first tap, so a greeting is never said over the page's own line. */
  onSays?: (words: string | null) => void;
}>(function StudigoStage({ size = 200, rest = "center", onTouch, live: asked = false, className = "", forShow = false, behind = false, onSays, label = "Studigo. Tap to play, stroke to pet." }, ref) {
  const game = useLiveStudigo(), live = asked || game;
  const nodeRef = useRef<HTMLButtonElement>(null);
  const bodyRef = useRef<HTMLSpanElement>(null);
  const fxRef = useRef<HTMLSpanElement>(null);
  const saysRef = useRef<HTMLSpanElement>(null);
  const touchRef = useRef(onTouch), wordsRef = useRef(onSays);
  const api = useRef<Stage | null>(null), worn = useWorn();
  const restRef = useRef(rest), wornRef = useRef(worn);

  useEffect(() => { touchRef.current = onTouch; wordsRef.current = onSays; });
  useEffect(() => { restRef.current = rest; api.current?.hold(rest); }, [rest]);
  useEffect(() => { wornRef.current = worn; api.current?.wear(worn); }, [worn]);

  useEffect(() => {
    const node = nodeRef.current, body = bodyRef.current, fx = fxRef.current;
    if (!node || !body || !fx) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const fine = window.matchMedia("(pointer: fine)").matches;
    const lifetime = new AbortController();
    const { signal } = lifetime;
    let dead = false;
    const timers = new Set<number>();
    const later = (fn: () => void, ms: number) => { const id = window.setTimeout(() => { timers.delete(id); if (!dead) fn(); }, ms); timers.add(id); };

    let he: Live | null = null, wantsLive = live && canSummon(), welcome = false;
    let news: { event: LearningEvent | AchievementEvent; at: number } | null = null, mood = { thinking: false, working: false }, heard = -1, hush = 0;

    /** In the game his words show beside him, or in the page's own bubble, whether or not sound is on. */
    const say = (words: string | null) => {
      window.clearTimeout(hush);
      const bubble = saysRef.current;
      if (wordsRef.current) wordsRef.current(words);
      else if (bubble) { if (words) bubble.textContent = words; bubble.hidden = !words; }
      if (words) hush = window.setTimeout(() => { if (!dead) say(null); }, SAID_MS);
    };
    /** Browsers keep sound off until the first tap. */
    let voice = Boolean(!wordsRef.current && navigator.userActivation?.hasBeenActive);
    const setVoice = () => { if (game && voice) he?.sound(soundOn()); };
    if (game) {
      const unlock = () => { if (!voice) { voice = true; setVoice(); } };
      window.addEventListener("pointerup", unlock, { signal }); window.addEventListener("keydown", unlock, { signal });
      signal.addEventListener("abort", onSoundChange(setVoice));
    }

    const imgs = new Map<string, HTMLImageElement>();
    body.innerHTML = STAGE_POSES.map((pose) => `<img class="stgPose" data-pose="${pose}" ${MIRRORED[pose as GazePose] ? "data-flip" : ""} alt="" draggable="false" decoding="async">`).join("");
    body.querySelectorAll<HTMLImageElement>("img").forEach((img) => imgs.set(img.dataset.pose ?? "", img));
    const src = (pose: string) => `${SPRITES}/full/${MIRRORED[pose as GazePose] ?? pose}.webp`;
    // What he is standing in first; the rest of the poses follow once the page has settled.
    for (const pose of ["center", restRef.current]) imgs.get(pose)!.src = src(pose);
    const loadPoses = () => later(() => imgs.forEach((img, pose) => { if (!img.getAttribute("src")) img.src = src(pose); }), 700);
    if (!wantsLive) loadPoses();

    let pose: StagePose | "" = "", holding: StagePose = restRef.current, busyUntil = 0, gazeUntil = 0, gazing = false, next = now() + 3500, flying = false;
    let press: { x: number; y: number; mode: "press" | "pet"; last: number } | null = null;
    const set = (name: StagePose) => {
      if (pose === name) return;
      // Reactions can select a pose before the deferred preloader runs. Request
      // that sprite immediately so the welcome never switches to an empty frame.
      const selected = imgs.get(name);
      if (selected && !selected.getAttribute("src")) selected.src = src(name);
      pose = name;
      imgs.forEach((img, key) => img.classList.toggle("on", key === name));
      if (node.dataset.pose === name) { node.dataset.pose = ""; void node.offsetWidth; }
      node.dataset.pose = name;
    };
    const react = (name: StagePose, ms: number) => {
      if (wantsLive) {
        // he waves once he is really there, so he never waves twice
        if (name === "wave") { if (he) he.event({ name: "sessionReturn" }); else welcome = true; } else he?.smile();
        return;
      }
      busyUntil = now() + ms; gazing = false; pose = ""; set(name);
    };
    const burst = (shape: string, count: number, colors: string[]) => {
      if (reduced) count = Math.min(count, 2);
      for (let i = 0; i < count; i += 1) {
        const dot = document.createElement("span");
        dot.className = "fx";
        dot.style.cssText = `--fx:${30 + Math.random() * 40}%;--fy:${18 + Math.random() * 30}%;--dx:${(Math.random() - 0.5) * 220}px;--dy:${-60 - Math.random() * 110}px;--s:${1 + Math.random() * 0.9};--r:${(Math.random() - 0.5) * 120}deg;--t:${0.8 + Math.random() * 0.5}s;--c:${colors[Math.floor(Math.random() * colors.length)]};animation-delay:${i * 35}ms`;
        dot.innerHTML = shape;
        dot.addEventListener("animationend", () => dot.remove());
        fx.appendChild(dot);
      }
    };
    const sparks = (count: number) => burst(SPARK, count, ["var(--dandelion)", "var(--kiwi)", "var(--tangerine)", "var(--teal)"]);
    const poke = (at?: { x: number; y: number }) => {
      if (he) { if (!at) he.nudge(); else if (!he.poke(at.x, at.y)) return he.look(at); }
      else react("celebrate", 950);
      sparks(7); touchRef.current?.("poke");
    };

    node.addEventListener("pointerdown", (event) => {
      if (flying) return;
      press = { x: event.clientX, y: event.clientY, mode: "press", last: 0 };
      node.setPointerCapture(event.pointerId);
    }, { signal });
    node.addEventListener("pointermove", (event) => {
      if (!press) return;
      if (press.mode === "press" && Math.hypot(event.clientX - press.x, event.clientY - press.y) > 8) { press.mode = "pet"; if (!he) set("up"); node.classList.add("petting"); }
      if (press.mode === "pet") he?.pet(event.clientX, event.clientY);
      if (press.mode === "pet" && now() - press.last > 280) { press.last = now(); burst(HEART, 1, ["var(--berry)", "#ff7aa2"]); }
    }, { signal });
    const release = () => {
      const was = press;
      if (!was) return;
      press = null; node.classList.remove("petting");
      if (was.mode === "pet") { if (he) he.release(); else react("up", 700); touchRef.current?.("pet"); } else poke(was);
    };
    node.addEventListener("pointerup", release, { signal });
    node.addEventListener("pointercancel", release, { signal });
    // The pointer handlers above already cover a click; this is for the keyboard.
    node.addEventListener("keydown", (event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); poke(); } }, { signal });

    const look = (x: number, y: number, hold: number) => {
      if (he) { if (!flying && !press) { he.look({ x, y }); gazing = true; gazeUntil = now() + hold; } return; }
      if (flying || press || now() < busyUntil || holding !== "center") return;
      const r = node.getBoundingClientRect();
      set(dirPose(x - (r.left + r.width / 2), y - (r.top + r.height * 0.3), r.width * 0.3));
      gazing = true; gazeUntil = now() + hold;
    };
    window.addEventListener("pointermove", (event) => { if (fine) look(event.clientX, event.clientY, 1800); }, { signal, passive: true });
    window.addEventListener("pointerdown", (event) => { if (!node.contains(event.target as Node)) look(event.clientX, event.clientY, 1500); }, { signal, passive: true });
    // He reads along: typing anywhere on the page draws his eye to the field.
    document.addEventListener("input", (event) => {
      const input = event.target;
      if (!(input instanceof HTMLInputElement || input instanceof HTMLTextAreaElement)) return;
      const r = input.getBoundingClientRect();
      look(r.left + Math.min(r.width, 16 + input.value.length * 8.4), r.top + r.height / 2, 1500);
    }, { signal });

    const heartbeat = window.setInterval(() => {
      const t = now();
      if (he) { if (gazing && t > gazeUntil) { gazing = false; he.look(null); } return; }
      if (flying || press || t < busyUntil || t < gazeUntil) return;
      if (gazing || pose !== holding) { gazing = false; set(holding); next = t + 3500; return; }
      if (holding === "center" && t > next) {
        next = t + 4200 + Math.random() * 3800;
        const move = (["left", "right", "up", "sway"] as const)[Math.floor(Math.random() * 4)];
        if (move === "sway") { node.classList.add("sway"); later(() => node.classList.remove("sway"), 1600); }
        else { set(move); gazing = true; gazeUntil = t + 850; }
      }
    }, 320);

    set(restRef.current);
    if (wantsLive) summonLive(body, signal, {
      motion: () => reduced ? "calm" : "full",
      heard: () => game && soundOn(),
      onFrame(state) {
        if (!game || state.voice.n === heard) return;
        const old = heard < 0;
        heard = state.voice.n;
        // a hello is a wave: the page has its own words for it
        if (!old && state.voice.line && state.line && !state.voice.line.startsWith("hello")) say(state.line.text);
      },
      onReady(ready) {
        he = ready;
        he.frame(behind === "cheer" ? "cheer" : behind ? "behind" : "stage", "right", 1);
        he.wear(game ? wornRef.current : null);
        he.thinking(mood.thinking); he.working(mood.working); setVoice();
        if (news && now() - news.at < NEWS_MS) he.event(news.event);
        news = null;
        if (welcome) later(() => he?.event({ name: "sessionReturn" }), 500);
      },
      onFail() { he = null; wantsLive = false; loadPoses(); pose = ""; set(holding); if (welcome) react("wave", 1700); }
    });
    api.current = {
      hold(name) { holding = name; if (!he && now() >= busyUntil && !flying) { pose = ""; set(name); } },
      react,
      look: (at) => look(at.x, at.y, 1100),
      wear: (item) => { if (game) he?.wear(item); },
      tell(event) { if (he) he.event(event); else if (wantsLive) news = { event, at: now() }; },
      mind(next) {
        // what he said was about the last answer, so it leaves when they start on the next question
        if (next.working && !mood.working) say(null);
        mood = next; he?.thinking(next.thinking); he?.working(next.working);
      },
      celebrate() { if (he) he.event({ name: "setDone" }); else react("celebrate", 1300); sparks(10); },
      leapTo(target) {
        if (reduced || flying) return Promise.resolve();
        return new Promise<void>((resolve) => {
          const from = node.getBoundingClientRect();
          const scale = Math.max(0.28, Math.min(0.6, (target.width * 0.5) / from.width));
          const dx = target.left + target.width / 2 - (from.left + from.width / 2), dy = target.top + target.height / 2 - (from.top + from.height / 2);
          const mirror = dx < 0;
          flying = true;
          node.classList.toggle("mirror", mirror); node.classList.add("flying");
          node.parentElement?.classList.add("leaping");
          if (he) {
            // carried along by the leap, so he trails behind it
            const carry = window.setInterval(() => he?.drag(dx / 14, dy / 14), 55);
            later(() => window.clearInterval(carry), 750);
          } else { pose = ""; set("leap"); }
          const at = (x: number, y: number, s: number, r: number) => `translate(${x}px, ${y}px) scale(${s}) rotate(${mirror ? -r : r}deg)`;
          let ended = false;
          const flight = node.animate([
            { transform: at(0, 0, 1, 0), easing: "cubic-bezier(.4,0,.6,1)" },
            { transform: at(0, 14, 1.05, -8), offset: 0.16, easing: "cubic-bezier(.2,.7,.3,1)" },
            { transform: at(dx * 0.42, dy * 0.3 - 110, 1 - (1 - scale) * 0.35, 10), offset: 0.56, easing: "cubic-bezier(.5,0,.8,.6)" },
            { transform: at(dx, dy, scale, 4), opacity: 1, offset: 0.92 },
            { transform: at(dx, dy, scale * 0.8, 4), opacity: 0 }
          ], { duration: 820, fill: "forwards" });
          const land = () => { if (ended) return; ended = true; resolve(); };
          // A tab that is not being painted stalls the animation clock; resolve anyway.
          flight.finished.then(land, land);
          later(land, 1000);
        });
      }
    };

    return () => {
      dead = true;
      lifetime.abort();
      window.clearInterval(heartbeat); window.clearTimeout(hush);
      timers.forEach((id) => window.clearTimeout(id));
      api.current = null;
      body.innerHTML = ""; fx.innerHTML = "";
    };
  }, [live, game, behind]);

  useImperativeHandle(ref, () => ({
    hold: (pose) => api.current?.hold(pose),
    react: (pose, ms) => api.current?.react(pose, ms),
    celebrate: () => api.current?.celebrate(),
    leapTo: (target) => api.current?.leapTo(target) ?? Promise.resolve(),
    tell: (event) => api.current?.tell(event),
    mind: (next) => api.current?.mind(next),
    look: (at) => api.current?.look(at)
  }), []);

  return (
    <button ref={nodeRef} type="button" tabIndex={forShow ? -1 : undefined} className={`stg ${className}`.trim()} data-3d={live || undefined} data-pose={rest} aria-label={label} style={{ ["--stage-size" as string]: `${size}px` }}>
      <span className="stgShadow" aria-hidden="true" />
      <span className="stgBody" ref={bodyRef} aria-hidden="true" />
      <span className="cmpFx" ref={fxRef} aria-hidden="true" />
      {game && <span className="stgSays" ref={saysRef} aria-hidden="true" hidden />}
    </button>
  );
});

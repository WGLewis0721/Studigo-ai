import {
  CARD_FROM, CARD_GAP, LINES, MAX_SCALE, MIN_SCALE, MIRRORED, STALLS, WINDOW, WINDOW_POSES, cardBase, cardScale, cardSize, chooseDock, controlSafeDock, clampScale, dirPose, dockFromDrop, idleStage, reactionFor, readingPose,
  roomFor, scaleFromDrag, sizeAt, spot,
  type Area, type CompanionEvent, type CompanionPrefs, type Dock, type GazePose, type Rect, type WindowPose
} from "@/lib/companion-logic";
import { QUIET_FEEDBACK_EVENT, quietFeedback, type QuietFeedbackDetail } from "@/lib/quiet-feedback";
import type { Live } from "./live";
import { canSummon, summonLive } from "./summon";

/* Studigo's window in a Study Room, drawn straight onto the page.

   He is only ever in one place at a time: his window (waist-up, in a corner of
   every page of the room), a band above the question on a narrow screen, or his
   seat (the header avatar, when the learner sends him there). On a wide screen
   his window is a card with a column of its own. The engine owns a few elements
   inside `host` and nothing else: the room around it is React's. It reads the
   page to stay out of the way and never writes to practice state.

   With `live` on he is the 3D character (live.ts). His drawings show until it
   has loaded, and stay for good on a device that cannot draw it. */

export const SPRITES = "/mascot/companion";

/** Something the page can offer from his card: today, the hint of the question on screen. */
export type HintOffer = { label: string; run: () => void };
/** Follows a voice that is reading aloud. The control that owns the voice reports where it is. */
export type Reader = { reached(charIndex: number): void; pause(): void; resume(): void; stop(): void };

export type CompanionHandle = {
  /** Something already happened in the room (an answer was graded, a card was rated). */
  event(name: CompanionEvent): void;
  /** True while Studigo is working on a reply. */
  thinking(on: boolean): void;
  /** True while the learner is speaking an answer. He attends. No sound reaches him. */
  listening(on: boolean): void;
  read(text: string, rate: number): Reader | null;
  hint(offer: HintOffer | null): void;
  /** One line of his own. Said only when speech is on, and long enough to read. */
  tell(line: string): void;
  setTone(tone: string): void;
  setPrefs(prefs: CompanionPrefs): void;
  destroy(): void;
};

type Options = {
  prefs: CompanionPrefs;
  /** The learner changed something from his window or his card. */
  onPrefs(patch: Partial<CompanionPrefs>): void;
  /** He is arriving from the Home stage: the window shows empty, then he lands in it. */
  arriving?: boolean;
  /** Draw him in 3D (STUDIGO_COMPANION_3D). */
  live?: boolean;
  /** Which room this is, so he says hello once in each. */
  room?: string;
};

type Press = { sx: number; sy: number; ox: number; oy: number; mode: "press" | "pet" | "drag" | "long"; lastHeart: number; lastPet: number };

const POP: Partial<Record<WindowPose, true>> = { celebrate: true, lean: true, poke: true };
/** Clicking the size handle without dragging steps through these. */
const SIZE_STEPS = [1, 1.5, 2];
const CARD_STEPS = [0.8, 1, 1.3];
/** Set for the browser session once he has said hello in a room. */
const HELLO_KEY = "studigo.companion.hello";
const SHAPES = {
  heart: '<svg viewBox="0 0 16 16" aria-hidden="true"><path fill="currentColor" d="M8 14.2 2.6 8.9a3.5 3.5 0 0 1 5-4.9l.4.4.4-.4a3.5 3.5 0 0 1 5 4.9Z"/></svg>',
  spark: '<svg viewBox="0 0 16 16" aria-hidden="true"><path fill="currentColor" d="M8 0c.6 4.2 3.8 7.4 8 8-4.2.6-7.4 3.8-8 8-.6-4.2-3.8-7.4-8-8 4.2-.6 7.4-3.8 8-8Z"/></svg>',
  dot: '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="5" fill="currentColor"/></svg>'
} as const;
const FX_COLORS = {
  heart: ["var(--berry)", "#ff7aa2"],
  spark: ["var(--dandelion)", "var(--kiwi)", "var(--tangerine)", "var(--teal)"],
  zzz: ["var(--indigo)"]
} as const;

/** A question the student is answering. */
const QUESTION = ".quizMode .quizPrompt, .testQuestion .testQuestionPrompt";
/** While one of these is open the student is working, and he keeps still. */
const WORK = `${QUESTION}, .learnTalk .learnChoices, .learnTalk .learnWords`;
/** Where he sits above a question on a narrow screen. React owns the element, he owns what is in it. */
const SPOT = "[data-companion-spot]";
const now = () => performance.now();
const clamp = (value: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, value));
const pick = <T,>(list: readonly T[]) => list[Math.floor(Math.random() * list.length)];
const shown = (node: Element | null): node is HTMLElement => Boolean(node && node.getClientRects().length);
/** Keeps a drag attached to its handle. A pointer that is already gone is not worth failing over. */
const capture = (node: Element, pointerId: number) => { try { node.setPointerCapture(pointerId); } catch { /* the pointer was released first */ } };

export function createCompanion(ws: HTMLElement, host: HTMLElement, options: Options): CompanionHandle {
  const quietMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const reduced = quietMotion.matches;
  const lifetime = new AbortController();
  const { signal } = lifetime;
  let dead = false;
  let prefs = options.prefs;
  const timers = new Set<number>();
  const later = (fn: () => void, ms: number) => {
    const id = window.setTimeout(() => { timers.delete(id); if (!dead) fn(); }, ms);
    timers.add(id);
    return id;
  };
  const cancel = (id: number) => { window.clearTimeout(id); timers.delete(id); };

  const rt = {
    mode: "seat" as "seat" | "window", dock: prefs.dock, pose: "center" as WindowPose | "", x: 0, y: 0,
    reactUntil: 0, reacting: false, gazeUntil: 0, gazing: false, typingUntil: 0, thinking: false, asleep: false, leaned: false,
    lastInput: now(), nextBlink: now() + 2200, nextGlance: now() + 5200, nextZ: 0, streak: 0, pokeAt: 0, pokeCombo: 0,
    press: null as Press | null, drag: null as { ox: number; oy: number } | null, steadyUntil: 0, loaded: false, pinchEndedAt: 0,
    // Auto-seating is transient. The edge tab must still allow an explicit summon.
    autoSeated: false, userSummoned: false, stalls: 0, pulled: { x: 0, y: 0 }, heard: -1
  };
  /** His current size: k is the scale, W and H the window in CSS pixels. */
  let k = 1, W: number = WINDOW.w, H: number = WINDOW.h;
  /** The size the learner asked for. What is shown (k) can be smaller when the room is tight. */
  let desired = prefs.scale;

  /* ---------- his elements ---------- */
  host.innerHTML = `
    <div class="cmp" data-state="seat" data-tone="coach" data-pose="center" data-side="r" data-dock="br">
      <button class="cmpBubble" type="button" hidden aria-live="polite"></button>
      <div class="cmpWin">
        <div class="cmpScale">
          <div class="cmpScreen"></div>
          <div class="cmpStage"><div class="cmpBody">${WINDOW_POSES.map((pose) => `<img class="cmpPose${pose === "center" ? " on" : ""}" data-pose="${pose}" ${MIRRORED[pose as GazePose] ? "data-flip" : ""} alt="" draggable="false" decoding="async">`).join("")}<i class="cmpLid l"></i><i class="cmpLid r"></i></div></div>
          <div class="cmpHit" role="button" tabindex="0" aria-label="Studigo. Tap to play, stroke to pet. His name opens his menu."></div>
          <button class="cmpSill" type="button" aria-haspopup="dialog" aria-expanded="false" aria-label="Studigo's menu"><span class="led"></span><span class="sillBrand">studigo</span><svg class="sillMore" width="9" height="9" viewBox="0 0 10 10" aria-hidden="true"><path d="M2 6.5 5 3.5l3 3" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg></button>
        </div>
        <button class="cmpCorner cmpGrip" type="button" tabindex="-1" aria-label="Drag to move Studigo"><svg width="16" height="6" viewBox="0 0 16 6" aria-hidden="true"><g fill="currentColor"><circle cx="3" cy="3" r="1.4"/><circle cx="8" cy="3" r="1.4"/><circle cx="13" cy="3" r="1.4"/></g></svg><svg class="cmpGripCard" width="12" height="17" viewBox="0 0 12 17" aria-hidden="true"><g fill="currentColor"><circle cx="3" cy="3" r="1.6"/><circle cx="9" cy="3" r="1.6"/><circle cx="3" cy="8.5" r="1.6"/><circle cx="9" cy="8.5" r="1.6"/><circle cx="3" cy="14" r="1.6"/><circle cx="9" cy="14" r="1.6"/></g></svg></button>
        ${options.live ? `<button class="cmpCorner cmpSound" type="button" aria-pressed="false" aria-label="Studigo's voice"><svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.5 6v4h2.4L8.5 13V3L4.9 6Z" fill="currentColor"/><path class="on" d="M11 5.6a3.4 3.4 0 0 1 0 4.8M12.9 3.7a6 6 0 0 1 0 8.6"/><path class="off" d="m11.2 6.3 3.3 3.4m0-3.4-3.3 3.4"/></svg></button>` : ""}
        <button class="cmpCorner cmpSize" type="button" aria-label="Resize Studigo. Drag, or press to step through sizes."><svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M2.5 6.5v-4h4M9.5 5.5v4h-4M2.8 2.8l6.4 6.4" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg></button>
        <button class="cmpCorner cmpMin" type="button" aria-label="Send Studigo back to his seat"><svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M2.5 6h7" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg></button>
        ${options.live ? `<button class="cmpCorner cmpClose" type="button" aria-label="Send Studigo back to his seat"><svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="m2.6 2.6 6.8 6.8m0-6.8-6.8 6.8" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg></button>
        <button class="cmpHint" type="button" hidden><span class="cmpHintMark" aria-hidden="true">?</span><span class="cmpHintLabel"></span><svg width="8" height="12" viewBox="0 0 8 12" aria-hidden="true"><path d="M2 1.5 6.5 6 2 10.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg></button>` : ""}
      </div>
      <div class="cmpFx"></div>
    </div>
    <button class="cmpTab" type="button" hidden aria-label="Bring Studigo back out"><span class="led"></span><svg width="10" height="14" viewBox="0 0 10 14" aria-hidden="true"><path d="M7 2 2.5 7 7 12" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg></button>`;
  const el = host.querySelector<HTMLElement>(".cmp")!;
  const bubble = host.querySelector<HTMLButtonElement>(".cmpBubble")!;
  const fx = host.querySelector<HTMLElement>(".cmpFx")!;
  const tab = host.querySelector<HTMLButtonElement>(".cmpTab")!;
  const hit = host.querySelector<HTMLElement>(".cmpHit")!;
  const grip = host.querySelector<HTMLElement>(".cmpGrip")!;
  const sizer = host.querySelector<HTMLButtonElement>(".cmpSize")!;
  const sill = host.querySelector<HTMLButtonElement>(".cmpSill")!;
  const minKey = host.querySelector<HTMLButtonElement>(".cmpMin")!;
  const soundKey = host.querySelector<HTMLButtonElement>(".cmpSound");
  const hintKey = host.querySelector<HTMLButtonElement>(".cmpHint");
  const picture = host.querySelector<HTMLElement>(".cmpStage")!;
  const frame = host.querySelector<HTMLElement>(".cmpScale")!;
  const poseEls = new Map<string, HTMLImageElement>();
  host.querySelectorAll<HTMLImageElement>(".cmpPose").forEach((img) => poseEls.set(img.dataset.pose ?? "", img));
  const spriteFor = (pose: string) => `${SPRITES}/${MIRRORED[pose as GazePose] ?? pose}.webp`;
  poseEls.get("center")!.src = spriteFor("center");
  let live: Live | null = null;
  /** Off for good once the 3D character could not be loaded or drawn: his drawings take over. */
  let wantsLive = options.live === true && canSummon();
  /** The other poses are only fetched once he is actually out in his window, and never when he is about to be 3D. */
  const loadPoses = () => {
    if (rt.loaded || wantsLive) return;
    rt.loaded = true;
    poseEls.forEach((img, pose) => { if (!img.getAttribute("src")) img.src = spriteFor(pose); });
  };

  /* ---------- geometry, in viewport pixels ---------- */
  const surface = () => ws.querySelector<HTMLElement>(".modeSurface");
  const viewBottom = () => { const vv = window.visualViewport; return vv ? vv.offsetTop + vv.height : window.innerHeight; };
  /** The whole room under its headers, for his card: the page has already moved over. */
  function cardArea(): Area | null {
    const page = surface();
    if (!page) return null;
    const room = ws.getBoundingClientRect(), floor = viewBottom();
    let top = Math.max(room.top, 0);
    ws.querySelectorAll(".topbarWrap, .modeFrame, .mhChipBar").forEach((node) => {
      const r = node.getBoundingClientRect();
      if (r.height && r.bottom > top && r.bottom < floor * 0.6) top = r.bottom;
    });
    return { top: top + 14, bottom: Math.min(floor, Math.max(room.bottom, floor * 0.6)) - 14, left: Math.max(room.left, 0) + 12, right: Math.min(room.right, window.innerWidth) - 12, inRow: false };
  }
  /** Where his window may sit: under the page header, above the lowest control cluster. */
  function area(): Area | null {
    const page = surface();
    if (!page) return null;
    const s = page.getBoundingClientRect(), floor = viewBottom();
    let top = Math.max(s.top, 0);
    ws.querySelectorAll(".topbarWrap, .modeFrame, .mhChipBar").forEach((node) => {
      const r = node.getBoundingClientRect();
      if (r.height && r.bottom > top && r.bottom < floor * 0.6) top = r.bottom;
    });
    const composer = ws.querySelector(".chatComposer");
    if (shown(composer)) {
      const c = composer.getBoundingClientRect();
      const row = composer.querySelector(".chatRow");
      const keys = Array.from(row?.querySelectorAll(".voiceAnswerControl, .chatSend") ?? []).filter(shown);
      const keyWidth = keys.reduce((total, key) => total + key.getBoundingClientRect().width, 0);
      const gap = row ? parseFloat(getComputedStyle(row).columnGap) || 0 : 0;
      // Keep at least 120px for writing after reserving his window and keys.
      // A crowded messenger gets a full-width lane; he sits above it instead
      // of squeezing the input down to a few characters on a narrow phone.
      if (c.width - W - 8 - keyWidth - keys.length * gap < 120) {
        return { top: top + 8, bottom: Math.min(c.top - 8, floor), left: Math.max(s.left, 0) + 10, right: Math.min(s.right, window.innerWidth) - 10, inRow: false };
      }
      return { top: top + 8, bottom: Math.min(c.bottom, floor) - 6, left: c.left + 6, right: c.right - 6, inRow: true };
    }
    let bottom = Math.min(s.bottom, floor) - 8;
    const nav = ws.querySelector(".studyNavigation .studyGroups");
    if (shown(nav)) { const n = nav.getBoundingClientRect(); if (n.top > floor / 2) bottom = Math.min(bottom, n.top - 8); }
    return { top: top + 8, bottom, left: Math.max(s.left, 0) + 10, right: Math.min(s.right, window.innerWidth) - 10, inRow: false };
  }
  /** The message field and whatever sits directly above it (chips, an error): what his window stands beside. Sources inside a chat message scroll away, so they do not count. */
  function rowHeight() {
    let height = 0;
    ws.querySelectorAll(".chatComposer, .chatChips, .chatError, .lessonActions, .lessonCitations").forEach((node) => { if (shown(node) && !node.closest(".chatThread")) height += node.getBoundingClientRect().height; });
    return height;
  }
  function controls(a: Area): Rect[] {
    const page = surface();
    if (!page) return [];
    return Array.from(page.querySelectorAll("button:not(:disabled), input:not(:disabled), label:has(input:not(:disabled)), select, textarea, a[href]"))
      .map((node) => node.getBoundingClientRect())
      .filter((r) => r.width > 0 && r.bottom > a.top && r.top < a.bottom);
  }
  function canScrollClear() {
    const page = surface();
    const scroller = page && page.scrollHeight - page.clientHeight > 8 ? page : document.scrollingElement;
    return Boolean(scroller && scroller.scrollHeight - scroller.clientHeight - scroller.scrollTop > 8);
  }
  function seatSpot() {
    const seat = Array.from(ws.querySelectorAll(".chatMascot")).find(shown);
    if (!seat) return { x: 14, y: 110 };
    const r = seat.getBoundingClientRect();
    return { x: r.left + r.width / 2 - W / 2, y: r.top + r.height / 2 - H / 2 };
  }
  const setXY = (x: number, y: number) => { rt.x = x; rt.y = y; el.style.setProperty("--x", `${x}px`); el.style.setProperty("--y", `${y}px`); };
  const makeRoom = (right: number, left: number, thread: number, page: number) => {
    ws.style.setProperty("--dock-r", `${right}px`); ws.style.setProperty("--dock-l", `${left}px`);
    ws.style.setProperty("--dock-thread", `${thread}px`); ws.style.setProperty("--dock-page", `${page}px`);
  };
  /** The largest he can be and still fit the space he has. */
  function fit(scale: number, a: Area | null) {
    const roomy = a ? Math.max(MIN_SCALE, (a.bottom - a.top) / WINDOW.h) : MAX_SCALE;
    // A window with no width yet (a tab that has not been shown) says nothing about the room he will have.
    const wide = window.innerWidth > 0 ? (window.innerWidth - 24) / WINDOW.w : MAX_SCALE;
    return clampScale(Math.max(MIN_SCALE, Math.min(scale, roomy, wide)));
  }
  /** How wide his column is. Zero gives the page its full width back. */
  const column = (side: string, width: number) => {
    if (!options.live) return;
    ws.style.setProperty("--card-r", `${side === "r" ? width : 0}px`);
    ws.style.setProperty("--card-l", `${side === "l" ? width : 0}px`);
  };
  type Look = "card" | "small" | "band";
  let look: Look = "small";
  /** One Studigo, three frames. What draws him and what he is touched through move together. */
  function setLook(next: Look, spot: HTMLElement | null = null) {
    if (!options.live) return;
    const home = spot ?? frame;
    if (picture.parentElement !== home) {
      if (spot) spot.append(picture, hit, fx, bubble);
      else { frame.insertBefore(picture, sill); frame.insertBefore(hit, sill); el.append(fx); el.prepend(bubble); }
    }
    if (look === next && el.dataset.look === next) return;
    look = next;
    el.dataset.look = next;
    minKey.setAttribute("aria-label", next === "card" ? "Make Studigo small" : "Send Studigo back to his seat");
    sizer.setAttribute("aria-label", next === "card" || window.innerWidth < CARD_FROM ? "Resize Studigo. Drag, or press to step through sizes." : "Make Studigo big");
    aim();
  }
  const aim = () => live?.frame(look, el.dataset.side === "l" ? "right" : "left", look === "small" ? k : 1);
  /** His card, in a column the page has left for him. False where there is no room for one. */
  function placeCard(): boolean {
    if (!options.live || rt.mode !== "window" || prefs.small) return false;
    const a = cardArea();
    const size = a && cardSize(window.innerWidth, desired, { width: a.right - a.left + 24, height: a.bottom - a.top });
    if (!a || !size) return false;
    ({ w: W, h: H } = size); k = cardScale(desired);
    el.style.setProperty("--w", `${W}px`); el.style.setProperty("--h", `${H}px`);
    rt.autoSeated = false; tab.hidden = true;
    el.hidden = false; el.inert = false;
    ws.dataset.seat = "empty";
    if (!rt.drag) { const at = spot(rt.dock, a, size); setXY(at.x, at.y); }
    el.dataset.side = rt.dock[1]; el.dataset.dock = rt.dock;
    setLook("card");
    makeRoom(0, 0, 0, 0);
    column(rt.dock[1], W + CARD_GAP);
    return true;
  }
  /** The band above a question, on a screen with no room for the card. The page has already kept its height free. */
  function placeBand(): boolean {
    if (!options.live || rt.mode !== "window" || rt.drag) return false;
    const spots = Array.from(ws.querySelectorAll<HTMLElement>(SPOT)).filter(shown);
    const spot = spots.find((one) => one.dataset.companionSpot === "here") ?? spots[0];
    if (!spot) return false;
    rt.autoSeated = false; tab.hidden = true;
    el.hidden = true; el.inert = true;
    ws.dataset.seat = "empty";
    setLook("band", spot);
    makeRoom(0, 0, 0, 0); column("r", 0);
    return true;
  }
  let steppedAsideFor: string | null = null;
  function place() {
    if (dead) return;
    if (placeCard() || placeBand()) return;
    setLook("small");
    column("r", 0);
    const a = area();
    // His size follows the room he has: he shrinks to fit a tight spot and returns to the chosen size after.
    const fitted = fit(desired, a);
    if (fitted !== k || options.live) { k = fitted; ({ w: W, h: H } = sizeAt(k)); el.style.setProperty("--k", String(k)); aim(); }
    const positionSeatTab = () => {
      // A safety retreat on a dense Progress surface is still a seat: unlike
      // the saved seated preference, it must not strand Studigo offscreen.
      const waiting = a !== null && (prefs.seated || rt.autoSeated);
      tab.hidden = !waiting;
      if (!waiting || !a) return;
      const page = surface()!.getBoundingClientRect(), right = rt.dock[1] === "r";
      tab.dataset.side = right ? "r" : "l";
      tab.style.setProperty("--tx", `${right ? Math.min(page.right, window.innerWidth) - 20 : Math.max(page.left, 0)}px`);
      tab.style.setProperty("--ty", `${a.bottom - (a.inRow ? rowHeight() + 83 : 79)}px`);
    };
    positionSeatTab();
    // Automatic seating is transient presentation, never a saved preference.
    el.hidden = false; el.inert = false;
    if (rt.mode !== "window" || !a) {
      rt.autoSeated = false;
      positionSeatTab();
      const seat = seatSpot();
      setXY(seat.x, seat.y);
      makeRoom(0, 0, 0, 0);
      return;
    }
    const size = { w: W, h: H };
    // Math in the chat is what the student is reading and fixing, so he keeps off it in every version of the room.
    // The same goes for a question: he never sits on the prompt, an answer or the feedback. And for Progress, where the words are his own.
    const question = surface()?.querySelector(QUESTION)?.textContent ?? (surface()?.querySelector(".progressPage") ? "progress" : null);
    const safeRoom = !a.inRow && (ws.closest('.roomDevice[data-ui="phase3"]') !== null || question !== null || surface()?.querySelector(".mathReply") != null);
    const targets = controls(a);
    if (safeRoom) {
      // Source text and section headings matter as much as clickable controls.
      // Keep the Materials title/status unobscured; if no safe corner remains,
      // controlSafeDock automatically seats Studigo in his existing header avatar.
      surface()?.querySelectorAll(".dropzone, .guideReading, .materialsIntro h2, .materialsReadout, .roomSectionIntro, .masteryHero, .weakSpots li, .mdTile, .evidenceGuide, .answerBubble:has(.mathReply), .quizMode > *, .testQuestion > *, .progressTop, .stampCard, .surenessCard, .stampGuide").forEach((node) => {
        const rect = node.getBoundingClientRect();
        if (rect.width > 0 && rect.bottom > a.top && rect.top < a.bottom) targets.push(rect);
      });
    }
    // Once he has stepped aside for a question he waits there for the next one, so he does not pop in and out as the page scrolls.
    const waits = rt.autoSeated && question !== null && question === steppedAsideFor;
    const dock = waits && !rt.drag ? null : safeRoom && !rt.drag && !rt.userSummoned
      ? controlSafeDock(rt.dock, a, targets, size)
      : rt.drag ? rt.dock : chooseDock(rt.dock, a, targets, canScrollClear(), size);
    if (dock === null) {
      // No safe corner. Temporarily seat him, but expose his normal edge tab
      // even if the header has retracted: the learner can always summon him.
      rt.autoSeated = true;
      steppedAsideFor = question;
      positionSeatTab();
      el.hidden = true; el.inert = true; bubble.hidden = true;
      ws.dataset.seat = "occupied";
      closeCard();
      makeRoom(0, 0, 0, 0);
      return;
    }
    rt.autoSeated = false;
    positionSeatTab();
    ws.dataset.seat = "empty";
    if (!rt.drag) { const at = spot(dock, a, size); setXY(at.x, at.y); }
    el.dataset.side = dock[1];
    el.dataset.dock = dock;
    // The page makes room for him instead of being covered by him.
    const room = roomFor(dock, a, rowHeight(), size);
    if (!a.inRow && shown(ws.querySelector(".chatComposer"))) {
      // This is a chat window above the bar, so reserve scroll room in the
      // thread rather than adding space to the surrounding page.
      makeRoom(0, 0, dock[0] === "b" ? H + 8 : 0, 0);
    } else makeRoom(room.right, room.left, room.thread, room.page);
  }
  let placeFrame = 0;
  const schedulePlace = () => { if (!placeFrame) placeFrame = window.requestAnimationFrame(() => { placeFrame = 0; place(); }); };

  /* ---------- his size ---------- */
  /** The size the learner chose (or is choosing mid-gesture); what is shown may be smaller to fit. */
  function applyScale(scale: number, save: boolean) {
    desired = clampScale(look === "card" ? cardScale(scale) : scale);
    place();
    if (save && prefs.scale !== k) { desired = k; changePrefs({ scale: k }); }
  }
  /** While the learner is resizing, the window follows the hand with no easing. */
  const sizing = (on: boolean) => { el.classList.toggle("sizing", on); if (on) bubble.hidden = true; };

  /* ---------- poses ---------- */
  function setPose(name: WindowPose) {
    // The other drawings are not fetched while the 3D character is on its way.
    if (wantsLive) name = "center";
    if (rt.pose === name) return;
    rt.pose = name;
    poseEls.forEach((img, key) => img.classList.toggle("on", key === name));
    // Re-entering the same pose (a second poke) replays its movement.
    if (el.dataset.pose === name) { el.dataset.pose = ""; void el.offsetWidth; }
    el.dataset.pose = name;
    if (POP[name]) el.dataset.pop = ""; else delete el.dataset.pop;
  }
  /** A reaction outranks gaze and idle until it runs out. */
  function react(name: WindowPose, ms: number) {
    rt.reacting = true; rt.reactUntil = now() + ms; rt.gazing = false;
    rt.pose = ""; setPose(name);
  }
  function pulse(cls: string, ms: number, node: HTMLElement = el) {
    node.classList.remove(cls); void node.offsetWidth; node.classList.add(cls);
    later(() => node.classList.remove(cls), ms);
  }
  const eyesX = () => rt.x + W / 2, eyesY = () => rt.y + (look === "card" ? H * 0.4 : 46 * k);
  function lookAt(px: number, py: number, hold: number) {
    if (live) {
      if (rt.mode !== "window" || rt.drag || rt.press) return;
      live.look({ x: px, y: py });
      rt.gazing = true; rt.gazeUntil = now() + hold;
      return;
    }
    if (rt.mode !== "window" || rt.drag || rt.press || rt.asleep || rt.thinking || now() < rt.reactUntil) return;
    setPose(dirPose(px - eyesX(), py - eyesY(), 54 * k));
    rt.gazing = true; rt.gazeUntil = now() + hold;
  }

  /* ---------- speech and particles ---------- */
  let sayTimer = 0;
  /** Only ever speaks when the learner has switched speech on for this room. */
  function say(lines: readonly string[], ms?: number) {
    if (live || !prefs.speech || rt.mode !== "window") return;
    caption(pick(lines), ms);
  }
  function caption(text: string, ms = Math.max(2900, 1200 + text.length * 70)) {
    bubble.textContent = text;
    bubble.hidden = true; void bubble.offsetWidth; bubble.hidden = false;
    cancel(sayTimer); sayTimer = later(() => { bubble.hidden = true; }, ms);
  }
  function burst(kind: keyof typeof FX_COLORS, count: number) {
    if (reduced && kind !== "zzz") count = Math.min(count, 2);
    for (let i = 0; i < count; i += 1) {
      const node = document.createElement("span");
      node.className = "fx";
      const dx = (Math.random() - 0.5) * (kind === "spark" ? 150 : 70) * k, dy = (kind === "spark" ? -30 - Math.random() * 90 : -50 - Math.random() * 40) * k;
      node.style.cssText = `--fx:${30 + Math.random() * 40}%;--fy:${kind === "zzz" ? 22 : 18 + Math.random() * 30}%;--dx:${kind === "zzz" ? 26 * k : dx}px;--dy:${dy}px;--s:${(0.7 + Math.random() * 0.7) * Math.max(1, k * 0.8)};--r:${(Math.random() - 0.5) * 120}deg;--t:${kind === "zzz" ? 1.9 : 0.8 + Math.random() * 0.5}s;--c:${pick(FX_COLORS[kind])};animation-delay:${i * (kind === "spark" ? 30 : 110)}ms`;
      node.innerHTML = kind === "zzz" ? "z" : kind === "spark" ? (i % 3 ? SHAPES.spark : SHAPES.dot) : SHAPES.heart;
      node.addEventListener("animationend", () => node.remove());
      fx.appendChild(node);
    }
  }

  /* ---------- idle: a character waiting for input ---------- */
  function activity() {
    rt.lastInput = now(); rt.leaned = false; rt.stalls = 0;
    // He wakes by himself in 3D: whatever woke him also reached him as a look or a touch.
    if (live) return;
    if (rt.asleep) { rt.asleep = false; react("poke", 800); say(LINES.wake); }
  }
  /** In 3D he idles on his own. He only needs telling what the student is doing. */
  function attend(he: Live) {
    const t = now(), question = surface()?.querySelector(WORK) != null;
    if (rt.gazing && t > rt.gazeUntil && t > rt.typingUntil) { rt.gazing = false; he.look(null); }
    he.working(question || t < rt.typingUntil + 5000);
    if (rt.asleep && t > rt.nextZ) { burst("zzz", 1); rt.nextZ = t + 1500; }
    const wait = STALLS[rt.stalls];
    if (offer && !rt.thinking && wait && t - rt.lastInput > wait) { rt.stalls += 1; he.event({ name: "stall", level: rt.stalls as 1 | 2 }); }
  }
  function tick() {
    if (live) { if (rt.mode === "window") attend(live); return; }
    if (rt.mode !== "window" || rt.drag || rt.press || rt.thinking) return;
    const t = now();
    if (t < rt.reactUntil) return;
    if (rt.reacting) { rt.reacting = false; if (!rt.asleep) setPose("center"); }
    if (t < rt.typingUntil || t < rt.gazeUntil) return;
    if (rt.gazing) { rt.gazing = false; setPose("center"); }
    if (rt.asleep) { if (t > rt.nextZ) { burst("zzz", 1); rt.nextZ = t + 1500; } return; }
    const stage = idleStage(t - rt.lastInput);
    if (stage === "sleep") { rt.asleep = true; rt.nextZ = t; setPose("sleep"); return; }
    if (stage === "lean" && !rt.leaned) { rt.leaned = true; react("lean", 5400); say(LINES.lean); return; }
    if (t > rt.nextBlink) { pulse("blink", 240); rt.nextBlink = t + 2300 + Math.random() * 3300; }
    if (t > rt.nextGlance) {
      rt.nextGlance = t + 4800 + Math.random() * 4200;
      const toward: GazePose = el.dataset.side === "r" ? "left" : "right";
      const move = pick<GazePose | "sway">([toward, toward, "up", `down-${toward}` as GazePose, "sway"]);
      if (move === "sway") pulse("sway", 1600);
      else { setPose(move); rt.gazing = true; rt.gazeUntil = t + 850; }
    }
  }

  /* ---------- touch: tap to poke, stroke to pet, pull to pick up, pinch to resize ---------- */
  function poke(x?: number, y?: number) {
    if (live) {
      if (x === undefined || y === undefined) live.nudge();
      else if (!live.poke(x, y)) live.look({ x, y });
      return;
    }
    const t = now();
    rt.pokeCombo = t - rt.pokeAt < 1300 ? rt.pokeCombo + 1 : 1; rt.pokeAt = t;
    react("poke", 900); burst("spark", 3);
    if (rt.pokeCombo >= 3) { rt.pokeCombo = 0; pulse("sway", 1600); say(LINES.tickle); }
  }
  function highFive() { pulse("highfive", 360); burst("spark", 9); rt.reactUntil = now() + 1100; }
  function startDrag(x: number, y: number, press?: Press) {
    rt.drag = { ox: press ? press.ox : x - rt.x, oy: press ? press.oy : y - rt.y };
    el.classList.add("dragging"); bubble.hidden = true;
    rt.pulled = { x, y };
    rt.pose = ""; setPose("poke");
  }
  function dragTo(x: number, y: number) {
    if (!rt.drag) return;
    live?.drag(x - rt.pulled.x, y - rt.pulled.y);
    rt.pulled = { x, y };
    setXY(clamp(x - rt.drag.ox, 4, window.innerWidth - W - 4), clamp(y - rt.drag.oy, 56, viewBottom() - H - 8));
  }
  function endDrag() {
    const a = look === "card" ? cardArea() : area();
    live?.release();
    if (a) { rt.dock = dockFromDrop(rt.x + W / 2, rt.y + H / 2, a); changePrefs({ dock: rt.dock }); }
    rt.drag = null; el.classList.remove("dragging");
    place(); pulse("land", 460); react("center", 300);
  }
  let longTimer = 0;
  hit.addEventListener("pointerdown", (event) => {
    event.preventDefault(); activity();
    if (pinch) return;
    rt.press = { sx: event.clientX, sy: event.clientY, ox: event.clientX - rt.x, oy: event.clientY - rt.y, mode: "press", lastHeart: 0, lastPet: 0 };
    capture(hit, event.pointerId);
    cancel(longTimer);
    longTimer = later(() => { if (rt.press?.mode === "press") { rt.press.mode = "long"; openCard(); } }, 620);
  }, { signal });
  hit.addEventListener("pointermove", (event) => {
    const press = rt.press;
    if (!press && !pinch && live) lookAt(event.clientX, event.clientY, 1200);
    if (!press || pinch) return;
    const x = event.clientX, y = event.clientY;
    if (press.mode === "press" && Math.hypot(x - press.sx, y - press.sy) > 7) { press.mode = "pet"; cancel(longTimer); rt.pose = ""; setPose("pet"); }
    if (press.mode === "pet") {
      if (live && now() - press.lastPet > 120) { press.lastPet = now(); live.pet(x, y); }
      // Only his small window can be picked up by pulling him out of it. The card has a handle for that.
      const outside = look === "small" && (x < rt.x - 18 || x > rt.x + W + 18 || y < rt.y - 18 || y > rt.y + H + 18);
      if (outside) { press.mode = "drag"; startDrag(x, y, press); }
      else if (now() - press.lastHeart > 300) { press.lastHeart = now(); burst("heart", 1); }
    }
    if (press.mode === "drag") dragTo(x, y);
  }, { signal });
  const release = (event: PointerEvent) => {
    const press = rt.press;
    if (!press) return;
    cancel(longTimer); rt.press = null;
    if (press.mode === "press") { if (event.type === "pointercancel") return; if (rt.pose === "celebrate") highFive(); else poke(event.clientX, event.clientY); }
    else if (press.mode === "pet") { live?.release(); react("pet", 750); }
    else if (press.mode === "drag") endDrag();
  };
  hit.addEventListener("pointerup", release, { signal });
  hit.addEventListener("pointercancel", release, { signal });
  hit.addEventListener("keydown", (event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); activity(); poke(); } }, { signal });
  grip.addEventListener("pointerdown", (event) => { event.preventDefault(); activity(); capture(grip, event.pointerId); startDrag(event.clientX, event.clientY); }, { signal });
  grip.addEventListener("pointermove", (event) => dragTo(event.clientX, event.clientY), { signal });
  const drop = () => { if (rt.drag) endDrag(); };
  grip.addEventListener("pointerup", drop, { signal });
  grip.addEventListener("pointercancel", drop, { signal });

  /* Resize by the handle (desktop): the corner he is docked in stays put and the
     opposite corner follows the pointer. A press without a drag steps through sizes. */
  let resize: { ax: number; ay: number; moved: boolean } | null = null;
  sizer.addEventListener("pointerdown", (event) => {
    event.preventDefault(); activity();
    capture(sizer, event.pointerId);
    const dock = (el.dataset.dock ?? rt.dock) as Dock;
    resize = { ax: dock[1] === "r" ? rt.x + W : rt.x, ay: dock[0] === "b" ? rt.y + H : rt.y, moved: false };
  }, { signal });
  sizer.addEventListener("pointermove", (event) => {
    if (!resize) return;
    if (!resize.moved) { resize.moved = true; sizing(true); }
    applyScale(look === "card" ? Math.abs(event.clientX - resize.ax) / cardBase(window.innerWidth) : scaleFromDrag(resize.ax, resize.ay, event.clientX, event.clientY), false);
  }, { signal });
  const endResize = () => {
    if (!resize) return;
    const dragged = resize.moved;
    resize = null;
    if (!dragged) return;
    sizing(false); sizeClickUntil = now() + 350;
    changePrefs({ scale: k });
  };
  let sizeClickUntil = 0;
  sizer.addEventListener("pointerup", endResize, { signal });
  sizer.addEventListener("pointercancel", endResize, { signal });
  sizer.addEventListener("click", () => {
    // The click that ends a drag is not a request to step the size.
    if (now() < sizeClickUntil) return;
    if (options.live && look === "small" && window.innerWidth >= CARD_FROM) { changePrefs({ small: false }); place(); return; }
    const steps = look === "card" ? CARD_STEPS : SIZE_STEPS;
    const next = steps.find((step) => step > k + 0.05) ?? steps[0];
    applyScale(next, true); pulse("land", 460);
  }, { signal });

  /* Resize by pinching him (touch): two fingers on his window. */
  const fingers = new Map<number, { x: number; y: number }>();
  let pinch: { start: number; from: number } | null = null;
  const spread = () => { const [a, b] = Array.from(fingers.values()); return Math.hypot(a.x - b.x, a.y - b.y); };
  el.addEventListener("pointerdown", (event) => {
    if (event.pointerType !== "touch") return;
    fingers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (fingers.size !== 2 || pinch) return;
    // A second finger turns the gesture into a pinch: whatever the first finger began is dropped.
    cancel(longTimer); rt.press = null;
    if (rt.drag) { rt.drag = null; el.classList.remove("dragging"); }
    rt.pose = ""; setPose("center");
    pinch = { start: Math.max(spread(), 24), from: k };
    sizing(true);
  }, { signal, capture: true });
  window.addEventListener("pointermove", (event) => {
    if (!fingers.has(event.pointerId)) return;
    fingers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pinch && fingers.size >= 2) applyScale(pinch.from * (spread() / pinch.start), false);
  }, { signal, passive: true });
  const liftFinger = (event: PointerEvent) => {
    if (!fingers.delete(event.pointerId) || !pinch || fingers.size >= 2) return;
    pinch = null; sizing(false);
    rt.pinchEndedAt = now();
    changePrefs({ scale: k });
    pulse("land", 460);
  };
  window.addEventListener("pointerup", liftFinger, { signal });
  window.addEventListener("pointercancel", liftFinger, { signal });
  /** The tap a pinch leaves behind is not a tap. */
  const afterPinch = () => now() - rt.pinchEndedAt < 400;

  /* ---------- his seat: the header avatar he goes back to when dismissed ---------- */
  let seatTimer = 0;
  function changePrefs(patch: Partial<CompanionPrefs>) {
    prefs = { ...prefs, ...patch };
    options.onPrefs(patch);
    applyPrefs();
  }
  const wanted = () => (!prefs.seated && surface() ? "window" : "seat");
  function sync() {
    const want = wanted();
    if (options.live) ws.dataset.companion = want === "window" ? "live" : "seated";
    if (want === rt.mode) { ws.dataset.seat = want === "window" ? "empty" : "occupied"; place(); return; }
    rt.mode = want; rt.asleep = false; rt.drag = null; bubble.hidden = true; closeCard();
    cancel(seatTimer);
    if (want === "window") {
      loadPoses(); summon();
      ws.dataset.seat = "empty";
      // He was parked on his seat, so the move to his corner reads as stepping out of it.
      el.dataset.state = "window"; activity(); place(); pulse("land", 460);
      react("support", 1200);
    } else {
      el.dataset.state = "seat"; place();
      seatTimer = later(() => { ws.dataset.seat = "occupied"; pulse("seatLand", 420, ws); }, reduced ? 0 : 300);
    }
  }
  /** The window appears empty; he lands in it a moment later (the end of his leap from Home). */
  function arrive() {
    loadPoses(); summon();
    rt.mode = "window"; rt.asleep = false;
    ws.dataset.seat = "empty";
    el.dataset.empty = ""; el.classList.add("noMove"); el.dataset.state = "window";
    place(); void el.offsetWidth; el.classList.remove("noMove");
    later(() => { delete el.dataset.empty; activity(); pulse("land", 460); react("celebrate", 1300); burst("spark", 10); }, reduced ? 0 : 520);
  }
  const sendToSeat = () => {
    rt.userSummoned = false;
    changePrefs({ seated: true }); sync(); tab.focus({ preventScroll: true });
  };
  minKey.addEventListener("click", () => {
    if (look === "card") { changePrefs({ small: true }); place(); } else sendToSeat();
  }, { signal });
  host.querySelector(".cmpClose")?.addEventListener("click", sendToSeat, { signal });
  tab.addEventListener("click", () => {
    // Only an explicit learner request may relax the no-overlap fallback when
    // every automatic corner is blocked. Drag/seat remain available afterward.
    rt.userSummoned = rt.autoSeated;
    rt.autoSeated = false;
    changePrefs({ seated: false }); sync();
  }, { signal });

  /* ---------- in 3D ---------- */
  let speaking = false;
  /** What the learner has switched on, passed on to him. Browsers only allow sound after a tap or a key. */
  function applyPrefs() {
    soundKey?.setAttribute("aria-pressed", String(prefs.sound));
    live?.motion(quietMotion.matches || prefs.calm ? "calm" : "full");
    if (!prefs.sound && speaking) { speaking = false; live?.sound(false); }
    if (!prefs.speech && !prefs.sound) bubble.hidden = true;
  }
  const allowSound = () => { if (prefs.sound && live && !speaking) { speaking = true; live.sound(true); } };
  document.addEventListener("pointerup", allowSound, { signal, capture: true });
  document.addEventListener("keydown", allowSound, { signal, capture: true });
  quietMotion.addEventListener("change", applyPrefs, { signal });
  soundKey?.addEventListener("click", () => {
    changePrefs({ sound: !prefs.sound });
    if (prefs.sound) { allowSound(); live?.event({ name: "sessionReturn" }); }
  }, { signal });

  const seen = new IntersectionObserver((entries) => {
    live?.show(entries[entries.length - 1].isIntersecting);
  });
  let summoned = false;
  function summon() {
    if (!wantsLive || summoned) return;
    summoned = true;
    summonLive(picture, signal, {
      motion: () => quietMotion.matches || prefs.calm ? "calm" : "full",
      heard: () => prefs.sound,
      onFrame(state) {
        const asleep = state.activity === "sleep";
        if (asleep && !rt.asleep) rt.nextZ = now() + 1200;
        rt.asleep = asleep;
        if (state.voice.n === rt.heard) return;
        // he can arrive from another screen, and what he said there is over
        const old = rt.heard < 0;
        rt.heard = state.voice.n;
        if (old) return;
        if (state.voice.line && state.line && (prefs.speech || prefs.sound)) caption(state.line.text);
      },
      onReady(he) {
        live = he;
        aim(); applyPrefs(); seen.observe(picture);
        he.thinking(rt.thinking);
        greet();
      },
      onFail() {
        live = null; wantsLive = false;
        loadPoses(); rt.pose = ""; setPose("center");
      }
    });
  }
  /** Once per room and browser session, so it stays a welcome. */
  function greet() {
    const key = `${HELLO_KEY}.${options.room ?? ""}`;
    try { if (window.sessionStorage.getItem(key)) return; window.sessionStorage.setItem(key, "1"); } catch { /* storage is optional */ }
    later(() => { if (rt.mode === "window" && !rt.thinking) live?.event({ name: "sessionReturn" }); }, 700);
  }

  /** The page's own hint, one press away from him. The page decides what it costs. */
  let offer: HintOffer | null = null;
  hintKey?.addEventListener("click", () => { activity(); offer?.run(); }, { signal });

  /* ---------- his menu ---------- */
  let card: HTMLElement | null = null;
  function closeCard() {
    if (!card) return;
    card.remove(); card = null;
    sill.setAttribute("aria-expanded", "false");
    if (rt.mode === "window") (look === "band" ? hit : sill).focus({ preventScroll: true });
  }
  function openCard() {
    closeCard();
    const wrap = document.createElement("div");
    wrap.className = "cmpCard";
    wrap.innerHTML = `
      <button class="cmpBackdrop" type="button" aria-label="Close Studigo's menu" data-card="close"></button>
      <section class="cmpSheet" role="dialog" aria-modal="true" aria-labelledby="cmpSheetTitle">
        <div class="cmpSheetHead"><div><span class="tinyLabel">STUDIGO</span><strong id="cmpSheetTitle">Your study companion</strong></div><button type="button" data-card="close">Done</button></div>
        <div class="cmpCardTop">
          <button class="cmpPlay" type="button" data-card="play" aria-label="Studigo. Tap to play."><img src="${SPRITES}/full/center.webp" alt=""></button>
          <div class="cmpAbout"><strong>He studies with you.</strong><p>He looks where you tap${look === "small" ? ", reads along while you type, and turns see-through when you scroll" : " and reads along while you type"}. He never changes your mastery. Only your answers do.</p></div>
        </div>
        <label class="cmpRange"><b>Size</b><small>Drag his corner handle, or pinch him on a phone.</small><input type="range" min="${look === "card" ? 80 : MIN_SCALE * 100}" max="${look === "card" ? 130 : MAX_SCALE * 100}" step="5" value="${Math.round(k * 100)}" data-set="scale" aria-label="Studigo's size"><output>${Math.round(k * 100)}%</output></label>
        <label class="cmpToggle"><b>Speech</b><small>${options.live ? "His words on screen" : "A short line now and then"}. Off until you turn it on.</small><input type="checkbox" data-set="speech" ${prefs.speech ? "checked" : ""}></label>
        ${options.live ? `<label class="cmpToggle"><b>Voice</b><small>Hear him, with his words on screen. Off until you turn it on.</small><input type="checkbox" data-set="sound" ${prefs.sound ? "checked" : ""}></label>
        <label class="cmpToggle"><b>Calm</b><small>He stays with you and moves less.</small><input type="checkbox" data-set="calm" ${prefs.calm ? "checked" : ""}></label>` : ""}
        ${look === "small" ? `<label class="cmpToggle"><b>Fade while I scroll</b><small>He turns see-through so nothing under him is hidden.</small><input type="checkbox" data-set="tuck" ${prefs.tuck ? "checked" : ""}></label>` : ""}
        <div class="cmpCardActions">
          ${look === "band" ? "" : `<button class="ghostButton" type="button" data-card="move">Move to the other side</button>`}
          <button class="ghostButton" type="button" data-card="seat">Send him back to his seat</button>
        </div>
      </section>`;
    wrap.addEventListener("click", (event) => {
      // Scoped to the card: the workspace above it carries data attributes of its own.
      const action = (event.target as HTMLElement).closest<HTMLElement>("[data-card]")?.dataset.card;
      if (action === "close") closeCard();
      if (action === "seat") { closeCard(); changePrefs({ seated: true }); sync(); }
      if (action === "move") { rt.dock = `${rt.dock[0]}${rt.dock[1] === "r" ? "l" : "r"}` as Dock; changePrefs({ dock: rt.dock }); closeCard(); place(); pulse("land", 460); }
      const play = action === "play" ? wrap.querySelector<HTMLElement>(".cmpPlay") : null;
      if (play) {
        const img = play.querySelector("img")!;
        img.src = `${SPRITES}/full/celebrate.webp`; pulse("playing", 900, play);
        later(() => { img.src = `${SPRITES}/full/center.webp`; }, 900);
      }
    });
    const readout = wrap.querySelector("output")!;
    wrap.addEventListener("input", (event) => {
      const input = event.target as HTMLInputElement;
      if (input.dataset.set !== "scale") return;
      applyScale(Number(input.value) / 100, true);
      readout.textContent = `${Math.round(k * 100)}%`;
    });
    wrap.addEventListener("change", (event) => {
      const input = event.target as HTMLInputElement, key = input.dataset.set;
      if (key === "speech" || key === "tuck" || key === "sound" || key === "calm") { changePrefs({ [key]: input.checked }); allowSound(); }
    });
    wrap.addEventListener("keydown", (event) => { if (event.key === "Escape") { event.stopPropagation(); closeCard(); } });
    host.appendChild(wrap);
    card = wrap;
    sill.setAttribute("aria-expanded", "true");
    wrap.querySelector<HTMLButtonElement>(".cmpSheetHead [data-card]")?.focus({ preventScroll: true });
  }
  sill.addEventListener("click", () => { if (afterPinch()) return; pulse("pressed", 260, sill); openCard(); }, { signal });
  bubble.addEventListener("click", () => { bubble.hidden = true; }, { signal });

  /* ---------- watching the room ---------- */
  const inHost = (target: EventTarget | null) => target instanceof Node && (host.contains(target) || picture.contains(target) || hit.contains(target) || bubble.contains(target) || fx.contains(target));
  ws.addEventListener("pointermove", (event) => { if (!inHost(event.target)) lookAt(event.clientX, event.clientY, 1800); }, { signal, passive: true });
  ws.addEventListener("pointerdown", (event) => { if (!inHost(event.target)) { activity(); lookAt(event.clientX, event.clientY, 1500); } }, { signal, capture: true, passive: true });
  document.addEventListener("keydown", activity, { signal });
  /** On every keystroke he looks at where the words are appearing. */
  ws.addEventListener("input", (event) => {
    const input = event.target;
    if (!(input instanceof HTMLInputElement || input instanceof HTMLTextAreaElement) || inHost(input)) return;
    if (input instanceof HTMLInputElement && !["text", "search", ""].includes(input.type)) return;
    activity();
    if (rt.mode !== "window" || now() < rt.reactUntil || rt.thinking) return;
    const r = input.getBoundingClientRect(), chars = Math.min(input.value.length, 26);
    if (live) { rt.typingUntil = now() + 1500; lookAt(r.left + Math.min(r.width, 16 + chars * 8.4), r.top + r.height / 2, 1500); return; }
    setPose(readingPose(r.left + 16 + chars * 8.4 - eyesX(), r.top + r.height / 2 - eyesY()));
    rt.gazing = true; rt.typingUntil = now() + 1500;
    if (!reduced) pulse("bob", 170);
  }, { signal });

  /* While the page scrolls up or down he stays exactly where he is and turns
     see-through, so nothing passing under him is hidden. Sideways scrolling (a
     row of chips) passes behind him and changes nothing. Only a real gesture
     counts: the app scrolling a new message into view does not. */
  let fadeTimer = 0, touchFrom: { x: number; y: number } | null = null;
  const sideways = (target: EventTarget | null) => target instanceof Element && Boolean(target.closest(".chatChips, .coachTabs, .chatModes, .studyGroups"));
  const fadeForScroll = () => {
    rt.lastInput = now();
    if (!prefs.tuck || rt.mode !== "window" || look !== "small" || rt.drag || pinch || resize || now() < rt.steadyUntil) return;
    el.classList.add("ghost"); bubble.hidden = true;
    cancel(fadeTimer); fadeTimer = later(() => el.classList.remove("ghost"), 520);
  };
  ws.addEventListener("wheel", (event) => {
    if (inHost(event.target) || sideways(event.target) || Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return;
    fadeForScroll();
  }, { signal, passive: true });
  ws.addEventListener("touchstart", (event) => {
    const touch = event.touches[0];
    touchFrom = touch && !inHost(event.target) && !sideways(event.target) ? { x: touch.clientX, y: touch.clientY } : null;
  }, { signal, passive: true });
  ws.addEventListener("touchmove", (event) => {
    const touch = event.touches[0];
    if (!touchFrom || !touch) return;
    const dx = Math.abs(touch.clientX - touchFrom.x), dy = Math.abs(touch.clientY - touchFrom.y);
    if (dy > 8 && dy > dx) fadeForScroll();
  }, { signal, passive: true });

  // He rides along whenever the page under him changes: a new page, the keyboard, a resize.
  window.addEventListener("resize", schedulePlace, { signal });
  window.addEventListener("scroll", schedulePlace, { signal, passive: true });
  // Internal page scrollers do not bubble scroll events. The collision policy
  // needs to follow them outside chat, and in a chat that shows math, where he
  // steps aside for the line a student is fixing.
  ws.addEventListener("scroll", () => {
    if (ws.querySelector(`.mathReply, .progressPage, ${QUESTION}`) || (ws.closest('.roomDevice[data-ui="phase3"]') && !shown(ws.querySelector(".chatComposer")))) schedulePlace();
  }, { signal, passive: true, capture: true });
  window.visualViewport?.addEventListener("resize", schedulePlace, { signal });
  window.visualViewport?.addEventListener("scroll", schedulePlace, { signal });
  ws.addEventListener("transitionend", (event) => { if (!inHost(event.target)) schedulePlace(); }, { signal });
  const sizes = new ResizeObserver(schedulePlace);
  sizes.observe(ws);
  const changes = new MutationObserver((records) => {
    if (!records.some((record) => !inHost(record.target))) return;
    // The page changed under him: hold still for a moment, and catch up.
    rt.steadyUntil = now() + 700;
    schedulePlace();
    if (wanted() !== rt.mode) sync();
  });
  changes.observe(ws, { childList: true, subtree: true });

  const heartbeat = window.setInterval(tick, 320);
  applyScale(prefs.scale, false);
  if (options.arriving && !prefs.seated && surface()) arrive(); else sync();

  /* A lesson opened or a guide became ready. One brief nod, or nothing if he is minimized or motion is reduced. */
  const quietSeen = new Set<string>();
  function acknowledgeQuiet(detail: QuietFeedbackDetail) {
    const acknowledged = Array.from(new Set([...detail.acknowledged, ...quietSeen]));
    const decision = quietFeedback({
      phase: detail.phase,
      kind: detail.kind,
      eventKey: detail.eventKey,
      acknowledged,
      reducedMotion: reduced,
      minimized: rt.mode !== "window"
    });
    for (const key of decision.acknowledged) quietSeen.add(key);
    if (decision.animate) pulse("quietAck", 700);
    if (decision.animate) live?.smile();
    return decision;
  }
  document.addEventListener(QUIET_FEEDBACK_EVENT, (event) => {
    const detail = (event as CustomEvent<QuietFeedbackDetail>).detail;
    if (!detail || detail.decision || dead) return;
    detail.decision = acknowledgeQuiet(detail);
  }, { signal });

  return {
    event(name) {
      if (dead) return;
      activity();
      if (name === "correct" || name === "comeback") rt.streak += 1;
      else if (name === "wrong" || name === "blindspot") rt.streak = 0;
      if (rt.mode !== "window" || rt.autoSeated) {
        // From his seat he still notices: the avatar gives a small bounce.
        if (name === "correct" || name === "comeback" || name === "setDone" || name === "cardGood") pulse("seatLand", 420, ws);
        return;
      }
      const reaction = reactionFor(name, rt.streak);
      if (live) {
        live.event({ name });
        if (reaction.sparks) burst("spark", reaction.sparks);
        return;
      }
      react(reaction.pose, reaction.ms);
      if (reaction.sparks) burst("spark", reaction.sparks);
      if (reaction.lines && (reaction.always || Math.random() < 0.35)) say(reaction.lines);
    },
    thinking(on) {
      if (dead || rt.thinking === on) return;
      rt.thinking = on;
      el.classList.toggle("thinking", on);
      live?.thinking(on);
      if (rt.mode !== "window") return;
      activity();
      rt.pose = ""; setPose(on ? "up" : "center");
    },
    listening(on) { if (!dead) live?.listening(on); },
    read(text, rate) { return dead || !live || rt.mode !== "window" ? null : live.read(text, rate); },
    hint(next) {
      if (dead || !hintKey) return;
      offer = next; rt.stalls = 0;
      hintKey.hidden = !next;
      if (next) hintKey.querySelector(".cmpHintLabel")!.textContent = next.label;
      el.toggleAttribute("data-hint", Boolean(next));
    },
    tell(line) {
      if (dead || rt.mode !== "window" || rt.autoSeated || rt.thinking) return;
      activity();
      const ms = 2500 + line.length * 70;
      if (live) { live.smile(); if (prefs.speech) caption(line, ms); return; }
      react("celebrate", 1300);
      say([line], ms);
    },
    setTone(tone) {
      if (el.dataset.tone !== tone) {
        // Don't carry an explicit summon override into the next study page.
        rt.userSummoned = false;
        el.dataset.tone = tone;
        schedulePlace();
      }
    },
    setPrefs(next) {
      if (dead) return;
      prefs = next;
      if (next.seated) rt.userSummoned = false;
      if (!rt.drag) rt.dock = next.dock;
      if (options.live) applyPrefs(); else if (!next.speech) bubble.hidden = true;
      if (!pinch && !resize) desired = next.scale;
      sync();
    },
    destroy() {
      dead = true;
      lifetime.abort();
      window.clearInterval(heartbeat);
      window.cancelAnimationFrame(placeFrame);
      timers.forEach((id) => window.clearTimeout(id));
      sizes.disconnect(); changes.disconnect(); seen.disconnect();
      live = null;
      // In the band these stand in an element of the page's.
      for (const node of [picture, hit, fx, bubble]) node.remove();
      host.innerHTML = "";
      ["--dock-r", "--dock-l", "--dock-thread", "--dock-page", "--card-r", "--card-l"].forEach((name) => ws.style.removeProperty(name));
      delete ws.dataset.seat;
      ws.classList.remove("seatLand");
    }
  };
}

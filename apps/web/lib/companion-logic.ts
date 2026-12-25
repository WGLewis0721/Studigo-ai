/**
 * The Studigo companion's decisions, with no DOM in them: where he looks, which
 * corner he takes, how he reacts to an event, and what the learner has switched
 * on. The window engine (components/companion/engine.ts) and the full-body
 * stage draw from these; the iOS app can reuse them unchanged.
 *
 * He never changes mastery. Nothing here, or in the engine, talks to the
 * network or to practice state: he only reacts to what already happened.
 */

import { LINES as HIS } from "@studigo/character/personality";

/** A student who has not touched an open question for this long gets company, then an offer of help. In milliseconds. */
export const STALLS = [45_000, 100_000] as const;

export type Dock = "br" | "bl" | "tr" | "tl";
export type Rect = { left: number; top: number; right: number; bottom: number };
/** Where his window may sit. `inRow` means its bottom edge lines up with the message field. */
export type Area = Rect & { inRow: boolean };

/** His window at its default size, in CSS pixels. */
export const WINDOW = { w: 116, h: 138 } as const;
export type Size = { w: number; h: number };

/** The learner can make his window smaller or larger: a drag handle on desktop, a pinch on a phone. */
export const MIN_SCALE = 0.75;
export const MAX_SCALE = 2;
export function clampScale(value: unknown): number {
  const scale = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(scale) || scale <= 0) return 1;
  return Math.round(Math.max(MIN_SCALE, Math.min(MAX_SCALE, scale)) * 100) / 100;
}
export function sizeAt(scale: number): Size {
  return { w: WINDOW.w * scale, h: WINDOW.h * scale };
}

/**
 * The card he has on a wide screen. From this window width he gets a column of
 * his own beside the page, so nothing is ever under him. companion.css reserves
 * the same column before he loads: change both together.
 */
export const CARD_FROM = 1240;
export const CARD_GAP = 24;
/** The page keeps at least this much width beside him. */
const PAGE_MIN = 640;
const CARD_BAR = 40, CARD_HINT = 52, CARD_EDGE = 10, PICTURE_MIN = 190;
export const cardBase = (viewport: number) => Math.max(240, Math.min(340, viewport * 0.2));
export const cardScale = (scale: number) => Math.max(0.8, Math.min(1.3, scale));

/**
 * His card's size, or null where the screen has no room for one. A low window
 * makes the picture shorter, never the page narrower. The hint row is always
 * counted: without a hint the picture fills it, so the card never changes size.
 */
export function cardSize(viewport: number, scale: number, room: { width: number; height: number }): Size | null {
  if (viewport < CARD_FROM) return null;
  const w = Math.round(cardBase(viewport) * cardScale(scale));
  const frame = CARD_BAR + CARD_EDGE + CARD_HINT;
  const picture = Math.min(Math.round((w - CARD_EDGE * 2) * 0.9), room.height - frame);
  if (picture < PICTURE_MIN || room.width - w - CARD_GAP < PAGE_MIN) return null;
  return { w, h: picture + frame };
}

export type GazePose = "center" | "left" | "right" | "up" | "down" | "up-right" | "up-left" | "down-right" | "down-left";
export type WindowPose = GazePose | "celebrate" | "support" | "pet" | "poke" | "lean" | "sleep";
export type StagePose = GazePose | "wave" | "leap" | "celebrate" | "read";

export const WINDOW_POSES: readonly WindowPose[] = ["center", "left", "right", "up", "down", "up-right", "up-left", "down-right", "down-left", "celebrate", "support", "pet", "poke", "lean", "sleep"];
export const STAGE_POSES: readonly StagePose[] = ["center", "left", "right", "up", "down", "up-right", "up-left", "down-right", "down-left", "wave", "leap", "celebrate", "read"];
/** The left-facing diagonals are the right-facing art, flipped. */
export const MIRRORED: Partial<Record<GazePose, GazePose>> = { "up-left": "up-right", "down-left": "down-right" };

const BY_OCTANT: Record<string, GazePose> = { "0": "right", "1": "down-right", "2": "down", "3": "down-left", "4": "left", "-4": "left", "-3": "up-left", "-2": "up", "-1": "up-right" };

/** Which way he looks, given a point relative to his eyes. Close points read as "at you". */
export function dirPose(dx: number, dy: number, dead = 54): GazePose {
  if (Math.hypot(dx, dy) < dead) return "center";
  return BY_OCTANT[String(Math.round(Math.atan2(dy, dx) / (Math.PI / 4)))] ?? "center";
}

/** Beside the field he is reading, he peers down into it rather than straight across. */
export function readingPose(dx: number, dy: number): GazePose {
  const pose = dirPose(dx, dy);
  return pose === "left" ? "down-left" : pose === "right" ? "down-right" : pose === "center" ? "down" : pose;
}

export function spot(dock: Dock, area: Rect, size: Size = WINDOW): { x: number; y: number } {
  return { x: dock[1] === "r" ? area.right - size.w : area.left, y: dock[0] === "b" ? area.bottom - size.h : area.top };
}

function overlap(x: number, y: number, rect: Rect, size: Size) {
  return Math.max(0, Math.min(x + size.w, rect.right) - Math.max(x, rect.left)) * Math.max(0, Math.min(y + size.h, rect.bottom) - Math.max(y, rect.top));
}

/** More than this share of his window over a control counts as sitting on it. */
const COVERED_SHARE = 0.075;

/**
 * He never sits on a control the learner needs. If his corner covers one and
 * the page cannot scroll it clear, he takes the nearest free corner: the other
 * side first, then the top. With nowhere free he stays where the learner put him.
 */
export function chooseDock(preferred: Dock, area: Area, controls: Rect[], canScrollClear: boolean, size: Size = WINDOW): Dock {
  if (area.inRow || canScrollClear) return preferred;
  const limit = size.w * size.h * COVERED_SHARE;
  const blocked = (dock: Dock) => { const at = spot(dock, area, size); return controls.some((rect) => overlap(at.x, at.y, rect, size) > limit); };
  const side = preferred[1], otherSide = side === "r" ? "l" : "r";
  const row = preferred[0], otherRow = row === "b" ? "t" : "b";
  const order = [preferred, `${row}${otherSide}`, `${otherRow}${side}`, `${otherRow}${otherSide}`] as Dock[];
  return order.find((dock) => !blocked(dock)) ?? preferred;
}

/**
 * Phase 3 non-chat rooms keep every visible control clear even on scrollable
 * pages. Null means there is no safe window position: use the existing header
 * seat for now, without changing the learner's saved dock or seated preference.
 * Chat keeps its reserved composer geometry through the existing dock policy.
 */
export function controlSafeDock(preferred: Dock, area: Area, controls: Rect[], size: Size = WINDOW): Dock | null {
  if (area.inRow) return preferred;
  if (area.right - area.left < size.w || area.bottom - area.top < size.h) return null;
  const side = preferred[1], otherSide = side === "r" ? "l" : "r";
  const row = preferred[0], otherRow = row === "b" ? "t" : "b";
  const order = [preferred, `${row}${otherSide}`, `${otherRow}${side}`, `${otherRow}${otherSide}`] as Dock[];
  return order.find((dock) => {
    const at = spot(dock, area, size);
    return controls.every((rect) => overlap(at.x, at.y, {
      left: rect.left - 8, right: rect.right + 8, top: rect.top - 8, bottom: rect.bottom + 8
    }, size) === 0);
  }) ?? null;
}

/** The corner nearest to where the learner let go of him. */
export function dockFromDrop(centerX: number, centerY: number, area: Rect): Dock {
  return `${centerY > (area.top + area.bottom) / 2 ? "b" : "t"}${centerX > (area.left + area.right) / 2 ? "r" : "l"}` as Dock;
}

/** How much the page has to move aside for him, per dock. All in CSS pixels. */
export function roomFor(dock: Dock, area: Area, rowHeight: number, size: Size = WINDOW): { right: number; left: number; thread: number; page: number } {
  const bottom = dock[0] === "b", right = dock[1] === "r";
  const row = area.inRow && bottom;
  return {
    right: row && right ? size.w + 8 : 0,
    left: row && !right ? size.w + 8 : 0,
    thread: row ? Math.max(0, size.h - rowHeight) + 8 : 0,
    page: !area.inRow && bottom ? size.h - 16 : 0
  };
}

/**
 * The size that puts the corner opposite his dock under the pointer: the dock
 * corner stays put and the window grows or shrinks away from it.
 */
export function scaleFromDrag(anchorX: number, anchorY: number, pointerX: number, pointerY: number): number {
  return clampScale(Math.max(Math.abs(pointerX - anchorX) / WINDOW.w, Math.abs(pointerY - anchorY) / WINDOW.h));
}

/* ---------- what the room tells him ---------- */

export type CompanionEvent = "correct" | "comeback" | "wrong" | "blindspot" | "setDone" | "missionComplete" | "cardGood" | "cardMiss" | "hintOpened" | "sessionReturn";
export const COMPANION_EVENTS: readonly CompanionEvent[] = ["correct", "comeback", "wrong", "blindspot", "setDone", "missionComplete", "cardGood", "cardMiss", "hintOpened", "sessionReturn"];

/** His words, from the character package, for when he is a drawing. Rare, and only when the learner has switched them on. */
export const LINES = {
  wrong: [HIS.wrong1, HIS.wrong2, HIS.wrong3],
  blindspot: [HIS.blindspot1, HIS.blindspot2],
  correct: [HIS.correct1, HIS.correct2, HIS.correct3],
  streak: [HIS.streak3],
  comeback: [HIS.comeback1, HIS.comeback2, HIS.comeback3],
  setDone: [HIS.done1, HIS.done2],
  hint: [HIS.hint],
  hello: [HIS.hello1, HIS.hello2, HIS.hello3],
  lean: [HIS.lean1, HIS.lean2, HIS.lean3],
  wake: [HIS.wake1, HIS.wake2],
  tickle: [HIS.tickle1, HIS.tickle2]
} as const;

export type Reaction = { pose: WindowPose; ms: number; sparks: number; lines?: readonly string[]; always?: boolean };

/** How he reacts to something that already happened. `streak` counts right answers in a row, this one included. */
export function reactionFor(event: CompanionEvent, streak: number): Reaction {
  switch (event) {
    case "correct": return streak === 3
      ? { pose: "celebrate", ms: 2300, sparks: 10, lines: LINES.streak, always: true }
      : { pose: "celebrate", ms: 2300, sparks: 10, lines: LINES.correct };
    // Beating a question that beat you is the best thing that happens in practice, so it gets the biggest cheer.
    case "comeback": return { pose: "celebrate", ms: 3000, sparks: 16, lines: LINES.comeback, always: true };
    case "wrong": return { pose: "support", ms: 2800, sparks: 0, lines: LINES.wrong, always: true };
    case "blindspot": return { pose: "support", ms: 2800, sparks: 0, lines: LINES.blindspot, always: true };
    case "setDone": case "missionComplete": return { pose: "celebrate", ms: 3000, sparks: 16, lines: LINES.setDone, always: true };
    case "cardGood": return { pose: "celebrate", ms: 1300, sparks: 5 };
    case "cardMiss": return { pose: "support", ms: 1500, sparks: 0 };
    case "hintOpened": return { pose: "support", ms: 1800, sparks: 0, lines: LINES.hint };
    case "sessionReturn": return { pose: "celebrate", ms: 1300, sparks: 0, lines: LINES.hello };
  }
}

/** Waiting on the learner: he leans after a long pause and dozes after a much longer one. */
export const LEAN_AFTER_MS = 60_000;
export const SLEEP_AFTER_MS = 180_000;
export function idleStage(idleMs: number): "awake" | "lean" | "sleep" {
  return idleMs > SLEEP_AFTER_MS ? "sleep" : idleMs > LEAN_AFTER_MS ? "lean" : "awake";
}

/* ---------- what the learner has switched on ---------- */

export type CompanionPrefs = {
  /** His words on screen. Off unless the learner turns them on. */
  speech: boolean;
  /** His voice. Off unless the learner turns it on. His words show with it. */
  sound: boolean;
  /** He keeps his face and drops the jumps and big moves. */
  calm: boolean;
  /** On a wide screen: his small window instead of his card. */
  small: boolean;
  /** True when the learner sent him back to his seat; he stays there until called. */
  seated: boolean;
  /** He turns see-through while the page scrolls, so nothing under him is hidden. */
  tuck: boolean;
  dock: Dock;
  /** 1 is his default size. Saved for the device, not per room. */
  scale: number;
};

export const DEFAULT_PREFS: CompanionPrefs = { speech: false, sound: false, calm: false, small: false, seated: false, tuck: true, dock: "br", scale: 1 };
const DOCKS: readonly string[] = ["br", "bl", "tr", "tl"];

/**
 * Reads saved preferences. Anything missing or malformed falls back to the default, so sound can only be on if it was saved on, and speech too:
 * for this room, or for every room (`talk`) when this room has no choice of its own.
 */
export function parsePrefs(raw: string | null | undefined, savedScale?: string | null, talk = false): CompanionPrefs {
  const scale = savedScale ? clampScale(savedScale) : DEFAULT_PREFS.scale;
  const base = scale === DEFAULT_PREFS.scale && !talk ? DEFAULT_PREFS : { ...DEFAULT_PREFS, speech: talk, scale };
  if (!raw) return base;
  try {
    const value = JSON.parse(raw) as Partial<Record<keyof CompanionPrefs, unknown>> | null;
    if (!value || typeof value !== "object") return base;
    return {
      speech: value.speech === undefined ? talk : value.speech === true,
      sound: value.sound === true,
      calm: value.calm === true,
      small: value.small === true,
      seated: value.seated === true,
      tuck: value.tuck !== false,
      dock: typeof value.dock === "string" && DOCKS.includes(value.dock) ? (value.dock as Dock) : DEFAULT_PREFS.dock,
      scale
    };
  } catch {
    return base;
  }
}

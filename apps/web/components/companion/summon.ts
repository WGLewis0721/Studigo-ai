import type { CharacterState, MotionLevel } from "@studigo/character";
import type { Live } from "./live";

const TOO_SLOW = "studigo.companion.flat";
/** A device that was busy a while ago may be free now. */
const TRY_AGAIN = 10 * 60_000;
/** A student who asked their browser to save data keeps his drawings. So does a device that could not keep up a moment ago. */
export const canSummon = () => {
  try { if (Date.now() - Number(sessionStorage.getItem(TOO_SLOW) ?? 0) < TRY_AGAIN) return false; } catch { /* no storage: try him again */ }
  return !(navigator as { connection?: { saveData?: boolean } }).connection?.saveData;
};

type Place = { onFrame?(state: CharacterState): void; giveUp(reason: unknown): void };
type Him = { live: Live; canvas: HTMLCanvasElement; place: Place | null };
/** How long he waits off the page before he is put away for good. */
const WAITS = 30_000;
let waiting: { him: Him; timer: number } | null = null, present: Him | null = null;

/** Whoever is on the screen now. For a voice that is not his own control, like reading a question aloud. */
export const studigoHere = () => present?.live ?? null;

/** A screen lets go of him. He keeps his mood and his memory, and the next screen gets the same Studigo at once. */
function rest(him: Him) {
  him.place = null;
  if (present === him) present = null;
  const { live, canvas } = him;
  live.release(); live.look(null); live.thinking(false); live.working(false); live.listening(false); live.sound(false); live.show(false);
  canvas.remove();
  putAway();
  waiting = { him, timer: window.setTimeout(putAway, WAITS) };
}
function putAway() {
  if (!waiting) return;
  window.clearTimeout(waiting.timer);
  waiting.him.live.stop(); waiting = null;
}

/**
 * Fetches the 3D character once the page has nothing better to do and draws him
 * inside `host`. His first frame sets `data-live` there. Until then, and
 * wherever he can't be drawn, the drawing already in `host` stands in.
 * There is one of him: a screen that follows another gets him without waiting.
 */
export function summonLive(host: HTMLElement, signal: AbortSignal, options: {
  motion(): MotionLevel;
  /** Whether his sound is on, once the first tap allows it. */
  heard(): boolean;
  onFrame?(state: CharacterState): void;
  onReady(live: Live): void;
  /** For good: he could not be loaded, or this device can't keep up. */
  onFail(): void;
}) {
  const placeFor = (canvas: HTMLCanvasElement): Place => ({
    onFrame(state) {
      if (!("live" in host.dataset)) host.dataset.live = "";
      options.onFrame?.(state);
    },
    giveUp(reason) {
      console.info("Studigo is a drawing on this device.", reason);
      canvas.remove(); delete host.dataset.live;
      if (reason === "too slow") try { sessionStorage.setItem(TOO_SLOW, String(Date.now())); } catch { /* he is tried again on the next page */ }
      if (!signal.aborted) options.onFail();
    }
  });
  const arrive = (him: Him) => {
    present = him;
    signal.addEventListener("abort", () => { if (him.place) rest(him); }, { once: true });
    options.onReady(him.live);
  };

  if (signal.aborted) return;
  if (waiting) {
    const { him, timer } = waiting;
    window.clearTimeout(timer); waiting = null;
    him.place = placeFor(him.canvas);
    host.append(him.canvas); host.dataset.live = "";
    him.live.motion(options.motion()); him.live.show(true);
    return arrive(him);
  }

  const start = async () => {
    if (signal.aborted) return;
    const canvas = document.createElement("canvas");
    canvas.className = "cmpLive";
    canvas.setAttribute("aria-hidden", "true");
    const him: Partial<Him> & Pick<Him, "canvas" | "place"> = { canvas, place: placeFor(canvas) };
    try {
      const { startLive } = await import("./live");
      if (signal.aborted) return;
      host.append(canvas);
      him.live = await startLive(canvas, {
        motion: options.motion(), heard: options.heard(),
        onFrame: (state) => him.place?.onFrame?.(state),
        onStop(reason) {
          const place = him.place;
          him.place = null;
          if (present === him) present = null;
          if (waiting?.him === him) { window.clearTimeout(waiting.timer); waiting = null; }
          place?.giveUp(reason);
        }
      });
      if (signal.aborted) return rest(him as Him);
      arrive(him as Him);
    } catch (error) { him.place?.giveUp(error); }
  };
  const whenIdle = () => {
    if (typeof window.requestIdleCallback === "function") window.requestIdleCallback(() => void start(), { timeout: 3000 });
    else window.setTimeout(() => void start(), 900);
  };
  if (document.readyState === "complete") whenIdle(); else window.addEventListener("load", whenIdle, { signal, once: true });
}

import type { CharacterState, MotionLevel } from "@studigo/character";
import type { Live } from "./live";

const TOO_SLOW = "studigo.companion.flat";
/** A student who asked their browser to save data keeps his drawings. So does a device that could not keep up a moment ago. */
export const canSummon = () => {
  try { if (sessionStorage.getItem(TOO_SLOW)) return false; } catch { /* no storage: try him again */ }
  return !(navigator as { connection?: { saveData?: boolean } }).connection?.saveData;
};

/**
 * Fetches the 3D character once the page has nothing better to do and draws him
 * inside `host`. His first frame sets `data-live` there. Until then, and
 * wherever he can't be drawn, the drawing already in `host` stands in.
 */
export function summonLive(host: HTMLElement, signal: AbortSignal, options: {
  motion(): MotionLevel;
  onFrame?(state: CharacterState): void;
  onReady(live: Live): void;
  /** For good: he could not be loaded, or this device can't keep up. */
  onFail(): void;
}) {
  const start = async () => {
    if (signal.aborted) return;
    const canvas = document.createElement("canvas");
    canvas.className = "cmpLive";
    canvas.setAttribute("aria-hidden", "true");
    const giveUp = (reason: unknown) => {
      console.info("Studigo is a drawing on this device.", reason);
      canvas.remove(); delete host.dataset.live;
      if (reason === "too slow") try { sessionStorage.setItem(TOO_SLOW, "1"); } catch { /* he is tried again on the next page */ }
      if (!signal.aborted) options.onFail();
    };
    try {
      const { startLive } = await import("./live");
      if (signal.aborted) return;
      host.append(canvas);
      const live = await startLive(canvas, {
        motion: options.motion(),
        onFrame(state) {
          if (!("live" in host.dataset)) host.dataset.live = "";
          options.onFrame?.(state);
        },
        onStop: giveUp
      });
      if (signal.aborted) return live.stop();
      signal.addEventListener("abort", () => { live.stop(); canvas.remove(); }, { once: true });
      options.onReady(live);
    } catch (error) { giveUp(error); }
  };
  const whenIdle = () => {
    if (typeof window.requestIdleCallback === "function") window.requestIdleCallback(() => void start(), { timeout: 3000 });
    else window.setTimeout(() => void start(), 900);
  };
  if (document.readyState === "complete") whenIdle(); else window.addEventListener("load", whenIdle, { signal, once: true });
}

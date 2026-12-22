import { useEffect, useRef, type RefObject } from "react";

const NEAR = 4;
const fromEnd = (thread: HTMLElement): number => thread.scrollHeight - thread.clientHeight - thread.scrollTop;

/**
 * A chat resting at its newest message stays there when anything resizes
 * around it: Studigo taking his corner, a header row arriving, a font, the
 * keyboard. It stops as soon as the student scrolls up to read.
 */
export function useFollowEnd(threadRef: RefObject<HTMLElement | null>, messages: unknown, active: boolean) {
  const following = useRef(false);
  const lastTop = useRef(0);

  useEffect(() => {
    const thread = threadRef.current;
    if (!active || !thread || typeof ResizeObserver === "undefined") return;
    const sizes = new ResizeObserver(() => {
      if (following.current && fromEnd(thread) > 0) thread.scrollTop = thread.scrollHeight;
    });
    sizes.observe(thread);
    for (const child of thread.children) sizes.observe(child);
    return () => sizes.disconnect();
  }, [threadRef, messages, active]);

  return {
    /** Call after the app itself moved the chat. */
    follow(on: boolean) {
      following.current = on;
      lastTop.current = threadRef.current?.scrollTop ?? 0;
    },
    /** A layout change can leave the chat short of its end before this runs, so only moving up counts as the student leaving. */
    onScroll(thread: HTMLElement) {
      if (fromEnd(thread) <= NEAR) following.current = true;
      else if (thread.scrollTop < lastTop.current) following.current = false;
      lastTop.current = thread.scrollTop;
    }
  };
}

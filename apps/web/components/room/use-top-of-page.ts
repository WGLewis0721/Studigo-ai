import { useEffect, useRef, type RefObject } from "react";

/**
 * Starts each new page of an activity at its top, with focus on `headingRef`. The button that opens the next
 * question sits at the bottom, so without this the question itself lands above the screen.
 * Pass a null key while nothing is open.
 */
export function useTopOfPage(headingRef: RefObject<HTMLElement | null>, key: string | null): void {
  const last = useRef<string | null>(key);
  useEffect(() => {
    if (key === last.current) return;
    last.current = key;
    const heading = headingRef.current;
    if (key === null || !heading) return;
    // Wide screens scroll inside the room, phones scroll the page.
    const surface = heading.closest(".modeSurface");
    if (surface) surface.scrollTop = 0;
    if (window.matchMedia("(max-width: 700px)").matches) window.scrollTo(0, 0);
    heading.focus({ preventScroll: true });
  }, [headingRef, key]);
}

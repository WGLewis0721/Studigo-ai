/**
 * Decides whether a device keeps up with him, from the time between frames in seconds. No DOM, so it can be tested.
 * Sharpness goes first and the 3D goes last: a second of his life is worth more than a sharp edge.
 */

/** He draws every other frame while he stands around: 1/30 s on a common screen. Slow has to be clearly slower than that. */
const SLOW = 1 / 22;
/** Pages are busy when he appears, and after a pause. Those moments are never typical. */
const SETTLES = 1.5;
/** How long he looks back. */
const MEMORY = 1.4;
/** Below this he is a slideshow, and every tap in the app waits for him. */
const HOPELESS = 0.12;
const LOWEST = 0.75;
/**
 * Frames this long, close together, mean the whole page is stuck behind him. No softer picture helps, so he goes at once.
 * Quick frames come in between, so only `smooth` seconds of them in a row say the page is free again.
 */
const STUCK = { frame: 0.25, frames: 3, seconds: 2.5, smooth: 1 };

/** Some computers have no graphics card, or keep it from the browser. They draw him on the processor, and every tap in the app waits for that. */
export const noGraphicsCard = (name: string | null) => /swiftshader|llvmpipe|softpipe|basic render|software/i.test(name ?? "");

export class Pace {
  sharpness: number;
  private seen = 0;
  private slow = 0;
  private gap = 0;
  private stuck = { frames: 0, seconds: 0, smooth: 0 };
  constructor(sharpness: number) { this.sharpness = sharpness; }

  /** He has just come back to the screen. What happened before says nothing about now. */
  settle() { this.seen = 0; this.slow = 0; this.gap = 0; this.stuck = { frames: 0, seconds: 0, smooth: 0 }; }

  /** False once this device can't draw him, even at his least sharp. */
  keepsUp(gap: number): boolean {
    if (gap > STUCK.frame) this.stuck = { frames: this.stuck.frames + 1, seconds: this.stuck.seconds + gap, smooth: 0 };
    else if ((this.stuck.smooth += gap) >= STUCK.smooth) this.stuck = { frames: 0, seconds: 0, smooth: 0 };
    if (this.stuck.frames >= STUCK.frames && this.stuck.seconds >= STUCK.seconds) return false;
    this.seen += Math.min(gap, 0.25);
    if (this.seen < SETTLES) return true;
    // counted in seconds and not in frames, so one long pause is not enough and a slow device is noticed as soon as a fast one
    const share = 1 - Math.exp(-Math.min(gap, 0.25) / MEMORY);
    this.slow += ((gap > SLOW ? 1 : 0) - this.slow) * share;
    this.gap += (Math.min(gap, 0.5) - this.gap) * share;
    if (this.slow < 0.65) return true;
    if (this.sharpness <= LOWEST) return false;
    this.sharpness = this.gap > HOPELESS ? LOWEST : this.sharpness > 1 ? Math.max(1, this.sharpness - 0.5) : LOWEST;
    this.settle();
    return true;
  }
}

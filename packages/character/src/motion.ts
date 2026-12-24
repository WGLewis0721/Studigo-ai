/** Springs, so every change starts from the current pose and speed and settles by itself. */

/** `top` is the fastest it can go, in units a second. */
export interface Spring { x: number; v: number; target: number; hz: number; damping: number; top: number }

export const spring = (hz: number, damping: number, top = Infinity): Spring => ({ x: 0, v: 0, target: 0, hz, damping, top });

/** Exact solution over dt, so the result does not depend on the frame rate. */
export function advance(s: Spring, dt: number) {
  const from = s.x;
  const w = s.hz * Math.PI * 2, z = s.damping, d = s.x - s.target;
  if (z < 0.9999) {
    const wd = w * Math.sqrt(1 - z * z), e = Math.exp(-z * w * dt), c = Math.cos(wd * dt), n = Math.sin(wd * dt), b = (s.v + z * w * d) / wd;
    s.x = s.target + e * (d * c + b * n);
    s.v = e * (b * wd * c - d * wd * n) - z * w * e * (d * c + b * n);
  } else {
    const e = Math.exp(-w * dt), b = s.v + w * d;
    s.x = s.target + e * (d + b * dt);
    s.v = e * (b - w * (d + b * dt));
  }
  const reach = s.top * dt;
  if (Math.abs(s.x - from) > reach) { s.v = Math.sign(s.x - from) * s.top; s.x = from + s.v * dt; }
}

/** Small, seeded and fast. A seed makes a performance repeatable for tests and recordings. */
export function random(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Slow wander between -1 and 1 that never repeats in view. */
export const drift = (t: number, k: number) => 0.55 * Math.sin(t * 0.83 + k * 2.1) + 0.3 * Math.sin(t * 1.47 + k * 5.3) + 0.15 * Math.sin(t * 2.63 + k * 9.7);

export const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

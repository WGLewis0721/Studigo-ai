// What gets filmed for each stage of the animation work. Plain data, so the recorder and the page share it.
// A step is one thing the outside world does to him: { at: seconds, <Character method>: [arguments] }.
const SEED = { happiness: 11, curiosity: 4, excitement: 8, concern: 21, thoughtfulness: 15 };

const face = (emotion) => ["front", "three"].map((shot) => ({
  name: `${emotion}-${shot}`, shot, seconds: 4.6, seed: SEED[emotion], stills: [1, 1.4, 2], steps: [{ at: 0.4, feel: [emotion] }],
}));

export const SCENES = Object.fromEntries(Object.keys(SEED).map((emotion) => [`face-${emotion}`, face(emotion)]));

// What gets filmed for each stage of the animation work. Plain data, so the recorder and the page share it.
// A step is one thing the outside world does to him: { at: seconds, <Character method>: [arguments] }.
const SEED = { happiness: 11, curiosity: 4, excitement: 8, concern: 21, thoughtfulness: 15 };
const NEW = { proud: 5, surprised: 9, attentive: 6, encouraging: 14, annoyed: 17, contentment: 3, sleepy: 2 };

const face = (emotion) => ["front", "three"].map((shot) => ({
  name: `${emotion}-${shot}`, shot, seconds: 4.6, seed: SEED[emotion], stills: [1, 1.4, 2], steps: [{ at: 0.4, feel: [emotion] }],
}));

/** Stage 03 is judged at film size and at the size of the app's window. */
const both = (emotion, seed) => ["front", "dock"].map((shot) => ({
  name: `${emotion}-${shot}`, shot, seconds: 4.4, seed, w: 960, size: shot === "dock" ? 320 : 720, stills: [0.7, 1.1, 1.9, 2.6], steps: [{ at: 0.4, feel: [emotion] }],
}));

const idle = (shot, seconds) => [{ name: `idle-${shot}-${seconds}`, shot, seconds, seed: 3, w: 960, size: 540, steps: [] }];

export const SCENES = {
  ...Object.fromEntries(Object.keys(SEED).map((emotion) => [`face-${emotion}`, face(emotion)])),
  ...Object.fromEntries(Object.entries(NEW).map(([emotion, seed]) => [`more-${emotion}`, both(emotion, seed)])),
  "idle-full": idle("full", 30),
  "idle-dock": idle("dock", 60),
};

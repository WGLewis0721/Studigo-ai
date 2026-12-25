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

/** Stage 04: what he does when things happen, in one take each, the way a student would see it. */
const poke = (at, x, part) => ({ at, touch: [{ kind: "poke", x, y: 0.2, part }] }), event = (at, name, more = {}) => ({ at, event: [{ name, ...more }] });
const TAKES = {
  poked: { seconds: 11, seed: 9, steps: [poke(0.5, 0.1, "head"), poke(2.6, -0.2, "head"), poke(4.4, 0.2, "head"), poke(6.4, 0.1, "head")] },
  touched: { seconds: 11, seed: 6, steps: [poke(0.5, 0.4, "ear"), poke(3, -0.8, "tail"), { at: 6, touch: [{ kind: "pet", x: 0, y: -0.2, part: "belly" }] }, { at: 8.6, touch: [{ kind: "pet", x: 0.1, y: 0.6, part: "head" }] }] },
  learning: { seconds: 20, seed: 13, steps: [event(0.5, "sessionReturn"), event(4, "correct"), event(6.5, "wrong"), event(10.2, "hintOpened"), event(13.5, "comeback")] },
  finish: { seconds: 12, seed: 4, steps: [event(0.5, "correct"), event(2.8, "correct"), event(5.4, "setDone")] },
};
const take = (name) => ["full", "dock"].map((shot) => ({ name: `${name}-${shot}`, shot, w: 960, size: shot === "dock" ? 420 : 640, sound: true, ...TAKES[name] }));

/** Stage 05: every recorded line, close enough to read his lips, and then a student talking to him. */
const line = (at, id, feeling) => ({ at, feel: [feeling, 0.8], utter: [id, null] });
const VOICES = {
  "voice-1": { seconds: 13.5, steps: [line(0.4, "hello3", "excitement"), line(2, "wrong1", "curiosity"), line(4.9, "correct2", "happiness"), line(7, "stuck", "encouraging"), line(10.8, "comeback1", "proud")] },
  "voice-2": { seconds: 14.5, steps: [line(0.4, "done1", "excitement"), line(3.2, "tickle1", "happiness"), line(5.4, "wake1", "surprised"), line(7.2, "lean3", "curiosity"), line(8.8, "correct1", "proud"), { at: 10.4, listening: [true] }, { at: 13.4, listening: [false] }] },
};

export const SCENES = {
  ...Object.fromEntries(Object.keys(SEED).map((emotion) => [`face-${emotion}`, face(emotion)])),
  ...Object.fromEntries(Object.entries(NEW).map(([emotion, seed]) => [`more-${emotion}`, both(emotion, seed)])),
  ...Object.fromEntries(Object.keys(TAKES).map((name) => [`take-${name}`, take(name)])),
  ...Object.fromEntries(Object.entries(VOICES).map(([name, scene]) => [name, [{ name, shot: "front", w: 960, size: 720, seed: 5, sound: true, ...scene }]])),
  "idle-full": idle("full", 30),
  // beside a student with a question open
  company: ["full", "dock"].map((shot) => ({ name: `company-${shot}`, shot, seconds: 44, seed: 6, w: 960, size: shot === "dock" ? 420 : 540, steps: [{ at: 0, working: [true] }] })),
  "idle-dock": idle("dock", 60),
};

import {
  Character, CharacterView, VoicePlayer, bodyImages, readAloud, webSpeaker,
  type AchievementEvent, type BodyPart, type CharacterState, type LearningEvent, type MotionLevel, type Placement, type Shot, type ViewAssets
} from "@studigo/character";
import type { Worn } from "@/lib/closet";
import { gearSkin } from "@/lib/gear";
import { pageAudio } from "@/lib/play-sound";
import { itemKey } from "@/lib/skins";
import { Pace, noGraphicsCard } from "./pace";

/* Studigo in 3D, drawn into one canvas. This file and the character package are
   only downloaded after the page is ready to use, so they never slow it down.
   Whatever goes wrong here ends in `onStop`, and his drawings are still there. */

const FILES = "/mascot/character";
/** How he is framed. The canvas can be any shape: the height decides how big he is. */
const SHOTS = {
  card: { at: [0, 1.13, 0.25], yaw: 0.12, pitch: 0.03, distance: 4.15, fov: 20 },
  small: { at: [0, 1.2, 0.25], yaw: 0.1, pitch: 0.03, distance: 3.5, fov: 20 },
  band: { at: [0, 1.25, 0.25], yaw: 0.12, pitch: 0.03, distance: 3.45, fov: 20 },
  stage: { at: [-0.05, 0.92, 0.1], yaw: 0, pitch: 0.06, distance: 6.6, fov: 20 },
  // standing behind a panel that hides his feet: all of him with room to spare, and closer when there is little
  behind: { at: [-0.05, 0.92, 0.1], yaw: 0, pitch: 0.06, distance: 6.6, fov: 20 },
  // the same, with the air above him that a jump for joy needs
  cheer: { at: [-0.05, 1.12, 0.1], yaw: 0, pitch: 0.06, distance: 7.75, fov: 20 }
} satisfies Record<string, Shot>;
export type Framing = keyof typeof SHOTS;
/** The card's picture grows downward when there is no hint under it. His face stays where it was and more of him shows. */
function frameFor(framing: Framing, w: number, h: number): Shot {
  if (framing === "band" && h < 80) return FACE_ONLY;
  if (framing === "behind" && h < 150) return BELLY_UP;
  const shot = SHOTS[framing];
  if (framing !== "card") return shot;
  const taller = clamp(h / w / 0.9, 0.85, 1.35), seen = 2 * shot.distance * Math.tan((shot.fov * Math.PI) / 360);
  return { ...shot, distance: shot.distance * taller, at: [shot.at[0], shot.at[1] - (seen * (taller - 1)) / 2, shot.at[2]] };
}
const BELLY_UP: Shot = { at: [-0.05, 1.22, 0.1], yaw: 0, pitch: 0.05, distance: 4.3, fov: 20 };
/** The band on a very short screen. */
const FACE_ONLY: Shot = { at: [0, 1.3, 0.25], yaw: 0.12, pitch: 0.02, distance: 2.5, fov: 20 };

let assets: Promise<ViewAssets> | null = null;
const file = async (name: string) => {
  const response = await fetch(`${FILES}/${name}`);
  if (!response.ok) throw new Error(`${response.status} for ${name}`);
  return response.arrayBuffer();
};
function loadAssets() {
  assets ??= (async () => {
    const [body, face] = await Promise.all([file("studigo.glb"), file("studigo-face.bin")]);
    const images = await Promise.all(bodyImages(body).map(({ bytes, mime }) => createImageBitmap(new Blob([bytes as BlobPart], { type: mime }), { colorSpaceConversion: "none", premultiplyAlpha: "none" })));
    return { body, face, images };
  })();
  // a failed download can be tried again on the next page
  assets.catch(() => { assets = null; });
  return assets;
}

const pieces = new Map<string, Promise<ArrayBuffer>>();
function piece(name: string) {
  let ready = pieces.get(name);
  if (!ready) { ready = file(`gear/${name}.glb`); pieces.set(name, ready); ready.catch(() => pieces.delete(name)); }
  return ready;
}

export type LiveOptions = {
  motion: MotionLevel;
  /** He will want to be heard, so his sound is opened now, while a drawing stands in for him, and not on the first tap. */
  heard: boolean;
  /** After every frame. The window uses it for his words, his snores and his state. */
  onFrame(state: CharacterState): void;
  /** He can no longer be drawn. He has already cleaned up after himself. */
  onStop(reason: string): void;
};

export type Live = {
  event(event: LearningEvent | AchievementEvent): void;
  /** A tap at a point on the screen. False when it landed beside him. */
  poke(x: number, y: number): boolean;
  /** A tap without a point: the keyboard. */
  nudge(): void;
  pet(x: number, y: number): void;
  drag(dx: number, dy: number): void;
  release(): void;
  /** A point on the screen to look at, or null to look at the student again. */
  look(point: { x: number; y: number } | null): void;
  thinking(on: boolean): void;
  working(on: boolean): void;
  listening(on: boolean): void;
  /** Moves his mouth to a voice that is reading `text` aloud. */
  read(text: string, rate: number): { reached(index: number): void; pause(): void; resume(): void; stop(): void };
  sound(on: boolean): void;
  motion(level: MotionLevel): void;
  /** A small private smile, for something that is ready. */
  smile(): void;
  /** Puts a piece on his body, or takes it off. */
  wear(item: Worn | null): void;
  /** `zoom` is how much the page scales the canvas, so he is drawn at the size he is seen. */
  frame(framing: Framing, workSide: "left" | "right", zoom: number): void;
  /** False while his window is hidden, so nothing is drawn. */
  show(on: boolean): void;
  stop(): void;
};

const PLACEMENT: Record<Framing, Placement> = { card: "window", small: "window", band: "question", stage: "stage", behind: "stage", cheer: "stage" };
const clamp = (value: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, value));
/** Set only where there is no graphics card at all: the checks on GitHub. */
const PATIENT = process.env.NEXT_PUBLIC_STUDIGO_COMPANION_PATIENT === "1";

export async function startLive(canvas: HTMLCanvasElement, options: LiveOptions): Promise<Live> {
  // Without a graphics card the browser would draw him on the processor and every tap in the app would wait for him.
  const gl = canvas.getContext("webgl2", { alpha: true, antialias: true, premultipliedAlpha: true, powerPreference: "low-power", failIfMajorPerformanceCaveat: !PATIENT });
  if (!gl) throw new Error("no WebGL 2");
  // the option above is meant to refuse this, and Chrome lets it through
  const card = gl.getExtension("WEBGL_debug_renderer_info");
  if (!PATIENT && noGraphicsCard(gl.getParameter(card?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER))) {
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    throw new Error("no graphics card");
  }
  const view = await CharacterView.open(gl, await loadAssets());
  if (options.heard) try { pageAudio(); } catch { /* he is quiet on this device */ }
  const he = new Character({ seed: Math.floor(Math.random() * 1e6), motion: options.motion });
  let framing: Framing = "card", zoom = 1, shown = true, stopped = false, handle = 0, last = 0, skipped = false;
  const pace = new Pace(PATIENT ? 1 : Math.min(2, window.devicePixelRatio || 1));
  let audio: AudioContext | null = null, player: VoicePlayer | null = null, has = "";

  const stop = (reason: string | null) => {
    if (stopped) return;
    stopped = true;
    window.cancelAnimationFrame(handle);
    document.removeEventListener("visibilitychange", wake);
    canvas.removeEventListener("webglcontextlost", lost);
    player?.stop();
    he.dispose(); view.dispose();
    if (reason !== null) options.onStop(reason);
  };
  const lost = (event: Event) => { event.preventDefault(); stop("context lost"); };
  canvas.addEventListener("webglcontextlost", lost);

  function draw(time: number) {
    if (stopped) return;
    handle = 0;
    if (!shown || document.hidden) return;
    handle = window.requestAnimationFrame(draw);
    const gap = last ? (time - last) / 1000 : 1 / 60;
    const state = he.state(), resting = state.activity === "idle" || state.activity === "sleep";
    // standing around needs half as many frames as reacting
    if (resting && !skipped && gap < 1 / 45) { skipped = true; return; }
    skipped = false; last = time;
    const w = Math.round(canvas.clientWidth * zoom * pace.sharpness), h = Math.round(canvas.clientHeight * zoom * pace.sharpness);
    if (!w || !h) return;
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    const dt = Math.min(0.05, gap), shot = frameFor(framing, canvas.clientWidth, canvas.clientHeight);
    try {
      player?.follow(he);
      // springs stay smooth on slow frames when they are moved in two halves
      if (dt > 1 / 45) he.update(dt / 2);
      view.draw(he.update(dt > 1 / 45 ? dt / 2 : dt), shot, w, h, dt);
    } catch (error) {
      console.error("Studigo could not be drawn.", error);
      return stop("error");
    }
    options.onFrame(he.state());
    if (!PATIENT && !pace.keepsUp(gap)) stop("too slow");
  }
  const wake = () => {
    if (stopped || handle || !shown || document.hidden) return;
    last = 0; skipped = false; pace.settle();
    handle = window.requestAnimationFrame(draw);
  };
  document.addEventListener("visibilitychange", wake);
  wake();

  /** Screen point to his own space: -1 to 1 across the canvas, y up. */
  const inside = (x: number, y: number) => {
    const box = canvas.getBoundingClientRect();
    return { x: clamp(((x - box.left) / Math.max(1, box.width)) * 2 - 1, -1, 1), y: clamp(1 - ((y - box.top) / Math.max(1, box.height)) * 2, -1, 1) };
  };
  return {
    event: (event) => he.event(event),
    poke(x, y) {
      const at = inside(x, y), part: BodyPart | null = view.part(at.x, at.y);
      if (!part) return false;
      he.touch({ kind: "poke", ...at, part });
      return true;
    },
    nudge: () => he.touch({ kind: "poke", x: 0.1, y: 0.3, part: "head" }),
    pet(x, y) { const at = inside(x, y), part = view.part(at.x, at.y); he.touch({ kind: "pet", ...at, ...(part && { part }) }); },
    drag: (dx, dy) => he.touch({ kind: "drag", dx: dx / 90, dy: -dy / 90 }),
    release: () => he.touch({ kind: "release" }),
    look(point) {
      if (!point) return he.look(null);
      const box = canvas.getBoundingClientRect();
      he.look({ x: clamp((point.x - box.left - box.width / 2) / 520, -1, 1), y: clamp((box.top + box.height * 0.4 - point.y) / 420, -1, 1) });
    },
    thinking: (on) => he.thinking(on),
    working: (on) => he.working(on),
    listening: (on) => he.listening(on),
    read(text, rate) {
      const voice = readAloud(text, () => performance.now() / 1000, rate), hush = he.say(voice.track);
      return { reached: voice.reached, pause: voice.pause, resume: voice.resume, stop: hush };
    },
    sound(on) {
      if (on && !player) { audio = pageAudio(); player = new VoicePlayer(webSpeaker(audio), `${FILES}/voice`, false); player.follow(he); }
      if (player) { player.on = on; if (!on) player.stop(); }
      // a page that opens with sound already on stays silent until the first tap, because browsers insist
      if (on && audio?.state === "suspended") void audio.resume();
    },
    motion: (level) => he.setMotion(level),
    smile: () => he.feel("happiness", 0.4),
    wear(item) {
      const key = item ? itemKey(item) : "";
      if (key === has) return;
      has = key;
      if (!item) return view.wear(null);
      piece(item.skeleton).then((data) => { if (has === key && !stopped) view.wear({ data, skin: gearSkin(item) }); })
        .catch((error) => { if (has === key) has = ""; console.info("He goes without it.", error); });
    },
    frame(next, workSide, scale) { framing = next; zoom = scale; he.setPlacement(PLACEMENT[next], workSide); },
    show(on) { shown = on; if (on) wake(); },
    stop: () => stop(null)
  };
}

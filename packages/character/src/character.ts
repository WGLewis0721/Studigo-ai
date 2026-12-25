import type { AchievementEvent, BodyPart, CharacterInterface, CharacterPose, CharacterState, Cosmetics, GameEvent, LearningEvent, MotionLevel, Placement, SpeechTrack, TouchInput, Viseme } from "./contract.ts";
import { CONTROLS, neutral } from "./controls.ts";
import { EMOTIONS, MOOD, both, fromLevel, response, type Beat, type Channel, type Emotion, type Pose } from "./emotions.ts";
import { GESTURES, type Gesture } from "./gestures.ts";
import { HAND_CHANNELS, HAND_LAG, armOf, cues, handSpring, handsAt, lagOf, type Cue } from "./hands.ts";
import { HABITS, HabitPicker, IDLE, STANCES, mirrored, type Habit } from "./idle.ts";
import type { ChirpId } from "./chirps.ts";
import { CHIRP, LINES, POKES, VersionPicker, type LineId, type ReactionName, type Step } from "./personality.ts";
import { advance, drift, random, smooth, spring, type Spring } from "./motion.ts";
import { BODY, bodyNeutral, type BodyControl } from "./rig.ts";
import { ACCENTED, SPOKEN, accent, mouthAt, stressed } from "./talking.ts";

const CHANNELS: readonly Channel[] = [...CONTROLS, ...BODY, "wag", "shiver"];
const FACE = new Set<string>(CONTROLS);
/** Channels that carry him through space. Calm motion shrinks these and leaves the face alone. */
const LARGE = /^(root|hips|stretch|foot|toe|hand|elbow|shrug|wrist|chest|belly|shiver|wag|tail)/;

/** The film uses both: a quick one, and a slow one when nothing is happening. */
const BLINK = { quick: { close: 0.075, hold: 0.045, open: 0.12 }, slow: { close: 0.12, hold: 0.06, open: 0.22 } };
const SQUEEZES = new Set<Emotion>(["happiness", "excitement", "surprised", "proud", "annoyed"]);
/** Habits that work towards either side. The others follow his tail, which has only one. */
const EITHER_SIDE = new Set<Habit>(["ear", "paw", "sniff", "heels", "wiggle", "sway", "hm", "perk"]);
/** Written towards the work on his left, and turned round when it is on his right. */
const AT_THE_WORK = new Set<Habit>(["peek", "along", "withYou"]);

/** How he looks while a student talks: leaning in a little, ears up, eyes on them, mouth shut. */
const LISTENING: Pose = both({ lidUp: -0.06, lidLow: 0.14, browIn: 0.3, browMid: 0.42, browOut: 0.22, cheek: 0.2, cornerUp: 0.34, press: 0.12, pupil: 0.3, headZ: 0.1, headX: 0.02, neckX: 0.06, chestX: 0.07, bellyX: 0.02, handLy: 0.02, handRy: 0.02, finTop: 0.2, finMid: 0.2, finSweep: 0.35, wag: 0.05 });

export interface CharacterOptions { seed?: number; motion?: MotionLevel; placement?: Placement; cosmetics?: Cosmetics }

/** A little above the fastest move in any one expression, so it only holds back a sudden change of mind. */
const TOP_SPEED = { face: 23, body: 8, finger: 6.6, drag: 2.7, trail: 1.2 };

export class Character implements CharacterInterface {
  private readonly s = new Map<Channel, Spring>();
  private pending: { at: number; channel: Channel; target: number; ease: number }[] = [];
  private readonly rand: () => number;
  private readonly face = neutral();
  private readonly body = bodyNeutral();

  private t = 0;
  private aim: Pose = {};
  private emotion: Emotion = "neutral";
  private intensity = 0;
  private activity: CharacterState["activity"] = "idle";
  private endsAt = 0;
  private spark = 2;
  private streak = 0;
  private misses = 0;
  private readonly versions: VersionPicker;
  private queue: Step[] = [];
  private line: LineId | null = null;
  private voiced: CharacterState["voice"] = { n: 0, line: null, chirp: null };
  /** A line waiting for its moment in the reaction. */
  private due: { at: number; line: LineId } | null = null;
  private isListening = false;
  private nextNod = 0;
  private pokes = 0;
  private pokedAt = -9;
  private rungAt = -9;
  private lastActive = 0;
  private isThinking = false;
  private cosmetics: Cosmetics;
  private placement: Placement;
  private motion: MotionLevel;

  private lookAt: { x: number; y: number } | null = null;
  private readonly lookX = spring(3.2, 0.8);
  private readonly lookY = spring(3.2, 0.8);
  /** A big jump of the eyes takes about 70 ms, as it does in life. The head follows on the slower pair above. */
  private readonly eyeX = spring(9, 1);
  private readonly eyeY = spring(9, 1);
  private readonly dart = { x: 0, y: 0, next: 1.4 };
  private blinkAt = 1.1;
  /** When the blink under way began. Nothing cancels it, or his lids would snap open. */
  private blinkFrom: number | null = null;
  private blinkTwice = false;
  /** How much of a blink the lower lids share. Fixed when it begins, so a mouth that shuts halfway through can't pull them down. */
  private blinkGrin = 0;
  private blinkKind: keyof typeof BLINK = "quick";
  private readonly picker: HabitPicker;
  private habit: Habit | null = null;
  private habitEnds = 0;
  private nextHabit: number = IDLE.habitsFrom;
  private leaned = false;
  private isWorking = false;
  private workSide: "left" | "right" = "left";
  private readonly stance = spring(0.5, 0.9);
  private nextStance = 3;
  private standing: Pose = {};
  private nextStanding = 4;
  private stood = -1;
  private wagPhase = 0;
  private speech: SpeechTrack | null = null;
  private readonly voice = new Map<Channel, Spring>((Object.keys(SPOKEN) as Channel[]).map((c) => [c, spring(/^cheek|^puff/.test(c) ? 5.5 : 9, 0.85)]));
  /** Brows, lids, cheeks and head marking the words that matter, on their own time. */
  private readonly accents = new Map<Channel, Spring>(ACCENTED.map((c) => [c, spring(c.startsWith("head") ? 2.6 : 4.6, 0.72)]));
  private accentNow: Pose = {};
  private accentEnds = 0;
  private accentCount = 0;
  private spokenAt = -1;
  private voiceOn = 0;
  /** The words of the line he is saying that get a gesture, his hands on their way to them, and how much of each arm they have taken over. */
  private cues: Cue[] = [];
  private readonly talk = new Map<BodyControl, Spring>(HAND_CHANNELS.map((c) => [c, spring(...handSpring(c))]));
  private readonly talkSide = { L: spring(2.4, 1), R: spring(2.4, 1) };
  /** A gesture he was asked for is playing until then, and his talking hands wait for it. */
  private actingUntil = 0;
  private pets = 0;
  private gone = false;

  constructor(options: CharacterOptions = {}) {
    this.rand = random(options.seed ?? 7);
    this.picker = new HabitPicker(random((options.seed ?? 7) * 31 + 5));
    this.versions = new VersionPicker(random((options.seed ?? 7) * 17 + 3));
    this.motion = options.motion ?? "full";
    this.placement = options.placement ?? "window";
    this.cosmetics = { ...options.cosmetics };
    for (const c of CHANNELS) { const r = response(c); this.s.set(c, spring(r.hz, r.damping, /^(lid|gaze)/.test(c) ? Infinity : FACE.has(c) ? TOP_SPEED.face : /^(curl|thumb|fan)/.test(c) ? TOP_SPEED.finger : TOP_SPEED.body)); }
    this.settle(true);
  }

  // --- what the outside world tells him ------------------------------------------

  event(event: LearningEvent | AchievementEvent | GameEvent) {
    if (this.gone) return;
    this.active();
    switch (event.name) {
      case "correct": case "correctFast": case "cardGood": case "gameHit": {
        this.streak += 1; this.misses = 0;
        const card = event.name === "cardGood", n = this.streak;
        this.cheer(card ? 0.5 : 1);
        return this.react(n % 5 === 0 ? "streak5" : n === 3 ? "streak3" : card ? "cardGood" : "correct");
      }
      case "comeback": this.streak += 1; this.misses = 0; this.cheer(2); return this.react("comeback");
      case "wrong": this.streak = 0; this.misses += 1; return this.react(this.misses >= 3 ? "stay" : "wrong");
      case "blindspot": this.streak = 0; this.misses += 1; return this.react(this.misses >= 3 ? "stay" : "blindspot");
      case "cardMiss": this.streak = 0; return this.react("cardMiss");
      case "setDone": case "missionComplete": case "gameWin": this.misses = 0; this.cheer(2); return this.react("done");
      case "achievement": this.cheer(2); return this.react(event.tier === "big" ? "done" : "achievement");
      case "hintOpened": return this.react("hint");
      case "sessionReturn": case "gameStart": this.misses = 0; this.cheer(1); return this.react("hello");
      case "stall": return this.react(event.level === 1 ? "stall1" : "stall2");
      case "gameMiss": this.streak = 0; return this.react("gameMiss");
      case "gameOver": this.streak = 0; return this.react("gameOver");
    }
  }

  touch(input: TouchInput) {
    if (this.gone) return;
    this.active();
    if (input.kind !== "release" && this.waking()) return;
    if (input.kind === "release") { this.lookAt = null; this.pets = 0; if (this.activity === "reacting" && this.emotion === "contentment") this.endsAt = Math.min(this.endsAt, this.t + 0.5); return; }
    if (input.kind === "drag") {
      this.lookAt = { x: clamp(this.lookX.target + input.dx, -1, 1), y: clamp(this.lookY.target + input.dy, -1, 1) };
      this.kick("headZ", -input.dx * 1.6); this.kick("tail2", input.dx * 2);
      return;
    }
    this.lookAt = { x: input.x, y: input.y };
    const k = this.motion === "still" ? 0 : this.motion === "calm" ? 0.4 : 1;
    if (input.kind === "poke") {
      // the push arrives at once, the reaction follows it
      this.blinkNow();
      this.kick("headZ", (input.x > 0 ? 1.5 : -1.5) * k); this.kick("headX", (input.y > 0.2 ? 1.6 : -1) * k); this.kick("stretch", -0.7 * k);
      return this.poked(input.part, input.x);
    }
    this.pets += 1;
    this.kick("headZ", (input.x > 0 ? -0.7 : 0.7) * k);
    if (input.part === "belly") { if (this.reaction !== "belly" || this.t > this.endsAt - 0.4) this.react("belly"); return; }
    if (this.emotion !== "contentment") { this.play("contentment", input.kind === "hold" ? 1 : 0.9); return this.utter(null, "purr"); }
    this.endsAt = Math.max(this.endsAt, this.t + 1.2);
  }

  look(target: { x: number; y: number } | null) {
    this.lookAt = target ? { x: clamp(target.x, -1, 1), y: clamp(target.y, -1, 1) } : null;
    if (target) { this.active(); if (!this.waking() && this.habit) this.settle(); }
  }

  private poked(part: BodyPart | undefined, x: number) {
    if (this.t - this.pokedAt > POKES.forgets) this.pokes = 0;
    this.pokedAt = this.t;
    // taps that come faster than he can react push him about without climbing the ladder
    if (this.pokes > 0 && this.t - this.rungAt < POKES.holds) return;
    if (this.reaction === "poke4" && this.t < this.endsAt) return;
    this.rungAt = this.t; this.pokes += 1;
    const k = this.motion === "full" ? 1 : 0;
    if (part === "ear") { this.kick(x > 0 ? "finTopL" : "finTopR", -5 * k); this.kick(x > 0 ? "finMidL" : "finMidR", -3 * k); }
    if (part === "tail") { this.kick("tail3", 4 * k); this.kick("tail4", 5 * k); }
    if (this.pokes === 1 && part && part !== "head") return this.react(part, x > 0);
    const rung = Math.min(this.pokes, 4) as 1 | 2 | 3 | 4;
    if (rung === 4) this.pokes = 0;
    this.react(`poke${rung}`);
  }

  thinking(on: boolean) {
    if (on === this.isThinking) return;
    this.isThinking = on;
    this.active();
    if (on) this.play("thoughtfulness", 0.9);
    else if (this.emotion === "thoughtfulness") this.endsAt = this.t;
  }

  feel(emotion: Emotion, intensity = 1) {
    if (emotion === "neutral") { this.endsAt = this.t; return; }
    this.play(emotion, intensity);
  }

  working(on: boolean) {
    if (on === this.isWorking) return;
    this.isWorking = on;
    this.active();
    if (this.habit || this.activity === "sleep") this.settle();
  }

  listening(on: boolean) {
    if (on === this.isListening) return;
    this.isListening = on;
    this.active();
    if (on) { this.speech = null; this.nextNod = this.t + 2.6 + this.rand() * 2; return this.settle(); }
    // he heard them
    this.play("happiness", 0.4, "nod");
  }

  say(track: SpeechTrack) {
    if (this.isListening) return () => {};
    this.speech = track; this.spokenAt = -1;
    this.cues = cues(track, this.emotion, this.workSide === "right" ? "L" : "R");
    this.active();
    if (this.habit || this.activity === "sleep") this.settle();
    return () => { if (this.speech === track) this.speech = null; };
  }

  setCosmetics(cosmetics: Cosmetics) { this.cosmetics = { ...cosmetics }; }
  setPlacement(placement: Placement, workSide: "left" | "right" = this.workSide) { this.placement = placement; this.workSide = workSide; }
  setMotion(level: MotionLevel) {
    if (level === this.motion) return;
    this.motion = level;
    this.aimAt(this.aim, false);
  }

  state(): CharacterState {
    return { emotion: this.emotion, intensity: this.intensity, activity: this.speech ? "speaking" : this.activity, voice: { ...this.voiced }, mood: this.mood(), habit: this.habit, line: this.line && { id: this.line, text: LINES[this.line] }, streak: this.streak, cosmetics: { ...this.cosmetics }, placement: this.placement, motion: this.motion };
  }

  dispose() { this.gone = true; this.pending = []; this.speech = null; }

  // --- time ------------------------------------------------------------------------

  update(dt: number): CharacterPose {
    const step = clamp(Number.isFinite(dt) ? dt : 0, 0, 0.1);
    if (!this.gone) {
      this.t += step;
      if (this.activity !== "idle" && this.activity !== "sleep" && this.activity !== "listening" && this.t >= this.endsAt) {
        if (this.queue.length) this.next();
        else if (this.isThinking) this.play("thoughtfulness", 0.9);
        else this.settle();
      }
      if (this.due && this.t >= this.due.at) { this.line = this.due.line; this.utter(this.due.line, CHIRP[this.reaction!] ?? null); this.due = null; }
      if (this.activity === "idle" && !this.speech) this.pass();
      if (this.activity === "listening" && this.t >= this.nextNod && this.motion !== "still") this.nod();
      this.spark += ((this.t - this.lastActive > this.sleepAt ? 0 : 2) - this.spark) * (1 - Math.pow(0.5, step / 90));
      this.pending = this.pending.filter((p) => {
        if (p.at > this.t) return true;
        const s = this.s.get(p.channel)!, r = response(p.channel);
        s.target = p.target; s.hz = r.hz * p.ease; s.damping = this.motion === "full" ? r.damping : Math.max(0.85, r.damping);
        return false;
      });
      if (this.motion === "still") for (const [c, s] of this.s) { s.x = FACE.has(c) ? s.target : 0; s.v = 0; }
      else for (const s of this.s.values()) advance(s, step);
      this.speak(step);
    }
    return this.compose(step);
  }

  // --- passing the time ---------------------------------------------------------------

  private active() { this.lastActive = this.t; this.leaned = false; this.nextHabit = this.t + IDLE.habitsFrom + this.rand() * 2; }

  private get sleepAt() { return this.isWorking ? IDLE.sleepAtWork : IDLE.sleepAt; }

  private pass() {
    const quiet = this.t - this.lastActive;
    if (this.habit) { if (this.t >= this.habitEnds) { this.settle(); this.nextStanding = this.t; } return; }
    if (quiet > this.sleepAt) return this.play("sleepy", 1);
    if (quiet > IDLE.leanAt && !this.leaned) { this.leaned = true; this.nextHabit = this.t + IDLE.gap[0]; return this.react("lean"); }
    if (this.motion === "still" || (this.isWorking && this.motion !== "full")) return;
    if (this.t < this.nextHabit) { if (this.motion === "full" && !this.isWorking && this.t >= this.nextStanding && this.nextHabit - this.t > 1.5) this.stand(); return; }
    const habit = this.picker.next(this.isWorking ? "company" : this.motion === "calm" ? "small" : "any"), { beats, hold, pace } = HABITS[habit];
    const flip = AT_THE_WORK.has(habit) ? this.workSide === "left" : EITHER_SIDE.has(habit) && this.rand() < 0.5;
    this.habit = habit; this.habitEnds = this.t + hold;
    this.nextHabit = this.habitEnds + IDLE.gap[0] + this.rand() * (IDLE.gap[1] - IDLE.gap[0]) - hold / 2;
    this.dart.next = this.habitEnds; this.lookX.target = 0; this.lookY.target = 0;
    // a habit that needs no hands leaves them where they are
    const base = { ...MOOD[this.mood()], ...(beats.some((b) => Object.keys(b.pose).some((k) => k.startsWith("hand"))) ? {} : this.standing) };
    let pose: Pose = {}, turn = 0;
    this.pending = [];
    for (const beat of beats) {
      pose = { ...pose, ...(flip ? mirrored(beat.pose) : beat.pose) };
      turn = Math.max(turn, Math.abs(pose.headY ?? 0));
      this.schedule({ ...base, ...pose }, beat.at, pace);
    }
    this.aim = { ...base, ...pose };
    // a big look round gets a blink on the way
    if (turn > 0.25) this.blinkAt = this.t + 0.12;
  }

  /** Shifts to another way of standing, never the one he is in, facing either side. */
  private stand() {
    this.nextStanding = this.t + 4 + this.rand() * 3.5;
    const open = STANCES.map((_, i) => i).filter((i) => i !== this.stood);
    this.stood = open[Math.floor(this.rand() * open.length)]!;
    this.standing = this.rand() < 0.5 ? mirrored(STANCES[this.stood]!) : STANCES[this.stood]!;
    this.aim = { ...MOOD[this.mood()], ...this.standing };
    this.schedule(this.aim, 0, 0.55, 1.7);
  }

  // --- choosing a performance -------------------------------------------------------

  private reaction: ReactionName | null = null;

  /** Plays one version of a reaction, never the one he used last time. */
  private react(name: ReactionName, flip = false) {
    const { steps, line, spoken, after } = this.versions.pick(name);
    this.play(steps[0].emotion, steps[0].intensity, steps[0].gesture, steps[0].for, flip);
    this.queue = steps.slice(1);
    this.reaction = name;
    const says = spoken && line ? line : null;
    this.due = says && after ? { at: this.t + after, line: says } : null;
    this.line = this.due ? null : says;
    // a reaction that has to land first opens with a gasp, and the words follow
    this.utter(this.line, this.due ? "gasp" : CHIRP[name] ?? null);
  }

  private utter(line: LineId | null, chirp: ChirpId | null) {
    if (this.isListening || (!line && !chirp)) return;
    this.voiced = { n: this.voiced.n + 1, line, chirp };
  }

  private nod() {
    this.nextNod = this.t + 3.6 + this.rand() * 3;
    this.schedule({ ...this.aim, headX: (this.aim.headX ?? 0) + 0.07 }, 0, 0.8);
    this.schedule(this.aim, 0.28, 0.8);
  }

  private next() {
    const step = this.queue[0]!, rest = this.queue.slice(1), { reaction, line, due } = this;
    this.play(step.emotion, step.intensity, step.gesture, step.for);
    this.queue = rest; this.reaction = reaction; this.line = line; this.due = due;
  }

  /** A touch or a passing pointer wakes him, and he was not asleep. Typing wakes him without the show. */
  private waking() {
    if (this.activity !== "sleep") return false;
    this.react("wake");
    return true;
  }

  private play(emotion: Emotion, intensity = 1, gesture?: Gesture, lasts?: number, flip = false) {
    const { beats: written, hold, pace = 1, toWork } = EMOTIONS[emotion], power = clamp(intensity, 0, 1);
    const turned = (p: Pose): Pose => toWork === "look" ? { ...p, ...Object.fromEntries(Object.entries(mirrored(p)).filter(([k]) => /^(gazeX|headY|neckY)$/.test(k))) } : mirrored(p);
    const beats = toWork && this.workSide === "left" ? written.map((b) => ({ ...b, pose: turned(b.pose) })) : written;
    this.emotion = emotion; this.intensity = power; this.habit = null; this.queue = []; this.reaction = null; this.line = null; this.due = null;
    this.activity = emotion === "sleepy" ? "sleep" : emotion === "thoughtfulness" && this.isThinking ? "thinking" : gesture === "lean" ? "lean" : "reacting";
    this.pending = [];
    const moves = gesture && this.motion !== "still" ? GESTURES[gesture] : null;
    this.endsAt = this.t + (lasts ?? Math.max(hold, moves?.hold ?? 0));
    this.actingUntil = moves ? this.t + (lasts ?? moves.hold) : 0;
    let pose: Pose = { ...this.aim };
    const all = [...beats.map((b) => ({ ...b, gesture: false })), ...(moves?.beats ?? []).map((b) => ({ ...b, pose: flip ? mirrored(b.pose) : b.pose, gesture: true }))].sort((a, b) => a.at - b.at);
    let feeling: Pose = pose, acting: Pose = {};
    for (const beat of all as (Beat & { gesture: boolean })[]) {
      if (this.motion === "still" && beat.over) continue;
      if (beat.gesture) acting = { ...acting, ...beat.pose };
      else feeling = beat.over ? { ...feeling, ...scaled(beat.pose, power) } : { ...MOOD[this.mood()], ...scaled(beat.pose, power) };
      pose = { ...feeling, ...acting };
      this.schedule(pose, this.motion === "still" ? 0 : beat.at, pace);
    }
    this.aim = pose;
    // a feeling that shuts his eyes by itself has its blinks written in. One more on top catches the grin half open
    if (power > 0.6 && this.motion !== "still" && emotion !== "sleepy") this.blinkAt = Math.max(this.blinkAt, (SQUEEZES.has(emotion) ? Math.min(this.endsAt, this.t + 3.2) + 0.3 : this.t + 1.9) + this.rand() * 0.9);
  }

  private settle(now = false) {
    this.emotion = "neutral"; this.intensity = 0; this.activity = this.isListening ? "listening" : "idle"; this.queue = []; this.reaction = null; this.line = null; this.due = null; this.habit = null;
    this.pending = []; this.standing = {}; this.nextStanding = this.t + 1.5 + this.rand() * 2;
    this.aimAt(this.isListening ? LISTENING : MOOD[this.mood()], now);
  }

  private aimAt(pose: Pose, now: boolean) {
    this.aim = { ...pose };
    this.schedule(pose, 0, now ? 1 : 0.62, now ? 0 : 1.7);
    if (now) for (const [c, s] of this.s) { s.target = this.sized(c, asked(pose, c)); s.x = s.target; s.v = 0; }
  }

  private schedule(pose: Pose, at: number, ease: number, spread = 1) {
    // the tail swings clear of a hand that points past it, or he would seem to hold his own flame. Both arms out is a cheer, not a point
    const clear = 0.5 * smooth(0.03, 0.12, asked(pose, "handRx")) * (1 - smooth(0.3, 0.5, asked(pose, "handRy"))) * (1 - smooth(0.08, 0.18, asked(pose, "handLx")));
    for (const c of CHANNELS) this.pending.push({ at: this.t + at + (this.motion === "still" ? 0 : response(c).delay * spread), channel: c, target: this.sized(c, asked(pose, c) + (c === "tail1" ? clear : 0)), ease });
    this.pending.sort((a, b) => a.at - b.at);
  }

  private sized(c: Channel, v: number) {
    if (this.motion === "full" || !LARGE.test(c)) return v;
    return this.motion === "still" ? 0 : v * 0.25;
  }

  private kick(c: Channel, speed: number) { this.s.get(c)!.v += speed; }
  /** Mistakes never lower his mood. Only good moments move it, and time brings it back to steady. */
  private cheer(by: number) { this.spark = clamp(this.spark + by, 1, 4); }
  private mood() { return this.spark >= 2.6 ? "bright" : this.spark >= 1.4 ? "steady" : "cozy"; }
  /** One eye shut on purpose, now or in a moment. A blink on top would hide it. */
  private winking() {
    const lids = { lidUpL: this.s.get("lidUpL")!.target, lidUpR: this.s.get("lidUpR")!.target }, one = () => Math.max(lids.lidUpL, lids.lidUpR) > 0.8 && Math.abs(lids.lidUpL - lids.lidUpR) > 0.5;
    if (one()) return true;
    for (const p of this.pending) if (p.at < this.t + 0.4 && (p.channel === "lidUpL" || p.channel === "lidUpR")) { lids[p.channel] = p.target; if (one()) return true; }
    return false;
  }
  private nextBlink() { this.blinkAt = this.t + 1.8 + this.rand() * 3.4; this.blinkKind = this.activity === "idle" && this.rand() < 0.3 ? "slow" : "quick"; }
  private blinkNow() {
    const shut = this.shutBy(0);
    if (this.blinkFrom !== null && this.t - this.blinkFrom < BLINK[this.blinkKind].close + BLINK[this.blinkKind].hold) return;
    // already opening from a blink: close again from wherever the lids are
    this.blinkKind = "quick";
    this.blinkFrom = this.t - BLINK.quick.close * (0.5 - Math.sin(Math.asin(1 - 2 * shut) / 3));
  }
  /** How shut a blink has the lids, 0 to 1. */
  private shutBy(lag: number) {
    if (this.blinkFrom === null) return 0;
    const k = this.t - this.blinkFrom - lag, { close, hold, open } = BLINK[this.blinkKind];
    return k < close ? smooth(0, close, k) : 1 - smooth(close + hold, close + hold + open, k);
  }

  // --- layers that never stop -------------------------------------------------------

  private speak(dt: number) {
    let target: Pose = {};
    if (this.speech) {
      const now = this.speech.clock() + 0.05;
      if (now > this.speech.duration + 0.15) this.speech = null;
      else {
        const { pose, index } = mouthAt(this.speech, now), sound = this.speech.visemes[index];
        target = pose;
        if (index !== this.spokenAt) {
          this.spokenAt = index;
          if (stressed(sound) && this.t > this.accentEnds + 0.12) { this.accentNow = accent(this.emotion, this.accentCount++); this.accentEnds = this.t + 0.2; }
          // people blink where a phrase ends
          if (sound?.shape === "sil" && index > 0 && this.rand() < 0.5) this.blinkAt = Math.min(this.blinkAt, this.t + 0.1);
        }
      }
    }
    const marking = this.speech !== null && this.t < this.accentEnds && this.motion !== "still";
    for (const [c, s] of this.accents) { s.target = marking ? this.accentNow[c] ?? 0 : 0; advance(s, dt); }
    this.voiceOn += ((this.speech ? 1 : 0) - this.voiceOn) * (1 - Math.exp(-dt * 11));
    for (const [c, s] of this.voice) { s.target = target[c] ?? 0; if (this.motion === "still") { s.x = s.target; s.v = 0; } else advance(s, dt); }
    // his hands know the words ahead of time, so each part of a gesture sets off early enough to arrive with its word
    const list = this.speech && this.motion !== "still" && this.t >= this.actingUntil ? this.cues : [], at = this.speech?.clock() ?? 0, seen = new Map<number, ReturnType<typeof handsAt>>();
    const look = (lag: number) => { let h = seen.get(lag); if (!h) seen.set(lag, h = handsAt(list, at - lag)); return h; };
    const leads = look(HAND_LAG.arm).side, late = (S: "L" | "R" | null) => (S && leads && S !== leads ? HAND_LAG.other : 0);
    for (const [c, s] of this.talk) { s.target = look(lagOf(c) + late(armOf(c))).pose[c] ?? 0; advance(s, dt); }
    for (const S of ["L", "R"] as const) { const s = this.talkSide[S]; s.target = look(HAND_LAG.arm + late(S)).arms[S]; advance(s, dt); }
  }

  private compose(dt: number): CharacterPose {
    const { face, body, t } = this, x = (c: Channel) => this.s.get(c)!.x, v = (c: Channel) => this.s.get(c)!.v;
    for (const c of CONTROLS) face[c] = x(c);
    for (const c of BODY) body[c] = x(c);
    const still = this.motion === "still", life = still ? 0 : this.motion === "calm" ? 0.5 : 1, awake = this.activity === "sleep" ? 0 : 1;

    // his hands talk. The arm that gestures leaves what the feeling had it doing, and the rest of him goes along
    const say = still ? 0 : this.motion === "calm" ? 0.25 : 1, taken = { L: clamp(this.talkSide.L.x, 0, 1) * say, R: clamp(this.talkSide.R.x, 0, 1) * say };
    if (say) for (const [c, s] of this.talk) { const S = armOf(c); body[c] = body[c] * (S ? 1 - taken[S] : 1) + s.x * say; }

    // eyes: hold, then dart. Eyes lead and the head follows.
    if (this.lookAt) { this.lookX.target = this.lookAt.x; this.lookY.target = this.lookAt.y; }
    else if (t > this.dart.next) {
      const idle = this.activity === "idle";
      this.dart.next = t + 0.7 + this.rand() * (idle ? 2.4 : 1.1);
      const wide = this.isListening ? 0.03 : idle && !this.isWorking && this.rand() < 0.35 ? 0.5 : 0.07, before = this.lookX.target;
      this.lookX.target = (this.rand() * 2 - 1) * wide; this.lookY.target = (this.rand() * 2 - 1) * wide * 0.5;
      if (Math.abs(this.lookX.target - before) > 0.35) this.blinkNow();
    }
    this.eyeX.target = this.lookX.target; this.eyeY.target = this.lookY.target;
    for (const s of [this.lookX, this.lookY, this.eyeX, this.eyeY]) if (still) s.x = s.target; else advance(s, dt);
    const lead = awake * (this.lookAt ? 1 : 0.8);
    if (!still || this.lookAt) {
      face.gazeX += this.eyeX.x * lead * 0.85 + (this.lookX.x - this.eyeX.x) * 0.25; face.gazeY += this.eyeY.x * lead * 0.8;
      body.headY += this.lookX.x * 0.26 * lead; body.neckY += this.lookX.x * 0.1 * lead; body.headX -= this.lookY.x * 0.17 * lead;
      face.lidUpL -= this.lookY.x * 0.16 * lead; face.lidUpR -= this.lookY.x * 0.16 * lead;
    }

    // moving hold: no part of a held face is ever frozen, and no two parts drift together
    if (life) {
      const n = (k: number, size: number) => drift(t, k) * size * life;
      face.browInL += n(1, 0.05); face.browInR += n(2, 0.05); face.browMidL += n(3, 0.06); face.browMidR += n(4, 0.06); face.browOutL += n(5, 0.04); face.browOutR += n(6, 0.04);
      face.cheekL += n(7, 0.04); face.cheekR += n(8, 0.04); face.cornerUpL += n(9, 0.045); face.cornerUpR += n(10, 0.045); face.lidLowL += n(11, 0.03); face.lidLowR += n(12, 0.03);
      face.lidUpL += n(13, 0.025); face.lidUpR += n(13.2, 0.025); face.mouthX += n(14, 0.05); face.jaw += n(15, 0.03) * smooth(0.05, 0.3, face.jaw);
      body.headX += n(16, 0.016); body.headY += n(17, 0.024); body.headZ += n(18, 0.022); body.chestZ += n(19, 0.012); body.hipsX += n(20, 0.006); body.hipsRoll += n(20, 0.012);
      body.handLy += n(21, 0.008); body.handRy += n(22, 0.008); body.curlL += n(27, 0.09); body.curl2L += n(27.3, 0.09); body.curl3L += n(27.6, 0.09); body.curlR += n(28, 0.09); body.curl2R += n(28.3, 0.09); body.curl3R += n(28.6, 0.09); body.finTopL += n(23, 0.03); body.finTopR += n(24, 0.03); body.finMidL += n(25, 0.03); body.finMidR += n(26, 0.03);
      // his weight never sits on both feet for long
      if (t > this.nextStance) { this.nextStance = t + 5 + this.rand() * 5; this.stance.target = (this.stance.target > 0 ? -1 : 1) * (0.5 + this.rand() * 0.5); }
      advance(this.stance, dt);
      const on = this.stance.x * life * awake;
      body.hipsX += on * 0.02; body.hipsRoll += on * 0.035; body.chestZ -= on * 0.032; body.headZ -= on * 0.012; body.handLy += on * 0.006; body.handRy -= on * 0.006;
      const breath = Math.sin(t * Math.PI * 2 * (awake ? 0.27 : 0.17)) * (awake ? 0.024 : 0.036) * life;
      body.breath += breath; body.handLy += breath * 0.25; body.handRy += breath * 0.25; face.nose += breath * 2;

      const shiver = x("shiver") * life;
      if (shiver > 0.01) { body.handLy += Math.sin(t * 41) * 0.012 * shiver; body.handRy += Math.sin(t * 43 + 1) * 0.012 * shiver; body.headZ += Math.sin(t * 37) * 0.008 * shiver; }
      const wag = x("wag"), swing = (0.05 + wag * 0.13) * life;
      this.wagPhase += dt * Math.PI * 2 * (0.35 + 1.35 * clamp(wag, 0, 1.3));
      for (let i = 1; i <= 5; i++) body[`tail${i}` as "tail1"] += Math.sin(this.wagPhase - i * 0.75) * swing * (0.55 + i * 0.13);
      body.hipsTurn += Math.sin(this.wagPhase + 0.9) * swing * 0.12;
      body.flame += Math.sin(t * 7.3) * 0.05 + Math.sin(t * 11.9 + 1) * 0.035 - body.tail5 * 0.3;

      // fins and tail are dragged by whatever carries them
      const turn = v("headZ") + v("neckZ") * 0.6, nod = v("headX") + v("neckX") * 0.6 + v("chestX") * 0.4, lift = v("hipsY") + v("rootY");
      this.pull("finTopL", -turn * 0.055 - lift * 0.5); this.pull("finTopR", turn * 0.055 - lift * 0.5); this.pull("finMidL", -turn * 0.07 - lift * 0.6); this.pull("finMidR", turn * 0.07 - lift * 0.6);
      this.pull("finLowL", -turn * 0.05 - lift * 0.7); this.pull("finLowR", turn * 0.05 - lift * 0.7); this.pull("finSweepL", -nod * 0.09); this.pull("finSweepR", -nod * 0.09); this.pull("crest", nod * 0.025);
      // his fingers trail behind a hand that moves, and catch up when it stops
      for (const S of ["L", "R"] as const) { const swing = v(`hand${S}y`) * 0.09 - v(`wrist${S}x`) * 0.02; for (const c of [`curl${S}`, `curl2${S}`, `curl3${S}`] as const) this.pull(c, swing); }
      // his arms are loose. A hand bows out on its way, the elbow sets off first, and all of it swings after the body that carries it
      const turned = v("chestY") + v("bellyY") + v("hipsTurn") + v("rootTurn"), rolled = v("chestZ") + v("bellyZ") + v("hipsRoll"), rose = v("hipsY") + v("rootY") + v("stretch") * 0.6, tipped = v("chestX") + v("bellyX");
      for (const [S, side] of [["L", 1], ["R", -1]] as const) {
        const [hx, hy, hz] = (["x", "y", "z"] as const).map((k) => { const c = `hand${S}${k}` as const, own = this.s.get(c)!, said = this.talk.get(c)!, keep = 1 - taken[S]; return { x: body[c], v: own.v * keep + said.v * say, left: (own.target - own.x) * keep + (said.target - said.x) * say }; }) as [Going, Going, Going];
        // a hand that is doing something is held firmer than one that hangs
        const firm = 1 - 0.55 * smooth(0.1, 0.4, Math.hypot(hx.x, hy.x, hz.x));
        const to = (k: string, target: number) => { this.arm.get(k + S)!.target = target; }, a = (k: string) => this.arm.get(k + S)!.x * life;
        to("bowX", 0.095 * Math.tanh(Math.abs(hy.v) / 1.1)); to("bowY", 0.045 * Math.tanh(Math.abs(hz.v) / 0.8)); to("bowZ", 0.075 * Math.tanh(Math.abs(hx.v) / 0.8));
        to("swingX", soft(side * rolled * 0.09, 0.08) * firm); to("swingY", soft(-rose * 0.2, 0.07) * firm); to("swingZ", soft(side * turned * 0.08 - tipped * 0.05, 0.08) * firm);
        to("lead", clamp(1.8 * hy.left + 1.2 * hx.left, -0.5, 0.5));
        body[`hand${S}x`] += a("bowX") + a("swingX"); body[`hand${S}y`] += a("bowY") + a("swingY"); body[`hand${S}z`] += a("bowZ") + a("swingZ");
        body[`elbow${S}`] += a("lead");
      }
      for (const s of this.arm.values()) advance(s, dt);
      for (const c of DRAGGED) body[c] += this.drag.get(c)!.x;
      for (const s of this.drag.values()) advance(s, dt);
    }

    // a pose counts his corners from the smile he wears, his face from a level mouth
    face.cornerUpL = fromLevel(face.cornerUpL); face.cornerUpR = fromLevel(face.cornerUpR);

    // his mouth talks, and the smile it gives up goes on in his cheeks and under his eyes
    if (this.voiceOn > 0.01) {
      const on = this.voiceOn, grin = { L: Math.max(0, face.cornerUpL), R: Math.max(0, face.cornerUpR) };
      for (const [c, s] of this.voice) face[c as "jaw"] = face[c as "jaw"] * (1 - on * (1 - SPOKEN[c as "jaw"])) + s.x * on;
      for (const S of ["L", "R"] as const) { face[`cheek${S}`] += grin[S] * 0.2 * on; face[`lidLow${S}`] += grin[S] * 0.12 * on; }
      const jaw = this.voice.get("jaw")!.x;
      body.headX -= jaw * 0.03 * on * life; body.chestX -= jaw * 0.015 * on * life;
    }
    for (const [c, s] of this.accents) {
      if (!FACE.has(c)) body[c as "headX"] += s.x * life;
      // a brow that is already high marks a word by dipping
      else face[c as "jaw"] += c.startsWith("browP") || !c.startsWith("brow") || s.x < 0 ? s.x : s.x * (1 - 1.7 * smooth(0.45, 0.9, face[c as "jaw"]));
    }

    if (awake && !still && this.blinkFrom === null && t >= this.blinkAt) { if (this.winking()) this.blinkAt = t + 0.3; else this.blinkFrom = t; }
    if (this.blinkFrom !== null) {
      const { close, hold, open } = BLINK[this.blinkKind], shut = this.shutBy(0), late = this.shutBy(0.004);
      face.lidUpL += (1 - face.lidUpL) * shut; face.lidUpR += (1 - face.lidUpR) * late;
      // over a grin the lids meet in the middle, because an upper lid coming down alone looks tipsy
      if (t - this.blinkFrom < 0.02) this.blinkGrin = smooth(0.15, 0.4, face.jaw) * smooth(0.2, 0.6, Math.max(face.cornerUpL, face.cheekL - 0.3));
      face.lidLowL += clamp(0.9 - face.lidLowL, 0, 0.8) * shut * this.blinkGrin; face.lidLowR += clamp(0.9 - face.lidLowR, 0, 0.8) * late * this.blinkGrin;
      face.browMidL -= shut * 0.09; face.browMidR -= late * 0.09; face.cheekL += shut * 0.06; face.cheekR += late * 0.06;
      if (still || t - this.blinkFrom > close + hold + open + 0.004) {
        this.blinkFrom = null;
        if (!this.blinkTwice && this.rand() < 0.16) { this.blinkTwice = true; this.blinkAt = t + 0.06; } else { this.blinkTwice = false; this.nextBlink(); }
      }
    }
    return { face, body };
  }

  private readonly drag = new Map<Channel, Spring>(DRAGGED.map((c) => [c, c.startsWith("curl") ? spring(c.startsWith("curl2") ? 3.4 : c.startsWith("curl3") ? 2.9 : 4, 0.5, TOP_SPEED.trail) : spring(c.startsWith("finTop") ? 2.2 : 2.5, 0.3, TOP_SPEED.drag)]));
  private pull(c: (typeof DRAGGED)[number], to: number) { this.drag.get(c)!.target = 0.2 * Math.tanh(to / 0.2); }
  private readonly arm = new Map<string, Spring>((["L", "R"] as const).flatMap((S) => Object.entries(ARM).map(([k, [hz, damping, top]]) => [k + S, spring(hz, damping, top)] as [string, Spring])));
}

/** What an arm adds by itself, with the speed and damping of each: the bow of a path, the swing after his body, and the elbow going first. */
const ARM: Record<string, readonly [hz: number, damping: number, top?: number]> = { bowX: [6, 1], bowY: [6, 1], bowZ: [6, 1], swingX: [1.7, 0.3], swingY: [2.1, 0.35], swingZ: [1.6, 0.3], lead: [6.5, 0.75, 1.5] };
/** Where a hand is, how fast it is going and how far it has left to go, whether the feeling or the talking moves it. */
type Going = { x: number; v: number; left: number };
/** Grows with what is asked and levels off at `most`. */
const soft = (x: number, most: number) => most * Math.tanh(x / most);

const DRAGGED = ["finTopL", "finTopR", "finMidL", "finMidR", "finLowL", "finLowR", "finSweepL", "finSweepR", "crest", "curlL", "curl2L", "curl3L", "curlR", "curl2R", "curl3R"] as const;

function scaled(p: Pose, k: number): Pose {
  const out: Pose = {};
  for (const c in p) out[c as Channel] = p[c as Channel]! * k;
  return out;
}

/** What a pose wants from a channel. His other fingers do what the first one does, unless the pose says otherwise. */
function asked(p: Pose, c: Channel): number {
  return p[c] ?? (c.startsWith("curl") && c.length === 6 ? p[`curl${c[5]}` as Channel] ?? 0 : 0);
}

function clamp(x: number, a: number, b: number) { return x < a ? a : x > b ? b : x; }

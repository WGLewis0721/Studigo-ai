# Runtime decision

Decided 2026-12-22, after the [reconciliation](RECONCILIATION.md) and before any code depends on it.

## Decision

**One 3D character, one behaviour package, and a thin adapter for each platform.**

1. **Shared asset.** One Studigo authored in Blender and exported as a single glTF binary: mesh, bones, facial shapes, textures and named cosmetic anchors.
2. **Shared behaviour.** A TypeScript package with no DOM, no React and no rendering in it. It takes events, touch, gaze, speech and cosmetics, and returns the pose for this moment. Every facial region has its own spring, delay and target.
3. **Adapters.** Each platform loads the asset, applies the pose and draws it. Web uses three.js. The planned Expo client and the games use the adapters described below.
4. **Fallback.** The WebP companion that is live today stays for devices without WebGL, for data-saving mode, and for when the flag is off.

Rive is not used. This is not presented as one component that runs everywhere: what is shared is the asset, the behaviour and the contract.

## Comparison

| Question | Rive | Blender to glTF, shared | Separate engine rigs |
|---|---|---|---|
| Can brows, each lid, cheeks, corners, muzzle, mouth and jaw move on their own? | Only by redrawing the face as many meshes. The existing rig swaps whole-face patches. | Yes. The local facial rig proved it with 48 separate skin shapes plus lid, brow, tongue and jaw controls. | Yes, but built again for each engine |
| Can the head turn? | Faked with offsets, fails past about 15 degrees | Yes, any angle | Depends on the engine |
| Web | Good runtime | three.js, loaded only when he appears. Size is measured when it is built. | Same as shared |
| Expo and React Native | Good native runtime | three.js on `expo-gl`. Workable, needs proof on real devices. | A second character to maintain |
| Games (Phaser 3) | Canvas texture per frame | Same three.js view drawn into a Phaser texture, or an atlas baked from the asset | Sprite sheets that drift from the original |
| Lip sync | Viseme states | Viseme weights on lips, corners, jaw and tongue | Built again for each engine |
| Cosmetics | New art for every angle and mask | A mesh on an anchor, correct from every angle | New art for each engine |
| Cost on a low-end tablet | Lowest | One skinned mesh of about 31,000 triangles, reducible. Budget below. | Varies |
| Authoring with the tools here | Needs the Rive editor by hand, and free-plan exports show a splash screen | Blender 5.2 headless, repeatable scripts | Most work |
| Same identity everywhere | One flat view | One character | Hard to guarantee |

The first two rows decide it. The standard asks for regions that move separately and a head that turns, and only a real 3D face gives both without drawing him again for every angle.

### What this costs, and how it is contained

- **Weight.** three.js and the asset must never delay a lesson. Both load after the page is interactive, and only when the companion is visible. Target: asset at most 3 MB, compressed renderer at most 200 KB (both are targets, not measurements), no change to page LCP.
- **Speed.** Target 60 frames per second on a mid-range phone and at least 30 on a low-end tablet. Device pixel ratio is capped at 2, drawing pauses when he is hidden or off-screen, and rate drops when he is idle. If the frame time stays above 33 ms he falls back to the still WebP pose.
- **Native risk.** Many shapes on one mesh use WebGL 2 array textures, and support in `expo-gl` has to be proved on real hardware. The adapter plan therefore includes applying shapes on the CPU, which is affordable because facial shapes touch only the head.

## The contract

One interface is used by rooms, the native client and games. The package that implements it is the only place that decides how he reacts.

```ts
type Emotion =
  | "neutral" | "happiness" | "curiosity" | "excitement"
  | "concern" | "thoughtfulness" | "contentment" | "sleepy";

/** Sent only after the software that owns the result has saved it. */
type LearningEvent =
  | { name: "correct" | "correctFast" | "wrong" | "blindspot" | "comeback" }
  | { name: "cardGood" | "cardMiss" | "setDone" | "missionComplete" }
  | { name: "hintOpened" | "sessionReturn" }
  | { name: "stall"; level: 1 | 2 };

/** Sent only by the ledger that verifies achievements. */
type AchievementEvent = { name: "achievement"; id: string; tier: "small" | "big" };

/** The game decides what happened. He only reacts. */
type GameEvent = { name: "gameStart" | "gameHit" | "gameMiss" | "gameWin" | "gameOver" };

/** Points run from -1 to 1 across his bounding box, x to the right, y up. */
type TouchInput =
  | { kind: "poke" | "pet" | "hold"; x: number; y: number }
  | { kind: "drag"; dx: number; dy: number }
  | { kind: "release" };

type SpeechTrack = {
  id: string;
  /** Seconds from the start of the audio. */
  visemes: { at: number; shape: Viseme; weight: number }[];
  duration: number;
  /** Position of the audio in seconds. The audio is the clock, not the frame count. */
  clock: () => number;
};

type CosmeticSlot = "eyes" | "head" | "neck" | "body" | "tail";
type Cosmetics = Partial<Record<CosmeticSlot, string>>;

type Placement = "window" | "seat" | "question" | "stage" | "game";
type MotionLevel = "full" | "calm" | "still";

interface CharacterInterface {
  event(event: LearningEvent | AchievementEvent | GameEvent): void;
  touch(input: TouchInput): void;
  look(target: { x: number; y: number } | null): void;
  thinking(on: boolean): void;
  say(track: SpeechTrack): () => void;
  setCosmetics(cosmetics: Cosmetics): void;
  setPlacement(placement: Placement): void;
  setMotion(level: MotionLevel): void;

  /** Read-only: for tests, captions and adapters. */
  state(): CharacterState;
  /** Advances time and returns the pose an adapter applies. */
  update(dt: number): Pose;
  dispose(): void;
}

type CharacterState = {
  emotion: Emotion;
  intensity: number;
  activity: "idle" | "reacting" | "thinking" | "speaking" | "lean" | "sleep";
  mood: "bright" | "steady" | "cozy";
  streak: number;
  cosmetics: Cosmetics;
  placement: Placement;
  motion: MotionLevel;
};
```

`Pose` holds named weights for facial shapes and rotations for bones. The names are part of the asset, and a test checks that every name the package can output exists in the glTF file.

### Events

| Event | Where it comes from today | Reaction |
|---|---|---|
| `correct` | main | Quick bright smile. Grows at a streak of 3 and 5, which the package counts for itself. |
| `correctFast` | proposed in #268 | Same as `correct`. Speed is not praised, because speed pressure hurts young learners. |
| `comeback` | PR #296: the student beats a question missed before | Surprise, then his proudest smile. The strongest reaction to a single answer. |
| `wrong` | main | A flicker of concern, then curiosity about the question. Never sadness, never at the student. |
| `blindspot` | main | Curious lean toward the question |
| `cardGood`, `cardMiss` | main | Small nod. Kind, interested look. |
| `setDone`, `missionComplete` | main, proposed in #268 | Celebration |
| `hintOpened` | proposed in #268 | Interested nod toward the hint |
| `stall` 1 and 2 | proposed in #268 | Thinks along with the student, then looks at the hint if there is one |
| `sessionReturn` | proposed in #268 | Happy greeting. No points and no mention of time away. |
| `achievement` | the achievement ledger, not built by this track | Celebration sized by tier |

### Rules that hold on every platform

- He reacts only after the result is saved. He never writes mastery, grades, progress or rewards, and never calls the network.
- A reaction starts moving within 100 ms and never blocks a control.
- Every reaction starts from the pose he is in. Nothing jumps.
- A mistake never lowers his mood, and he never teases a student about one.
- Growth and rewards come only from verified achievements. The point table in #268, which also pays for wrong answers and for returning, is not carried over.
- `calm` keeps the face and removes jumps and large moves. `still` shows expressions without motion. The device's reduced-motion setting starts him at `calm` or lower.

## Where he appears

| Placement | Size | Use |
|---|---|---|
| `window` | 116 by 138 px, scalable | The floating companion of today |
| `seat` | header size | When no corner is free |
| `question` | in the page, part of the layout | **New, see below** |
| `stage` | large | Celebration and greeting |
| `game` | set by the game | Drawn by the game's own adapter |

### The in-page question place

On phones his floating window covered quiz questions and answer buttons. PR #296 makes him step aside for the whole question and react as a still figure inside the feedback card. That is safe, but he goes missing at the moment he matters most.

The animated version needs a place that belongs to the page:

- It takes part in layout, so it cannot cover anything. It is not positioned over content.
- At 320 and 390 px he sits in a band above the question, 96 to 112 px tall, in the same row as the question number or the line he is saying. At 320 px the question text keeps the full width below him.
- The space is reserved before he loads, so nothing shifts.
- He looks down at the question while it is being read, glances toward an answer when it is chosen, and reacts in place when the result is saved. The feedback card opens below without moving him.
- If the band and the question do not fit above the first answer without scrolling, the band shrinks to 64 px and shows his face only.
- One drawing surface moves between `window` and `question`, so he is never on the page twice.

The files involved, `engine.ts` and `math-question.css`, belong to PR #296. The place is built after that merges.

## What each adapter has to do

**Web (this track).** Lazy-loaded three.js view in `apps/web`, behind `STUDIGO_COMPANION_3D`. Uses today's docking, quiet rules and preferences without changes.

**Expo and React Native (when that client exists).** Use the behaviour package as it is. Draw with three.js on `expo-gl`. Prove shapes, skinning and textures on one older iPad and one low-end Android tablet first. If array textures are missing, apply shapes on the CPU. Map haptics to `touch`. Drive speech from the audio player's position.

**Games (Phaser 3).** Two routes with the same contract: a live view drawn into a Phaser texture when he is a character on screen, or an atlas baked from this same asset by script when he is small or there are many sprites. Atlases are never drawn by hand, so he cannot drift. Moon Keep and Core Clash are not changed by this track.

## What would change this decision

- The face gate cannot be passed with this asset.
- Real devices cannot hold 30 frames per second after the measures above.

# The runtime

Decided 2026-12-22, after the [reconciliation](../_archive/reconciliation.md) and before any code depends on it. Amended the same day while building the face, see [Amendments](#amendments).

## Decision

**One 3D character, one behaviour package, and a thin adapter for each platform.**

1. **Shared asset.** One Studigo, built by script from the approved mesh: a standard skinned glTF for the body, and a small face file that says how far each facial handle reaches.
2. **Shared behaviour.** A TypeScript package with no DOM, no React and no rendering in it. It takes events, touch, gaze, speech and cosmetics, and returns the pose for this moment. Every facial region has its own spring, delay and target. The same package turns a facial pose into geometry on the CPU, so a face is identical on every platform.
3. **Adapters.** Each platform loads the asset and gives the package a WebGL 2 context to draw in. Web, the planned Expo client and the games all have one.
4. **Fallback.** The WebP companion that is live today stays for devices without WebGL, for data-saving mode, and for when the flag is off.

Rive is not used. This is not presented as one component that runs everywhere: what is shared is the asset, the behaviour and the contract.

## Comparison

| Question | Rive | Blender to glTF, shared | Separate engine rigs |
|---|---|---|---|
| Can brows, each lid, cheeks, corners, muzzle, mouth and jaw move on their own? | Only by redrawing the face as many meshes. The existing rig swaps whole-face patches. | Yes. The local facial rig proved it with 48 separate skin shapes plus lid, brow, tongue and jaw controls. | Yes, but built again for each engine |
| Can the head turn? | Faked with offsets, fails past about 15 degrees | Yes, any angle | Depends on the engine |
| Web | Good runtime | Plain WebGL 2, loaded only when he appears | Same as shared |
| Expo and React Native | Good native runtime | The same drawing code on `expo-gl`. Workable, needs proof on real devices. | A second character to maintain |
| Games (Phaser 3) | Canvas texture per frame | The same view drawn into a Phaser texture, or an atlas baked from the asset | Sprite sheets that drift from the original |
| Lip sync | Viseme states | Viseme weights on lips, corners, jaw and tongue | Built again for each engine |
| Cosmetics | New art for every angle and mask | A mesh on an anchor, correct from every angle | New art for each engine |
| Cost on a low-end tablet | Lowest | One skinned mesh of about 29,000 triangles and a face of 15,000. Budget below. | Varies |
| Authoring with the tools here | Needs the Rive editor by hand, and free-plan exports show a splash screen | Blender 5.2 headless, repeatable scripts | Most work |
| Same identity everywhere | One flat view | One character | Hard to guarantee |

The first two rows decide it. The standard asks for regions that move separately and a head that turns, and only a real 3D face gives both without drawing him again for every angle.

### What this costs, and how it is contained

- **Weight.** He must never delay a lesson. Everything loads after the page is interactive, and only when the companion is visible. Budget: asset at most 3 MB, compressed renderer at most 200 KB, no change to page LCP. Measured on 2026-12-22: asset 1.25 MB (about 0.8 MB compressed), and 20 KB of compressed code for behaviour, face and renderer together.
- **Speed.** Target 60 frames per second on a mid-range phone and at least 30 on a low-end tablet. Device pixel ratio is capped at 2, drawing pauses when he is hidden or off-screen, and rate drops when he is idle. If the frame time stays above 33 ms he falls back to the still WebP pose.
- **Native risk.** `expo-gl` has to be proved on real hardware. The renderer uses only plain vertex buffers, three 2D pictures, one shadow picture and uniform arrays, and no array textures or extensions, which keeps that risk small.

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
  /** Shows a feeling on request, for scripted moments and tests. */
  feel(emotion: Emotion, intensity?: number): void;
  say(track: SpeechTrack): () => void;
  setCosmetics(cosmetics: Cosmetics): void;
  setPlacement(placement: Placement): void;
  setMotion(level: MotionLevel): void;

  /** Read-only: for tests, captions and adapters. */
  state(): CharacterState;
  /** Advances time and returns the pose an adapter applies. */
  update(dt: number): CharacterPose;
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

`CharacterPose` holds 37 facial controls and the body controls. `FaceSolver` turns the first into geometry and `RigPose` turns the second into bone rotations. Tests check that the bones in the package and in the glTF file are the same, and that every control stays valid across its range.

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

The files involved are `engine.ts` and `math-question.css`. PR #296, which changed both, has merged, so nothing holds this place back.

## What each adapter has to do

**Web (this track).** Lazy-loaded view in `apps/web`, behind `STUDIGO_COMPANION_3D`. Uses today's docking, quiet rules and preferences without changes.

**Expo and React Native (when that client exists).** Use the behaviour package as it is. Give `CharacterView` the context from `expo-gl`, and decode the three body pictures with the platform's image loader. Prove skinning, the texture and the frame rate on one older iPad and one low-end Android tablet first. Map haptics to `touch`. Drive speech from the audio player's position.

**Games (Phaser 3).** Two routes with the same contract: a live view drawn into a Phaser texture when he is a character on screen, or an atlas baked from this same asset by script when he is small or there are many sprites. Atlases are never drawn by hand, so he cannot drift. Moon Keep and Core Clash are not changed by this track.

## What would change this decision

- The face gate cannot be passed with this asset.
- Real devices cannot hold 30 frames per second after the measures above.

## Amendments

### 2026-12-22: facial geometry is solved on the CPU, not stored as shapes in the glTF

The first plan stored facial shapes in the glTF file and blended them on the graphics card. Building the face showed why that repeats the old stiffness. Blended shapes move every point in a straight line, so lids cut through the eyeball halfway through a blink, and lips slide instead of rolling. polish-v1 needed corrective shapes for exactly this and still looked stiff.

The face now works on handles. Thirty-three handles move the skin, each with a smooth reach of its own. Lids are rebuilt around the eyeball every frame, brows sit on the moving forehead, and teeth and tongue follow the lips. A lid cannot enter the eye because it is defined by its distance from it.

The cost is that a game engine cannot play the face from the glTF file alone. It needs this package, or an atlas baked by it. The body still plays anywhere.

### 2026-12-22: plain WebGL 2 instead of three.js

He needs four small shaders and one draw loop. Writing those directly takes 20 KB compressed with all of his behaviour included, where three.js alone is several times that. It also accepts any WebGL 2 context, so web, `expo-gl` and a Phaser texture use the same lines instead of three integrations. The cost is that this track maintains its own small glTF reader and renderer (`glb.ts` and `view.ts`).

### 2026-12-24: five more feelings, and listening

Added to the contract by the stage that builds them, not before:

- `Emotion` gains `proud`, `surprised`, `attentive`, `encouraging` and `annoyed` (always playful, always ends in a smile). Stage 03.
- `comeback` becomes surprised, then proud. `stall` becomes attentive, then encouraging. `hintOpened` becomes attentive. Stage 03.
- `TouchInput` gains `part`: `head`, `belly`, `ear` or `tail`. The adapter finds the part, the package decides what it means. Stage 04.
- `working(on)`: the student is reading, typing or answering, so he keeps to breathing, blinking and looking. `setPlacement` also takes the side the work is on, so he knows where to peek. Stage 02.
- `listening(on)`: he attends while the student speaks. It carries no sound and no words. Stage 05.

- `state().line` is what he would say with this reaction, and `state().voice` is the latest thing he wants to be heard: one of his recorded lines, or a chirp worked out in code. `VoicePlayer` plays it and moves his mouth to it. `readAloud` moves his mouth to a voice that only reports which word it is on. Stage 05.

What he says and how often lives in `packages/character/src/personality.ts`, so every platform gets the same Studigo.

The `window` place grows from 116 by 138 px into the card in [in-app look](in-app-look.md), and `question` is a band above the work on every screen too narrow for the card. Stage 06.

### 2026-12-24: prerecorded clips, considered and not used

William asked whether a set of clips from Kling or Seedance would serve better than the live character.

| Question | Prerecorded clips | Live 3D character |
|---|---|---|
| Does he look like the film? | Yes, it is the same kind of source | Close. Eleven of twelve faces pass a strict score beside it after two rounds of fixes, up from six. The reviewer who was asked saw no reason to replace the model |
| Reacts within 100 ms? | Only by cutting to a new clip, which is a jump. A smooth change has to wait for the clip to end | Yes, from any pose |
| Looks at the pointer, the question or the student? | No, unless each direction is another clip | Yes |
| Speaks live Coach answers? | No. The words are not known in advance | Yes, his mouth follows the voice |
| Wears what the student earned? | Every outfit means making every clip again | One mesh on an anchor |
| Size of what he can do today | About 68 clips of 4 seconds: 23 MB in one outfit | 1.25 MB in every outfit |
| Works on iPhone, iPad and in games? | Two files for each clip, because Safari and Chrome need different transparent video. Neither tool was found to make transparent video itself, so each clip also needs cutting out | One model |
| Same dragon every time? | Each clip is generated separately and can drift | Always the same model |

The 68 are 47 versions of his reactions, 10 idle habits, 5 stances, and sleep, wake, lean, think, listen and work. Size is measured from the approved film at 640 px, about 85 KB a second.

Cost does not decide it. One attempt at 68 clips is about $23 with Kling 3.0 and about $155 with Seedance 2.5 at 1080p, at December 2026 reseller prices.

Goal 1 asks for "not a static character playing predefined animations". That is a description of the clip route.

### 2026-12-24: a richer picture, still without a library

William asked for the quality of a big-budget game character. All drawing code moved to `shaders.ts`, and the model file now carries three pictures.

| Picture | Holds | Who can use it |
|---|---|---|
| Colour, 2048 px | Skin, fins, cloth dye | Any glTF viewer |
| Relief, 1024 px | Height in red, roughness in green, metal in blue | Any glTF viewer for roughness and metal. Height is ours |
| Thread, 1024 by 512 | The distance to the edge of the embroidery on the vest | Only our renderer. Elsewhere he wears a plain teal vest |

The flame, its light, the woven cloth, the lens of the eye and the shadows are worked out while drawing and are only in our renderer too. A game that loads the plain glTF file gets a simpler Studigo, so games should use the view or an atlas baked from it.

The asset is now 1.86 MB of the 3 MB allowed. On a laptop with built-in Intel Iris Xe graphics a frame takes 9 to 12 ms in the sizes the app uses. Phones and tablets have not been measured. `surface.py` and `embroidery.py` build the pictures, and `build.py` runs them in order.

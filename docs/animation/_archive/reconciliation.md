# Animation reconciliation

Archived 2026-12-24. It records why each earlier attempt was kept, mined or dropped. The rules it set now live in [identity](../_shared/identity.md) and [motion](../_shared/motion.md).

Every place Studigo's animation has been built, opened and judged against the acceptance standard on 2026-12-22. The verdict for each source is keep, harvest or drop. The status of the track is in [CONTEXT.md](../CONTEXT.md), and what follows from this is in [runtime](../_shared/runtime.md).

## The standard

William's acceptance standard, in short: Studigo is one curious, playful young orange dragon, not an illustration cycling through poses. His eyes, lids, brows, cheeks, muzzle, mouth, jaw, head, arms, torso and tail coordinate with anticipation, weight, overlap and follow-through. The face comes first. He reacts promptly to touch, voice, learning events, achievements and games, blends from the pose he is in, and stays the same character with the same cosmetics on every platform. A render that works is not the bar.

## Approved identity reference

![Approved reference frames](../_shared/images/identity-reference.jpg)

The reference is the approved Higgsfield film `studigo-character-concept.mp4` (V1): 1440 by 1440, 24 fps, 289 frames, sha256 `a34b444e…232a37`. It lives outside the repository in the character lab folder. Frame numbers start at 0.

| Emotion | Frames | Why these |
|---|---|---|
| Neutral | 3 | Square to camera, eyes open, mouth closed. The 3D mesh was generated from this frame, so it also lines up with the mesh. |
| Curiosity | 36, 60, 108 | One brow higher than the other, wide eyes, gaze leading the head, mouth barely parted |
| Thoughtfulness | 205, 216 | Eyes to the side, level closed mouth, brows uneven and still |
| Happiness | 72, 276 | Raised cheeks, open smile with small rounded teeth, warm eyes |
| Excitement | 249, 264 | The widest eyes in the film, the highest brows, jaw dropped with the tongue visible |
| Contentment (extra) | 145 | Eyes shut, cheeks pushing up into the lids |
| Concern | none in the film | The approved production drawing `apps/web/public/mascot/companion/support.webp`: inner brows up and together, small tight smile, head tilted |

What makes him himself, read from those frames: saturated warm orange skin with soft shading; large round eyes, dark brown iris, amber glow at the bottom, one strong highlight at the top; a dark upper lash line with a fan of lashes at the outer corner; slim soft brows that taper at both ends; a short rounded muzzle; cream feather-like ear fins with carved grooves and brown rims; one central horn; a teal vest with gold embroidery; a cream plated belly; a tail ending in a flame.

The two later films (V2 floating dock, V3 fixed strip) show him at interface size and are approved for scale and staging, not for identity detail.

`Studigo - Game\studigo-assets` holds an older design: scaled skin, blue eyes, different horns. It must not be used for identity. The turnarounds are useful only for how the back and profile are organised.

## Verdicts

| Source | What exists | Against the standard | Verdict |
|---|---|---|---|
| Main: `apps/web/components/companion` | 13 WebP poses swapped by class, CSS lids, docking, quiet rules, idle and sleep timers | Fails. Poses cut from one to the next, the face is part of the drawing. The behaviour around him (docking, never covering controls, reduced motion, never touching mastery) is sound. | **Keep** the shell and the WebP poses as the fallback. **Replace** the figure. |
| PR #268, `feat/studigo-v2` | WebGL warp of the approved drawing, crossfaded gesture drawings, 14 recorded voice lines, lip sync, seven outfits, mood meter, growth | Fails as a character. One drawing is bent, gestures ghost while they crossfade, and the head cannot turn. Its rules and audio are the best in any source. Growth pays points for wrong answers and for simply returning, which breaks the rule that rewards come only from verified achievement. | **Harvest** the event contract, mood meter, stall timer, voice planner, mouth driver, recorded lines and outfit art. **Drop** the warp rig, the drawings and the growth points. |
| `feat/studigo-animation-v2`, PR #271 | Rive rig (515 KB) with feathered face patches, viseme chart, idle and touch scripts | Fails. An emotion replaces the whole face as one mask, so brows, lids and cheeks cannot have their own timing. The body hardly moves. Blinks ghost. Files exported from the free plan show a splash screen. | **Harvest** the viseme chart and the `face-worried` drawing as a second concern reference. **Drop** the rig. |
| `feat/studigo-companion-next` | A measured study of V1's motion | The only source that says in numbers what good motion is | **Keep** the numbers as timing targets (below). |
| `feat/studigo-v2-phase4-animation-foundation`, `docs/lc-fable-handoff` | Plans, handoffs and evidence | No motion of its own | **Drop**. Nothing here is missing from #268 or #164. |
| `lc/03-event-contract` | Five extra learning events with placeholder reactions | The events are right, the reactions are placeholders | **Harvest** the events. |
| `lc/04-mood-meter` | Pure mood functions with tests | Meets the rule that a mistake never lowers mood | **Harvest**, in the later form found in #268. |
| PR #164 | 21 documents: expressiveness plan, event list, two approved homes on the page | Useful intent, partly out of date | **Harvest** the child-safety guards and the two homes. Close it when the interface has merged. |
| Local `polish-v1` | 289-frame 3D performance of V1 | Rejected by William as stiff. Confirmed on inspection, see below. | **Drop** the performance. Its frames stay as the "before" column in the face gate. |
| Local `facial-rig` and `smile-pass` | The same character with separate controls for brows, lids, cheeks, corners, muzzle and jaw, exported to glTF | The only source where facial regions move independently. The mesh under it is the weakest likeness of all the 3D sources, there is no concern, and there is no body rig. | **Harvest** the control list, the corrective shapes it found necessary and its timing. **Drop** the mesh. |
| Two unused meshes: `av2-3d/studigo.glb` (standing) and `av2-3d/studigo-apose.glb` (arms free, 24-bone body skeleton) | Made from the approved neutral frame with Higgsfield's Meshy model on 2026-11-21, about 31,000 triangles each. Set aside as "evaluation only" because they had no facial rig. | Closest likeness of any 3D source: carved ear fins with brown rims, a round muzzle, a plated belly. The eyes are painted on and the mouth does not open. | **Keep** the arms-free mesh as the base. It is the character we animate. |
| Local head checkpoint, `native-head` v1 to v5 | Hand-built head sculpts | Failed their own first gate: bulging eyes, no lids, wire smile | **Drop**. |
| `character-lab` V3, V4 and V5 | V3 and V4 cut a mouth and eyes into the standing mesh above. V5 was built from nothing. | None passed a face review. V4 shows what to avoid: a hard-edged mouth cut across the whole face, small pupils, lid edges with corners, torn fin texture. | **Drop**. |

![The approved film beside each 3D mesh, same light and lens](evidence/base-mesh-comparison.jpg)

![Rive rig states](evidence/rive-v2-behaviour.jpg)

## Why the polished performance reads as stiff

It tracks the film's head turns and jaw openings, and it is still stiff. Looking at `polish-v1` beside the film:

1. **The face changes as a unit.** Brows, lids and mouth start and stop close to the same frame. In the film the eyes move first, the lids follow, the brows arrive next, and the cheeks and corners settle last.
2. **There is no rebound.** Keys ease in and out and then stop. The film overshoots and settles in about half a second.
3. **Holds are frozen.** The film never holds a face still: the gaze shifts, lids drift, corners soften.
4. **Asymmetry is rare.** Curiosity in the film is one brow up, a head tilt and a crooked mouth.
5. **The finish works against it.** Thick, shiny brows read as stickers, and boxy lid outlines draw attention to the join instead of the eye.

![Latest local rig beside the film](evidence/rig-smile-pass-vs-v1.jpg)

The picture above shows the latest local rig (centre and right) beside V1 frame 249 (left). Moving to the arms-free mesh fixes the fins and the likeness of the muzzle. Everything else in this table still has to be built on it before any motion can pass:

| Region | Now | Needed |
|---|---|---|
| Eyes | Wide pale iris ring, flat white, no lash line | Dark iris with a low amber glow, large pupil, one strong highlight, shaded white, dark upper lash line and lashes |
| Brows | Thick floating strips with a sheen | Slim, soft, matte, tapered at both ends, following the skin |
| Lids | Boxy outline when shut, visible outer lower join | Rounded lids that blend into the cheek |
| Skin | Pale, pinkish and waxy | Saturated warm orange with soft light falloff |
| Fins and crest | Smooth | Carved grooves, crisp tips, brown rims (already on the new base) |
| Mouth | Pulled wide toward the cheeks | Shorter and rounder, with small rounded teeth |
| Expressions | No concern | Inner brows up and together, lower lids up, small tight mouth |
| Body | Head and jaw bones only | Arms, torso, legs (skeleton already on the new base) and tail, after the face passes |

## Timing targets kept from the V1 study

| Motion | Measured in V1 |
|---|---|
| Blink | about 0.4 s closed to open in total |
| Head turn | 0.2 to 0.5 s out, 1.0 to 1.3 s back |
| Anticipation | opposite direction, about 20 percent of the travel, for 0.15 to 0.25 s |
| Fins, flame and tail | half cycles of 0.4 to 0.5 s that fade over about 1.5 s |
| Jump | 0.2 s crouch, apex 0.4 s after takeoff, 0.5 s settle |
| Idle | never still: 3 to 5 px of drift at 1440 px |

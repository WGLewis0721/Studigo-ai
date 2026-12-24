# How he moves

## Order

Eyes, then lids, then brows, then head, then chest. Cheeks and mouth corners settle last. Fins, tail and flame trail behind all of it. The right side answers slightly after the left. The starting numbers are in `packages/character/src/emotions.ts`, one line for each region.

## Timing

Measured in the approved film (V1) unless another source is named.

| Motion | Time |
|---|---|
| Slow blink | About 0.4 s from open to open |
| Quick blink | About 0.28 s |
| Head turn | 0.2 to 0.5 s out, 1.0 to 1.3 s back |
| Anticipation | The other way first, about a fifth of the travel, for 0.15 to 0.25 s |
| Fins, flame and tail | Swing for 0.4 to 0.5 s each way, fading over about 1.5 s |
| Jump | 0.2 s crouch, highest 0.4 s after takeoff, 0.5 s to settle |
| Idle drift | Never still: 3 to 5 px at 1440 px |
| Being poked | Moves on the frame of the touch, eyes shut for about a third of a second, looks back at about half a second, done in about one (Talking Tom, "The History of Pokes") |

## Rules

- **A touch moves him at once.** The push comes first, the feeling follows. Anticipation belongs to things he decides to do, not to things done to him.
- **Pushes add up.** A second poke lands while he is still recovering from the first, and he goes further.
- **Look, then turn.** A small look moves only the eyes. A large one moves the head too, and usually gets a blink on the way.
- **The eyes jump, they do not slide.** Few and meaningful. Too many looks nervous.
- **Fins speak.** Up is alert, back and down is worried or tired, one up is curious. At dock size they are read before the brows.
- **Hold with life.** A held face still breathes, looks about and softens.
- **Layers, not clips.** Breath, blink, gaze, drift and tail always run. Feelings and gestures play over them and start from wherever he is.
- **Vary the gap and the size**, not only the order.
- **Weight.** Feet stay planted unless he jumps. The hips lead, and the arms and tail arrive later.

## Checklist for each performance

Thomas and Johnston's twelve principles. Mark what applies, with the time in the clip.

- [ ] Staging: reads without sound and leaves the controls clear
- [ ] Anticipation
- [ ] Squash and stretch, keeping his volume
- [ ] Follow-through and overlap
- [ ] Slow in and slow out
- [ ] Arcs
- [ ] Secondary action that supports the feeling
- [ ] Timing that fits the feeling
- [ ] Exaggeration: restrained in idle, bigger in reactions
- [ ] Solid drawing: nothing detaches, creases or passes through him
- [ ] Appeal
- [ ] Pose to pose for actions, continuous for breath and flame

## Sources

- The V1 motion study: [REFERENCE_MOTION_STUDY.md](https://github.com/WGLewis0721/Studigo-ai/blob/feat/studigo-companion-next/docs/animation-v2/REFERENCE_MOTION_STUDY.md)
- William's craft brief of 2026-11-21: [TAKEOVER.md](https://github.com/WGLewis0721/Studigo-ai/blob/feat/studigo-companion-next/docs/animation-v2/TAKEOVER.md)
- Layered idles and varied fidgets: [AnimSchool, Breathing Life into Idle Animations](https://blog.animschool.edu/2024/06/14/breathing-life-into-idle-animations/)
- Blinks and eye darts: [Bloop Animation](https://www.bloopanimation.com/blinking-animation/), [Animation Apprentice](https://www.animationapprentice.org/blog/how-to-animate-eye-darts.html)
- Touch reactions, studied for timing only: [Talking Tom, The History of Pokes](https://www.youtube.com/watch?v=dYHa5N0t6rM)

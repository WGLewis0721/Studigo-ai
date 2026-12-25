# How he is scored

Judge the clip at full speed first, then the stills. Compare with the film frames named in the performance. Score what is on screen, not what the code meant to do.

## Every face and movement

| Line | 5 | 3 | 1 |
|---|---|---|---|
| Identity | Could be a frame from the film | Clearly him, with a wrong detail | A different character |
| Regions | Eyes, lids, brows, cheeks and mouth each have their own timing | Some move together | The face changes as one mask |
| Readable | Named at a glance, at dock size | Needs a second look | Could be two feelings |
| Motion | Anticipates, overshoots and settles, and the hold stays alive | Smooth but even | Snaps, floats or freezes |
| Deformation | Soft skin from every angle | A visible crease or pinch | Tearing, holes, or parts passing through each other |
| Better than before | Clearly better than the earlier version | About the same | Worse |

**Passes at 4 or more on every line**, from the front and from three-quarter view.

## The blind test

A reviewer who has not seen this project gets unlabeled stills or silent clips and says what he feels. They must name every one. Close synonyms count. "Happy" for excitement does not.

## The idle test

One 30-second clip and one 60-second clip, shown full body and at dock size.

- No loop to spot, and no habit seen twice in 60 seconds.
- No part of him gains more than 60% of its speed in one frame. `scripts/character/idle.mjs` measures it over three minutes.
- The eyes start every head turn.
- He is never frozen, and never so busy that he would pull a student off the page.
- Every rubric line scores 4 or more.

## Every reaction

- Starts moving within 100 ms.
- Can be interrupted at any moment. 50 random sequences with no snap.
- Under a tenth of either hand is ever inside him.
- Settles back by himself.

## If it fails

Say what failed on the first line of `check.md`, fix it, and look again. If the same thing fails three times, stop tuning. Change the model, the rig or the renderer, and log why.

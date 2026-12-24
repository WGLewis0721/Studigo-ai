# 01_face: five faces that match the film

One job: happiness, curiosity, excitement, concern and thoughtfulness, good enough to stand beside the film.

## Inputs

- Reference (every run): `../../_shared/rubric.md`
- Reference (every run): `../../_shared/identity.md`
- Reference (every run): `../../_shared/motion.md`
- Reference (every run): `../../performances/happiness/CONTEXT.md`, `../../performances/curiosity/CONTEXT.md`, `../../performances/excitement/CONTEXT.md`, `../../performances/concern/CONTEXT.md`, `../../performances/thoughtfulness/CONTEXT.md`

Code: `packages/character/src/{emotions,face,view}.ts` and `scripts/character/`, on the branch `animation/face-gate`.

Do NOT load: `../../_archive/`, the other eight performances, personality, or anything in the web app.

## Process

1. Run the package tests. Stop if they fail.
2. Record each emotion for at least 2 seconds, from the front and from three-quarter view, with the shipped renderer.
3. Build the comparison sheets: the film, the earlier `polish-v1`, and the new frames.
4. Run the timing and contact reports.
5. Score every line of the rubric from the clips.
6. Fix the lowest score first, then go back to 1.
7. When every score is 4 or more, run the blind test.

## Outputs

- One sheet for each emotion, the timing report and the scores -> `output/`
- `check.md` -> `output/`

## Check

A reviewer agent that knows nothing about the project names all five feelings from unlabeled stills. Its answers go in `output/check.md`, first line `pass` or `fail: <why>`.

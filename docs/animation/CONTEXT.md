# The stages

Make the face right, then make him idle, then widen what he can feel and do, then put him in the app and everywhere else.

| Stage | Job | Passes when | State |
|---|---|---|---|
| [01_face](stages/01_face/CONTEXT.md) | Five core emotions | All five score 4 or more on every line of the [rubric](_shared/rubric.md), and a blind reviewer names all five | Open. Blind test passed, concern still to clear the score |
| `02_idle` | Alive with nobody touching him | The idle test in the [rubric](_shared/rubric.md) | Waiting |
| `03_expressions` | The other eight faces | Same rubric, at film size and at dock size | Waiting |
| `04_personality` | Attitude, touch and body acting | Reacts within 100 ms, survives 50 random interruptions, and a blind reviewer calls him curious, playful and warm | Waiting |
| `05_voice` | Speaking and listening | Mouth within 80 ms of the sound | Waiting |
| `06_app` | The dock, the seat, phones and Home | A signed-in run at 320, 390, 820 and 1440 px, covering no control | Waiting |
| `07_growth` | Outfits and growing up | Same outfit after signing in somewhere else | Waiting, needs the reward ledger |
| `08_everywhere` | iPhone, iPad and game adapters | One scene drawn by all three adapters matches | Waiting |

A stage is done when its `output/check.md` starts with `pass`. If that file and the table disagree, the file is right and the table needs fixing.

## Where the code is

| Part | Path | Holds |
|---|---|---|
| Character | `packages/character/` | Every feeling, movement and rule about how he reacts. No web or React code |
| Model | `assets/character/`, `apps/web/public/mascot/character/` | The source model, and the two built files a browser loads |
| Build and checks | `scripts/character/` | Builds the model, records clips, and measures timing and contact |
| Web app | `apps/web/components/companion/` | The window, docking and fallback drawings |

The first three are on the branch `animation/face-gate` and join `main` when stage 01 passes.

## How the work runs

- Clips, renders and tests run on GitHub Actions, not on William's computer.
- One pull request for each stage, behind `STUDIGO_COMPANION_3D`, which is off in production.
- No video is committed. Review sheets are pictures. Films are named by file and SHA-256 in [identity](_shared/identity.md).

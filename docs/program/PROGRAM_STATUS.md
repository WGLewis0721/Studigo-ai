# Program status

The running record of the Studigo engineering program. Updated in every PR. After any context compaction, re-read this file before continuing.

Related: [baseline](BASELINE.md), [flags](FLAGS.md), [spend log](SPEND_LOG.md).

## Current slice

Slice A: Coach teaches math from uploaded material. The engine is merged (#274). The Coach integration and its interface are on `feat/math-coach` (#275), behind `STUDIGO_MATH_COACH`.

Slice B: reading math out of a student's own files. It is on `feat/math-from-documents` (#285), stacked on #275, behind `STUDIGO_DOCUMENT_MATH`. What Studigo can and cannot read is listed in [SUPPORTED_FORMATS.md](SUPPORTED_FORMATS.md).

Track D (animation) runs in its own branches under `animation/`. Its workspace, stages and record are in `docs/animation/`. Start at `docs/animation/AGENTS.md`.

Slice C: Guided Learn from the first topic to the last. It is on `feat/guided-learn-journey` (#286), stacked on #285, behind `STUDIGO_GUIDED_JOURNEY`. Two repairs that came out of it were live faults, so they went to `main` first (#287).

Slice E, part 1: practice that remembers. It is on `feat/practice-memory` (#296), stacked on #286, behind `STUDIGO_SMART_PRACTICE`.

Slice E, part 2: one learner profile. It is on `feat/learner-profile` (#299), stacked on #296, behind `STUDIGO_LEARNER_PROFILE`.

Slice E, part 3: the grown-up area. It is on `feat/grown-ups`, behind `STUDIGO_GROWN_UPS`. No migration.

Slice E, part 4: the child's side as a game. Home is Studigo's island, a class is a trail of topics, and a lesson or a quiz fills the screen. It is on `feat/play-first`, behind `STUDIGO_PLAY_FIRST`. No migration. The closet, finds and outfits wait on `feat/play-closet` for the rewards ledger (#300) and for gear that sits on his body in 3D.

Slice E, the learning loop: a map of which topics build on which, a small recall network, and one rule for what comes next. It is on `feat/learning-loop`, behind `STUDIGO_LEARNING_LOOP`. No migration. The network is trained on simulated students until there are real records.

The family plan: one class free, and a subscription that opens every class. It is on `feat/family-membership`, behind `STUDIGO_FAMILY_PLAN`. **Held:** it needs a migration in production, a price, and payment accounts, all of which are William's. Before it is switched on, the five-day beta deletion has to end, or a free family would lose its class.

## Next slice

The rest of slice E, in order: customization and the ledger, the personalized companion, then the native client.

## North star

William, 2026-12-21: "a fully animated and expressive study companion with attitude and personality that compliments a fully capable and child focused interface to facilitate education and curriculum reinforcement." He also asked for poorly written or conflicting material to be revised, not worked around.

What that means for every slice:

- The student is a child. Copy is short, concrete and kind, and a wrong answer is met with a next step, never a verdict on the student.
- Studigo has a voice of his own: playful and curious, never mocking.
- Learning behavior exposes events the companion can react to. It does not wait for the animation track.

## Standing rules for the run

- Build only in worktrees made from `origin/main`, under `Studigo - Learn\worktrees\`. Existing checkouts, their uncommitted files, the older worktrees and the local `char/*` branches are read-only.
- Production is read-only. No migrations, seeds or data changes against hosted Supabase. No Vercel production setting changes.
- Vercel previews share the production database: use them only signed out. All flows that write data run on local Supabase.
- Learner-facing work ships behind a program flag that is off in production ([FLAGS.md](FLAGS.md)).
- A PR that needs a migration stays open with the label `needs-prod-migration` and is listed below.
- A PR merges only when CI is green, its acceptance scenario has recorded evidence, and no data, RLS or migration risk is open.
- Animation changes stay out of math and learning PRs. Visual acceptance, not a passing build, is the bar for animation.

## Local evidence stack

- `supabase start -x realtime,edge-runtime,imgproxy,supavisor,logflare,vector,studio,postgres-meta,mailpit` (config in `supabase/config.toml`, project id `studigo-local`).
- `node scripts/program/local-stack.mjs migrate` applies `supabase/migrations` in file-name order. The CLI's own runner is off because two files share the version `20261015010000`, which its migration table rejects.
- `node scripts/program/local-stack.mjs env` writes `apps/web/.env.local` for the local stack. `node scripts/program/local-stack.mjs seed` creates two test students and stores their generated passwords in the untracked `.program-local/test-accounts.json`. All three commands refuse any non-local Supabase URL.
- Model access: Vercel AI Gateway with the project OIDC token, passed to the `env` command as `PROGRAM_GATEWAY_TOKEN`. The token expires after 12 hours. **Not available yet**, see Blockers.
- Evidence lives in `docs/program/evidence/<slice>/`.
- **Where it runs.** The development PC does not have the memory to run Docker, Supabase and Next.js together, so the same stack runs on a GitHub Actions runner: `.github/workflows/program-evidence.yml`. It uses a throwaway local Supabase, synthetic files, seeded test students and no secrets. The screenshots and the full transcript are kept as artifacts.
- **Which model it uses.** `scripts/program/model-standin.mjs` stands in for the hosted model until a credential is available: hashed embeddings, and a small open model through Ollama for the rest. It proves that uploads, topics, routing and saved evidence work. It proves nothing about the production model's wording. The math Coach makes no model call, so its replies are the real ones. Slice B's run has no language model at all: its photo readings are written by hand in `fixtures/math/scripted-answers.json`, so photo accuracy is still unmeasured.

## Merged PRs

| PR | What |
|---|---|
| #272 | `actions/setup-node` 6 |
| #93 | mammoth 1.13.0: closes a high-severity advisory in DOCX parsing and turns CI on `main` green again |
| #269 | Next.js 16.4.6: closes seven moderate advisories |
| #273 | Program baseline, status record and local evidence stack |
| #265, #267 | GitHub Actions `upload-artifact` 7 and `pnpm/action-setup` 5 |
| #96 | `@supabase/supabase-js` 2.117.2 |
| #276 | Long quizzes, 20-question practice sets and long study guides no longer stop at 1,200 tokens and fail. This was live in production |
| #89, #90, #92 | Python and npm dependency updates |
| #277, #288 | `actions/checkout` 7 in every workflow, React and TypeScript updates that move together, and Dependabot stops proposing versions this repo cannot use |
| #278, #280, #284 | pytest, markdown-it-py and mammoth updates |
| #287 | Two live faults in Guided Learn: a changed or short page locked a student out of every other topic, and a question could offer a heading or a second true answer as an option |
| #274 | `packages/math`, the deterministic math engine |
| #298 | A live fault: a chat a student had already seen could vanish on reload |
| #297 | Animation reconciliation and the runtime decision, by the animation session |
| #289, #291, #292 | Python dependency updates for `services/retrieval` |
| #275 | The math Coach. Off in production |
| #285 | Reading math from a student's files. Off in production |

## Closed PRs

| PR | Why |
|---|---|
| #60, #61, #62 | Already in `main`: 0 commits ahead |
| #95 | `@types/node` 26 does not match the Node 22 engine |
| #201, #202 | Superseded by the current `AGENTS.md` and `ENGINEERING.md` |
| #86 | Replaced by #277 |
| #290 | scipy 1.18 needs numpy 2, and the lock file pins numpy 1.26 |
| #87, #88, #91, #94, #279, #281, #282, #283 | Version bumps this repo cannot use yet, or already covered |
| #145, #149, #151, #152, #196, #237 | Phase 3 work that later merges replaced. Each has a comment naming what replaced it |

## Open PRs from this run

- #286: Guided Learn through a whole guide.
- #296: practice that remembers, stacked on #286.
- #299: one learner profile, stacked on #296.
- #300: things to win for Studigo, and the ledger the games will share. **Held:** production needs `20261222130000_reward_ledger.sql` first.
- Companion memory, stacked on #299.
- #50 is a game plan. It is labeled `games` and left open.

## Blockers

- **Live model calls.** The only model credential on this machine, the Vercel OIDC token, expired on 2026-09-12, and the Vercel CLI is signed out, so it cannot be refreshed. Slices are built so that correctness never depends on a model. Evidence that needs real model output is marked as missing until the token is refreshed.

## Waiting on William

- **Production has no database.** On 2026-12-22 the Supabase project "Studigo" was paused (`INACTIVE`), so nobody can sign in, although `/login` still loads. Restore it in the Supabase dashboard. The program does not touch production data, so it was left as it is.
- Run `vercel login` on this machine, so the program can refresh the model token.
- Two migration files share the version `20261015010000` (`learn_mission_cursor` and `release_finished_ai_holds`). The Supabase CLI cannot apply both. Renaming one needs a check of what production has recorded, so it is left alone.
- Give Vercel previews their own Supabase project or branch. Until then no signed-in testing can happen on a preview.
- Before a large rollout of the guided journey: an index on `learn_mission_receipts (owner_id, room_id, created_at)`. The journey reads a student's own receipts, which is fast for a few classes and slow for many. It needs a migration, so it is not in the slice.
- Physical iPhone, iPad and real Safari checks for the companion and the native app (list to be filled in by those slices).

## Outcome status

| # | Outcome | Before the run | Now |
|---|---|---|---|
| 1 | Mathematics engine | Single-digit arithmetic pictures | Merged (`packages/math`). Coach and uploads use it (merged, off in production). Practice does too (in review) |
| 2 | Document processing | Text, OCR and provenance; math is flat text | Fractions, powers, problem numbers and worksheet tables survive in PDFs, Word files and slides. Doubtful photo readings are marked and confirmed (merged, off in production) |
| 3 | AI Coach | Pending-question Coach without math verdicts | Checks math line by line and names the first slip (merged, off in production) |
| 4 | Guided Learn | Learn mission; no verified end-to-end run | One journey through a guide, with the exact place saved and a handoff to Practice (in review, off in production) |
| 5 | Assessment | Quiz, flashcards, tests; retention adaptivity unverified | Missed and guessed questions come back after a break, with new numbers when they are math. Math questions are written and graded by the engine (in review, off in production) |
| 6 | Learner intelligence | Assisted versus independent in the reducer | One profile keeps help, independent work, memory and transfer apart, and every screen reads it. Progress shows stamps a student earned (in review, off in production) |
| 7 | 3D companion | Posed drawings in production; several unmerged tracks | Unchanged |
| 8 | Personalized companion | Per-room Coach preferences only | Uses the name a student gave him, remembers where they left off, and shows, changes or wipes everything he keeps (in review, off in production) |
| 9 | Customization and progression | Not built | Unchanged |
| 10 | Games | Out of scope | Out of scope |
| 11 | Ecosystem ledger | Not built | Unchanged |
| 12 | Native client | Not built | Unchanged |

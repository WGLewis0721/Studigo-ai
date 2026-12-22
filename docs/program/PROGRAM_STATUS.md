# Program status

The running record of the Studigo engineering program. Updated in every PR. After any context compaction, re-read this file before continuing.

Related: [baseline](BASELINE.md), [flags](FLAGS.md), [spend log](SPEND_LOG.md).

## Current slice

Slice A: Coach teaches math from uploaded material (branch `feat/math-engine`). The exact-arithmetic package `packages/math` comes first, then its Coach integration.

Track D (animation) runs in parallel in its own session and worktree (branch `animation/reconciliation`). Its record is `docs/animation/STATUS.md`.

## Next slice

Slice B: document interpretation for slice A's inputs.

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

- `supabase start -x realtime,edge-runtime,imgproxy,supavisor,logflare,vector,studio,postgres-meta` (config in `supabase/config.toml`, project id `studigo-local`).
- `node scripts/program/local-stack.mjs migrate` applies `supabase/migrations` in file-name order. The CLI's own runner is off because two files share the version `20261015010000`, which its migration table rejects.
- `node scripts/program/local-stack.mjs env` writes `apps/web/.env.local` for the local stack. `node scripts/program/local-stack.mjs seed` creates two test students and stores their generated passwords in the untracked `.program-local/test-accounts.json`. All three commands refuse any non-local Supabase URL.
- Model access: Vercel AI Gateway with the project OIDC token, passed to the `env` command as `PROGRAM_GATEWAY_TOKEN`. The token expires after 12 hours. **Not available yet**, see Blockers.
- Evidence lives in `docs/program/evidence/<slice>/`.

## Merged PRs

| PR | What |
|---|---|
| #272 | `actions/setup-node` 6 |
| #93 | mammoth 1.13.0: closes a high-severity advisory in DOCX parsing and turns CI on `main` green again |
| #269 | Next.js 16.4.6: closes seven moderate advisories |
| #273 | Program baseline, status record and local evidence stack |
| #265, #267 | GitHub Actions `upload-artifact` 7 and `pnpm/action-setup` 5 |
| #96 | `@supabase/supabase-js` 2.117.2 |

## Closed PRs

| PR | Why |
|---|---|
| #60, #61, #62 | Already in `main`: 0 commits ahead |
| #95 | `@types/node` 26 does not match the Node 22 engine |
| #201, #202 | Superseded by the current `AGENTS.md` and `ENGINEERING.md` |

## Open PRs from this run

- `packages/math`, the deterministic math engine (this PR). It is a pure package that nothing calls yet.

- `fix/long-answers`: long quizzes, 20-question practice sets and long study guides were cut off at 1,200 tokens and failed. Live in production, so it lands on its own without a flag.

## Blockers

- **Live model calls.** The only model credential on this machine, the Vercel OIDC token, expired on 2026-09-12, and the Vercel CLI is signed out, so it cannot be refreshed. Slices are built so that correctness never depends on a model. Evidence that needs real model output is marked as missing until the token is refreshed.

## Waiting on William

- Run `vercel login` on this machine, so the program can refresh the model token.
- Two migration files share the version `20261015010000` (`learn_mission_cursor` and `release_finished_ai_holds`). The Supabase CLI cannot apply both. Renaming one needs a check of what production has recorded, so it is left alone.
- Give Vercel previews their own Supabase project or branch. Until then no signed-in testing can happen on a preview.
- Physical iPhone, iPad and real Safari checks for the companion and the native app (list to be filled in by those slices).

## Outcome status

| # | Outcome | Before the run | Now |
|---|---|---|---|
| 1 | Mathematics engine | Single-digit arithmetic pictures | Engine built and tested (`packages/math`). Students do not see it until its Coach integration lands |
| 2 | Document processing | Text, OCR and provenance; math is flat text | Unchanged |
| 3 | AI Coach | Pending-question Coach without math verdicts | Unchanged |
| 4 | Guided Learn | Learn mission; no verified end-to-end run | Unchanged |
| 5 | Assessment | Quiz, flashcards, tests; retention adaptivity unverified | Unchanged |
| 6 | Learner intelligence | Assisted versus independent in the reducer | Unchanged |
| 7 | 3D companion | Posed drawings in production; several unmerged tracks | Unchanged |
| 8 | Personalized companion | Per-user Coach preferences only | Unchanged |
| 9 | Customization and progression | Not built | Unchanged |
| 10 | Games | Out of scope | Out of scope |
| 11 | Ecosystem ledger | Not built | Unchanged |
| 12 | Native client | Not built | Unchanged |

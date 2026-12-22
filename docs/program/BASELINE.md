# Studigo program baseline

Surveyed 2026-12-21 against `origin/main` at `9999063` (#270). This file records what existed before the program run started. It is evidence, not an engineering overview: the live system map stays in `ENGINEERING.md`.

A capability counts as "works for students" only if a signed-in student can use it in the deployed app. Documentation, prototypes and passing mock tests are listed separately.

## Outcome table

| # | Outcome | Works for students | Prototype or research | Broken or limited | Not built | Evidence |
|---|---|---|---|---|---|---|
| 1 | Mathematics engine | Arithmetic pictures only: single-digit `a + b` and `a/b + c/d`, and column-step animations | Design contract with phases M1 to M3 | The parser is two regexes over single digits. Floating-point `answer` field | Parser, exact arithmetic, linear solver, step verification, error diagnosis, verified practice generation | `apps/web/lib/math-model.ts:13-14`, `apps/web/lib/math-combo.ts`, `docs/research/coach-math/README.md` |
| 2 | Document processing | Upload, text extraction, OCR, chunking and page or slide provenance | Planned durable worker and Canonical Studigo Document (`ENGINEERING.md`, "Current important gaps") | Ingestion runs inside the request. Equations, tables and worksheet problems come out as flat text | Math detection, recognition confidence, student confirmation, a statement of supported formats | `packages/documents/src/extract.ts`, `source-blocks.ts`, `packages/ai/src/ocr.ts`, `apps/web/lib/ingest.ts` |
| 3 | AI Coach | Pending-question state machine, Show me / Coach me / Challenge me, explanation levels, language guard, durable `coach_state` | None | No math-aware difficulty detection. Feedback on math is model-phrased with no engine verdict | A math encounter (problem, steps, hints, retry) | `packages/ai/src/coach.ts`, `apps/web/lib/coach-router.ts:288`, `supabase/migrations/20260923010000_coach_state.sql` |
| 4 | Guided Learn | Learn mission with varied checks (#266) and a room-wide mission cursor | #203 (flag and mission contracts) and #205 (deterministic `LearningMissionPlan`), both stacked on the stale `guided-learn` branch; #154 | #215 (reader overflow, meaningless prompts, double Continue) is unmerged and conflicts. One room-wide cursor: per-topic resume is not claimed | A verified first-to-last lesson run, durable pause and resume, and a handoff into practice | `docs/GUIDED_LEARN_ENGINEERING_PLAN.md`, `supabase/migrations/20261015010000_learn_mission_cursor.sql`, `docs/ux/STUDIGO_CROSS_DEVICE_VISUAL_UNIFICATION_PLAN.md:80` |
| 5 | Assessment | Quiz, flashcards, practice tests with topic scope, review and print reports (#258 to #260) | Advisory BKT, Elo and scheduler | Adaptivity to retention is unverified | Retention-responsive selection, redundancy checks, engine-verified math items | `apps/web/app/api/quiz`, `flashcards`, `practice-tests`, `packages/mastery` |
| 6 | Learner intelligence | The reducer separates revealed and scaffolded work from independent work | `packages/mastery` (advisory, synthetic evals) | None found | Retention and transfer as distinct evidence | `packages/learning/src/reducer.ts:78`, `:120`, `evals/ml` |
| 7 | 3D companion | Posed WebP drawings in a draggable window | See "Animation sources" below | Production art is static poses | An accepted 3D face, body motion, a runtime decision, one character interface | `apps/web/components/companion/`, `apps/web/public/mascot/companion/` |
| 8 | Personalized companion | Coach preferences persist per user. Companion preferences persist per device | None | Companion preferences are in localStorage, so they do not follow the student | Memory of preferences and prior interactions | `apps/web/lib/coach-preferences-store.ts`, `apps/web/lib/companion-prefs.ts` |
| 9 | Customization and progression | Nothing | #268: seven outfits and growth stages | #268 awards points for every committed learning event, not for verified achievements, and stores state client-side | Server-owned ownership and equipped appearance | PR #268 body |
| 10 | Moon Keep and Core Clash | Out of scope for this run | `prototypes/moon-road/`, `Studigo - Game\studigo-core-clash` | Not assessed | Not assessed | `AGENTS.md` "Game toolchain" |
| 11 | Ecosystem ledger | Nothing | None | None | A shared achievement and cosmetic ledger and its contract for the games | No table or package exists |
| 12 | Native iPhone and iPad app | Nothing | An untracked `create-expo-app` scaffold (Expo SDK 57), and a release plan | The scaffold has no Studigo code | Everything | `Studigo - Lab\Studigo-ai\studigo-learn\package.json`, `docs/APP_STORE_RELEASE_PLAN.md` |

## Animation sources to reconcile

None of these has been judged against the animation acceptance standard yet. Track D does that before choosing a runtime.

| Source | What it is | State |
|---|---|---|
| `main` | Posed WebP drawings with CSS motion | In production |
| PR #268, `claude/studigo-living-companion-upgrade-ee0706` | WebGL rig over the approved 2D drawing, Benji voice with lip sync, outfits, growth stages, calm mode. 109 commits, 311 files | Open, conflicts with `main`, owner sign-off and device checks open. A 2D hybrid, not a 3D character |
| `feat/studigo-animation-v2` | Rive rig with a face library and a viseme input. 152 commits, 439 files | Unmerged. Its own after-action notes exist (`docs/animation-v2/AFTER_ACTION_2026-11-21.md`) |
| `feat/studigo-companion-next` | Docs migrated from the archived v2 branch, plus a frame-by-frame motion study of the approved Higgsfield films | Unmerged, 2 commits |
| `feat/studigo-v2-phase4-animation-foundation`, `docs/lc-fable-handoff` | Living Companion planning and human handoff documents | Unmerged, docs only |
| `lc/03-event-contract`, `lc/04-mood-meter` | Companion event names and a pure session mood meter | Unmerged, small |
| PR #164 | Approved living-companion implementation plan | Draft, docs only |
| Local `char/studigo-native-codex`, `studigo-performance/polish-v1` | The 289-frame facial polish (24 fps, 12 s). Blender source, GLB, five presets (Neutral, Curious, Contented, Thoughtful, Joyful), correctives, a three-way comparison film | Confirmed as the facial polish that was judged too stiff. No concern expression exists |
| Local `studigo-native-head-checkpoint` | Native head sculpts v1 to v5 | Its own report says Gate A failed |
| Local `char/studigo-3d-lab`, `character-lab/` | Earlier 3D lab work | Not yet inspected |
| `Studigo - Game\studigo-assets` | Twelve reference images (poses, design board, profile) | Which are the approved Higgsfield references is not yet confirmed |

## What a merge to `main` triggers

- **Vercel deploys production.** The `studigo-ai` project builds every pushed branch through its Git integration, and `main` is the production branch.
- **Nothing applies database migrations.** `.github/workflows/ci.yml` only installs, audits, lints, typechecks, tests and builds. Migrations reach the hosted project by hand. Code merged ahead of its migration would therefore run in production against a schema that lacks it.
- **CI** also runs on every pull request.

Two further facts shape how evidence is collected:

- **Vercel previews use the production Supabase project.** `NEXT_PUBLIC_SUPABASE_URL`, the anon key and the service-role key are set for both the production and preview targets. A signed-in preview session reads and writes real student data. The program uses previews only for signed-out and static checks.
- **No usable model credential exists on this machine.** There is no OpenAI key. The one credential, a Vercel OIDC token for AI Gateway, expired on 2026-09-12, and refreshing it needs `vercel login`.

## PR triage decisions

There were 34 open PRs on 2026-12-21, not 20.

| PRs | Decision | Reason |
|---|---|---|
| #269 Next.js 16.4.6 | Update and land | #270 moved `main` to 16.4.1, which still carries seven moderate advisories patched in 16.4.5 |
| #272, #267, #265, #86 (GitHub Actions) | Merge when CI passes | Workflow-only changes |
| #93 mammoth 1.13 | Update and land first | It fixes a high-severity advisory in DOCX parsing that has turned CI red on `main` |
| #96, #94, #92 (npm) | Merge when CI passes after a rebase | Minor and patch bumps |
| #95 `@types/node` 26 | Close | The engine is Node 22 |
| #87 to #91 (pip, `services/retrieval`) | Merge if the install check passes, otherwise close | The service is a local prototype, not production |
| #60, #61, #62 (Sol stack) | Close as already merged | All three branches are 0 commits ahead of `main` |
| #203, #205, #215, #154 | Mine in slice C, then close with a link to the replacement | Useful Guided Learn work on stale bases (422 to 602 commits behind) |
| #145, #149, #151, #152, #196, #237 (Phase 3) | Compare with `main`, harvest anything still missing, then close | 178 to 610 commits behind. The V1 to V6 releases shipped most of this |
| #201, #202 (agent notes) | Close | 532 commits behind, and `AGENTS.md` has since been rewritten |
| #164, #268 | Handle in track D | Animation reconciliation. Neither is merged just because it builds |
| #50 Moon Keep roadmap | Label `games`, leave open | Games are out of scope |

## Implementation order

1. This baseline and the local evidence stack.
2. PR triage.
3. Slice A: Coach teaches math from uploaded material.
4. Slice B: document interpretation for A's inputs.
5. Slice C: Guided Learn end to end.
6. Slice E in dependency order: assessment (5), learner intelligence (6), customization with the ledger (9 and 11), personalized companion (8), native client (12).

Track D (animation) runs in parallel in its own worktree and PRs.

The order follows dependency. Assessment needs engine-verified items from A. Learner intelligence needs A's assisted and independent evidence and near-transfer items. The ledger needs verified achievements from learner intelligence. The companion's progression needs the ledger. The native client consumes all of it through server-owned state.

## First build slice

Slice A. A seeded student uploads a synthetic linear-equations worksheet, asks Coach about one problem, has the reading confirmed, enters steps that contain a distribution slip, is told which step first went wrong and why, retries, and then gets a related problem whose answer the engine has verified. An unsupported problem such as `x² = 9` gets a plain statement that it is unsupported.

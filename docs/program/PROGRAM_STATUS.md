# Program status

The running record of the Studigo engineering program. Updated in every PR. After any context compaction, re-read this file before continuing.

Related: [baseline](BASELINE.md), [flags](FLAGS.md), [spend log](SPEND_LOG.md).

## Current slice

Everything below is on `main` and off in production unless it says otherwise. [FLAGS.md](FLAGS.md) says what each switch does.

| Slice | What | Where it stands |
|---|---|---|
| A | Coach teaches math line by line, answers a student's own question first, and gives a clue before an answer | Merged (#274, #275, #315, #317) |
| B | Math read out of a student's own files. What he can read: [SUPPORTED_FORMATS.md](SUPPORTED_FORMATS.md) | Merged (#285) |
| C | Guided Learn from the first topic to the last | Merged (#286, #287) |
| E | Practice that remembers, one learner profile, companion memory, one rule for what comes next | Merged (#296, #299, #301, #310) |
| E | The grown-up area: a report, a plan that fits the week, a study pack for no internet | Merged (#308) |
| E | The child's side as a game: Home, class map, bag, lesson, quiz | Merged (#309, #313, #314). Asking Studigo as a talk (#316), the practice test at the gate (#319), a math lesson he works with the student (#323), the wall of finds (#325) and his closet (#326) land on the animation branch and reach `main` with #307 |
| E | Things to win, and the ledger the games will share | Gems, finds and the closet are worked out from saved answers and need no migration. The permanent ledger the games will read is held: #300 needs a production migration |
| Paid plan | One free class, and a family plan that opens the rest | Held: #311 needs a production migration, prices and store accounts |
| F | The iPhone and iPad app: everything a child does on the website's game view, the parents' side, a study pack that opens with no internet, and deleting the account | #330, stacked on #307 (it holds what #328 and #329 began). Played end to end as a web page; simulators in the "iPhone and iPad app" workflow. Nothing is sold in it yet |
| D | Animation. Its record is in `docs/animation/`; start at `docs/animation/AGENTS.md` | #307 is open until William has seen the face, the whole-body acting and the first gear on his body |

The family plan: one class free, and a subscription that opens every class. It is on `feat/family-membership`, behind `STUDIGO_FAMILY_PLAN`. **Held:** it needs a migration in production, a price, and payment accounts, all of which are William's. Before it is switched on, the five-day beta deletion has to end, or a free family would lose its class.

## Next slice

In order: the ledger as the permanent record of finds and gear (#300, held), more gear fitted to his body once William has seen the first piece, livelier waiting habits, then a second round of screen reviews.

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
- Model access: Vercel AI Gateway with the project OIDC token, which lasts 12 hours. William signed the Vercel CLI in on 2026-12-24, so real replies can be measured on the development PC. The runner still uses the stand-in below.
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
| #286 | Guided Learn runs through a whole guide. Off in production |
| #296 | Practice remembers what a student missed. Off in production |
| #299 | One learner profile: helped, alone, remembered, used somewhere new. Off in production |
| #301 | Studigo remembers what a student told him, and shows them all of it. Off in production |
| #306 | Animation workspace: goals, personality, idle and expressions |
| #308 | The grown-up area's report, plan and offline study pack. Off in production |
| #309 | The child's side as a game. Off in production |
| #310 | One next step on every screen: topic map, recall network and the rule that chooses. Off in production |
| #312 | A live fault: the room header's picker was unreadable on a tablet |
| #313 | The sample class has a page, so its first lesson opens |
| #314 | A live fault: a class with only the student's own pages had no topics |
| #315 | Coach answers a student's own question before asking one. Off in production |
| #317 | A clue first after a miss, off in production. Three live faults repaired with it: after about ten turns Coach no longer heard the latest messages, "another one" could repeat the same question, and something off topic was saved as a wrong answer |
| #320 | A live fault: quiz reasons talked about "the material" and "Excerpt 1" instead of the subject |
| #321 | A live fault: one topic without enough in its pages failed the whole test or quiz |
| #322 | A quiz reason ends where the page ends: a tail the page does not back up is dropped |
| #265 to #303 | The other Dependabot updates that passed: #293, #294, #295, #303 |

## Closed PRs

| PR | Why |
|---|---|
| #60, #61, #62 | Already in `main`: 0 commits ahead |
| #95 | `@types/node` 26 does not match the Node 22 engine |
| #201, #202 | Superseded by the current `AGENTS.md` and `ENGINEERING.md` |
| #86 | Replaced by #277 |
| #290 | scipy 1.18 needs numpy 2, and the lock file pins numpy 1.26 |
| #302, #305 | Versions the rest of `services/retrieval` cannot use yet |
| #154, #203, #205, #215 | Earlier Guided Learn work that #286 replaced. Each has a comment saying so |
| #87, #88, #91, #94, #279, #281, #282, #283 | Version bumps this repo cannot use yet, or already covered |
| #145, #149, #151, #152, #196, #237 | Phase 3 work that later merges replaced. Each has a comment naming what replaced it |

## Open PRs from this run

- #307: his 3D face and body, and the game view built on them: the talk, the practice test, the math lesson, the finds and the closet. Visual acceptance is the bar.
- #330: the iPhone and iPad app, stacked on #307.
- #300: things to win. **Held:** production needs `20261222130000_reward_ledger.sql` first.
- #311: the family plan. **Held:** production needs `20261224200000_family_membership.sql` first, and prices. Deleting an account does not end a paid renewal yet. That has to be added here before anyone can pay.
- #304: a version bump that waits for the packages it must move with.
- #268 and #164 close when #307 and what follows it replace them. #50 is a game plan. It is labeled `games` and left open.

## Blockers

- Nothing is stopping work that needs no production change. What only William can do is below.

## Waiting on William

- **Production has no database.** On 2026-12-22 the Supabase project "Studigo" was paused (`INACTIVE`), so nobody can sign in, although `/login` still loads. Restore it in the Supabase dashboard. The program does not touch production data, so it was left as it is.
- **The beta rule deletes every new account five days after sign-up.** End it before anyone pays.
- Apply the two held migrations, after settling the duplicate version below: the reward ledger (#300) and the family plan (#311). Then set `membership_settings.enforced`.
- The family plan needs a price, a Stripe account, App Store and RevenueCat accounts with their keys and webhook secrets, and a legal look at the renewal wording and children's privacy.
- The live site sends `microphone=()`, which blocks speaking an answer. Allowing it is a privacy decision.
- Two migration files share the version `20261015010000` (`learn_mission_cursor` and `release_finished_ai_holds`). The Supabase CLI cannot apply both. Renaming one needs a check of what production has recorded, so it is left alone.
- Give Vercel previews their own Supabase project or branch. Until then no signed-in testing can happen on a preview.
- Before a large rollout of the guided journey: an index on `learn_mission_receipts (owner_id, room_id, created_at)`. The journey reads a student's own receipts, which is fast for a few classes and slow for many. It needs a migration, so it is not in the slice.
- Physical iPhone, iPad and real Safari checks for the companion and the native app. The list is in `apps/mobile/README.md`.
- An Apple developer account, before the app can be put on a phone or in TestFlight. Google and Apple sign-in in the app need their own setup there too.

## Outcome status

| # | Outcome | Before the run | Now |
|---|---|---|---|
| 1 | Mathematics engine | Single-digit arithmetic pictures | `packages/math`. Coach, uploads and practice use it (merged, off in production) |
| 2 | Document processing | Text, OCR and provenance; math is flat text | Fractions, powers, problem numbers and worksheet tables survive in PDFs, Word files and slides. Doubtful photo readings are marked and confirmed (merged, off in production) |
| 3 | AI Coach | Pending-question Coach without math verdicts | Checks math line by line, names the first slip, and answers a student's own question first (merged, off in production). A miss gets a clue, then a clearer one, before the answer |
| 4 | Guided Learn | Learn mission; no verified end-to-end run | One journey through a guide, with the exact place saved and a handoff to Practice (merged, off in production) |
| 5 | Assessment | Quiz, flashcards, tests; retention adaptivity unverified | Missed and guessed questions come back after a break, with new numbers when they are math (merged, off in production). A whole practice test in the game view waits with #307 |
| 6 | Learner intelligence | Assisted versus independent in the reducer | One profile keeps help, independent work, memory and transfer apart. A topic map and a small recall network choose one next step (merged, off in production). The network is trained on simulated students until there are real records |
| 7 | 3D companion | Posed drawings in production; several unmerged tracks | A live 3D Studigo with a rebuilt mouth, expressions, idle and whole-body acting, in the app and in the game view (#307, open for William's eye) |
| 8 | Personalized companion | Per-room Coach preferences only | Uses the name a student gave him, remembers where they left off, and shows, changes or wipes everything he keeps (merged, off in production) |
| 9 | Customization and progression | Not built | Gems, finds and a closet from the learner profile, with 1,960 looks for one pair of goggles fitted to his body (#325, #326). One wearable piece so far; the other drawn items wait to be made solid |
| 10 | Games | Out of scope | Out of scope |
| 11 | Ecosystem ledger | Not built | Built with its contract for the games (#300, held for its migration) |
| 12 | Native client | Not built | An Expo app in `apps/mobile` on the same account, rules and saved learning (#330). It has sign-in, uploads, lessons, rounds, the practice test, asking Studigo, finds, the closet, the parents' side, an offline study pack, taking out a file, removing a class and deleting the account. Buying a plan in the app and TestFlight wait for William's accounts |

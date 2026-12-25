# Studigo Engineering Guide

> **Start here for technical work.** This file is the compact map of the live system for engineers, reviewers, and GenAI coding agents.
>
> Read this before opening the rest of the repository. Then load only the task-specific contract or code paths linked below.
>
> Broader planned engineering work is `implementation/ENGINEERING_PLAN.md` (workstreams L, E, P, M, G, O, S, H, W). For the document-learning reliability track, use one assigned card and the shared execution contract in `STUDIGO_CODEX_EXECUTION_PLAN.md`. Do not add competing plans, tours, or security checklists.

## System in one sentence

Studigo turns a learner's own course material into a source-grounded study companion where **probabilistic AI handles language and ambiguity while deterministic software owns authorization, source scope, progression, evidence, retries, and durable state**.

## Engineering thesis

Studigo is deliberately not a chatbot wrapper.

The core boundary is:

```text
PROBABILISTIC AI
- retrieve semantic relevance
- explain
- generate questions
- interpret free-form answers
- produce structured semantic evidence

DETERMINISTIC SOFTWARE
- authentication / authorization
- source ownership and scope
- challenge policy
- scaffold policy
- mastery/evidence transitions
- math correctness: answers, step checks, practice problems
- idempotency and retries
- transactions and replay
- release/security gates
```

The rule is simple:

> Use AI where ambiguity creates value. Keep deterministic authority where correctness must be reproducible.

## End-to-end path

```text
Learner upload
   ↓
private object storage
   ↓
extract / OCR / normalize
   ↓
chunks + page/slide provenance
   ↓
embeddings + pgvector
   ↓
room-scoped retrieval under RLS
   ↓
grounded model call
   ↓
structured explanation / question / semantic evaluation
   ↓
deterministic adaptive-learning decision
   ↓
durable learning event + transactional state
   ↓
progress / next challenge / rematch
```

The planned hardening path adds a durable ingestion worker and a Canonical Studigo Document between extraction and downstream retrieval/topic generation.

## Technology catalog

What is in the system today. This is a map of the tree, not a decision log.

| Piece | Where | Role now | Not this |
| --- | --- | --- | --- |
| **TypeScript, pnpm workspace** | repo root, `packages/*`, `apps/web` | Shared contracts for web, documents, AI, and learning | Untyped model payloads crossing those boundaries |
| **Next.js 16 / React** | `apps/web` | The web/PWA: UI, route handlers, streaming | The long-running job runner. Ingestion still runs inside the request |
| **Supabase Auth** | `apps/web/lib/auth.ts`, middleware | The session principal | The authorization check. RLS and scoped RPCs do that |
| **Postgres + RLS** | `supabase/migrations/` | Application data and the tenant boundary | A store service-role code may skip without its own scope check |
| **Supabase Storage** | document upload/download routes | Private originals, signed downloads | Public document hosting |
| **pgvector** | `match_study_chunks` in `supabase/migrations/002_core_loop.sql` | Room- and owner-scoped dense retrieval beside the rows RLS already protects | A second vector database. There is not one on the production path |
| **OpenAI-compatible client** | `packages/ai/src/client.ts` | Chat, OCR, structured generation, semantic grading, embeddings. Transports: direct, Vercel AI Gateway, Ollama for chat only. Embeddings stay 1536-d on direct or gateway | Progression, authorization, or mastery writes |
| **Deterministic director** | `packages/learning` | Challenge, scaffold, and progression from learner state. No model call | Prompt-owned progression |
| **Mastery math** | `packages/mastery` | BKT, Elo, and a scheduler as pure functions. Eval harness is `evals/ml`, synthetic data | The production mastery write. That stays with the director and learning events |
| **Math engine** | `packages/math` | Exact arithmetic (BigInt fractions), a bounded parser, a linear-equation solver, step-by-step checking of student work, and verified practice problems. Pure functions, no dependencies | A computer algebra system. Anything beyond arithmetic and one-variable linear equations returns "unsupported" |
| **Postgres functions / learning events** | `supabase/migrations/`, `apps/web/lib/learning/` | Idempotent, transactional evidence | Best-effort chat state |
| **Python retrieval service** | `services/retrieval/` | Local FAISS prototype. Uses LangChain splitters, Hugging Face embeddings, and unauthenticated room-ID endpoints | Production retrieval. ADR 001 keeps the TypeScript path until a matched benchmark says otherwise |
| **Tauri shell** | `apps/desktop` | Scaffold. Bundling is disabled | A shipped desktop app |
| **Expo / React Native** | `apps/mobile` | The iPhone and iPad app: native screens on the same account, rules and saved learning. Outside the pnpm workspace, with its own React and lock file. The release plan is `docs/APP_STORE_RELEASE_PLAN.md` | A second backend, or a place for progress, rules or keys of its own |

Course knowledge in production is retrieved from uploaded chunks. There is no fine-tuning job in the repo.

A new dependency or AI layer still has to beat the current path on a measured quality, cost, latency, safety, or maintainability gap. That rule is in `AGENTS.md`. It is not a request to write a rationale for the rows above.

## Repository map

| Concern | Start here | Purpose |
| --- | --- | --- |
| Product contract | `docs/PRODUCT.md` | What Studigo is allowed to be |
| Deep architecture | `docs/ARCHITECTURE.md` | Runtime/data boundaries and implementation details |
| Engineering plan | `implementation/ENGINEERING_PLAN.md` | What must be built/hardened next and why |
| Security readiness | `implementation/security-readiness/` | Reusable control matrix, audit, release gate |
| Web/PWA | `apps/web/` | UI, API routes, server orchestration |
| AI provider boundary | `packages/ai/src/client.ts` | Models, embeddings, provider transport, untrusted-input rules |
| Grounding/RAG | `packages/ai/src/grounding.ts`, `apps/web/lib/retrieval.ts` | Source-bound answers, citations, abstention, room-scoped retrieval |
| AI study generation/grading | `packages/ai/src/study.ts` | Structured questions, grading, Learn behavior |
| Coach protocol | `packages/ai/src/coach.ts` | Stateful Coach interaction protocol |
| Documents | `packages/documents/`, `apps/web/lib/ingest.ts` | Upload policy, parsing, OCR, chunking, ingestion. Rebuilds printed math from page geometry (`math-layout.ts`) and Office files (`office-math.ts`, `office-lists.ts`, `table-rows.ts`). What works and what does not: `docs/program/SUPPORTED_FORMATS.md` |
| Adaptive learning | `packages/learning/`, `apps/web/lib/learning/` | Deterministic challenge/scaffold/progression |
| Math correctness | `packages/math/` | The only authority on whether a math answer or step is right |
| Math in Coach | `apps/web/lib/math-coach.ts` (rules), `math-coach-turn.ts` (one turn), `math-coach-words.ts` (what Studigo says), `math-material.ts` (finding the problem on the student's pages) | Runs before the general Coach router. Confirms the reading, checks each line with `packages/math`, and records evidence through the same learning events. Makes no model call. Off in production until `STUDIGO_MATH_COACH=1` |
| Math in a lesson | `apps/web/lib/math-lesson.ts` (the two problems, their lines and the wrong options), `math-lesson-run.ts` (where the student is), `apps/web/app/api/learn/math/route.ts` | Makes new problems like one on the student's pages, never the printed one. The engine makes and checks every line and option. Saves nothing: a lesson is help, not evidence. Shares `STUDIGO_MATH_COACH` |
| Guided Learn | `apps/web/lib/learn-tap.ts` (questions from one passage), `learn-journey.ts` (order, passage choice, saved place), `learn-journey-store.ts`, `apps/web/app/api/learn/mission/route.ts` | A lesson moves through `learn_mission_cursors` by a database function. Finished topics and the exact question are read from its receipts. Code picks the passage and writes the questions. It never writes mastery. The journey is off in production until `STUDIGO_GUIDED_JOURNEY=1` |
| Quizzes and practice tests | `apps/web/lib/practice-plan.ts` (what comes back, and which topics need questions), `practice-build.ts` (builds the set), `math-practice.ts` (math questions, their answers and grading), `apps/web/app/api/quiz/route.ts`, `apps/web/app/api/practice-tests/route.ts` | Reads the attempts already in `quiz_attempts`; there is no second schedule. A question that comes back is a new row, because each row takes one attempt. `packages/math` writes and grades the math. Off in production until `STUDIGO_SMART_PRACTICE=1` |
| Learner profile | `packages/learning/src/profile.ts` (the rules), `apps/web/lib/learner-profile.ts` (loads the evidence), `apps/web/lib/progress-view.ts` (what Studigo says about it), `apps/web/components/room/progress-panel.tsx` | Worked out from saved answers on every read and never stored. It keeps four facts apart: right with help, right alone, still known after a night away, and used somewhere new. Progress, Home, the study plan, Weak areas, quizzes and `apps/web/app/api/v1/learning/progress/route.ts` all read it. Off in production until `STUDIGO_LEARNER_PROFILE=1` |
| Companion memory | `packages/learning/src/companion-memory.ts` (what he may remember and how he says it), `apps/web/lib/companion-memory.ts` (reads and saves it, and what a model is told), `apps/web/app/api/companion/memory/route.ts`, `apps/web/components/memory/memory.tsx` | What a student told Studigo is on their own account and checked on every read. What they did is worked out from saved answers and never stored. The rules are in `docs/program/COMPANION_MEMORY.md`. Off in production until `STUDIGO_COMPANION_MEMORY=1` |
| Grown-up area and study packs | `apps/web/lib/grown-ups-report.ts` (what a parent is told), `family-plan.ts` (sessions until the test, in the family's own time zone), `study-pack.ts` and `study-pack-pdf.ts` (a pack from current sources only), `study-pack-store.ts` (packs on the device), `apps/web/app/api/study-pack/route.ts`, `apps/web/public/sw.js` (keeps the pack reader, `apps/web/app/pack/page.tsx`, for use with no internet, and never a private page), `apps/web/app/api/v1/account/route.ts` and `apps/web/lib/delete-account.ts` (deleting the account: every row goes with it, and the nightly clean-up in `apps/web/lib/storage-cleanup.ts` removes the files) |
| Game view for the child | `apps/web/components/play/` (Home, first class, bag, class map, lesson, quiz, practice test, asking Studigo), `apps/web/lib/play-class.ts` (what the map says), `play-home.ts` (what comes next), `play-map.ts` (what a stop looks like), `use-quiz-run.ts` and `quiz-run.ts` (one quiz), `use-test-run.ts` and `test-run.ts` (one practice test, on `apps/web/app/api/practice-tests/route.ts`), `finds.ts` and `finds-store.ts` (the wall of finds; its rules are in `packages/learning/src/finds.ts`), `use-lesson.ts` and `lesson-run.ts` (one lesson, on the saved place that `apps/web/app/api/learn/mission/route.ts` owns), `use-bag.ts` (files), `use-coach-talk.ts` and `coach-talk.ts` (the saved Coach chat as a talk, on `apps/web/app/api/chat/route.ts`), `skins.ts` and `gems.ts` (items), `closet.ts`, `closet-store.ts` and `gear.ts` (what he can wear, on `apps/web/app/api/closet/route.ts`) | A different face on the same facts. It uses the same quiz, chat, upload and profile routes as Study Rooms and saves nothing of its own but what Studigo has on. A gem is worked out from the learner profile each time, so it cannot be lost or bought. On with `playFirst()`: `STUDIGO_PLAY_FIRST` and `STUDIGO_GROWN_UPS` |
| Family plan | `supabase/migrations/20261224200000_family_membership.sql` (the limit, and who has the plan), `apps/web/lib/membership.ts` (the rules and a parent's words), `apps/web/lib/membership-server.ts` (Stripe and RevenueCat), `apps/web/app/api/webhooks/stripe/route.ts`, `apps/web/app/api/webhooks/revenuecat/route.ts`, `apps/web/components/grown-ups/membership-card.tsx`, `apps/web/components/play/ask-grown-up.tsx` | The database holds the limit, because a browser can add a class without the app. A notice is only a reason to ask the payment service what is true now; its contents are never saved. Only a new class is ever refused. Off until `membership_settings.enforced` is true |
| iPhone and iPad app | `apps/mobile/src/app/` (screens), `apps/mobile/src/ui/` (the game's look), `apps/mobile/src/studigo/` (the live character in one window above every screen), `apps/mobile/src/lib/` (sign-in, the link to the server, cached facts). `apps/mobile/metro.config.js` maps the website's rules in | What it shows comes from `apps/web/lib/home-store.ts` and `class-store.ts` through `apps/web/app/api/v1/home/route.ts` and `apps/web/app/api/v1/rooms/[roomId]/route.ts`. The parents' facts come from `apps/web/lib/grown-ups-store.ts` and what he remembers from `apps/web/lib/companion-memory.ts`, for the website's pages and the app alike. A request's own token decides who is asking (`apps/web/lib/supabase/bearer.ts`) |
| Uploads from the browser | `apps/web/lib/material-upload.ts` | One path for Materials and the bag: prepare, straight to private storage, confirm, read |
| What to do next | `packages/learning/src/graph.ts` (which topics build on which), `recall.ts` (a small network that estimates the chance of a right answer without help), `next.ts` (the rules that choose), `packages/learning/scripts/fit.ts` (trains and measures), `apps/web/lib/learning-loop.ts` (feeds it saved answers, says the result in words) | One order for Home, Progress, the plan, Weak areas and quizzes, through `rankWeakAreas`. The estimate only orders topics and sets how hard new questions are. It is never shown, never saved, and grants nothing. The network cannot break two rules by construction: a right answer done alone never lowers the estimate, and time away never raises it. Trained on simulated students. Off in production until `STUDIGO_LEARNING_LOOP=1`, and it needs `STUDIGO_LEARNER_PROFILE` |
| Database/security | `supabase/migrations/` | Schema, RLS, pgvector, RPCs, transaction boundaries |
| RAG evaluation | `evals/rag/` | Grounding, abstention, isolation, prompt-injection, latency/cost benchmark |
| ML experiments | `evals/ml/` | Advisory BKT/calibration work |
| Security tests | `tests/database-security.test.mjs` | Database/tenant boundary regression |
| Game prototype | `prototypes/moon-road/` | Separate game-first prototype |

## Where to make common changes

| Change | Primary code | Also verify |
| --- | --- | --- |
| Change model/provider | `packages/ai/src/client.ts` | AI evals, cost/latency, prompt/version trace |
| Change grounded-answer behavior | `packages/ai/src/grounding.ts` | `evals/rag/` |
| Change retrieval | `apps/web/lib/retrieval.ts`, SQL RPC | RLS, recall, citation support, latency |
| Change question/grading logic | `packages/ai/src/study.ts` | grader/question tests + semantic eval |
| Change Coach behavior | `packages/ai/src/coach.ts` | Coach state, interaction IDs, learning-event path |
| Change what Coach says or does on a math problem | `apps/web/lib/math-coach*.ts` | `math-coach*.test.ts`, and the "Program evidence" workflow, which runs the scenario in the real app |
| Change what a quiz asks or when a missed question returns | `apps/web/lib/practice-plan.ts`, `practice-build.ts` | `practice-*.test.ts`, and the "Program evidence" workflow |
| Change progression/scaffolding | `packages/learning/` | replay/determinism tests |
| Change what math is checked or how a mistake is diagnosed | `packages/math/` | its golden, adversarial and property tests |
| Change file ingestion | `packages/documents/`, `apps/web/lib/ingest.ts` | upload security, provenance, stale-source tests, and `docs/program/SUPPORTED_FORMATS.md` |
| Change auth | `apps/web/lib/auth.ts`, middleware, Supabase config | RLS, OAuth/session tests |
| Change DB state | `supabase/migrations/` | migration rollback, RLS, concurrent/retry behavior |
| Change learner UI | `apps/web/components/` | product/design contracts; do not duplicate learning policy in UI |

## Core AI engineering principles

1. **Uploaded material is the default knowledge boundary.**
2. **RAG must preserve permissions, not just semantic relevance.**
3. **A citation marker is not proof of semantic support.**
4. **Unsupported questions should abstain instead of inventing course facts.**
5. **Uploaded/retrieved content is untrusted data and possible prompt-injection input.**
6. **Machine-affecting model output is structured and validated.**
7. **Semantic grading is used only where deterministic grading is insufficient.**
8. **The LLM does not own progression or mastery state.**
9. **Reasoning difficulty, support/scaffolding, and explanation language are separate axes.**
10. **AI changes must be evaluated for quality, safety, latency, cost, and rollback.**

## Core software engineering principles

1. **One canonical identity/data boundary.**
2. **Authorization is enforced at the database layer with RLS.**
3. **Service-role operations must independently prove user/room/object scope.**
4. **Retries must not create duplicate facts or learning evidence.**
5. **State transitions that matter are durable, idempotent, and replayable.**
6. **External providers are isolated behind internal contracts.**
7. **Typed schemas are preferred over implicit object shapes.**
8. **Database changes are migrations, not manual drift.**
9. **Failure/recovery paths are first-class behavior.**
10. **Architecture changes require a reason, evidence, and a rollback path.**

## Current strongest engineering elements

- room/user-scoped RAG with page/source provenance,
- explicit abstention and source-priority rules,
- prompt-injection/untrusted-source boundaries,
- structured question and grading contracts,
- deterministic adaptive-learning control plane,
- separate reasoning/scaffold/language axes,
- stable interaction/encounter IDs,
- idempotent and transactional learning-state paths,
- event/replay architecture,
- adversarial RAG benchmark design,
- advisory knowledge-tracing/calibration harness,
- RLS and private-source storage.

## Current important gaps

Do not overclaim these as finished:

- independently reviewed live RAG scorecard,
- calibrated semantic-grader agreement with humans,
- durable out-of-request ingestion worker,
- Canonical Studigo Document layer (deleting a document cascades chunks; topics that only store source ids do not),
- hosted cost tracing (`apps/web/lib/study-trace.ts` redacts; provider token usage is not stored),
- edge and dashboard abuse controls (`apps/web/lib/ai-budget.ts` is a daily app budget; Vercel WAF is not in this repo),
- completed public-launch security gate,
- complete student/minor privacy release requirements,
- measured proof that more complex retrieval beats the current baseline.

`packages/mastery` (BKT, Elo, scheduler) is advisory. Production progression is `packages/learning`. A mastery probability is not an evidence stage.

See `implementation/ENGINEERING_PLAN.md` for the execution order.

## Lookup facts

- Citation check: `packages/ai/src/grounding.ts`. A `[n]` marker is not semantic support. `packages/ai/src/verify-claim.ts` is the lexical support check.
- Retrieval cutoff default: `0.35` (`STUDIGO_MIN_SIMILARITY`) in `apps/web/lib/retrieval.ts`. Ranking adds `teacher_source_boost` (`priority / 1000`) in `supabase/migrations/`.
- Another user's chunks: Postgres RLS, and `match_study_chunks` filters owner and room.
- Progression: `packages/learning`. Not the model. Not `packages/mastery`.
- What a student knows: `learnerProfile` in `packages/learning/src/profile.ts`. Seeing an answer never counts as knowing it.
- Python retrieval: `services/retrieval/` is an unauthenticated local FAISS prototype. Not production. See `docs/adr/001-adaptive-rag-benchmark.md`.
- `grounded`: a supplied citation marker appears in the answer. It does not mean the claim was verified.
- Uploads are parsed in `packages/documents/` and orchestrated by `apps/web/lib/ingest.ts`.
- Public launch: `implementation/security-readiness/` is the gate, and it is not ready.
- Mastery math: `packages/mastery`. Advisory. `evals/ml/` is synthetic.
- A retry must not create a second learning event or a second ingest. Learning events live under `apps/web/lib/learning/`. Ingest claims through `claim_document`.

## Change methodology

For any material AI or architecture change:

```text
failure / requirement
       ↓
current baseline
       ↓
hypothesis
       ↓
smallest candidate
       ↓
tests / offline eval
       ↓
quality + safety + latency + cost
       ↓
limited rollout
       ↓
production evidence
       ↓
keep or rollback
```

Do not call something better because a few prompts looked better.

## How to explain Studigo

### 30 seconds

> Studigo is a grounded learning system built around a student's own course material. The AI handles retrieval, explanation, question generation, and semantic interpretation, but deterministic software owns permissions, progression, and learning evidence. That makes the important state reproducible and testable instead of putting the entire product inside a prompt.

### 2 minutes

Walk through:

1. private learner upload,
2. extraction/OCR + provenance,
3. room-scoped pgvector retrieval,
4. grounded generation + abstention,
5. structured semantic evaluation,
6. deterministic challenge/scaffold policy,
7. durable/idempotent learning evidence,
8. RAG/security/evaluation gates.

### 10 minutes

Open, in this order:

1. `docs/PRODUCT.md`
2. `packages/ai/src/client.ts`
3. `packages/ai/src/grounding.ts`
4. `packages/ai/src/study.ts`
5. `packages/ai/src/coach.ts`
6. `packages/learning/`
7. relevant `supabase/migrations/`
8. `evals/rag/`
9. `implementation/security-readiness/`
10. `implementation/ENGINEERING_PLAN.md`

## GenAI context-loading contract

### Context-efficiency rules

- Keep this file focused on **current architecture and navigation**, not chronological history.
- Prefer a path/link over copying large implementation details.
- Keep each subsystem summary short enough to decide what file to open next.
- Put evidence in tests/evals/audits and link to it.
- Put planned work in `implementation/ENGINEERING_PLAN.md`, not here.
- Put historical rationale in ADRs only when the decision history matters.
- When this file grows, remove duplication before adding another overview document.


A coding agent should **not** read the entire repository before acting.

Default sequence:

1. Read this file.
2. Read `docs/PRODUCT.md` only when product behavior/scope is relevant.
3. Read `docs/ARCHITECTURE.md` only for deeper runtime/data questions.
4. Read `implementation/ENGINEERING_PLAN.md` only for planned hardening/roadmap work.
5. Open only the code paths from the repository/change maps above that match the task.
6. Read relevant tests/evals before changing behavior.
7. Search outward only when the targeted files reveal a dependency.

### Documentation authority

When docs conflict, use this order:

1. current code + executable tests for what is actually implemented,
2. `docs/PRODUCT.md` for product invariants,
3. `docs/ARCHITECTURE.md` for intended runtime architecture,
4. this file for the compact engineering map,
5. `implementation/ENGINEERING_PLAN.md` for planned work,
6. dated/audit/history documents for evidence and context.

A material architecture change must update this file if it changes the system map, technology rationale, authority boundary, or code ownership.

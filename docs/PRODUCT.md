# Studigo Product Contract

## One-sentence product

Studigo turns the material a student is actually expected to learn into one grounded AI study companion.

## Core job

A student should be able to say:

> I have a test. Here is the study guide and the material my class uses. Teach me what I need to know, let me practice it, and show me what I still do not understand.

The product is not a generic chatbot with a file attachment feature. The uploaded course material is the product's knowledge boundary and the teacher's study guide is the product's learning map.

## Who it is for: the child plays, the parent decides

William, 2026-12-24: "The end user is a child but the judge and jury is the parent. Therefore the child has to enjoy using it and it just be familiar enough that they can minimize that it's an app for learning."

**The child's side** (ages 8 to 13, `STUDIGO_PLAY_FIRST`) is a game world built from their own class material. There are no mini-games in it. The learning is the game: the map is the topics, the moves are answers, and what turns up comes from what they really showed. The look and its rules are in [the design system](DESIGN_SYSTEM.md#the-sky-isles-the-childs-side-studigo_play_first).

- Playing starts with one tap. Setup can wait.
- What a child wins is parts: item shapes, colors, patterns, materials. They come from topics done alone, still known after a night away, and used somewhere new, and the child puts them together their own way. Finds turn up on their own when something real happens, such as beating a question that got them before. Both are worked out from saved answers, so the same learning always gives the same thing. Nothing is random, sold, timed or taken back.
- Studigo reacts to what happened. He never grades, and he never makes a child feel bad for leaving.

**The parent's side** (`/app/grown-ups`, `STUDIGO_GROWN_UPS`) answers four questions in a minute: what can my child do alone, what slipped, what would help tonight, and what is the plan until the test. It has no percentages and says how it knows. Parents can shape the plan and take a study pack away on paper or offline.

**What a chat subscription does not do.** It answers what it is asked. Studigo knows this child's class, remembers what they could do alone and when, brings back what is slipping on the right day, plans up to the test, works without internet, and tells the parent the truth about it.

**Paying.** The full contract is below in [Distribution and paid access](#distribution-and-paid-access-contract). On top of it:

- Only a parent sees a plan or a price, behind the grown-ups check. A child who reaches a limit sees "ask a grown-up", with no price, no countdown and no sad Studigo.
- Free is one whole class with everything that makes it fun. What is paid is more of it: more classes, a bigger daily allowance, the plan and the study pack.
- What a child has made or won is never locked, and a class they already have is never taken away.
- Prices are William's decision. Until he sets them, the code says "price not set" and never shows a number.

## Core objects

### Study Room
A subject/unit/test-specific workspace containing source documents, generated topics, conversation history, quizzes/flashcards, and mastery state.

### Source material
Files uploaded by the learner. Initial types:

1. Study guide — highest priority.
2. Teacher material — teacher notes/handouts.
3. Worksheet — assignments/practice.
4. Presentation — teacher slides.
5. Student notes.
6. Textbook — authoritative supporting explanation, but not necessarily the test scope.
7. Other.

### Topic
A concept/objective inferred primarily from the study guide and teacher material. Topics become the unit of mastery tracking.

### Downloaded Study Guide
A learner-owned snapshot generated from the current Study Room: teacher-defined
scope, the student's current topic map, concise source-grounded explanations/key
facts, useful retrieval prompts, and references back to the uploaded material.

The downloaded guide is not a new source of truth. It is an export of Studigo's
current grounded understanding of the room. Student edits must win, removed
topics must stay removed, and missing evidence must remain missing rather than
being filled with general model knowledge.

## Initial experience

1. Create account.
2. Create Study Room.
3. Upload study guide plus supporting materials.
4. Studigo analyzes the material and produces a topic map.
5. Student chooses a page: Coach (which holds Ask and Learn), Practice (Quiz,
   Flashcards, Practice Test), Progress (Mastery, Weak Areas), Plan (the study
   plan and Cram), or Materials.
6. The student corrects anything Studigo read wrong: topics and flashcards are
   theirs to retitle, reword, add or remove, and their edits survive a re-ingest.
7. Studigo tracks evidence of mastery over time.
8. Student can open/download the original source at any time.
9. Student can click **Download study guide** and receive a clean, printable
   study guide built from the current grounded room state.

## Grounding rules

- Do not answer course-specific factual questions as if unsupported information came from the student's files.
- If the uploaded context does not support an answer, say so.
- Cite the source document and page/section when available.
- Never fabricate a teacher requirement, due date, test topic, quote, page, or citation.
- Teacher study-guide scope beats textbook breadth when deciding what to study.
- The textbook may clarify a study-guide concept but should not silently expand the test scope.
- General model knowledge can become an explicitly labeled optional mode later; it is off by default for grounded study answers.

## Mastery philosophy

Mastery should not be a decorative percentage. It should eventually combine evidence such as:

- Correct answers across multiple attempts.
- Free-response quality.
- Time since last successful recall.
- Confidence calibration.
- Hints used.
- Topic coverage.

Do not implement a fake readiness score from chat volume or page views.

## MVP boundaries

Build deeply around one study workflow before adding LMS features.

MVP needs:

- Accounts.
- Study Rooms.
- File upload/download.
- Parsing/chunking/indexing.
- Grounded chat with citations.
- Study-guide topic extraction.
- Flashcards, editable by the student.
- Quizzes/practice tests in four formats: multiple choice, true/false, fill in
  the blank, short answer.
- Topic mastery, plus confidence-vs-performance calibration.
- Basic study plan / cram mode.
- One-click downloadable study guide (PDF first).

Not MVP:

- School SIS integration.
- Teacher gradebook.
- Full classroom management.
- Marketplace.
- Social feed.
- Publisher textbook catalog.
- Public sharing of copyrighted uploads.

## Distribution and paid-access contract

The web/PWA product remains supported. The chosen App Store client is a universal **Expo / React Native** iOS/iPadOS application over the same Studigo account, data, and hosted learning system.

- Supabase Auth remains the single user identity.
- The mobile client must not duplicate mastery, progression, RAG, or source-of-truth learner state.
- Web digital purchases use Stripe.
- iOS digital purchases use StoreKit, with RevenueCat handling mobile subscription/receipt state.
- Studigo's own database records who has the family plan, for every purchase channel. Stripe and RevenueCat tell the server that something changed, and the server asks them for the current state.
- One class is free with everything in it. The family plan opens every class. Nothing a child already has is ever locked, and a price is only shown behind the grown-up door.
- Restore Purchases, refunds/revocations, and cross-device access must reconcile to the same account.
- The native app must provide account/data deletion and must not expose privileged provider or service-role credentials.

The full release contract is in [`APP_STORE_RELEASE_PLAN.md`](APP_STORE_RELEASE_PLAN.md).

## Privacy/product constraints

Studigo may eventually be used by minors, so collect as little personal data as possible. Keep user uploads private by default. Do not expose source documents through public storage URLs. Retention/deletion controls, parental/school requirements, COPPA/FERPA analysis, and publisher licensing need explicit work before school-scale distribution.

## What the student is trusted to decide

Studigo generates the topic map, the cards and the questions, but it is reading a
teacher's document, and it can read it wrong. Three rules follow from that:

- **The student's correction is authoritative.** An edited topic or card keeps
  the student's wording through any number of re-ingests. A topic they removed
  stays removed.
- **Correcting something must never be punished.** Fixing a typo on a card keeps
  the recall schedule it has already earned; removing a topic keeps its practice
  history.
- **Explanation level is a preference, not a fact filter.** `simpler` and
  `deeper` change how an idea is pitched. The cited material, and what is true in
  it, are identical at every level.

## Why confidence is asked before the answer is revealed

A student who is wrong *and knew they were unsure* has a gap they will revise on
their own. A student who is wrong *while feeling certain* has a blind spot they
will walk into the test with. Those need different responses, and nothing in a
score tells them apart.

So rating the answer is the submit action in Quiz — never an extra optional step
that most students would skip. Confident-and-wrong is surfaced as a blind spot
and ranked above an ordinary gap in Weak Areas.

The Socratic check in Learn is the deliberate opposite: it is never scored and
never moves mastery, because a student will not think out loud if doing it badly
costs them something. Measurement belongs in Quiz, where they know they are being
measured.


## Learn and Coach are two different jobs

Learn is for understanding. It answers from the student's own materials, shows
the page each answer came from, and explains an idea or term until it makes
sense. Answers are a scannable outline taken from the teacher's study guide, not
a wall of text. Learn never grades the student and never moves mastery, and when
something is not in the materials it says so instead of guessing.

Coach is for practice. It asks questions, checks the answers, and adapts. This
is where mastery is earned, together with Quiz.

The natural order is Learn first when a term is unclear, then Coach to practice
it. The four starter chips above the Learn input teach this, and "How Learn
works" explains it in the chat itself.


## V3 coaching and adaptation contract

The Study Room keeps one shared/default **Explanation level**: `simpler`,
`standard` or `deeper`. Room Settings is the explicit **apply to both**
control. Coach and Learn may then keep independent effective explanation levels
for their own response surface. A hard transfer task may still be written in
simple language; language difficulty remains separate from reasoning difficulty.

The learner-facing Coach customization is intentionally reduced to three modes:

- **Show me** — brief explanation, one representative example, then an attempt.
- **Coach me** — default; questions, diagnosis, hints/scaffolds and adaptive retry.
- **Challenge me** — less initial help, stronger retrieval/application pressure,
  delayed hints and earlier transfer.

**Challenge me** owns the persistent `coach_mode = challenge` preference. It biases initial support and delivery, but does not raise persisted reasoning or independently request a harder rung. **Try a harder question** is a separate, ungraded one-shot control sending `challengeRequest: "stretch"`; it does not save a mode. The stretch follows existing director precedence and caps, leaves normal scaffold/task-size rules intact, and cannot change mastery without assessed evidence. Mode changes affect subsequent encounters; they do not rewrite a pending ChallengeSpec. The room explanation level remains independent of both controls. Existing code uses “Challenge me” for stretch; the migration must rename that control and deterministically route the two intents without ambiguous aliases.

These modes are delivery/support biases, not separate mastery systems. They do
not change source truth, grading truth or the mastery target.

Coach and Learn preferences apply independently, but **Explanation level is not
one of those surface preferences**. It exists only in Study Room Settings and is
global to Coach + Learn.

**Apply Coach** saves only the Coach mode and starts a fresh Coach response
context. **Apply Learn** saves only the Learn presentation mode and starts a
fresh Learn response context. Neither Apply changes mastery evidence, attempts,
topic scope on the other surface, or the global explanation level.

Learn has three presentation preferences:
- **Big picture** — main idea first, then the key facts.
- **Step by step** — build the idea in small connected pieces.
- **Examples first** — begin with a concrete example from the learner's material,
  then explain the concept.

These Learn preferences change presentation order only. They never change source
scope, factual truth, reasoning demand, grading, mastery, challenge progression
or the deterministic adaptive game director.

The existing learning-tradition and practice-recipe research remains valuable,
but it moves behind the interface as an internal strategy/reference library.
The learner should not have to choose the algorithm that decides whether the
next useful encounter is a worked example, focused retrieval, concrete
representation or transfer.

Progression belongs to the deterministic adaptive game director. The GenAI
study partner receives the director's task plus grounded room evidence and
renders it naturally. See `ADAPTIVE_LEARNING_ENGINE.md`,
`ADAPTIVE_GAME_DIRECTOR_RESEARCH.md` and the root `IMPLEMENTATION.md`.

### Coach surface navigation contract

Inside the Coach page there are two separate choices and they must not collapse
into each other:

- **Coach / Learn** is the primary mode switch and remains visible everywhere.
- **Chat** remains the conversation view.
- **Topics** is the integrated study-scope control beside Chat. It opens the
  topic selector directly; there is no second standalone topic dropdown.
- Coach and Learn own **separate topic scopes**. Example: Coach may use topics
  1, 2 and 3 while Learn uses 4 and 5.
- The topic selector supports checkboxes, multi-select, Select all, Clear and a
  surface-specific **Apply to Coach** or **Apply to Learn** action.
- Applying a topic scope changes only that surface and starts a fresh response
  context for that surface. It must not copy, erase or reset the other
  surface's topic selection, and it never changes mastery/evidence.

The full topic-management page remains available from the selector's
**Manage topics** action. This hierarchy is part of the product contract for
web/PWA and the future iOS/iPadOS client.

## Typed answers are read the way a person would read them

A student should never fail because of how they typed. In Learn and Coach a reply
needs no special format: a number, a letter, "the second one", or a full sentence
all work. Small misspellings are read as what the student meant, and an obviously
irrelevant reply gets a friendly redirect instead of a penalty.

Grading is stricter than conversation, on purpose. A graded blank accepts a typo
in a real term but gives it 85 rather than 100, and short words and numbers are
never bent into a different answer. See `ARCHITECTURE.md` for the three levels.

## Downloadable study guide contract

The PDF implementation exists and V3 is already integrated. Downloaded-guide
acceptance remains a **release gate**, not a prerequisite to begin V3. Physical
iPhone testing exposed a separate stale-derived-scope failure: grounded answers
could use the current Study Guide while the topic map still reflected older
derived state.

Materials therefore exposes **Refresh study guide**. It rereads the newest stored
Study Guide original, replaces that document's derived chunks/embeddings, rebuilds
the topic map, and deactivates topics no longer present while preserving quiz,
mastery and historical learning evidence. This is a recovery/reindex action, not
a reset of learner history.

Still close the mobile PDF open/share, print-layout and learner-trust cases in
`USER_TEST_CASES.md` before calling the paid release ready.

### First release

- A visible **Download study guide** action from the Study Room.
- One click produces a PDF; do not make the learner choose a format first.
- Use a human filename such as `Biology-Midterm-Study-Guide.pdf`.
- Include room title/test context, current topic ordering, concise grounded
  explanations/key facts, and source references.
- Include retrieval prompts/check-yourself questions so the exported artifact
  supports active study rather than becoming only another rereading surface.
- Respect learner edits and removals.
- If evidence is insufficient, explain that in-product instead of fabricating a
  complete-looking guide.
- Export is read-only with respect to mastery/practice state.
- The file must open cleanly on desktop and mobile and print legibly.

### Not required for the first release

- DOCX/Google Docs export.
- Template/theme selection.
- Teacher/school branding.
- Public share links.
- Collaborative editing.

Those can follow only after the default PDF is demonstrably useful in user
testing.

## Teaching and coaching knowledge-base policy

V3 exposes only **Show me / Coach me / Challenge me** to the learner. The older
coaching-style, learning-tradition and practice-recipe taxonomy is no longer a
learner settings surface. Its research grounding remains in
[`../knowledge/teaching-coaching/README.md`](../knowledge/teaching-coaching/README.md)
as an internal strategy/reference library.

Those records remain useful for deterministic route policy, rendering patterns,
worked examples, scaffolding and evaluation. They must not become a second
mastery system or silently recreate the removed UI choices.

Not every legacy label is a canonical method. Preserve that distinction:

- named matches such as Explicit Instruction, Deliberate Practice, Socratic
  Questioning, CPA/CRA, and Montessori principles can be mapped directly;
- Studigo composites such as "Studigo default" and "Skill progression" remain
  labeled composite;
- "Teacher's method" remains a product/source-fidelity rule, not a teaching
  tradition;
- country-labelled records are research references, not learner personality
  labels or cultural stereotypes. "Japanese-inspired" is grounded in documented
  Japanese structured problem solving; "Swedish-inspired" is grounded in
  learner agency and critical-inquiry values from Sweden's national curriculum.

Internal prompt/rendering code should consume this library by stable IDs or
projected strategy records rather than duplicating educational claims in
unrelated prompt strings. The learner-facing product should continue to present
only the three V3 Coach modes.

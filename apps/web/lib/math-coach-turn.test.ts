import assert from "node:assert/strict";
import { test } from "node:test";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { CoachState, RetrievedChunk } from "@studigo/ai";
import { runCoachTurn } from "./coach-router";
import { nextChallenge, replayLearningEvents, type LearningEvent } from "./learning";
import type { Level, MathMode } from "./math-coach-words";
import { choicePlace, parseMathMessage } from "./math-view";
import type { Topic } from "./rooms";

// The whole Coach turn with the real router, director policy and reducer. Only
// the database and the model are replaced. Any model call fails the test,
// because no verdict about math may depend on one.

const USER = "user-1";
const ROOM = "room-1";
const T0 = Date.parse("2026-12-22T10:00:00.000Z");
const equations: Topic = {
  id: "topic-equations", room_id: ROOM, title: "Solving multi-step linear equations", objective: "Solve equations with parentheses.",
  key_terms: ["variable"], priority: 1, order_index: 0, origin: "study_guide", mastery_score: 0, status: "learning",
  last_practiced_at: null, learner_edited: false
};
const magnets: Topic = { ...equations, id: "topic-magnets", title: "Magnetism", objective: "Explain how poles behave.", key_terms: ["pole"] };

const WORKSHEET = "1. 3x + 5 = 20\n2. 5x − 3 = 2x + 9\n3. 2(x − 3) + 4 = 3x/2 − 1\n6. x² = 9";
type Page = { id: string; document_id: string; content: string; page: number; revision: number; ocr?: boolean };
const worksheet: Page = { id: "chunk-ws", document_id: "doc-ws", content: WORKSHEET, page: 1, revision: 1 };
const guide: Page = {
  id: "chunk-guide", document_id: "doc-guide", page: 2, revision: 1,
  content: "Topic 1: Solving multi-step linear equations\nDistributive property: multiply every term inside the parentheses."
};

function world(options: { pages?: Page[]; topics?: Topic[]; state?: CoachState } = {}) {
  const pages = options.pages ?? [worksheet, guide];
  const topics = options.topics ?? [equations];
  const events: LearningEvent[] = [];
  let state: unknown = options.state ?? null;
  let count = 0;
  let modelCalls = 0;

  const rows = (table: string): Array<Record<string, unknown>> =>
    table === "document_chunks"
      ? pages.map((page) => ({ ...page }))
      : [...new Set(pages.map((page) => page.document_id))].map((id) => ({ id, active_revision: 1 }));
  const query = (table: string) => {
    let found = rows(table);
    const builder = {
      eq: () => builder,
      in: (_column: string, ids: string[]) => ((found = found.filter((row) => ids.includes(row.id as string))), builder),
      filter: (_column: string, _operator: string, pattern: string) => {
        const regex = new RegExp(pattern.replace(/\\m/g, "\\b"), "is");
        found = found.filter((row) => regex.test(row.content as string));
        return builder;
      },
      order: () => builder,
      limit: () => builder,
      then: (resolve: (value: unknown) => unknown) => resolve({ data: found, error: null })
    };
    return builder;
  };
  const supabase = {
    from: (table: string) =>
      table === "conversations"
        ? {
            select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { coach_state: state }, error: null }) }) }),
            update: (row: { coach_state: CoachState }) => ({ eq: async () => ((state = JSON.parse(JSON.stringify(row.coach_state))), { error: null }) })
          }
        : { select: () => query(table) }
  } as unknown as SupabaseClient;

  const chunkOf = (page: Page): RetrievedChunk => ({
    id: page.id, documentId: page.document_id, documentName: page.document_id === "doc-ws" ? "worksheet.pdf" : "guide.pdf",
    content: page.content, similarity: 1, pageNumber: page.page
  });
  const noModel = async (): Promise<never> => {
    modelCalls += 1;
    throw new Error("A model was called");
  };

  const keyOf = (topicId: string) => ({ userId: USER, roomId: ROOM, topicId });
  async function say(question: string, coaching: { mode: MathMode; level: Level } = { mode: "coach", level: "standard" }) {
    count += 1;
    const now = new Date(T0 + count * 60_000).toISOString();
    const generator = runCoachTurn({
      supabase, roomId: ROOM, conversationId: "conv-1", question, topics, userId: USER, coaching,
      interaction: { id: `00000000-0000-4000-8000-${String(count).padStart(12, "0")}`, createdAt: now },
      deps: {
        director: {
          challengeFor: async (args) =>
            nextChallenge({
              concept: { ...keyOf(args.topic.id), objective: args.topic.objective ?? "" },
              learnerState: replayLearningEvents(keyOf(args.topic.id), events.filter((event) => event.topicId === args.topic.id)),
              recentEvents: events, activity: "coach", route: args.route, now, challengeRequest: args.challengeRequest
            })
        },
        evidence: { record: async (event) => void events.push(event), recordedResult: async () => null },
        retrieveForRoom: async () => [chunkOf(guide)],
        fetchChunksByIds: async (_client, _room, ids) => ids.flatMap((id) => pages.filter((page) => page.id === id).map(chunkOf)),
        evaluateCoachAnswer: noModel, generateCoachQuestion: noModel, generateCoachFeedback: noModel,
        renderCoachSupport: noModel, answerFromRetrievedContext: noModel, rewriteCoachQuestion: noModel
      }
    });
    let text = "";
    let citations: Array<{ documentName: string; pageNumber?: number | null }> = [];
    let step = await generator.next();
    while (!step.done) {
      if (step.value.type === "done") ({ text, citations } = step.value.answer as unknown as { text: string; citations: typeof citations });
      step = await generator.next();
    }
    const parsed = parseMathMessage(text);
    return { text, words: parsed?.words ?? text, view: parsed?.view, citations, log: step.value };
  }
  return {
    say, events, pages,
    state: () => state as CoachState,
    results: () => events.map((event) => `${event.result}:${event.scaffoldUsed}`),
    modelCalls: () => modelCalls,
    learner: (topicId = equations.id) => replayLearningEvents(keyOf(topicId), events.filter((event) => event.topicId === topicId))
  };
}

const issuedOf = (state: CoachState) => (state.kind === "idle" ? undefined : state.issuedChallenge);

test("problem 3 from the worksheet: confirm, slip, retry, solve, related problem, all without a model", async () => {
  const w = world();
  const opened = await w.say("Can you help me with problem 3?");
  assert.equal(opened.view?.stage, "confirm");
  assert.equal(opened.view?.problem, "2(x - 3) + 4 = 3x/2 - 1");
  assert.deepEqual(opened.citations.map((citation) => citation.documentName), ["worksheet.pdf"]);
  assert.equal(w.state().kind, "awaiting_answer");

  await w.say("Yes, that's it");
  const slip = await w.say("2x − 3 + 4 = 3x/2 − 1");
  assert.match(slip.words, /Line 1 has a distributing slip/);
  assert.match(slip.words, /Your own pages say: "Distributive property: multiply every term inside the parentheses\." \[1\]/);
  assert.deepEqual(slip.citations.map((citation) => citation.documentName), ["guide.pdf"]);

  await w.say("2x - 6 + 4 = 3x/2 - 1");
  const solved = await w.say("2x - 2 = 3x/2 - 1\nx/2 = 1\nx = 2");
  assert.equal(solved.view?.stage, "solved");
  assert.deepEqual(w.results(), ["incorrect:0", "help:2", "correct:2"]);
  assert.equal(new Set(w.events.map((event) => event.encounterId)).size, 1);
  assert.equal(w.learner().independentSuccessCount, 0);

  const related = await w.say("Give me one like it");
  assert.equal(related.view?.practice, true);
  assert.notEqual(issuedOf(w.state())?.encounterId, w.events[0]!.encounterId);
  assert.equal(w.modelCalls(), 0);
});

test("solving alone counts as independent, and seeing the answer never does", async () => {
  const alone = world();
  for (const message of ["problem 1", "yes", "3x = 15", "x = 5"]) await alone.say(message);
  assert.deepEqual(alone.results(), ["correct:0"]);
  assert.equal(alone.learner().independentSuccessCount, 1);

  const shown = world();
  for (const message of ["problem 1", "yes", "Show me the answer"]) await shown.say(message);
  assert.deepEqual(shown.results(), ["revealed:5"]);
  assert.equal(shown.learner().independentSuccessCount, 0);
});

test("Show me counts as help from its first shown step", async () => {
  const w = world();
  const show = { mode: "show", level: "simpler" } as const;
  await w.say("problem 1", show);
  await w.say("yes", show);
  await w.say("x = 5", show);
  assert.deepEqual(w.results(), ["help:3", "correct:3"]);
  assert.equal(w.learner().independentSuccessCount, 0);
});

test("work sent together with the request counts once the reading is confirmed", async () => {
  const w = world();
  assert.equal((await w.say("problem 1\n3x = 25")).view?.stage, "confirm");
  assert.deepEqual(w.results(), []);
  await w.say("yes");
  assert.deepEqual(w.results(), ["incorrect:0", "help:2"]);
});

test("a problem the engine cannot check is refused and records nothing", async () => {
  const w = world();
  const reply = await w.say("problem 6");
  assert.equal(reply.view?.stage, "unsupported");
  assert.match(reply.words, /won't guess/);
  assert.equal(issuedOf(w.state()), undefined);
  assert.deepEqual(w.results(), []);
});

test("math on a topic the student is not studying is coached but not credited", async () => {
  const w = world({ topics: [magnets] });
  for (const message of ["problem 1", "yes", "3x = 15", "x = 5"]) await w.say(message);
  assert.deepEqual(w.results(), []);
});

test("a typed problem is coached and never credited to the material", async () => {
  const w = world();
  const opened = await w.say("help me solve 2x + 6 = 10");
  assert.equal(opened.view?.stage, "work");
  assert.equal(opened.view?.source, null);
  assert.equal((await w.say("2x = 4\nx = 2")).view?.stage, "solved");
  assert.deepEqual(w.results(), []);
});

test("if the page changes mid-problem, help goes on but nothing more is recorded", async () => {
  const w = world();
  await w.say("problem 1");
  await w.say("yes");
  w.pages[0] = { ...worksheet, content: WORKSHEET.replace("20", "23") };
  const solved = await w.say("3x = 15\nx = 5");
  assert.equal(solved.view?.stage, "solved");
  assert.equal(solved.view?.source, null);
  assert.deepEqual(w.results(), []);
});

test("skipping a started problem is recorded as skipped, and the next one comes from the same page", async () => {
  const w = world();
  await w.say("problem 1");
  await w.say("yes");
  const next = await w.say("Next problem");
  assert.equal(next.view?.label, "Problem 2");
  assert.deepEqual(w.results(), ["skipped:0"]);
});

test("a topic opens on a real problem from the student's page when there is one", async () => {
  const w = world();
  const opened = await w.say(`Coach me through: ${equations.title}. ${equations.objective}`);
  assert.equal(opened.view?.label, "Problem 1");
  const other = world({ topics: [magnets] });
  await assert.rejects(() => other.say(`Coach me through: ${magnets.title}. ${magnets.objective}`), /A model was called/);
});

test("the same number on two sheets asks which one", async () => {
  const w = world({ pages: [worksheet, { ...worksheet, id: "chunk-2", document_id: "doc-2", content: "1. x/4 = 3" }] });
  const reply = await w.say("problem 1");
  assert.equal(reply.view?.stage, "choose");
  assert.deepEqual(["A", "B"].map((letter) => choicePlace(reply.words, letter)), ["worksheet.pdf, page 1", "guide.pdf, page 1"]);
  assert.equal((await w.say("B")).view?.problem, "x/4 = 3");
});

test("an answer key and an unpublished revision are never used as the problem", async () => {
  const w = world({ pages: [worksheet, { ...worksheet, id: "key", document_id: "doc-key", content: "1. x = 5" }, { ...worksheet, id: "staged", content: "1. 9x = 9", revision: 2 }] });
  assert.equal((await w.say("problem 1")).view?.problem, "3x + 5 = 20");
});

test("a side question still gets a helpful reply when the model is down", async () => {
  const w = world();
  await w.say("problem 1");
  await w.say("yes");
  const reply = await w.say("do i take away the five first");
  assert.match(reply.words, /Try thinking about it this way/);
  assert.equal(reply.view?.stage, "work");
});

test("an open question about the material is not hijacked by math", async () => {
  const state: CoachState = {
    version: 1, kind: "awaiting_answer", question: "What does x stand for?", topicId: equations.id,
    expectedConcepts: [{ id: "a", description: "a number", weight: 1, critical: true }], sourceChunkIds: ["chunk-guide"], askedAt: new Date(T0).toISOString()
  };
  await assert.rejects(() => world({ state }).say("it is the number that makes 3x + 5 = 20 true"), /A model was called/);
  assert.equal((await world({ state }).say("help me with problem 1")).view?.stage, "confirm");
});

test("with the flag off the Coach behaves as before", async () => {
  process.env.STUDIGO_MATH_COACH = "0";
  try {
    await assert.rejects(() => world().say("problem 3"), /A model was called/);
  } finally {
    delete process.env.STUDIGO_MATH_COACH;
  }
});

// --- Pages read from a picture ---------------------------------------------------

const photo = (content: string): Page => ({ id: "chunk-photo", document_id: "doc-photo", content, page: 1, revision: 1, ocr: true });

test("a problem read from a photo asks for a careful look, and names what was hard to see", async () => {
  const clear = await world({ pages: [photo("3. 3x + 5 = 20"), guide] }).say("help with problem 3");
  assert.equal(clear.view?.stage, "confirm");
  assert.match(clear.words, /I read it from a picture, so check each number and sign\. Did I read it right\?/);

  const w = world({ pages: [photo("3. 3x + 5[?] = 20"), guide] });
  const unsure = await w.say("help with problem 3");
  assert.equal(unsure.view?.stage, "confirm");
  assert.equal(unsure.view?.problem, "3x + 5 = 20");
  assert.match(unsure.words, /The `5` was hard to see\. Did I read it right\?/);
  assert.doesNotMatch(unsure.text, /\[\?\]/);
  assert.equal((await w.say("No")).view?.stage, "fix");
  assert.deepEqual(w.results(), []);

  const typed = await world().say("help with problem 1");
  assert.doesNotMatch(typed.words, /picture|hard to see/);
});

test("part of a problem that nobody can read is never filled in", async () => {
  for (const line of ["3x + [illegible] = 20", "[illegible]x + 5 = 20", "3x + 5 = 20 [illegible]"]) {
    const w = world({ pages: [photo(`3. ${line}`), guide] });
    const reply = await w.say("help with problem 3");
    assert.equal(reply.view?.stage, "fix", line);
    assert.match(reply.words, /I can't read it clearly/);
    assert.equal(w.modelCalls(), 0);
  }
});

test("a problem nobody could read at all is still found, and the student is asked to type it", async () => {
  const w = world({ pages: [photo("1. 4x + 7 = 31\n2. 3x - 5 = 16\n3. [illegible]"), guide] });
  const reply = await w.say("help with problem 3");
  assert.equal(reply.view?.stage, "fix");
  assert.match(reply.words, /problem 3 .*I can't read it clearly/);
  assert.equal(w.modelCalls(), 0);
  const other = world({ pages: [photo("1. Name the first president.\n2. Name a branch.\n3. [illegible]"), guide] });
  await assert.rejects(() => other.say("help with problem 3"), /A model was called/, "a page without math goes to the general Coach");
});

test("choosing the photo over the worksheet still checks the reading", async () => {
  const w = world({ pages: [worksheet, photo("3. 4x − 1[?] = 11")] });
  const choice = await w.say("help with problem 3");
  assert.equal(choice.view?.stage, "choose");
  const picked = await w.say("B");
  assert.equal(picked.view?.stage, "confirm");
  assert.equal(picked.view?.problem, "4x - 1 = 11");
  assert.match(picked.words, /The `1` was hard to see/);
  assert.equal((await w.say("yes")).view?.stage, "work");
});

test("an answer someone wrote by hand is not taken for a problem", async () => {
  const w = world({ pages: [photo("1. 3x + 5 = 20\nHandwritten: x = 5\n2. 5x − 3 = 2x + 9\nHandwritten: 3x = 6"), guide] });
  assert.equal((await w.say("help with problem 2")).view?.problem, "5x - 3 = 2x + 9");
});

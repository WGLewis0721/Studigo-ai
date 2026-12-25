import assert from "node:assert/strict";
import { test } from "node:test";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  LANGUAGE_FLOOR_RULES,
  SHOW_ANSWER_INSTRUCTIONS,
  assessLanguageFloor,
  buildCoachFeedbackSystem,
  buildCoachQuestionSystem,
  buildCoachSupportSystem,
  decideOutcome,
  detectTurnIntent,
  questionMeetsLanguageFloor,
  scoreConcepts,
  type CoachState,
  type ExpectedConcept,
  type RetrievedChunk
} from "@studigo/ai";
import { runCoachTurn } from "./coach-router";
import type { CoachDirector } from "./coach-director";
import { renderChallengeGuidance, renderRouteGuidance } from "./coach-render";
import {
  REASONING_LADDER,
  initialLearningState,
  nextChallenge,
  type ChallengeKind,
  type ChallengeSpec,
  type LearningRoute,
  type ReasoningLevel,
  type ScaffoldLevel
} from "./learning";
import { selectLearningRoute } from "./coach-route-selection";
import type { Topic } from "./rooms";

test("Apply changes delivery for an issued challenge without mutating its learning target", () => {
  const spec = specFor("predict");
  const before = structuredClone(spec);
  const guidance = renderChallengeGuidance(spec, "montessori_inspired").join("\n");
  assert.match(guidance, /Montessori/);
  assert.match(guidance, /Reasoning task: predict/);
  assert.deepEqual(spec, before);
});

// Invariant tests for the generative Coach layer. Nothing here asserts exact
// model prose: prompts are checked for the rules they carry, and sample
// questions are checked with the deterministic language-floor lint.

function recordingSupabase(initial: CoachState | null) {
  const saved: CoachState[] = [];
  let current: unknown = initial;
  const supabase = {
    from: () => ({
      select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { coach_state: current }, error: null }) }) }),
      update: (row: { coach_state: CoachState }) => ({
        eq: async () => {
          saved.push(row.coach_state);
          current = row.coach_state;
          return { error: null };
        }
      })
    })
  } as unknown as SupabaseClient;
  return { supabase, saved };
}

async function drainBoth(generator: AsyncGenerator<unknown, unknown>) {
  let done: { answer: { text: string; citations: unknown[]; grounded: boolean } } | undefined;
  let result = await generator.next();
  while (!result.done) {
    const event = result.value as { type?: string };
    if (event.type === "done") done = event as typeof done;
    result = await generator.next();
  }
  return { log: result.value as Record<string, unknown>, done: done! };
}

const magnetTopic: Topic = {
  id: "topic-magnets",
  room_id: "room-1",
  title: "Magnetism",
  objective: "Explain how magnets attract and repel.",
  key_terms: ["pole"],
  priority: 1,
  order_index: 0,
  origin: "study_guide",
  mastery_score: 0,
  status: "learning",
  last_practiced_at: null,
  learner_edited: false
};

const magnetChunk: RetrievedChunk = {
  id: "chunk-m",
  documentId: "doc-1",
  documentName: "Magnets notes",
  content: "Opposite poles attract. Like poles push each other away.",
  similarity: 0.9
};

const concepts: ExpectedConcept[] = [
  { id: "opposites_attract", description: "Opposite poles pull together", weight: 0.5, critical: true },
  { id: "likes_repel", description: "Like poles push apart", weight: 0.5, critical: false }
];

const conceptKey = { userId: "user-1", roomId: "room-1", topicId: magnetTopic.id };

/** Specs come from Astra's own director, never hand-built: the Coach tests
 *  render whatever the control plane decides. */
function specFor(kind: ChallengeKind = "explain", route: LearningRoute = "studigo_default", scaffoldLevel: ScaffoldLevel = 0): ChallengeSpec {
  const learnerState = {
    ...initialLearningState(conceptKey),
    reasoningLevel: REASONING_LADDER.indexOf(kind) as ReasoningLevel,
    scaffoldLevel
  };
  return nextChallenge({
    concept: { ...conceptKey, objective: magnetTopic.objective! },
    learnerState,
    recentEvents: [],
    activity: "coach",
    route,
    now: "2026-09-24T00:00:00.000Z"
  });
}

function fixedDirector(spec: ChallengeSpec, calls: string[] = []): CoachDirector {
  return {
    async challengeFor(args) {
      calls.push(`${args.userId}:${args.topic.id}:${args.route}`);
      return { ...spec, route: args.route };
    }
  };
}

function pending(spec?: ChallengeSpec, scaffoldUsed: number | null = spec?.scaffoldLevel ?? null): CoachState {
  return {
    version: 1,
    kind: "awaiting_answer",
    question: "What happens when two north poles meet?",
    topicId: magnetTopic.id,
    expectedConcepts: concepts,
    sourceChunkIds: [magnetChunk.id],
    askedAt: "2026-01-01T00:00:00.000Z",
    ...(spec ? { issuedChallenge: { spec: spec as unknown as Record<string, unknown>, encounterId: "enc-1", scaffoldUsed, contextId: null } } : {})
  };
}

const initialSpec = specFor();

// --- 1-4: language floor, reasoning ceiling --------------------------------

test("1. the intro question is rendered for one concept in simple language", async () => {
  let seen: string[] | undefined;
  const { supabase, saved } = recordingSupabase(null);
  const { log } = await drainBoth(
    runCoachTurn({
      supabase,
      roomId: "room-1",
      conversationId: "c",
      question: "Coach me on magnetism",
      topics: [magnetTopic],
      userId: "user-1",
      deps: {
        director: fixedDirector(initialSpec),
        retrieveForRoom: async () => [magnetChunk],
        generateCoachQuestion: async (args) => {
          seen = args.challengeGuidance;
          return { question: "What happens when two magnets touch?", expectedConcepts: concepts, sourceChunkIds: [magnetChunk.id], sourceMarkers: [] };
        }
      }
    })
  );
  assert.deepEqual(seen, renderChallengeGuidance(initialSpec));
  const issued = (saved.at(-1) as Extract<CoachState, { kind: "awaiting_answer" }>).issuedChallenge;
  assert.deepEqual(issued?.spec, initialSpec);
  assert.equal(issued?.scaffoldUsed, initialSpec.scaffoldLevel);
  assert.ok(issued?.encounterId);
  const system = buildCoachQuestionSystem({ challengeGuidance: seen });
  for (const rule of LANGUAGE_FLOOR_RULES) assert.ok(system.includes(rule));
  assert.ok(system.includes("single concept"));
  assert.ok(system.includes("1-3 underlying concepts"));
  const floor = log.languageFloor as ReturnType<typeof assessLanguageFloor>;
  assert.equal(floor.mainQuestionCount, 1);
});

test("2. melting can be asked in short form and passes the language floor", () => {
  assert.ok(questionMeetsLanguageFloor("What happens when ice melts?"));
  // The compound, academic register the old prompt produced fails the lint.
  assert.equal(
    questionMeetsLanguageFloor(
      "Explain the thermodynamic process by which a solid undergoes a phase transition to a liquid, including the role of energy absorption, intermolecular forces, and temperature, and give an example."
    ),
    false
  );
  assert.equal(questionMeetsLanguageFloor("What is melting? What is freezing?"), false);
});

test("3. the candle-wax transfer question uses simple language", () => {
  const transfer = "Candle wax turns liquid when it gets hot. Is that like melting ice? Why?";
  assert.ok(questionMeetsLanguageFloor(transfer));
  const system = buildCoachQuestionSystem({ challengeGuidance: renderChallengeGuidance(specFor("transfer")) });
  assert.ok(system.includes("Reasoning task: transfer"));
  assert.ok(system.includes("never by making the English harder"));
});

test("4. magnetism can progress to a reasoning problem without vocabulary inflation", () => {
  const recall = "What happens when two north poles meet?";
  const novel = "A toy car has a magnet on its back. You push a magnet toward it, north side first. The car rolls away. Which side of the car's magnet faces you? Why?";
  const avgWordLength = (text: string) => {
    const words = text.match(/[a-z']+/gi) ?? [];
    return words.reduce((sum, word) => sum + word.length, 0) / words.length;
  };
  for (const q of [recall, novel]) assert.ok(questionMeetsLanguageFloor(q), q);
  assert.ok(avgWordLength(novel) <= avgWordLength(recall) + 0.5);
  assert.ok(assessLanguageFloor(novel).longestSentenceWords <= 20);
  // The harder rung changes the task instruction, while the language rules are identical.
  const easy = buildCoachQuestionSystem({ challengeGuidance: renderChallengeGuidance(specFor("recall")) });
  const hard = buildCoachQuestionSystem({ challengeGuidance: renderChallengeGuidance(specFor("novel_problem")) });
  assert.notEqual(easy, hard);
  for (const rule of LANGUAGE_FLOOR_RULES) assert.ok(easy.includes(rule) && hard.includes(rule));
});

// --- 5-6: help paths -------------------------------------------------------

test("5. 'I don't know' gets one real hint without being evaluated", async () => {
  let evaluated = false;
  let supportKind: string | undefined;
  const { supabase, saved } = recordingSupabase(pending(initialSpec));
  const { log } = await drainBoth(
    runCoachTurn({
      supabase,
      roomId: "room-1",
      conversationId: "c",
      question: "I don't know",
      topics: [magnetTopic],
      deps: {
        fetchChunksByIds: async () => [magnetChunk],
        evaluateCoachAnswer: async () => {
          evaluated = true;
          return { intent: "answer", concepts: [] };
        },
        renderCoachSupport: async (args) => {
          supportKind = args.support;
          return "Think about the same ends. What do they do?";
        }
      }
    })
  );
  assert.equal(evaluated, false);
  assert.equal(supportKind, "hint");
  assert.equal(log.stateAfter, "awaiting_answer");
  const after = saved.at(-1) as Extract<CoachState, { kind: "awaiting_answer" }>;
  assert.equal(after.question, "What happens when two north poles meet?");
  assert.equal(after.issuedChallenge?.encounterId, "enc-1");
  assert.equal(after.issuedChallenge?.scaffoldUsed, 2);
  const system = buildCoachSupportSystem({ support: "hint" });
  assert.ok(system.includes("ONE small clue"));
  assert.ok(system.includes("Do not state the complete answer"));
});

test("6. 'show me the answer' gives a concise grounded answer with citations", async () => {
  let instructions: string | undefined;
  const { supabase } = recordingSupabase(pending(initialSpec));
  const { done, log } = await drainBoth(
    runCoachTurn({
      supabase,
      roomId: "room-1",
      conversationId: "c",
      question: "show me the answer",
      topics: [magnetTopic],
      deps: {
        fetchChunksByIds: async () => [magnetChunk],
        answerFromRetrievedContext: async (args) => {
          instructions = args.instructions;
          return { text: "Like poles push apart [1].", citations: [{ marker: 1, chunkId: "chunk-m" } as never], grounded: true };
        }
      }
    })
  );
  assert.ok(instructions?.includes(SHOW_ANSWER_INSTRUCTIONS));
  assert.equal(done.answer.grounded, true);
  assert.equal(done.answer.citations.length, 1);
  assert.equal(log.stateAfter, "awaiting_answer");
});

// --- 7-9: grading is deterministic and unchanged ---------------------------

function grade(statuses: Record<string, "demonstrated" | "partial" | "absent" | "contradicted">, intent: "answer" | "irrelevant" = "answer") {
  const evaluated = Object.entries(statuses).map(([id, status]) => ({ id, status }));
  const score = scoreConcepts(concepts, evaluated);
  return decideOutcome({ intent, expectedConcepts: concepts, evaluated, score });
}

test("7. a correct paraphrase grades correct", () => {
  assert.equal(grade({ opposites_attract: "demonstrated", likes_repel: "demonstrated" }), "correct");
});

test("8. a partial answer grades partial", () => {
  assert.equal(grade({ opposites_attract: "demonstrated", likes_repel: "absent" }), "partial");
});

test("9. an irrelevant answer grades irrelevant", () => {
  assert.equal(grade({}, "irrelevant"), "irrelevant");
});

// --- 10-13: state preservation, routes, controls ---------------------------

test("10. a clarification preserves the pending question", async () => {
  const { supabase, saved } = recordingSupabase(pending(initialSpec));
  const { done } = await drainBoth(
    runCoachTurn({
      supabase,
      roomId: "room-1",
      conversationId: "c",
      question: "What is a pole?",
      topics: [magnetTopic],
      deps: {
        fetchChunksByIds: async () => [magnetChunk],
        retrieveForRoom: async () => [magnetChunk],
        evaluateCoachAnswer: async () => ({ intent: "clarification", concepts: [] }),
        answerFromRetrievedContext: async () => ({ text: "A pole is an end of a magnet [1].", citations: [], grounded: true })
      }
    })
  );
  // Same pending question and encounter; the answer to the learner's own
  // question is recorded as assistance (hint level) on that encounter.
  assert.deepEqual(saved.at(-1), pending(initialSpec, 2));
  assert.ok(done.answer.text.includes("What happens when two north poles meet?"));
});

test("11. a route change alters teaching but not correctness", async () => {
  const outcomes: string[] = [];
  const systems = new Set<string>();
  for (const route of ["studigo_default", "socratic", "japanese_inspired"] as LearningRoute[]) {
    const { supabase } = recordingSupabase(pending(specFor("explain", route)));
    const { log } = await drainBoth(
      runCoachTurn({
        supabase,
        roomId: "room-1",
        conversationId: "c",
        question: "The two north ends push away from each other",
        topics: [magnetTopic],
        route,
        deps: {
          fetchChunksByIds: async () => [magnetChunk],
          evaluateCoachAnswer: async () => ({
            intent: "answer",
            concepts: [
              { id: "opposites_attract", status: "demonstrated" },
              { id: "likes_repel", status: "partial" }
            ]
          }),
          generateCoachFeedback: async (args) => {
            systems.add(buildCoachFeedbackSystem({ outcome: args.outcome, routeGuidance: args.routeGuidance }));
            return "Good start.";
          }
        }
      })
    );
    outcomes.push(`${log.outcome}:${log.semanticScore}`);
  }
  assert.equal(new Set(outcomes).size, 1);
  assert.equal(systems.size, 3);
  assert.equal(selectLearningRoute("socratic", "tradition-default"), "socratic");
  assert.equal(selectLearningRoute("socratic", "tradition-japanese"), "japanese_inspired");
});

test("12. 'make it simpler' changes wording only and never invents choices", async () => {
  let evaluated = false;
  let seenGuidance: string[] | undefined;
  let maxWords: number | undefined;
  const spec = specFor("predict");
  const { supabase, saved } = recordingSupabase(pending(spec));
  assert.equal(detectTurnIntent("Too many words", pending(spec)), "simplify");
  const { log } = await drainBoth(
    runCoachTurn({
      supabase,
      roomId: "room-1",
      conversationId: "c",
      question: "Too many words",
      topics: [magnetTopic],
      deps: {
        fetchChunksByIds: async () => [magnetChunk],
        evaluateCoachAnswer: async () => {
          evaluated = true;
          return { intent: "answer", concepts: [] };
        },
        rewriteCoachQuestion: async (args) => {
          seenGuidance = args.challengeGuidance;
          maxWords = args.maxWords;
          return "What will the two north ends do?";
        }
      }
    })
  );
  const after = saved.at(-1) as Extract<CoachState, { kind: "awaiting_answer" }>;
  assert.equal(evaluated, false);
  assert.equal(log.outcome, "simplified");
  assert.deepEqual(after.expectedConcepts, concepts);
  assert.deepEqual(after.sourceChunkIds, [magnetChunk.id]);
  assert.deepEqual(seenGuidance, renderChallengeGuidance(spec));
  assert.ok(maxWords && maxWords <= 14);
  assert.deepEqual(after.issuedChallenge?.spec, spec);
  assert.equal(after.question, "What will the two north ends do?");
  assert.doesNotMatch(after.question, /\bA\)|\bB\)/);
});

test("13. 'Challenge me' asks the control plane; the Coach has no difficulty ladder of its own", async () => {
  const calls: string[] = [];
  const directorSpec = specFor("defend");
  const rendered: Array<string[] | undefined> = [];
  const deps = {
    director: fixedDirector(directorSpec, calls),
    retrieveForRoom: async () => [magnetChunk],
    fetchChunksByIds: async () => [magnetChunk],
    generateCoachQuestion: async (args: { challengeGuidance?: string[] }) => {
      rendered.push(args.challengeGuidance);
      return { question: "Is it true that any two magnets pull together? Why?", expectedConcepts: concepts, sourceChunkIds: [magnetChunk.id], sourceMarkers: [] };
    },
    evaluateCoachAnswer: async () => ({
      intent: "answer" as const,
      concepts: [
        { id: "opposites_attract", status: "demonstrated" as const },
        { id: "likes_repel", status: "demonstrated" as const }
      ]
    }),
    generateCoachFeedback: async () => "Yes."
  };
  const { supabase, saved } = recordingSupabase(pending(initialSpec));
  const run = (question: string) =>
    drainBoth(runCoachTurn({ supabase, roomId: "room-1", conversationId: "c", question, topics: [magnetTopic], userId: "user-1", deps }));

  await run("Challenge me");
  assert.deepEqual(calls, ["user-1:topic-magnets:studigo_default"]);
  // Exactly the director's spec is rendered and stored — nothing stepped or edited.
  assert.deepEqual(rendered.at(-1), renderChallengeGuidance(directorSpec));
  const issued = (saved.at(-1) as Extract<CoachState, { kind: "awaiting_answer" }>).issuedChallenge;
  assert.deepEqual(issued?.spec, directorSpec);
  assert.notEqual(issued?.encounterId, "enc-1");

  // Correct answer, then "yes": the next question is again the director's call.
  await run("No, only opposite ends pull; same ends push apart");
  assert.equal(saved.at(-1)?.kind, "awaiting_control");
  await run("yes");
  assert.equal(calls.length, 2);
  assert.deepEqual(rendered.at(-1), renderChallengeGuidance(directorSpec));
});

test("a control-plane read failure cannot issue an untracked assessed question", async () => {
  const { supabase, saved } = recordingSupabase(null);
  let guidance: string[] | undefined = ["sentinel"];
  await assert.rejects(drainBoth(runCoachTurn({
    supabase, roomId: "room-1", conversationId: "c", question: "Coach me on magnetism", topics: [magnetTopic], userId: "user-1",
    deps: {
      director: { challengeFor: async () => { throw new Error("Could not load learning history"); } },
      retrieveForRoom: async () => [magnetChunk],
      generateCoachQuestion: async (args) => {
        guidance = args.challengeGuidance;
        return { question: "What happens when two magnets touch?", expectedConcepts: concepts, sourceChunkIds: [magnetChunk.id], sourceMarkers: [] };
      }
    }
  })), /Could not load learning history/);
  assert.deepEqual(guidance, ["sentinel"]);
  assert.equal(saved.length, 0);
});

test("rendering is a pure function of the spec: route only changes route lines", () => {
  const socratic = renderChallengeGuidance(specFor("compare", "socratic", 2));
  const direct = renderChallengeGuidance(specFor("compare", "direct_instruction", 2));
  const route = (spec: ChallengeSpec) => new Set(renderRouteGuidance(spec));
  const socraticRoute = route(specFor("compare", "socratic"));
  const directRoute = route(specFor("compare", "direct_instruction"));
  assert.deepEqual(
    socratic.filter((line) => !socraticRoute.has(line)),
    direct.filter((line) => !directRoute.has(line))
  );
  assert.ok(socratic.some((line) => line.includes("Support level 2 (hint)")));
});

// ===========================================================================
// Review fix 1: language-floor ENFORCEMENT (not just guidance + telemetry)
// ===========================================================================

const burdened = "Explain the process by which magnets attract and describe why like poles repel?";

function openWith(question: string, rewrite: (args: { question: string; violations: string[] }) => Promise<string>, calls: string[][]) {
  const { supabase, saved } = recordingSupabase(null);
  const spec = specFor("predict");
  const run = drainBoth(runCoachTurn({
    supabase, roomId: "room-1", conversationId: "c", question: "Coach me on magnetism", topics: [magnetTopic], userId: "user-1",
    deps: {
      director: fixedDirector(spec),
      retrieveForRoom: async () => [magnetChunk],
      generateCoachQuestion: async () => ({ question, expectedConcepts: concepts, sourceChunkIds: [magnetChunk.id], sourceMarkers: [] }),
      rewriteCoachQuestion: async (args) => {
        calls.push(args.violations);
        return rewrite(args);
      }
    }
  }));
  return { run, saved, spec };
}

test("floor: a failing question is rewritten once; concepts, sources and spec are untouched", async () => {
  const calls: string[][] = [];
  const { run, saved, spec } = openWith(burdened, async () => "You push two north ends together. What will happen? Why?", calls);
  const { log, done } = await run;
  assert.equal(calls.length, 1);
  const after = saved.at(-1) as Extract<CoachState, { kind: "awaiting_answer" }>;
  assert.equal(after.question, "You push two north ends together. What will happen? Why?");
  assert.equal(done.answer.text, after.question);
  assert.deepEqual(after.expectedConcepts, concepts);
  assert.deepEqual(after.sourceChunkIds, [magnetChunk.id]);
  assert.deepEqual(after.issuedChallenge?.spec, spec);
  assert.equal((log.languageFloorEnforcement as { rewriteAccepted: boolean }).rewriteAccepted, true);
});

test("floor: a rewrite that lowers the reasoning demand is rejected and the original stands", async () => {
  const calls: string[][] = [];
  const { run, saved } = openWith(burdened, async () => "What is a magnet?", calls);
  const { log } = await run;
  assert.equal(calls.length, 1);
  assert.equal((saved.at(-1) as { question: string }).question, burdened);
  assert.equal((log.languageFloorEnforcement as { rejectedReason: string }).rejectedReason, "dropped the reasoning demand");
});

test("floor: at most one rewrite, even when the rewrite also fails", async () => {
  const calls: string[][] = [];
  const { run, saved } = openWith(burdened, async () => "Explain and describe, whereby magnets act?", calls);
  await run;
  assert.equal(calls.length, 1);
  assert.equal((saved.at(-1) as { question: string }).question, burdened);
});

test("floor: a passing question never calls the rewrite", async () => {
  const calls: string[][] = [];
  const { run } = openWith("You push two north ends together. What will happen? Why?", async () => "x", calls);
  await run;
  assert.equal(calls.length, 0);
});

test("floor: 'make it simpler' output is enforced too, keeping the encounter", async () => {
  const calls: string[][] = [];
  const spec = specFor("explain");
  const { supabase, saved } = recordingSupabase(pending(spec));
  await drainBoth(runCoachTurn({
    supabase, roomId: "room-1", conversationId: "c", question: "Make it simpler", topics: [magnetTopic],
    deps: {
      fetchChunksByIds: async () => [magnetChunk],
      generateCoachQuestion: async () => ({ question: burdened, expectedConcepts: [], sourceChunkIds: [], sourceMarkers: [] }),
      rewriteCoachQuestion: async (args) => { calls.push(args.violations); return "Two north ends meet. Why do they push apart?"; }
    }
  }));
  const after = saved.at(-1) as Extract<CoachState, { kind: "awaiting_answer" }>;
  assert.equal(calls.length, 1);
  assert.equal(after.question, "Two north ends meet. Why do they push apart?");
  assert.equal(after.issuedChallenge?.encounterId, "enc-1");
  assert.deepEqual(after.expectedConcepts, concepts);
});

// ===========================================================================
// Review fix 2: ONE canonical source per teaching route
// ===========================================================================

test("routes: the committed projection is exactly what the KB records generate (drift check)", async () => {
  const { readFileSync } = await import("node:fs");
  const { join } = await import("node:path");
  const { ROUTE_RECORDS } = await import("./learning/director");
  const { projectRoutePolicy } = await import("./route-policy-projection");
  const committed = JSON.parse(readFileSync(join(__dirname, "generated", "route-policies.json"), "utf8"));
  const regenerated = Object.fromEntries(Object.values(ROUTE_RECORDS).map((name) => {
    const record = `knowledge/teaching-coaching/${name}.md`;
    return [record, projectRoutePolicy(record, readFileSync(join(__dirname, "..", "..", "..", record), "utf8"))];
  }));
  assert.deepEqual(committed, regenerated, "Run `pnpm --filter @studigo/web generate:routes` after editing a KB record.");
});

test("routes: every route's spec.routeRecord resolves, and its rules come verbatim from that record", async () => {
  const { readFileSync } = await import("node:fs");
  const { join } = await import("node:path");
  const { LEARNING_ROUTES } = await import("./learning");
  for (const route of LEARNING_ROUTES) {
    const spec = specFor("explain", route);
    const markdown = readFileSync(join(__dirname, "..", "..", "..", spec.routeRecord), "utf8");
    const guidance = renderRouteGuidance(spec);
    const ruleLines = guidance.filter((line) => markdown.includes(`- ${line}`));
    assert.ok(ruleLines.length >= 2, `${route}: rules must come from ${spec.routeRecord}`);
  }
});

test("routes: coach-render.ts holds no hand-maintained route policy", async () => {
  const { readFileSync } = await import("node:fs");
  const { join } = await import("node:path");
  const source = readFileSync(join(__dirname, "coach-render.ts"), "utf8");
  assert.doesNotMatch(source, /sequence:\s*\[/);
  assert.doesNotMatch(source, /rules:\s*\[/);
});

// ===========================================================================
// Review fix 3: support/reveal tracked from the RESOLVED intent, monotonic,
// on the SAME encounter
// ===========================================================================

type Pending = Extract<CoachState, { kind: "awaiting_answer" }>;

function answerTurn(state: CoachState, question: string, evaluation: { intent: "answer" | "help_request" | "show_answer" | "irrelevant"; concepts: Array<{ id: string; status: "demonstrated" | "partial" | "absent" | "contradicted" }> }) {
  const { supabase, saved } = recordingSupabase(state);
  let revealed = false;
  let feedbackCalled = false;
  const run = drainBoth(runCoachTurn({
    supabase, roomId: "room-1", conversationId: "c", question, topics: [magnetTopic],
    deps: {
      fetchChunksByIds: async () => [magnetChunk],
      evaluateCoachAnswer: async () => evaluation,
      generateCoachFeedback: async () => { feedbackCalled = true; return "Think about the ends."; },
      renderCoachSupport: async () => "Think about the ends.",
      answerFromRetrievedContext: async () => { revealed = true; return { text: "Like poles push apart [1].", citations: [], grounded: true }; }
    }
  }));
  return { run, saved, flags: () => ({ revealed, feedbackCalled }) };
}

test("support: an apparent answer the evaluator resolves to help_request records a hint", async () => {
  const { run, saved } = answerTurn(pending(initialSpec), "hmm can you nudge me a little on the ends thing", { intent: "help_request", concepts: [] });
  await run;
  assert.equal((saved.at(-1) as Pending).issuedChallenge?.scaffoldUsed, 2);
  assert.equal((saved.at(-1) as Pending).issuedChallenge?.encounterId, "enc-1");
});

test("support: an apparent answer the evaluator resolves to show_answer takes the reveal path and records a reveal", async () => {
  const { run, saved, flags } = answerTurn(pending(initialSpec), "just tell me what it is please, I give up on this one", { intent: "show_answer", concepts: [] });
  const { log } = await run;
  assert.deepEqual(flags(), { revealed: true, feedbackCalled: false });
  assert.equal(log.outcome, "show_answer");
  assert.equal((saved.at(-1) as Pending).issuedChallenge?.scaffoldUsed, 5);
});

test("support: the clue after a miss is recorded", async () => {
  const wrong = answerTurn(pending(initialSpec), "All magnets always pull together", {
    intent: "answer", concepts: [{ id: "opposites_attract", status: "demonstrated" }, { id: "likes_repel", status: "contradicted" }]
  });
  await wrong.run;
  const afterWrong = wrong.saved.at(-1) as Pending;
  assert.equal(afterWrong.issuedChallenge?.scaffoldUsed, 2);

});

test("support is monotonic on one encounter: example then simplify never lowers it", async () => {
  const spec = specFor("explain");
  const { supabase, saved } = recordingSupabase(pending(spec));
  const deps = {
    fetchChunksByIds: async () => [magnetChunk],
    renderCoachSupport: async () => "A fridge magnet sticks to the door.",
    rewriteCoachQuestion: async () => "Why do the north ends push apart?"
  };
  const run = (question: string) => drainBoth(runCoachTurn({ supabase, roomId: "room-1", conversationId: "c", question, topics: [magnetTopic], deps }));
  await run("Show me an example");
  assert.equal((saved.at(-1) as Pending).issuedChallenge?.scaffoldUsed, 3);
  await run("Make it simpler");
  const after = saved.at(-1) as Pending;
  assert.equal(after.issuedChallenge?.scaffoldUsed, 3);
  assert.equal(after.issuedChallenge?.encounterId, "enc-1");
});

test("support: a correct answer after a hint still carries the hint, so it can never look independent", async () => {
  const { supabase, saved } = recordingSupabase(pending(initialSpec));
  const deps = {
    fetchChunksByIds: async () => [magnetChunk],
    renderCoachSupport: async () => "Think about the same ends.",
    generateCoachFeedback: async () => "That's it.",
    evaluateCoachAnswer: async () => ({
      intent: "answer" as const,
      concepts: [{ id: "opposites_attract", status: "demonstrated" as const }, { id: "likes_repel", status: "demonstrated" as const }]
    })
  };
  const run = (question: string) => drainBoth(runCoachTurn({ supabase, roomId: "room-1", conversationId: "c", question, topics: [magnetTopic], deps }));
  await run("I don't know");
  await run("Opposite ends pull together and the same ends push apart");
  const after = saved.at(-1) as Extract<CoachState, { kind: "awaiting_control" }>;
  assert.equal(after.kind, "awaiting_control");
  assert.equal(after.issuedChallenge?.encounterId, "enc-1");
  assert.equal(after.issuedChallenge?.scaffoldUsed, 2);
});

test("support: repeated help gives a hint, a stronger hint, then the answer", async () => {
  const { supabase, saved } = recordingSupabase(pending(initialSpec));
  const kinds: string[] = [];
  const deps = {
    fetchChunksByIds: async () => [magnetChunk],
    renderCoachSupport: async (args: { support: string }) => {
      kinds.push(args.support);
      if (args.support === "hint") return "Think about the same ends.";
      if (args.support === "worked_example") return "Same ends push apart.";
      return "A worked example.";
    }
  };
  const run = (question: string) => drainBoth(runCoachTurn({ supabase, roomId: "room-1", conversationId: "c", question, topics: [magnetTopic], deps }));

  await run("Give me a hint");
  assert.equal((saved.at(-1) as Pending).issuedChallenge?.scaffoldUsed, 2);
  await run("Give me a hint");
  assert.equal((saved.at(-1) as Pending).issuedChallenge?.scaffoldUsed, 3);
  const revealed = await run("Give me a hint");
  assert.equal((saved.at(-1) as Pending).issuedChallenge?.scaffoldUsed, 5);
  assert.equal((saved.at(-1) as Pending).question, "What happens when two north poles meet?");
  assert.match(revealed.done.answer.text, /Same ends push apart/);
  assert.deepEqual(kinds, ["hint", "hint", "worked_example"]);
});

test("support: unknown support stays unknown (null) and is never upgraded to a number", async () => {
  const { run, saved } = answerTurn(pending(initialSpec, null), "I'm stuck", { intent: "help_request", concepts: [] });
  await run;
  assert.equal((saved.at(-1) as Pending).issuedChallenge?.scaffoldUsed, null);
});

// A miss is worth a clue, then a clearer one, then the answer. After that he lets it go.
const missed = async (said: string, { used, intent = "answer", status = "absent", gauge = 50, before }: { before?: string; used: number; intent?: "answer" | "irrelevant" | "clarification"; status?: "absent" | "partial"; gauge?: number }) => {
  const { supabase, saved } = recordingSupabase(pending(initialSpec, used));
  const steps: Array<string | undefined> = [], read: string[] = [];
  const { done, log } = await drainBoth(runCoachTurn({
    supabase, roomId: "room-1", conversationId: "c", question: said, topics: [magnetTopic], gauge, ...(before ? { history: [{ role: "assistant" as const, content: before }] } : {}),
    deps: {
      fetchChunksByIds: async () => [magnetChunk],
      retrieveForRoom: async (args) => { read.push(args.query); return [magnetChunk]; },
      answerFromRetrievedContext: async (args) => ({ text: "France won it.", citations: [], grounded: args.question.includes("pole") }),
      evaluateCoachAnswer: async () => ({ intent, concepts: concepts.map(({ id }) => ({ id, status })) }),
      generateCoachFeedback: async (args) => { steps.push(args.step); return "Close. What do the two ends do when they meet?"; }
    }
  }));
  return { text: done.answer.text, outcome: log.outcome, stateAfter: log.stateAfter, steps, read, after: saved.at(-1) as Extract<CoachState, { kind: "awaiting_answer" }> };
};

test("a miss gets a clue, then a clearer clue, then the answer, on the same question", async () => {
  for (const [used, step, next] of [[0, "clue", 2], [2, "stronger", 3], [3, "tell", 5]] as const) {
    const turn = await missed("they pull together", { used });
    assert.deepEqual([turn.outcome, turn.steps, turn.after.issuedChallenge?.scaffoldUsed], ["incorrect", [step], next]);
    assert.equal(turn.after.question, "What happens when two north poles meet?", "a question inside the clue never replaces the one being answered");
    assert.deepEqual(turn.after.expectedConcepts, concepts);
  }
  assert.deepEqual((await missed("they do something", { used: 0, status: "partial" })).steps, ["clue"], "part of an answer earns a clue too");
});

test("a miss after the answer was told lets the question go", async () => {
  const turn = await missed("they pull together", { used: 5 });
  assert.deepEqual([turn.steps, turn.stateAfter], [[], "awaiting_control"]);
  assert.match(turn.text, /leave this one for now\.\n\nWant to try one from your pages\?$/);
});

test("something off topic is never a wrong answer, whatever the strictness", async () => {
  for (const gauge of [50, 95]) {
    const turn = await missed("pizza", { used: 0, intent: "irrelevant", gauge });
    assert.deepEqual([turn.outcome, turn.steps, turn.after.issuedChallenge?.scaffoldUsed], ["irrelevant", [], 0], "nothing was given, so nothing is counted as help");
    assert.equal(turn.after.question, "What happens when two north poles meet?");
    assert.match(turn.text, /puzzled/);
    assert.doesNotMatch(turn.text, /wrong|not the answer/);
  }
  const again = await missed("tacos", { used: 0, intent: "irrelevant", before: (await missed("pizza", { used: 0, intent: "irrelevant" })).text });
  assert.match(again.text, /Say it another way/, "he does not say the same line twice in a row");
  process.env.STUDIGO_TRY_AGAIN = "0";
  try {
    const turn = await missed("pizza", { used: 0, intent: "irrelevant" });
    assert.deepEqual([turn.outcome, turn.after.issuedChallenge?.scaffoldUsed], ["irrelevant", 2]);
  } finally { delete process.env.STUDIGO_TRY_AGAIN; }
});

test("their own question in the middle of one is answered from the pages, or honestly not", async () => {
  const off = await missed("Who won the 1998 World Cup?", { used: 0, intent: "irrelevant" });
  assert.deepEqual([off.outcome, off.steps, off.read.length > 0], ["clarification", [], true]);
  assert.match(off.text, /^I can't find that one in your pages/);
  assert.equal(off.after.issuedChallenge?.scaffoldUsed, 0, "not finding it is no help");
  assert.equal((await missed("What is a pole?", { used: 0, intent: "clarification" })).after.issuedChallenge?.scaffoldUsed, 2);
  assert.match(off.text, /back to the question: What happens when two north poles meet\?$/);
  assert.match((await missed("What is a pole?", { used: 0, intent: "clarification" })).text, /^France won it\.\n\nNow, back/);
});

test("a new question is told which ones were just asked, and offers do not count as questions", async () => {
  const seen: Array<string[] | undefined> = [];
  const { supabase } = recordingSupabase({ version: 1, kind: "awaiting_control", action: "more_practice", topicId: magnetTopic.id, sourceChunkIds: [] });
  await drainBoth(runCoachTurn({
    supabase, roomId: "room-1", conversationId: "c", question: "yes", topics: [magnetTopic],
    history: [
      { role: "assistant", content: "What happens when two north poles meet?" }, { role: "user", content: "Do they pull together?" },
      { role: "assistant", content: "Close. Picture two fridge magnets." },
      { role: "assistant", content: "Good try. That's a tricky one, so let's leave this one for now.\n\nWant to try one from your pages?" }
    ],
    deps: {
      retrieveForRoom: async () => [magnetChunk],
      generateCoachQuestion: async (args) => { seen.push(args.alreadyAsked); return { question: "What sticks to a magnet?", expectedConcepts: concepts, sourceChunkIds: [magnetChunk.id], sourceMarkers: [] }; }
    }
  }));
  assert.deepEqual(seen, [["What happens when two north poles meet?"]]);
});

test("with the switch off, a miss is corrected at once, as before", async () => {
  process.env.STUDIGO_TRY_AGAIN = "0";
  try {
    const turn = await missed("they pull together", { used: 0 });
    assert.deepEqual([turn.steps, turn.after.issuedChallenge?.scaffoldUsed], [[undefined], 5]);
  } finally { delete process.env.STUDIGO_TRY_AGAIN; }
});

test("what he is told to say on a miss keeps the answer back until the last step", () => {
  for (const outcome of ["incorrect", "partial"] as const) {
    for (const step of ["clue", "stronger"] as const) assert.match(buildCoachFeedbackSystem({ outcome, step }), /Do not (state|say) (it|the answer)/i);
    assert.doesNotMatch(buildCoachFeedbackSystem({ outcome, step: "clue" }), /Correct the whole answer|supply only the missing piece/);
    assert.match(buildCoachFeedbackSystem({ outcome, step: "tell" }), /own words/);
  }
  const styled = buildCoachFeedbackSystem({ outcome: "incorrect", step: "clue", pedagogyDirectives: ["[SOCRATIC] Always ask a question."] });
  assert.ok(styled.indexOf("Always ask a question") < styled.indexOf("even if a teaching style"), "his voice has the last word");
});

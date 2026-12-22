import assert from "node:assert/strict";
import test from "node:test";
import type { GeneratedQuestion } from "@studigo/ai";
import type { Topic } from "./rooms";
import type { PracticeEvidence } from "./study-planning";
import {
  DUPLICATE_SIMILARITY_THRESHOLD,
  MAX_PRACTICE_COUNT,
  buildPracticeQuestionSet,
  citationsForQuestions,
  classifyIntent,
  dedupeQuestions,
  buildPracticeTutorDirective,
  editDistance,
  explicitQuestionNumber,
  findNamedTopic,
  extractLatestPracticePromptsFromHistory,
  extractLatestPracticeSetFromHistory,
  extractPriorPromptsFromHistory,
  formatQuestionsForChat,
  isPracticeAnswerRequest,
  isPracticeHelpRequest,
  isPracticeReply,
  practicePromptForFollowup,
  isNearDuplicateText,
  resolvePracticeQuestion,
  resolvePracticeTopic,
  scoreReplyAgainstBlocks,
  wordsMatch,
  type PracticeSet
} from "./recommendation-engine";

function topic(overrides: Partial<Topic> = {}): Topic {
  return {
    id: "topic-1",
    room_id: "room-1",
    title: "Balanced and unbalanced forces",
    objective: "Explain how unbalanced forces change motion.",
    key_terms: [],
    priority: 60,
    order_index: 0,
    origin: "study_guide",
    mastery_score: 40,
    status: "learning",
    last_practiced_at: "2026-09-10T12:00:00Z",
    learner_edited: false,
    ...overrides
  };
}

function question(overrides: Partial<GeneratedQuestion> = {}): GeneratedQuestion {
  return {
    kind: "true_false",
    prompt: "Balanced forces change an object's speed.",
    choices: ["True", "False"],
    correctChoice: 1,
    expectedAnswer: null,
    acceptedAnswers: [],
    explanation: "Balanced forces do not change motion.",
    difficulty: "core",
    sourceMarkers: [1],
    ...overrides
  };
}

// ---------------------------------------------------------------------------
// classifyIntent
// ---------------------------------------------------------------------------

test("classifyIntent reads a digit count out of a practice-question request", () => {
  const intent = classifyIntent("Can you give me 10 questions on forces?");
  assert.deepEqual(intent, { type: "practice_questions", count: 10 });
});

test("classifyIntent reads a spelled-out count", () => {
  assert.deepEqual(classifyIntent("give me ten more questions"), { type: "practice_questions", count: 10 });
  assert.deepEqual(classifyIntent("ask me five practice questions"), { type: "practice_questions", count: 5 });
});

test("classifyIntent recognizes generic quiz requests without an explicit count", () => {
  assert.deepEqual(classifyIntent("quiz me on this topic"), { type: "practice_questions", count: 5 });
  assert.deepEqual(classifyIntent("give me some practice questions"), { type: "practice_questions", count: 5 });
});

test("classifyIntent clamps an out-of-range count instead of trusting the learner's number literally", () => {
  assert.deepEqual(classifyIntent("give me 500 questions"), { type: "practice_questions", count: MAX_PRACTICE_COUNT });
  assert.deepEqual(classifyIntent("give me 0 questions"), { type: "practice_questions", count: 1 });
});

test("classifyIntent leaves ordinary questions as plain Q&A", () => {
  assert.deepEqual(classifyIntent("What is Newton's second law?"), { type: "qa" });
  assert.deepEqual(classifyIntent("Can you explain balanced forces?"), { type: "qa" });
  assert.deepEqual(classifyIntent(""), { type: "qa" });
});

// ---------------------------------------------------------------------------
// resolvePracticeTopic
// ---------------------------------------------------------------------------

test("resolvePracticeTopic prefers a topic the learner names explicitly", () => {
  const topics = [topic({ id: "a", title: "Fossils and rock layers", priority: 40 }), topic({ id: "b", title: "Balanced and unbalanced forces", priority: 90 })];
  const resolved = resolvePracticeTopic({ message: "quiz me on fossils and rock layers", topics, evidence: [] });
  assert.equal(resolved?.topic.id, "a");
});

test("resolvePracticeTopic falls back to the learner's weakest topic when none is named", () => {
  const topics = [
    topic({ id: "strong", title: "Dissolving", mastery_score: 95, status: "mastered", priority: 40 }),
    topic({ id: "weak", title: "Balanced and unbalanced forces", mastery_score: 20, priority: 90, last_practiced_at: null, status: "not_started" })
  ];
  const resolved = resolvePracticeTopic({ message: "give me 5 questions", topics, evidence: [] });
  assert.equal(resolved?.topic.id, "weak");
});

test("resolvePracticeTopic falls back to teacher priority when every topic already looks mastered", () => {
  const topics = [
    topic({ id: "low", title: "Dissolving", mastery_score: 96, status: "mastered", priority: 40, last_practiced_at: "2026-09-12T00:00:00Z" }),
    topic({ id: "high", title: "Fossils and rock layers", mastery_score: 97, status: "mastered", priority: 90, last_practiced_at: "2026-09-12T00:00:00Z" })
  ];
  const resolved = resolvePracticeTopic({
    message: "give me 5 questions",
    topics,
    evidence: [],
    now: Date.parse("2026-09-12T06:00:00Z")
  });
  assert.equal(resolved?.topic.id, "high");
});

test("resolvePracticeTopic returns null when the room has no topics", () => {
  assert.equal(resolvePracticeTopic({ message: "give me 5 questions", topics: [], evidence: [] }), null);
});

// ---------------------------------------------------------------------------
// dedupe (k-shingling + Jaccard similarity)
// ---------------------------------------------------------------------------

test("isNearDuplicateText flags a trivially reworded restatement", () => {
  assert.ok(
    isNearDuplicateText(
      "What force acts on a book resting on a table?",
      "What force is acting on a book that is resting on a table?"
    )
  );
});

test("isNearDuplicateText does not flag two genuinely different questions", () => {
  assert.equal(
    isNearDuplicateText(
      "What force acts on a book resting on a table?",
      "Why does the Moon orbit the Earth instead of flying off into space?"
    ),
    false
  );
});

test("dedupeQuestions drops a candidate that repeats a prior prompt", () => {
  const candidates = [
    question({ prompt: "What force acts on a book resting on a table?" }),
    question({ prompt: "Why does a dropped ball accelerate toward the ground?" })
  ];
  const kept = dedupeQuestions(candidates, ["What force is acting on a book that is resting on a table?"]);
  assert.equal(kept.length, 1);
  assert.equal(kept[0].prompt, "Why does a dropped ball accelerate toward the ground?");
});

test("dedupeQuestions also drops near-duplicates within the same batch", () => {
  const candidates = [
    question({ prompt: "What happens when forces on an object are balanced?" }),
    question({ prompt: "What happens when the forces acting on an object are balanced?" }),
    question({ prompt: "What happens when forces on an object are unbalanced?" })
  ];
  const kept = dedupeQuestions(candidates);
  assert.equal(kept.length, 2);
});

test("dedupeQuestions threshold is exposed and reasonable", () => {
  assert.ok(DUPLICATE_SIMILARITY_THRESHOLD > 0 && DUPLICATE_SIMILARITY_THRESHOLD < 1);
});

// ---------------------------------------------------------------------------
// extractPriorPromptsFromHistory
// ---------------------------------------------------------------------------

test("extractPriorPromptsFromHistory pulls numbered prompts out of a prior coach reply", () => {
  const history = [
    { role: "user" as const, content: "give me 3 questions" },
    {
      role: "assistant" as const,
      content:
        "Here are 3 practice questions grounded in your study guide, focused on balanced and unbalanced forces:\n\n1. What force acts on a resting book? [1]\n\n2. (True or False) Balanced forces change speed. [2]\n\n3. Why does a pushed cart speed up? [1]\n\nAnswer any of these and I'll check your reasoning against the material."
    }
  ];
  const prompts = extractPriorPromptsFromHistory(history);
  assert.deepEqual(prompts, [
    "What force acts on a resting book?",
    "(True or False) Balanced forces change speed.",
    "Why does a pushed cart speed up?"
  ]);
});

test("extractPriorPromptsFromHistory ignores user turns and non-numbered assistant text", () => {
  const history = [
    { role: "user" as const, content: "1. this looks like a list but is from the learner" },
    { role: "assistant" as const, content: "Balanced forces do not change an object's motion." }
  ];
  assert.deepEqual(extractPriorPromptsFromHistory(history), []);
});

// ---------------------------------------------------------------------------
// buildPracticeQuestionSet — the RAG + LLM call is injected so this is a pure
// unit test of the orchestration (top-up retries, dedup, count enforcement).
// ---------------------------------------------------------------------------

const CHUNK = {
  id: "chunk-1",
  documentId: "doc-1",
  documentName: "Study guide.pdf",
  content: "Balanced forces do not change an object's motion.",
  similarity: 0.9,
  sourceType: "study_guide" as const,
  pageNumber: 1,
  pageLabel: "Page",
  priority: 90
};

// A pool of genuinely distinct subjects so a mock `generate` can stand in for
// a model that has enough unique material to draw on. Two prompts built from
// different subjects share only "explain"/"effect" (Jaccard ~0.5), so they
// stay under the near-duplicate threshold — unlike prompts that differ by a
// single index number, which the dedup layer rightly collapses.
const DISTINCT_SUBJECTS = [
  "gravity", "friction", "momentum", "inertia", "acceleration",
  "velocity", "buoyancy", "tension", "torque", "magnetism",
  "elasticity", "density", "thrust", "drag", "compression",
  "vibration", "rotation", "collision", "expansion", "conduction",
  "radiation", "convection", "reflection", "refraction", "resonance",
  "oscillation", "turbulence", "viscosity", "cohesion", "adhesion",
  "capillarity", "sublimation", "condensation", "evaporation", "crystallization",
  "diffraction", "polarization", "ionization", "combustion", "fermentation"
];
let subjectCursor = 0;
function distinctQuestion(): GeneratedQuestion {
  const subject = DISTINCT_SUBJECTS[subjectCursor % DISTINCT_SUBJECTS.length];
  subjectCursor += 1;
  return question({ prompt: `Explain the effect of ${subject} here?` });
}

test("buildPracticeQuestionSet returns exactly the requested count when the model has enough unique material", async () => {
  const generate = async ({ count }: { count: number }) => {
    return Array.from({ length: count }, () => distinctQuestion());
  };
  const result = await buildPracticeQuestionSet({ chunks: [CHUNK], count: 10, generate: generate as never });
  assert.equal(result.length, 10);
  const prompts = new Set(result.map((q) => q.prompt));
  assert.equal(prompts.size, 10, "no duplicates should reach the learner");
});

test("buildPracticeQuestionSet tops up with additional attempts when the first batch has duplicates", async () => {
  let call = 0;
  const generate = async ({ count }: { count: number }) => {
    call += 1;
    if (call === 1) {
      // The model returns mostly the same question restated — realistic failure mode.
      return Array.from({ length: count }, () => question({ prompt: "What happens when forces on an object are balanced?" }));
    }
    return Array.from({ length: count }, () => distinctQuestion());
  };
  const result = await buildPracticeQuestionSet({ chunks: [CHUNK], count: 5, generate: generate as never });
  assert.equal(result.length, 5);
  assert.ok(call > 1, "should have retried after the first batch collapsed to duplicates");
  const prompts = new Set(result.map((q) => q.prompt));
  assert.equal(prompts.size, 5);
});

test("buildPracticeQuestionSet excludes prior conversation prompts across every attempt", async () => {
  const prior = ["What happens when forces on an object are balanced?"];
  const generate = async ({ count }: { count: number }) =>
    Array.from({ length: count }, () => question({ prompt: "What happens when forces on an object are balanced?" }));
  const result = await buildPracticeQuestionSet({ chunks: [CHUNK], count: 3, priorPrompts: prior, generate: generate as never });
  assert.equal(result.length, 0, "a model that only ever repeats the prior prompt should yield nothing, not a duplicate");
});

test("buildPracticeQuestionSet never asks for more than the bounded retry budget implies", async () => {
  const requestedCounts: number[] = [];
  const generate = async ({ count }: { count: number }) => {
    requestedCounts.push(count);
    return [];
  };
  await buildPracticeQuestionSet({ chunks: [CHUNK], count: MAX_PRACTICE_COUNT, generate: generate as never });
  assert.equal(requestedCounts.length, 3, "gives up after a bounded number of attempts rather than looping forever");
  // About 126 tokens a question, with a third spare, against the 4,096 one answer may use.
  for (const count of requestedCounts) assert.ok(count * 126 * 1.33 <= 4096, `asked for ${count}`);
});

test("buildPracticeQuestionSet returns nothing when there are no chunks to ground on", async () => {
  const generate = async () => [question()];
  const result = await buildPracticeQuestionSet({ chunks: [], count: 5, generate: generate as never });
  assert.equal(result.length, 0);
});

// ---------------------------------------------------------------------------
// formatQuestionsForChat / citationsForQuestions
// ---------------------------------------------------------------------------

test("formatQuestionsForChat never self-narrates coaching directives, only content", () => {
  const text = formatQuestionsForChat({
    questions: [question({ prompt: "What force acts on a resting book?" })],
    topicTitle: "Balanced and unbalanced forces",
    sourceLabel: "Study guide.pdf"
  });
  assert.ok(text.includes("What force acts on a resting book?"));
  assert.ok(!/coaching style|learning tradition|practice protocol/i.test(text));
});

test("formatQuestionsForChat explains itself instead of returning an empty reply when nothing survives dedup", () => {
  const text = formatQuestionsForChat({ questions: [], topicTitle: "Balanced and unbalanced forces", sourceLabel: "Study guide.pdf" });
  assert.ok(text.toLowerCase().includes("don't have enough"));
});

test("citationsForQuestions only keeps citations the returned questions actually cite", () => {
  const available = [
    { marker: 1, documentId: "doc-1", documentName: "Study guide.pdf", pageNumber: 1, pageLabel: "Page" },
    { marker: 2, documentId: "doc-1", documentName: "Study guide.pdf", pageNumber: 2, pageLabel: "Page" }
  ];
  const kept = citationsForQuestions([question({ sourceMarkers: [2] })], available as never);
  assert.deepEqual(kept.map((c) => c.marker), [2]);
});

// ---------------------------------------------------------------------------
// End-to-end: the whole engine as one brain. A learner asks for a count on no
// named topic; the engine must classify the intent, pick the weakest topic
// from mastery, generate that many grounded non-repeating questions, format a
// reply that states only content, and keep just the citations actually used.
// ---------------------------------------------------------------------------

test("the engine composes intent -> topic -> grounded set -> reply -> citations as one pipeline", async () => {
  subjectCursor = 0;
  const topics = [
    topic({ id: "strong", title: "Dissolving", mastery_score: 96, status: "mastered", priority: 40, last_practiced_at: "2026-09-12T00:00:00Z" }),
    topic({ id: "weak", title: "Balanced and unbalanced forces", mastery_score: 18, status: "learning", priority: 90, last_practiced_at: null })
  ];

  const intent = classifyIntent("give me 10 questions");
  assert.deepEqual(intent, { type: "practice_questions", count: 10 });

  const resolved = resolvePracticeTopic({ message: "give me 10 questions", topics, evidence: [] });
  assert.equal(resolved?.topic.id, "weak", "no named topic -> falls back to the weakest by mastery");

  const generate = async ({ count }: { count: number }) => Array.from({ length: count }, () => distinctQuestion());
  const questions = await buildPracticeQuestionSet({
    chunks: [CHUNK],
    topicTitle: resolved!.topic.title,
    count: (intent as { count: number }).count,
    generate: generate as never
  });
  assert.equal(questions.length, 10);
  assert.equal(new Set(questions.map((q) => q.prompt)).size, 10);

  const reply = formatQuestionsForChat({
    questions,
    topicTitle: resolved!.topic.title,
    sourceLabel: "Study guide.pdf"
  });
  assert.ok(reply.includes("10 practice questions"));
  assert.ok(reply.toLowerCase().includes("balanced and unbalanced forces"));
  assert.ok(!/coaching style|learning tradition|practice protocol/i.test(reply), "reply must never self-narrate directives");

  const available = [
    { marker: 1, documentId: "doc-1", documentName: "Study guide.pdf", pageNumber: 1, pageLabel: "Page" },
    { marker: 2, documentId: "doc-1", documentName: "Study guide.pdf", pageNumber: 2, pageLabel: "Page" }
  ];
  const citations = citationsForQuestions(questions, available as never);
  assert.deepEqual(citations.map((c) => c.marker), [1], "only marker 1 is cited by the generated questions");
});

void ({} as PracticeEvidence);


test("practice follow-up helpers recognize a stuck learner and preserve the original question", () => {
  const history = [
    { role: "user" as const, content: "give me 3 questions" },
    { role: "assistant" as const, content: "Here are 3 practice questions grounded in your Study Room materials, focused on water:\n\n1. What are the three forms of water? [1]\n\n2. What causes evaporation? [1]\n\n3. What is condensation? [1]" }
  ];
  assert.deepEqual(extractLatestPracticePromptsFromHistory(history), [
    "What are the three forms of water?",
    "What causes evaporation?",
    "What is condensation?"
  ]);
  assert.equal(practicePromptForFollowup("pizza", extractLatestPracticePromptsFromHistory(history)), "What are the three forms of water?");
  assert.equal(practicePromptForFollowup("2: heat", extractLatestPracticePromptsFromHistory(history)), "What causes evaporation?");
  assert.equal(isPracticeHelpRequest("I don't know"), true);
  assert.equal(isPracticeHelpRequest("hint please"), true);
  assert.equal(isPracticeHelpRequest("liquid, gas, solid"), false);
});


// ---------------------------------------------------------------------------
// Replying to a practice set without a number, an exact word, or perfect spelling
// ---------------------------------------------------------------------------

const SET_TEXT = [
  "Here are 4 practice questions grounded in your Study Room materials, focused on the water cycle:",
  "",
  "1. What are the three forms of water? [1]",
  "",
  "2. What process turns liquid water into vapor? [2]",
  "   a) Condensation",
  "   b) Evaporation",
  "   c) Precipitation",
  "",
  "3. (True or False) Clouds form when vapor cools and condenses. [2]",
  "",
  "4. Why does ice float on liquid water? [3]",
  "",
  "Answer any of these and I'll check the idea, not whether your wording matches the study guide.",
  "If you're stuck, say \u201chint\u201d or \u201cI don't know.\u201d I'll nudge you first, then show a model answer if you need it."
].join("\n");

const SET: PracticeSet = extractLatestPracticeSetFromHistory([
  { role: "user", content: "give me 4 questions" },
  { role: "assistant", content: SET_TEXT }
])!;

test("a practice set is read with its multiple-choice options and without the closing guidance", () => {
  assert.equal(SET.prompts.length, 4);
  assert.equal(SET.prompts[0], "What are the three forms of water?");
  assert.match(SET.blocks[1], /b\) Evaporation/);
  assert.doesNotMatch(SET.blocks[3], /Answer any of these/);
});

test("a numbered outline is not mistaken for a practice set", () => {
  const outline = "**Short answer:** Water cycles.\n\n## Steps\n\n1. Evaporation lifts vapor [1]\n2. Condensation forms clouds [2]";
  assert.equal(extractLatestPracticeSetFromHistory([{ role: "assistant", content: outline }]), null);
  assert.deepEqual(extractLatestPracticePromptsFromHistory([{ role: "assistant", content: outline }]), []);
});

test("a practice set stops being the thing being answered once the conversation has moved on", () => {
  const moved = [
    { role: "assistant" as const, content: SET_TEXT },
    ...Array.from({ length: 8 }, (_, index) => ({
      role: index % 2 === 0 ? ("user" as const) : ("assistant" as const),
      content: `message ${index}`
    }))
  ];
  assert.equal(extractLatestPracticeSetFromHistory(moved), null);
});

test("the question number is read however the learner writes it, but a number inside an answer is not one", () => {
  assert.equal(explicitQuestionNumber("2. evaporation"), 2);
  assert.equal(explicitQuestionNumber("2) evaporation"), 2);
  assert.equal(explicitQuestionNumber("#3 true"), 3);
  assert.equal(explicitQuestionNumber("q4: density"), 4);
  assert.equal(explicitQuestionNumber("Question 2 is b"), 2);
  assert.equal(explicitQuestionNumber("for question two I think b"), 2);
  assert.equal(explicitQuestionNumber("the third one is true"), 3);
  assert.equal(explicitQuestionNumber("it takes 3 forms"), null);
  assert.equal(explicitQuestionNumber("ice, liquid and vapor"), null);
  assert.equal(explicitQuestionNumber("I have one question about this"), null);
});

test("slight misspellings count as the same word, and short or different words do not", () => {
  assert.equal(editDistance("evaporation", "evaperation"), 1);
  assert.equal(editDistance("form", "from"), 1, "a swapped pair is one edit");
  assert.equal(wordsMatch("evaperation", "evaporation"), true);
  assert.equal(wordsMatch("condensasion", "condensation"), true);
  assert.equal(wordsMatch("vapour", "vapor"), true);
  assert.equal(wordsMatch("evaporating", "evaporation"), true, "a shared stem");
  assert.equal(wordsMatch("ice", "ace"), false, "three letters or fewer must match exactly");
  assert.equal(wordsMatch("pizza", "precipitation"), false);
  assert.equal(wordsMatch("density", "evaporation"), false);
});

test("a reply that names no question is matched to the question it is about, misspellings included", () => {
  assert.deepEqual(resolvePracticeQuestion("evaperation", SET), { index: 1, by: "wording" });
  assert.deepEqual(resolvePracticeQuestion("b", SET), { index: null, by: null }, "a bare letter fits no question uniquely");
  assert.deepEqual(resolvePracticeQuestion("ice is less dense so it floats", SET), { index: 3, by: "wording" });
  assert.equal(resolvePracticeQuestion("clouds form when vapour cools", SET).index, 2);
  assert.deepEqual(resolvePracticeQuestion("2) heat", SET), { index: 1, by: "number" });
  assert.deepEqual(resolvePracticeQuestion("anything at all", { prompts: ["Only one?"], blocks: ["1. Only one?"] }), { index: 0, by: "only" });
});

test("an unrelated or ambiguous reply is never silently graded against question one", () => {
  assert.deepEqual(resolvePracticeQuestion("pizza", SET), { index: null, by: null });
  assert.deepEqual(resolvePracticeQuestion("water", SET), { index: null, by: null }, "water appears in several questions");
  assert.deepEqual(scoreReplyAgainstBlocks("pizza", SET.blocks), [0, 0, 0, 0]);
});

test("a hedged answer, a hint request or a bare word is a practice reply; a new question or small talk is not", () => {
  for (const reply of ["evaporation", "is it evaporation?", "i think b", "2", "idk", "i dont know", "hnit please", "can you give me a hint?", "liquid, solid, gas", "pizza"]) {
    assert.equal(isPracticeReply(reply), true, reply);
  }
  for (const reply of ["thanks", "ok", "Thank you!", "why does ice float?", "what is a front", "explain condensation", ""]) {
    assert.equal(isPracticeReply(reply), false, reply);
  }
});

test("help and answer requests are recognised through shorthand and typos without catching real answers", () => {
  for (const reply of ["idk", "dunno", "i dont know", "i dnt know", "not sure", "no idea", "hnit", "show me the answer", "what's the answer"]) {
    assert.equal(isPracticeHelpRequest(reply), true, reply);
  }
  for (const reply of ["liquid, gas, solid", "mint", "the sun heats the water", "helps plants grow"]) {
    assert.equal(isPracticeHelpRequest(reply), false, reply);
  }
  assert.equal(isPracticeAnswerRequest("show me the answer"), true);
  assert.equal(isPracticeAnswerRequest("hint please"), false);
});

test("the tutor is told which question it is grading, to ignore spelling, and what to do with an unrelated reply", () => {
  const decided = buildPracticeTutorDirective({ set: SET, resolution: { index: 1, by: "number" }, wantsHelp: false, wantsAnswer: false });
  assert.match(decided, /practice question 2/);
  assert.match(decided, /b\) Evaporation/);
  assert.doesNotMatch(decided, /did not say which/);
  assert.match(decided, /spelling/i);
  assert.match(decided, /unrelated/i);

  const guessed = buildPracticeTutorDirective({ set: SET, resolution: { index: 3, by: "wording" }, wantsHelp: false, wantsAnswer: false });
  assert.match(guessed, /most likely answers question 4/);
  assert.match(guessed, /What are the three forms of water/, "the whole set is shown so the guess can be overruled");

  const unknown = buildPracticeTutorDirective({ set: SET, resolution: { index: null, by: null }, wantsHelp: false, wantsAnswer: false });
  assert.match(unknown, /ask which question they mean/);

  const stuck = buildPracticeTutorDirective({ set: SET, resolution: { index: 0, by: "number" }, wantsHelp: true, wantsAnswer: false });
  assert.match(stuck, /Do not mark them wrong/);
  const reveal = buildPracticeTutorDirective({ set: SET, resolution: { index: 0, by: "number" }, wantsHelp: true, wantsAnswer: true });
  assert.match(reveal, /model answer/);
});

// ---------------------------------------------------------------------------
// Typos in requests and topic names
// ---------------------------------------------------------------------------

test("a practice request is understood through typos in its command words", () => {
  assert.deepEqual(classifyIntent("qiuz me"), { type: "practice_questions", count: 5 });
  assert.deepEqual(classifyIntent("give me 3 qestions"), { type: "practice_questions", count: 3 });
  assert.deepEqual(classifyIntent("give me 4 practise questions"), { type: "practice_questions", count: 4 });
  assert.deepEqual(classifyIntent("5 practcie questions please"), { type: "practice_questions", count: 5 });
  assert.equal(classifyIntent("what is a questionnaire").type, "qa");
  assert.equal(classifyIntent("explain photosynthesis").type, "qa");
});

test("a topic is found by name through misspellings and word endings, never by guesswork between two", () => {
  const topics = [
    topic({ id: "t1", title: "Photosynthesis" }),
    topic({ id: "t2", title: "Balanced and unbalanced forces" }),
    topic({ id: "t3", title: "Phase changes and conservation of matter" })
  ];
  assert.equal(findNamedTopic(topics, "questions on photosythesis")?.id, "t1");
  assert.equal(findNamedTopic(topics, "quiz me on unbalenced forces and balanced")?.id, "t2");
  assert.equal(findNamedTopic(topics, "phase change and conservation of mater")?.id, "t3");
  assert.equal(findNamedTopic(topics, "Photosynthesis")?.id, "t1", "an exact title still wins");
  assert.equal(findNamedTopic(topics, "give me some practice"), undefined);
  assert.equal(findNamedTopic(topics, "forces"), undefined, "one word of a three-word title is not naming it");

  const similar = [topic({ id: "a", title: "Rock layers" }), topic({ id: "b", title: "Rock layers" })];
  assert.equal(findNamedTopic(similar, "rock layers please")?.id, "a", "an identical title is matched exactly first");
  const near = [topic({ id: "a", title: "Cell division" }), topic({ id: "b", title: "Cell divisions" })];
  assert.equal(findNamedTopic(near, "cel divison"), undefined, "two equally close topics name neither");
});

import assert from "node:assert/strict";
import { test } from "node:test";
import {
  buildStudyPack,
  choiceIsCorrect,
  formatPackDate,
  isStudyPack,
  parsePackQuery,
  spreadByKind,
  type BuildStudyPackInput,
  type PackQuestionSource,
  type PackSession
} from "./study-pack";

const ROOM = "6f1c2a4e-9b3d-4f5a-8c7e-1a2b3c4d5e6f";
const DAYS_MESSAGE = "days must be one or more weekdays from 0 (Sunday) to 6 (Saturday), separated by commas.";
const onA = { blockKey: "doc-1:b1", pageNumber: 2 };
const onB = { blockKey: "doc-1:b2", pageNumber: 5 };
const gone = { blockKey: "doc-old:b9", pageNumber: 3 };

const session: PackSession = {
  date: "2026-12-28",
  label: "Day 1",
  minutes: 30,
  steps: [{ topicId: "photo", title: "Photosynthesis", kind: "learn", minutes: 15 }]
};

function question(overrides: Partial<PackQuestionSource> & { id: string }): PackQuestionSource {
  return {
    topicId: "photo",
    kind: "multiple_choice",
    prompt: "What does a plant need?",
    choices: ["Light", "Sand"],
    correctChoice: 0,
    expectedAnswer: null,
    explanation: "Plants use light to make food.",
    citations: [{ chunkId: "chunk-1", pageNumber: 2 }],
    ...overrides
  };
}

function input(overrides: Partial<BuildStudyPackInput> = {}): BuildStudyPackInput {
  return {
    roomId: ROOM,
    classTitle: "  Biology   Unit 3 ",
    subject: "Science",
    testDate: "2026-12-30",
    days: [1, 3, 5],
    minutes: 15,
    createdAt: "2026-12-24T10:00:00.000Z",
    topics: [
      { id: "photo", title: "Photosynthesis", objective: "Explain how plants make food", keyTerms: ["chlorophyll"] },
      { id: "cells", title: "Cells", objective: null, keyTerms: [] }
    ],
    guide: {
      version: 1,
      chapters: [{
        id: "c1",
        title: "Photosynthesis",
        objective: "Explain how plants make food",
        objectiveEvidence: [],
        facts: [
          { id: "f1", text: "Plants use light to make sugar.", evidence: [onA] },
          { id: "f2", text: "Old fact from a removed file.", evidence: [gone] },
          { id: "f3", text: "Leaves hold chlorophyll.", evidence: [onB] }
        ],
        terms: [{ id: "t1", term: "Chlorophyll", definition: "The green pigment in leaves.", evidence: [onB] }],
        examples: [],
        practice: [],
        answers: []
      }, {
        id: "c2",
        title: "Glossary",
        objective: "",
        objectiveEvidence: [],
        facts: [],
        terms: [
          { id: "t2", term: "chlorophyll", definition: "Pigment that absorbs light.", evidence: [onA] },
          { id: "t3", term: "Osmosis", definition: "Water moving through a membrane.", evidence: [onA] }
        ],
        examples: [],
        practice: [],
        answers: []
      }]
    },
    questions: [
      question({ id: "q1" }),
      question({ id: "q-stale", citations: [{ chunkId: "chunk-gone", pageNumber: 4 }] }),
      question({ id: "q-uncited", citations: [] }),
      question({ id: "q-other", topicId: "cells" }),
      question({ id: "q-short", kind: "short_answer", choices: [], correctChoice: null, expectedAnswer: "Sugar and oxygen" })
    ],
    source: {
      blockKeys: new Set([onA.blockKey, onB.blockKey]),
      chunkIds: new Set(["chunk-1"])
    },
    plan: { sessions: [session], misses: [{ topicId: "cells", title: "Cells" }] },
    ...overrides
  } as BuildStudyPackInput;
}

test("facts and terms come from matched guide chapters, with only current evidence", () => {
  const pack = buildStudyPack(input());
  const photo = pack.topics.find((topic) => topic.id === "photo")!;
  assert.equal(photo.status, "ready");
  assert.deepEqual(photo.facts, [
    { text: "Plants use light to make sugar.", page: 2 },
    { text: "Leaves hold chlorophyll.", page: 5 }
  ]);
  assert.deepEqual(photo.terms.map((term) => term.term), ["Chlorophyll"]);
});

test("a glossary term joins a topic only when it is one of the topic's key terms", () => {
  const pack = buildStudyPack(input());
  const photo = pack.topics.find((topic) => topic.id === "photo")!;
  assert.deepEqual(photo.terms.map((term) => term.term), ["Chlorophyll"]);
  const cells = pack.topics.find((topic) => topic.id === "cells")!;
  assert.deepEqual(cells.terms, []);
});

test("a topic with nothing ready is listed as not ready and filled with nothing", () => {
  const pack = buildStudyPack(input({ guide: null, questions: [] }));
  assert.deepEqual(pack.topics.map((topic) => topic.status), ["not_ready", "not_ready"]);
  assert.deepEqual(pack.topics[0], {
    id: "photo",
    title: "Photosynthesis",
    objective: "Explain how plants make food",
    status: "not_ready",
    facts: [],
    terms: [],
    questions: []
  });
});

test("only saved questions with a current source and a real answer are used", () => {
  const pack = buildStudyPack(input());
  const photo = pack.topics.find((topic) => topic.id === "photo")!;
  assert.deepEqual(photo.questions.map((item) => item.id), ["q1", "q-short"]);
  const mc = photo.questions[0]!;
  assert.equal(mc.answer, "Light");
  assert.equal(mc.correctIndex, 0);
  assert.equal(mc.explanation, "Plants use light to make food.");
  assert.deepEqual(mc.pages, [2]);
  const short = photo.questions[1]!;
  assert.equal(short.answer, "Sugar and oxygen");
  assert.equal(short.correctIndex, null);
});

test("a question whose choices and expected answer are both missing is dropped", () => {
  const pack = buildStudyPack(input({
    questions: [question({ id: "broken", choices: ["Light"], correctChoice: 0, expectedAnswer: null })]
  }));
  assert.equal(pack.topics[0]!.questions.length, 0);
  assert.equal(pack.topics[0]!.status, "ready");
});

test("at most eight questions per topic, spread across the kinds", () => {
  const many: PackQuestionSource[] = [
    ...Array.from({ length: 10 }, (_, index) => question({ id: `mc-${index}`, prompt: `MC ${index}` })),
    ...Array.from({ length: 10 }, (_, index) => question({
      id: `sa-${index}`, kind: "short_answer", prompt: `SA ${index}`, choices: [], correctChoice: null, expectedAnswer: "Answer"
    }))
  ];
  const pack = buildStudyPack(input({ questions: many }));
  const picked = pack.topics[0]!.questions;
  assert.equal(picked.length, 8);
  assert.equal(picked.filter((item) => item.kind === "multiple_choice").length, 4);
  assert.equal(picked.filter((item) => item.kind === "short_answer").length, 4);
  assert.deepEqual(picked.slice(0, 4).map((item) => item.kind), ["multiple_choice", "short_answer", "multiple_choice", "short_answer"]);
});

test("spreadByKind keeps the first items of each kind and respects the limit", () => {
  const items = [{ kind: "a", n: 1 }, { kind: "a", n: 2 }, { kind: "a", n: 3 }, { kind: "b", n: 4 }];
  assert.deepEqual(spreadByKind(items, 2).map((item) => item.n), [1, 4]);
  assert.deepEqual(spreadByKind(items, 10).map((item) => item.n), [1, 4, 2, 3]);
});

test("pack carries the plan and the class facts without changing them", () => {
  const pack = buildStudyPack(input());
  assert.equal(pack.version, 1);
  assert.equal(pack.classTitle, "Biology Unit 3");
  assert.equal(pack.testDate, "2026-12-30");
  assert.deepEqual(pack.sessions, [session]);
  assert.deepEqual(pack.misses, [{ topicId: "cells", title: "Cells" }]);
  assert.equal(isStudyPack(pack), true);
});

test("parsePackQuery applies defaults and accepts valid values", () => {
  const parsed = parsePackQuery(new URLSearchParams(`roomId=${ROOM}`));
  assert.deepEqual(parsed, { ok: true, value: { roomId: ROOM, days: [1, 3, 5], minutes: 15, page: "letter", format: "pdf", zone: 0 } });
  const custom = parsePackQuery(new URLSearchParams(`roomId=${ROOM}&days=6,0&minutes=20&page=a4&format=json&zone=-300`));
  assert.deepEqual(custom, { ok: true, value: { roomId: ROOM, days: [0, 6], minutes: 20, page: "a4", format: "json", zone: -300 } });
  const repeated = parsePackQuery(new URLSearchParams(`roomId=${ROOM}&days=3,1,3`));
  assert.deepEqual(repeated, { ok: true, value: { roomId: ROOM, days: [1, 3], minutes: 15, page: "letter", format: "pdf", zone: 0 } });
});

test("parsePackQuery returns a plain message for each bad input", () => {
  const cases: Array<[string, string]> = [
    ["", "roomId is required."],
    [`roomId=${ROOM}&zone=9999`, "zone must be minutes east of UTC."],
    [`roomId=${ROOM}&zone=noon`, "zone must be minutes east of UTC."],
    [`roomId=${ROOM}&days=7`, DAYS_MESSAGE],
    [`roomId=${ROOM}&days=abc`, DAYS_MESSAGE],
    [`roomId=${ROOM}&days=`, DAYS_MESSAGE],
    [`roomId=${ROOM}&minutes=45`, "minutes must be 10, 15, 20 or 30."],
    [`roomId=${ROOM}&minutes=5`, "minutes must be 10, 15, 20 or 30."],
    [`roomId=${ROOM}&page=legal`, "page must be letter or a4."],
    [`roomId=${ROOM}&format=docx`, "format must be pdf or json."]
  ];
  for (const [query, message] of cases) {
    const parsed = parsePackQuery(new URLSearchParams(query));
    assert.deepEqual(parsed, { ok: false, message }, query);
  }
  assert.deepEqual(parsePackQuery(new URLSearchParams("roomId=not-a-room")), { ok: false, message: "roomId must be a study room id." });
});

test("isStudyPack rejects anything that is not a pack", () => {
  assert.equal(isStudyPack(null), false);
  assert.equal(isStudyPack({ version: 2 }), false);
  assert.equal(isStudyPack({ ...buildStudyPack(input()), topics: [{ id: "x" }] }), false);
  assert.equal(isStudyPack(buildStudyPack(input())), true);
});

test("choiceIsCorrect is false for short answers and wrong picks", () => {
  assert.equal(choiceIsCorrect({ correctIndex: 1 }, 1), true);
  assert.equal(choiceIsCorrect({ correctIndex: 1 }, 0), false);
  assert.equal(choiceIsCorrect({ correctIndex: null }, 0), false);
});

test("formatPackDate writes readable dates and leaves odd values alone", () => {
  assert.equal(formatPackDate("2026-12-30"), "December 30, 2026");
  assert.equal(formatPackDate("2026-12-28", true), "Monday, December 28, 2026");
  assert.equal(formatPackDate("next Tuesday"), "next Tuesday");
  assert.equal(formatPackDate(null), null);
});

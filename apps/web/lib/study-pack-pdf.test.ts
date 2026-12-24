import assert from "node:assert/strict";
import { test } from "node:test";
import { PDFDocument } from "pdf-lib";
import type { StudyPack, PackTopic, PackQuestion } from "./study-pack";
import { buildStudyPackPdf, layoutStudyPack, wrapText, drawable, type DrawOp, type DrawPage, type TextMetrics } from "./study-pack-pdf";

const LETTER = { width: 612, height: 792 };
const A4 = { width: 595.28, height: 841.89 };
const MARGIN = 54;

const metrics: TextMetrics = {
  width: (text, size) => Array.from(text).length * size * 0.5,
  supports: (char) => char !== "★" && char !== "😀"
};

const longWord = "Supercalifragilisticexpialidocious".repeat(9);

function question(id: string, overrides: Partial<PackQuestion> = {}): PackQuestion {
  return {
    id,
    kind: "multiple_choice",
    prompt: `Which option is right for ${id}? Choose the best answer from the list.`,
    choices: ["Light", "Sand", "Water"],
    correctIndex: 0,
    answer: "Light",
    explanation: "Plants use light to make food.",
    pages: [2, 5],
    ...overrides
  };
}

function topic(index: number, overrides: Partial<PackTopic> = {}): PackTopic {
  return {
    id: `t${index}`,
    title: index === 0 ? `Topic with a ${longWord}` : `Topic ${index} ∑ x² ≤ 3 café naïve`,
    objective: "Explain the process in your own words, with an example from your files.",
    status: "ready",
    facts: [
      { text: "Plants use light to make sugar, which stores energy for later.", page: 2 },
      { text: longWord, page: null },
      { text: "Señor García’s résumé says “every vote counts” ★ and more.", page: 7 }
    ],
    terms: [{ term: "Chlorophyll", definition: "The green pigment in leaves that absorbs light.", page: 5 }],
    questions: [question(`q${index}a`), question(`q${index}b`, { kind: "short_answer", choices: [], correctIndex: null, answer: "Sugar and oxygen", explanation: null })],
    ...overrides
  };
}

function pack(topics: PackTopic[]): StudyPack {
  return {
    version: 1,
    roomId: "6f1c2a4e-9b3d-4f5a-8c7e-1a2b3c4d5e6f",
    classTitle: "Biology Unit 3: Plants and the way they feed themselves",
    subject: "Science",
    testDate: "2026-12-30",
    days: [1, 3, 5],
    minutes: 30,
    createdAt: "2026-12-24T10:00:00.000Z",
    sessions: [
      { date: "2026-12-28", label: "Day 1", minutes: 30, steps: [{ topicId: "t0", title: "Topic one", kind: "learn", minutes: 15 }, { topicId: "t1", title: "Topic two", kind: "alone", minutes: 15 }] },
      { date: "2026-12-29", label: "Day 2", minutes: 30, steps: [{ topicId: "t2", title: "Topic three", kind: "remember", minutes: 10 }] }
    ],
    misses: [{ topicId: "t9", title: "A topic that did not fit" }],
    topics
  };
}

function manyTopics(count: number): PackTopic[] {
  return Array.from({ length: count }, (_, index) => topic(index));
}

function textOps(page: DrawPage) {
  return page.ops.filter((op): op is Extract<DrawOp, { type: "text" }> => op.type === "text");
}

function allText(pages: DrawPage[]): string {
  return pages.flatMap((page) => textOps(page).map((op) => op.text)).join("\n");
}

test("every text, rule and box stays inside the margins on letter and A4", () => {
  for (const box of [LETTER, A4]) {
    const pages = layoutStudyPack(pack(manyTopics(12)), { ...box, metrics });
    for (const page of pages) {
      for (const op of page.ops) {
        if (op.type === "text") {
          assert.ok(op.x >= MARGIN - 0.01, `left edge ${op.text}`);
          assert.ok(op.x + metrics.width(op.text, op.size) <= box.width - MARGIN + 0.01, `right edge on page ${page.number}: ${op.text}`);
          if (op.baseline !== 28) assert.ok(op.baseline >= 64 - op.size, `bottom band on page ${page.number}: ${op.text}`);
          assert.ok(op.baseline <= box.height - 20, `top on page ${page.number}`);
        } else if (op.type === "rule") {
          assert.ok(op.x >= MARGIN - 0.01 && op.x + op.length <= box.width - MARGIN + 0.01, `rule on page ${page.number}`);
          assert.ok(op.y >= 64 - 0.01);
        } else {
          assert.ok(op.x >= MARGIN - 0.01 && op.x + op.size <= box.width - MARGIN + 0.01);
          assert.ok(op.y >= 64 - 0.01);
        }
      }
    }
  }
});

test("text on one page keeps visible clearance from the line above and below it", () => {
  const pages = layoutStudyPack(pack(manyTopics(40)), { ...LETTER, metrics });
  for (const page of pages) {
    const ops = textOps(page).filter((op) => op.baseline !== 28);
    for (const upper of ops) {
      for (const lower of ops) {
        if (upper.baseline <= lower.baseline) continue;
        const sideBySide = upper.x + metrics.width(upper.text, upper.size) <= lower.x || lower.x + metrics.width(lower.text, lower.size) <= upper.x;
        if (sideBySide) continue;
        const clearance = (upper.baseline - lower.baseline) - 0.75 * lower.size - 0.25 * upper.size;
        assert.ok(clearance >= 2, `too close on page ${page.number}: "${upper.text}" over "${lower.text}" (${clearance.toFixed(1)})`);
      }
    }
  }
});

test("forty topics with long words, math, accents and an unsupported symbol lay out without losing a topic", () => {
  const pages = layoutStudyPack(pack(manyTopics(40)), { ...LETTER, metrics });
  assert.ok(pages.length > 10);
  const text = allText(pages);
  assert.match(text, /Topic 39/);
  assert.match(text, /∑ x² ≤ 3 café naïve/);
  assert.match(text, /\?/);
  assert.doesNotMatch(text, /★/);
});

test("each page carries a footer with its number and the total", () => {
  const pages = layoutStudyPack(pack(manyTopics(6)), { ...LETTER, metrics });
  pages.forEach((page, index) => {
    const footers = textOps(page).filter((op) => op.baseline === 28).map((op) => op.text);
    assert.deepEqual(footers, [`Page ${index + 1} of ${pages.length}`]);
  });
});

test("a topic heading is on the same page as its text and not at the bottom alone", () => {
  const pages = layoutStudyPack(pack(manyTopics(30)), { ...LETTER, metrics });
  for (const page of pages) {
    for (const op of textOps(page)) {
      if (op.size !== 22) continue;
      const below = textOps(page).filter((other) => other.baseline < op.baseline - 1 && op.baseline - other.baseline < 80);
      assert.ok(below.length > 0, `heading "${op.text}" has no text under it on page ${page.number}`);
    }
  }
});

test("the answer key starts on its own page after every topic", () => {
  const pages = layoutStudyPack(pack(manyTopics(4)), { ...LETTER, metrics });
  const answerPage = pages.find((page) => textOps(page).some((op) => op.text === "Answer key"));
  assert.ok(answerPage, "answer key page");
  const firstTopicPage = pages.findIndex((page) => textOps(page).some((op) => op.text === "Practice questions"));
  assert.ok(pages.indexOf(answerPage) > firstTopicPage);
  assert.ok(!textOps(answerPage).some((op) => op.text === "Practice questions"));
  assert.equal(textOps(answerPage).find((op) => op.size === 24)?.text, "Answer key");
});

test("a topic with nothing ready says Not ready yet and shows no content", () => {
  const pages = layoutStudyPack(pack([topic(0, { status: "not_ready", facts: [], terms: [], questions: [] })]), { ...LETTER, metrics });
  const text = allText(pages);
  assert.match(text, /Not ready yet/);
  assert.doesNotMatch(text, /Facts from your files/);
  assert.doesNotMatch(text, /Practice questions/);
});

test("sessions show a checkbox each, and topics that did not fit are named", () => {
  const pages = layoutStudyPack(pack(manyTopics(1)), { ...LETTER, metrics });
  const boxes = pages[0]!.ops.filter((op) => op.type === "box");
  assert.equal(boxes.length, 2);
  assert.match(allText(pages), /A topic that did not fit/);
});

test("a long word wraps inside the width without spilling", () => {
  const lines = wrapText(longWord, 12, 200, metrics);
  assert.ok(lines.length > 1);
  for (const line of lines) assert.ok(metrics.width(line, 12) <= 200);
  assert.equal(lines.join(""), longWord);
});

test("drawable replaces what the font cannot draw and drops control characters", () => {
  const supports = (char: string) => char !== "★";
  assert.equal(drawable("a★b\u0007c", supports), "a?bc");
  assert.equal(drawable("  spaced   out\n\nline ", supports), "spaced out line");
});

test("the PDF builds for letter and A4 with hostile text and reads back at the right size", async () => {
  const many = pack([...manyTopics(40), topic(40, { status: "not_ready", facts: [], terms: [], questions: [] })]);
  const letter = await buildStudyPackPdf(many);
  assert.equal(Buffer.from(letter.slice(0, 5)).toString("latin1"), "%PDF-");
  const loaded = await PDFDocument.load(letter);
  assert.equal(loaded.getPageCount() > 10, true);
  assert.equal(loaded.getPage(0).getWidth(), 612);
  const a4 = await PDFDocument.load(await buildStudyPackPdf(many, { page: "a4" }));
  assert.ok(Math.abs(a4.getPage(0).getWidth() - 595.28) < 0.01);
  assert.ok(Math.abs(a4.getPage(0).getHeight() - 841.89) < 0.01);
});

test("a pack with no topics, no sessions and no test date still builds a cover", async () => {
  const empty: StudyPack = { ...pack([]), testDate: null, sessions: [], misses: [] };
  const bytes = await buildStudyPackPdf(empty);
  const loaded = await PDFDocument.load(bytes);
  assert.equal(loaded.getPageCount(), 1);
});

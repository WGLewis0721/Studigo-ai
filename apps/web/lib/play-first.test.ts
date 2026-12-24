import assert from "node:assert/strict";
import test from "node:test";
import { SAMPLE } from "./first-run";
import {
  FALLBACK_NAME,
  IDEAS,
  LINES,
  NAME_LIMIT,
  STATUS_WORD,
  bagFiles,
  bagLine,
  classFields,
  cleanName,
  fileKind,
  fileTitle,
  ideaAnswer,
  pickedIdea,
  plainProblem,
  sampleFields,
  startStepFor,
  type BagDocument
} from "./play-first";

const graphemes = (text: string) => Array.from(new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(text)).length;
const doc = (status: BagDocument["status"]): BagDocument => ({ id: status, name: `${status}.pdf`, status });

test("cleanName trims, joins spaces and drops control characters", () => {
  assert.equal(cleanName("  Year\t5\n  maths \u0007 "), "Year 5 maths");
  assert.equal(cleanName("   \n\t  "), "");
});

test("cleanName caps a long name at 80 characters", () => {
  const long = "a".repeat(300);
  assert.equal(cleanName(long), "a".repeat(NAME_LIMIT));
  assert.equal(cleanName("b".repeat(NAME_LIMIT)).length, NAME_LIMIT);
});

test("cleanName never splits an emoji, a family emoji or a letter with marks", () => {
  const dino = "🦕".repeat(120);
  assert.equal(cleanName(dino), "🦕".repeat(NAME_LIMIT));
  const family = "👨‍👩‍👧".repeat(100);
  assert.equal(cleanName(family), "👨‍👩‍👧".repeat(NAME_LIMIT));
  const thai = "ภาษาไทย".repeat(30);
  const cutThai = cleanName(thai);
  assert.equal(graphemes(cutThai), NAME_LIMIT);
  assert.ok(thai.startsWith(cutThai));
});

test("cleanName keeps other alphabets whole", () => {
  for (const name of ["日本語の授業", "العربية", "Ελληνικά", "हिन्दी पाठ", "Русский язык"]) {
    assert.equal(cleanName(name), name);
    const cut = cleanName(name.repeat(40));
    assert.ok(graphemes(cut) <= NAME_LIMIT && graphemes(cut) > NAME_LIMIT - 2, cut);
  }
});

test("classFields names the class from one answer and invents no topic", () => {
  assert.deepEqual(classFields("Spanish"), { title: "Spanish", subject: "Spanish", topic: "", objective: "" });
});

test("classFields is never empty", () => {
  assert.equal(classFields("   ").title, FALLBACK_NAME);
  assert.equal(classFields("").subject, FALLBACK_NAME);
  assert.ok(classFields("x".repeat(500)).title.length <= NAME_LIMIT);
});

test("sampleFields is named as a sample and uses only the sample facts", () => {
  const fields = sampleFields();
  assert.equal(fields.title, `Sample: ${SAMPLE.subject}`);
  assert.equal(fields.subject, SAMPLE.subject);
  assert.equal(fields.topic, SAMPLE.topic);
  assert.equal(fields.objective, `Understand ${SAMPLE.topic}.`);
});

test("ideas fill the answer, and Something else clears it", () => {
  assert.equal(ideaAnswer("Something else"), "");
  for (const idea of IDEAS.filter((item) => item !== "Something else")) assert.equal(ideaAnswer(idea), idea);
  assert.equal(IDEAS.length, 8);
});

test("pickedIdea matches a tapped idea, and typed words count as Something else", () => {
  assert.equal(pickedIdea(""), null);
  assert.equal(pickedIdea("  Math "), "Math");
  assert.equal(pickedIdea("Year 5 maths"), "Something else");
  assert.equal(pickedIdea("Spanish"), "Spanish");
});

test("the first visit starts on meet, later classes start on the question", () => {
  assert.equal(startStepFor(true), "meet");
  assert.equal(startStepFor(false), "ask");
});

test("plainProblem uses the server's words when it gave some", () => {
  assert.equal(plainProblem(undefined), LINES.failed);
  assert.equal(plainProblem("   "), LINES.failed);
  assert.equal(plainProblem("  Give the room a name.  "), "Give the room a name.");
});

test("bagLine says the most important thing about the files", () => {
  assert.equal(bagLine([]), LINES.bagEmpty);
  assert.equal(bagLine([doc("reading"), doc("stuck")]), LINES.bagReading);
  assert.equal(bagLine([doc("stuck"), doc("ready")]), LINES.bagStuck);
  assert.equal(bagLine([doc("partial"), doc("ready")]), LINES.bagPartial);
  assert.equal(bagLine([doc("ready"), doc("ready")]), LINES.bagReady);
});

test("his lines and the status words have no em dash, no exclamation mark and no emoji", () => {
  const words = [...Object.values(LINES), ...Object.values(STATUS_WORD)];
  for (const line of words) {
    assert.equal(line.includes("\u2014"), false, line);
    assert.equal(line.includes("!"), false, line);
    assert.equal(/\p{Extended_Pictographic}/u.test(line), false, line);
  }
});

test("a file's kind comes from its own name, and only a study guide is called one", () => {
  assert.equal(fileKind("Unit 3 Study Guide.pdf"), "study_guide");
  assert.equal(fileKind("synthetic-linear-equations-worksheet.pdf"), "worksheet");
  assert.equal(fileKind("homework_4.docx"), "worksheet");
  assert.equal(fileKind("Cells.pptx"), "presentation");
  assert.equal(fileKind("IMG_2041.jpg"), "student_notes");
});

test("the bag shows each file once, and a failed step beats a server that is still waiting", () => {
  const saved = [{ id: "a", name: "a.pdf", status: "ready" as const }, { id: "b", name: "b.pdf", status: "queued" as const }];
  const files = bagFiles(saved, [{ key: "1", name: "b.pdf", documentId: "b", stuck: true }, { key: "2", name: "c.pdf" }, { key: "3", name: "d.pdf", stuck: true }]);
  assert.deepEqual(files.map((file) => [file.name, file.status]), [["a.pdf", "ready"], ["b.pdf", "stuck"], ["c.pdf", "reading"], ["d.pdf", "stuck"]]);
});

test("a file wears its name the way a child would say it", () => {
  assert.equal(fileTitle("chapter-3_study-guide.pdf"), "Chapter 3 study guide");
  assert.equal(fileTitle("Mr. Lee notes.docx"), "Mr. Lee notes");
  assert.equal(fileTitle(".pdf"), ".pdf");
});

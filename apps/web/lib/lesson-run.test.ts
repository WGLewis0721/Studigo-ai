import assert from "node:assert/strict";
import { test } from "node:test";
import { beatHit, guideLine, lessonFailure, lessonPage, lessonSteps, stepAt, wrongToCross, type QuestionBeat } from "./lesson-run";

const PAGE = "The legislative branch makes laws. The executive branch carries out laws. The judicial branch interprets laws. Congress has two chambers called the Senate and the House. The President can veto a bill that Congress passed. Courts decide whether a law follows the Constitution.";
const steps = lessonSteps("Which branch makes the laws?", PAGE);

test("a lesson reads first, then only asks", () => {
  assert.equal(steps[0]!.beat.kind, "read");
  assert.ok(steps.length >= 4);
  assert.ok(steps.slice(1).every((step) => step.beat.kind !== "read"));
  assert.deepEqual([...new Set(steps.map((step) => step.phase))], ["brief", "show", "try", "check"]);
  for (const phase of ["show", "try", "check"]) assert.equal(steps.filter((step) => step.phase === phase && step.last).length, 1);
});

test("a page with too little on it has no steps, and a two-line page never ends on an empty question", () => {
  assert.deepEqual(lessonSteps("Laws", "Laws."), []);
  assert.ok(lessonSteps("Branches", "The legislative branch makes laws for the country. The executive branch carries out laws for the country.").slice(1).every((step) => step.beat.kind !== "read"));
});

test("the saved place opens on its own question, or on the start of its phase", () => {
  const at = steps.findIndex((step) => step.phase === "try");
  assert.equal(stepAt(steps, "try", 0), at);
  assert.equal(stepAt(steps, "try", 9), at);
  assert.equal(stepAt(steps, "done", 0), -1);
});

test("every question has one way to be right, and the guide line holds the answer", () => {
  for (const { beat } of steps.slice(1) as Array<{ beat: QuestionBeat }>) {
    const right = beat.options.map((_, index) => index).filter((index) => beatHit(beat, [index]));
    assert.equal(right.length, 1);
    assert.ok(guideLine(beat).includes(beat.options[right[0]!]!));
  }
});

test("a hint takes away the child's own wrong pick, once, and never the answer", () => {
  const beat: QuestionBeat = { kind: "choice", prompt: "?", options: ["a", "b", "c"], answer: 1 };
  assert.equal(wrongToCross(beat, [2], null), 2);
  assert.equal(wrongToCross(beat, [], null), 0);
  assert.equal(wrongToCross(beat, [], 0), null);
  assert.equal(wrongToCross({ ...beat, options: ["a", "b"] }, [0], null), null);
});

test("a topic with no page asks for one instead of blaming the child", () => {
  assert.equal(lessonFailure(422).fix, "bag");
  assert.equal(lessonFailure(null).fix, "retry");
});

const LISTED = `The Water Cycle
Water on Earth is always moving, and scientists call this trip the water cycle.
• Evaporation: heat from the Sun turns liquid water in oceans and lakes into a gas called water vapor.
• Condensation: water vapor cools high in the sky and turns back into tiny drops that make clouds. • Collection: fallen water gathers in rivers, lakes and oceans, and some of it soaks into the ground.`;

test("the page keeps its headings, lists and labels, and a title that repeats the topic goes", () => {
  assert.deepEqual(lessonPage(LISTED, "Weather").map(({ kind, label }) => label ?? kind), ["heading", "text", "Evaporation", "Condensation", "Collection"]);
  assert.equal(lessonPage(LISTED, "the water cycle")[0]!.kind, "text");
  assert.deepEqual(lessonPage(PAGE, "Branches"), [{ kind: "text", text: PAGE }]);
});

const GUIDE = `Study Guide: Solving Linear Equations
Topic 1: Solving multi-step linear equations
Goal: get x alone on one side of the equals sign.
Do the same thing to both sides, so the
equation stays balanced.
Distributive property: multiply every term inside the parentheses.
Example: 3(x + 2) = 3x + 6
Like terms have the same variable part. Combine them before you move terms.
Topic 2: Adding fractions
Fractions need the same denominator before you add them.`;

test("a heading is never a question, and a wrapped line is asked about whole", () => {
  assert.deepEqual(lessonPage(GUIDE).filter(({ kind }) => kind === "heading").length, 3);
  assert.ok(lessonPage(GUIDE).some(({ text }) => text === "Do the same thing to both sides, so the equation stays balanced."));
  assert.ok(lessonPage(GUIDE).some(({ label, text }) => label === "Example" && text === "3(x + 2) = 3x + 6"));
  const asked = lessonSteps("Solve multi-step linear equations", GUIDE).slice(1).map(({ beat }) => JSON.stringify(beat)).join("\n");
  assert.ok(asked.length > 0);
  assert.doesNotMatch(asked, /Topic \d|Study Guide|so the"|What does \\"(?:Goal|Example)/);
});

test("a wrong word is never a page label, and it has the same form as the right one", () => {
  const blanks = lessonSteps("Solve multi-step linear equations", GUIDE).flatMap(({ beat }) => beat.kind === "blank" ? [beat] : []);
  assert.ok(blanks.length > 0);
  for (const beat of blanks) {
    for (const word of beat.options) assert.doesNotMatch(word, /^(?:Goal|Example)$/);
    const many = (word: string) => /[^s]s$/.test(word);
    assert.ok(beat.options.every((word) => many(word) === many(beat.answer)), JSON.stringify(beat));
    assert.ok(!beat.options.includes("alone"), "a gap for a thing offers things");
  }
});

test("no bullet mark reaches a question, and no gap or wrong word is a filler", () => {
  for (const { beat } of lessonSteps("evaporation, condensation and collection", LISTED)) {
    assert.doesNotMatch(JSON.stringify(beat), /[•●]/);
    if (beat.kind === "blank") for (const word of beat.options) assert.doesNotMatch(word, /^(?:always|turns?|called|gathers|cools)$/i);
  }
});

test("a question about a word never prints that word on its own answer", () => {
  const asked = lessonSteps("evaporation, condensation and collection", LISTED).flatMap(({ beat }) => beat.kind === "choice" || beat.kind === "boxes" ? [beat] : []);
  const terms = asked.filter((beat) => beat.prompt.startsWith("What does \""));
  assert.ok(terms.length > 0);
  for (const beat of terms) for (const option of beat.options) assert.doesNotMatch(option, /^(?:Evaporation|Condensation|Collection):/);
  for (const beat of asked) assert.doesNotMatch(beat.prompt, /guide/);
});

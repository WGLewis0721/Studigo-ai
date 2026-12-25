import assert from "node:assert/strict";
import { test } from "node:test";
import { normalizeGeneratedQuestion, keepToPages, plainReason } from "./study";

test("a reason talks about the subject, not about the page it came from", () => {
  const said: Array<[string, string]> = [
    ["The legislative branch makes the laws for our country according to the study material.", "The legislative branch makes the laws for our country."],
    ["The executive branch carries out the laws as described in the material.", "The executive branch carries out the laws."],
    ["The text states that the Senate has two members from every state.", "The Senate has two members from every state."],
    ["The power of the government comes from the citizens (Excerpt 1).", "The power of the government comes from the citizens."],
    ["The leaders wrote the Constitution in 1787 as stated in the source material (Excerpt 1).", "The leaders wrote the Constitution in 1787."],
    ["The Bill of Rights protects freedom of speech, allowing people to share their ideas, as stated in the material.", "The Bill of Rights protects freedom of speech, allowing people to share their ideas."],
    ["According to Excerpt 2, plants need light. The passage also explains that roots take in water [2].", "Plants need light. Roots take in water."],
    ["the excerpt says that ice floats", "Ice floats"]
  ];
  for (const [from, to] of said) assert.equal(plainReason(from), to);
});

test("everything else is left as it was written", () => {
  for (const words of [
    "Start with 2x + 6 = 20. Then 2x = 14. So x = 7.",
    "It was signed in Philadelphia (1787), and five (5) states went first.",
    "A source of light, like the sun, warms the water.",
    "Wood is a material that floats. Metal is a material that sinks.",
    "The text message was sent at noon.",
    "This is defined in the text as a gas.",
    ""
  ]) assert.equal(plainReason(words), words);
});

test("a question does not point at a page the student cannot see", () => {
  const ask = (prompt: string) => normalizeGeneratedQuestion({ kind: "true_false", prompt, correct_choice: 0, explanation: "Yes.", source_markers: [1] }, 1)?.prompt;
  assert.equal(ask("What is a lever according to the description?"), "What is a lever?");
  assert.equal(ask("What does a denominator tell you?"), "What does a denominator tell you?");
});

test("a question reaches the student with a plain reason", () => {
  const question = normalizeGeneratedQuestion({ kind: "true_false", prompt: "Ice floats.", correct_choice: 0, explanation: "The material states that ice floats on water (Excerpt 1).", source_markers: [1] }, 1);
  assert.equal(question?.explanation, "Ice floats on water.");
});

test("a meaning the pages do not give is dropped, and one they do give stays", () => {
  const pages = "The bald eagle is a national symbol of the United States. The flag has 50 stars, one for each state, and 13 stripes, one for each of the first colonies.";
  assert.equal(keepToPages("The bald eagle is a national symbol of the United States, representing strength and freedom.", pages), "The bald eagle is a national symbol of the United States.");
  assert.equal(keepToPages("The bald eagle is a national symbol, which symbolizes power. It is on the page.", pages), "The bald eagle is a national symbol. It is on the page.");
  for (const kept of ["The flag has 50 stars, each representing one of the states.", "There are 13 stripes, representing the first colonies.", "Water heats up, then it rises.", "Start with 2x + 4 = 10. So x = 3."]) {
    assert.equal(keepToPages(kept, pages), kept);
  }
});

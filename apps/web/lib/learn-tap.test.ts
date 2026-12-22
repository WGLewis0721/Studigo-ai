import assert from "node:assert/strict";
import test from "node:test";
import { missionBeats, sourceSentences, supplementalMissionBeats, tapCheck } from "./learn-tap";

test("study-guide lines stay separate instead of gluing into one sentence", () => {
  const excerpt = [
    "They make the laws for our country",
    "Judicial Branch",
    "Who?",
    "The United States Supreme Court - Judges",
    "Where?",
    "The Supreme Court Building",
    "Job?",
    "Makes sure the laws are fair by comparing them to the Constitution",
  ].join("\n");
  assert.deepEqual(sourceSentences(excerpt), [
    "They make the laws for our country",
    "Judicial Branch",
    "Who? The United States Supreme Court - Judges",
    "Where? The Supreme Court Building",
    "Job? Makes sure the laws are fair by comparing them to the Constitution",
  ]);
});

test("prose still splits on sentence punctuation", () => {
  assert.deepEqual(
    sourceSentences("Some animal behaviors are inherited. Other behaviors are learned through experience."),
    ["Some animal behaviors are inherited.", "Other behaviors are learned through experience."],
  );
});

test("a short passage checks each distinct fact once, then hands off without a repeated question", () => {
  const sentences = [
    "Some animal behaviors are inherited.",
    "Other behaviors are learned through experience.",
  ];
  const beats = missionBeats("Explain which behaviors are inherited.", sentences, 0, "simpler");
  assert.deepEqual(beats.map((beat) => beat.kind), ["read", "choice", "blank", "read"]);
  const choice = beats[1];
  assert.equal(choice.kind, "choice");
  if (choice.kind !== "choice") return;
  assert.match(choice.prompt, /how does your guide describe some animal behaviors/i);
  assert.equal(choice.options[choice.answer], sentences[0]);
  const blank = beats[2];
  assert.equal(blank.kind, "blank");
  if (blank.kind !== "blank") return;
  assert.ok(blank.options.includes(blank.answer));
  assert.equal(blank.before + blank.answer + blank.after, sentences[1]);
  assert.match(beats[3].kind === "read" ? beats[3].title : "", /covered the distinct ideas/);
});

test("deeper delivery changes the prompt, not the source line", () => {
  const sentences = ["A net force changes an object's motion.", "Balanced forces leave velocity the same."];
  const deeper = missionBeats("Explain what a net force does.", sentences, 0, "deeper");
  const choice = deeper.find((beat) => beat.kind === "choice");
  assert.equal(choice?.kind, "choice");
  if (choice?.kind !== "choice") return;
  assert.match(choice.prompt, /what does your guide say a net force does/i);
  assert.equal(choice.options[choice.answer], sentences[0]);
});

test("government guide uses an actual question, not a heading as its answer", () => {
  const page = [
    "GOVERNMENT / STUDY MATERIALS",
    "Page 2",
    "Our Government Vocabulary",
    "The Constitution",
    "primary source — a record of an event made by a person who was there when it happened",
    "The legislative branch makes laws for the country and represents citizens.",
    "The judicial branch interprets laws and decides whether laws follow the Constitution."
  ].join("\n");
  const match = tapCheck("Our Government Vocabulary", page);
  assert.ok(match, "factual passage should supply grounded questions");
  assert.ok(match.sentences.every((line) => line.length >= 35));
  assert.ok(match.sentences.every((line) => !line.toLowerCase().startsWith("page 2") && !line.toLowerCase().startsWith("government /")));
  const beats = missionBeats("Our Government Vocabulary", match.sentences, match.target);
  assert.equal(beats[1]?.kind, "choice");
  if (beats[1]?.kind === "choice") {
    assert.equal(beats[1].prompt, 'What does "primary source" mean according to your guide?');
    assert.ok(beats[1].options.every(line => line.split(/\s+/).length >= 5));
    assert.ok(beats[1].options.every(line => line !== "Our Government Vocabulary"));
  }
});
test("does not manufacture a question from OCR title-only material", () => {
  assert.equal(tapCheck("Vocabulary", ["STUDY GUIDE", "Page 2", "Contents", "Our Vocabulary"].join("\n")), null);
});
test("a longer introduction earns varied questions about separate parts of the source", () => {
  const facts = Array.from({ length: 14 }, (_, index) => `The candidate in district ${index} made a distinct decision for the citizens on election day.`);
  assert.equal(supplementalMissionBeats("Election", facts.slice(0, 2), 0).length, 0);
  const core = missionBeats("Election", facts, 0);
  const checks = supplementalMissionBeats("Election", facts, 0);
  assert.ok(checks.length >= 3 && checks.length <= 7);
  assert.ok(checks.some((beat) => beat.kind === "choice") && checks.some((beat) => beat.kind === "blank"));
  const tested = [...core.slice(1), ...checks].map((beat) => {
    if (beat.kind === "choice") return beat.options[beat.answer];
    if (beat.kind === "boxes") return beat.options[beat.answers[0]];
    if (beat.kind === "blank") return beat.before + beat.answer + beat.after;
    return null;
  });
  assert.equal(new Set(tested).size, tested.length, "each question must use a separate source fact");
  assert.ok(tested.every((answer) => answer !== null && facts.includes(answer)));
  assert.equal(core[3].kind, "boxes");
});

test("near-duplicate OCR lines do not create repeated questions", () => {
  const source = [
    "Voters cast ballots to choose a candidate in the presidential election.",
    "Voters cast ballots to choose a candidate in the presidential election.",
    "Electors usually vote for the candidate who wins their state.",
    "A faithless elector votes for someone other than that candidate."
  ].join("\n");
  const match = tapCheck("Presidential election", source);
  assert.ok(match);
  assert.equal(match.sentences.length, 3);
});

const votes = [
  "Citizens vote to choose their leaders.",
  "A voter must be at least eighteen years old.",
  "People register before they vote in most states.",
  "Each vote is secret, so nobody can see how you voted.",
  "Leaders wrote the Constitution in Philadelphia in 1787.",
  "Freedom of the press lets reporters write about the news.",
  "Those words mean that the power comes from the citizens."
];
const asked = (sentences: string[], target = 0) => [...missionBeats("", sentences, target), ...supplementalMissionBeats("", sentences, target)];

test("questions read like something a person would say", () => {
  const prompts = votes.map((_, index) => missionBeats("", votes, index)[1]).map((beat) => beat.kind === "choice" ? beat.prompt : beat.kind);
  assert.deepEqual(prompts.slice(0, 6), [
    "What does your guide say citizens do?",
    "What does your guide say about a voter?",
    "What does your guide say people do?",
    "How does your guide describe each vote?",
    "What does your guide say leaders did?",
    "What does your guide say Freedom of the press does?"
  ]);
});

test("a sentence that points back at another one is never the question", () => {
  const beats = asked(votes);
  const answers = beats.map((beat) => beat.kind === "choice" ? beat.options[beat.answer] : beat.kind === "boxes" ? beat.options[beat.answers[0]] : beat.kind === "blank" ? beat.before + beat.answer + beat.after : beat.body);
  assert.ok(!answers.includes(votes[6]));
});

test("a page heading is never an answer or an option", () => {
  const match = tapCheck("Explain what each branch does.", [
    "The Three Branches of Government",
    "The legislative branch makes the laws for our country.",
    "The executive branch carries out the laws.",
    "The judicial branch decides what the laws mean."
  ].join("\n"));
  assert.ok(match);
  assert.equal(match.sentences.length, 3);
  assert.ok(!match.sentences.includes("The Three Branches of Government"));
});

test("a wrong option is never another true fact about the same thing", () => {
  const facts = [
    "The Constitution is the plan for our national government.",
    "The Constitution has been changed twenty-seven times.",
    "Leaders wrote the Constitution in Philadelphia in 1787.",
    "An amendment is a change or an addition to the Constitution.",
    "The Bill of Rights is the first ten amendments."
  ];
  const beat = missionBeats("", facts, 0)[1];
  assert.equal(beat.kind, "choice");
  if (beat.kind !== "choice") return;
  assert.equal(beat.options[beat.answer], facts[0]);
  assert.ok(!beat.options.includes(facts[1]), "that would be a second right answer");
  assert.ok(beat.options.length >= 3);
});

test("a line with no plain subject becomes a missing-word question", () => {
  const lines = ["Explain what the three branches of government do.", "Tell why the Constitution matters to our country.", "List freedoms that the Bill of Rights protects."];
  const beats = missionBeats("", lines, 0);
  assert.equal(beats.length, 4);
  for (const beat of beats.slice(1)) {
    assert.equal(beat.kind, "blank");
    if (beat.kind !== "blank") continue;
    assert.equal(beat.options.filter((option) => option === beat.answer).length, 1);
    assert.ok(lines.includes(beat.before + beat.answer + beat.after));
  }
});

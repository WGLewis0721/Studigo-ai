import assert from "node:assert/strict";
import test from "node:test";
import { chooseLessonPassage, journeyProgress, savedQuestion, spokenAnswer, topicSearchWords } from "./learn-journey";

const topics = [
  { id: "c", title: "Rights", order_index: 3 },
  { id: "a", title: "Three branches", order_index: 1 },
  { id: "b", title: "How laws are made", order_index: 2 }
];

test("the journey follows the guide's order and always knows the next topic", () => {
  const start = journeyProgress(topics, [], null);
  assert.deepEqual([start.next?.id, start.covered, start.total], ["a", [], 3]);
  assert.equal(journeyProgress(topics, ["a"], "a").next?.id, "b");
  assert.equal(journeyProgress(topics, ["c"], "c").next?.id, "a", "after the last topic it goes back to one that was skipped");
  const all = journeyProgress(topics, ["c", "b", "a"], "c");
  assert.equal(all.next, null);
  assert.deepEqual(all.covered, ["a", "b", "c"]);
});

test("finished topics from an older guide are not counted", () => {
  assert.deepEqual(journeyProgress(topics, ["gone", "a", "a"], "a").covered, ["a"]);
});

test("a saved question comes back only for the step it was saved in", () => {
  const mission = { topic_id: "a", phase: "try" };
  const saved = { action: "question", topic: "a", phase: "try", question: 2 };
  assert.equal(savedQuestion(saved, mission), 2);
  assert.equal(savedQuestion({ action: "advance", topic: "a" }, mission), 0, "moving on starts the next step at its first question");
  assert.equal(savedQuestion({ ...saved, phase: "show" }, mission), 0);
  assert.equal(savedQuestion({ ...saved, topic: "b" }, mission), 0);
  for (const question of [-1, 1.5, "2", 99, null]) assert.equal(savedQuestion({ ...saved, question }, mission), 0);
  assert.equal(savedQuestion(null, mission), 0);
  assert.equal(savedQuestion(saved, null), 0);
});

const contents = {
  id: "contents", documentId: "guide", pageNumber: 1, chunkIndex: 0,
  content: "What you will learn in this unit\nExplain what the three branches of government do.\nDescribe how a bill becomes a law in Congress.\nList the rights in the Bill of Rights for citizens."
};
const branches = {
  id: "branches", documentId: "guide", pageNumber: 2, chunkIndex: 1,
  content: "The legislative branch makes the laws for our country. The executive branch carries out the laws. The judicial branch decides what the laws mean. Each branch checks the other branches."
};
const rights = {
  id: "rights", documentId: "guide", pageNumber: 4, chunkIndex: 3,
  content: "The Bill of Rights lists rights that belong to every citizen. Freedom of speech lets people share their ideas. Freedom of religion lets people choose what to believe."
};
const thin = { id: "thin", documentId: "guide", pageNumber: 3, chunkIndex: 2, content: "Three Branches of Government: branch, branches, government." };
const branchTopic = { title: "Three branches of government", objective: "Explain what each branch does.", keyTerms: ["legislative", "executive", "judicial"] };

test("a lesson teaches from the page about its topic, not from the list of topics", () => {
  assert.equal(chooseLessonPassage(branchTopic, [contents, thin, rights, branches], [])?.id, "branches");
  assert.equal(chooseLessonPassage({ title: "Bill of Rights", objective: "List rights citizens have.", keyTerms: ["freedom"] }, [contents, branches, rights], [])?.id, "rights");
});

test("a page that can carry questions wins over a page that only names the topic", () => {
  assert.equal(chooseLessonPassage(branchTopic, [thin, branches], [{ documentId: "guide", pageNumber: 3 }])?.id, "branches");
  assert.equal(chooseLessonPassage(branchTopic, [thin], [])?.id, "thin", "a short page is still better than nothing");
});

test("a topic with one line of its own is taught from that line, not from the list of topics", () => {
  const symbols = { id: "symbols", documentId: "guide", pageNumber: 6, chunkIndex: 5, content: "National Symbols\nThe bald eagle is a national symbol of the United States." };
  const list = { ...contents, content: "In this unit you will learn about five big ideas.\nExplain what the three branches of government do.\nTell why the Constitution matters to our country.\nName a national symbol of the United States." };
  assert.equal(chooseLessonPassage({ title: "National symbols", objective: "Name a national symbol of the United States.", keyTerms: ["symbol", "eagle"] }, [list, branches, symbols], [])?.id, "symbols");
});

test("a topic that is nowhere in the material gets no lesson", () => {
  assert.equal(chooseLessonPassage({ title: "Photosynthesis", objective: null, keyTerms: [] }, [contents, branches, rights], []), null);
  assert.equal(chooseLessonPassage(branchTopic, [], []), null);
});

test("the page the topic was matched to counts even when it uses other words", () => {
  const other = { ...rights, id: "matched", content: "People may speak freely and choose what to believe. People may gather in peace and ask leaders for change." };
  assert.equal(chooseLessonPassage({ title: "Liberties", objective: null, keyTerms: [] }, [branches, other], [{ documentId: "guide", pageNumber: 4 }])?.id, "matched");
});

test("search words are plain words, so nothing in a title can change the search", () => {
  assert.deepEqual(topicSearchWords({ title: "The Bill, of%Rights)*", objective: "Explain what rights do", keyTerms: ["free speech"] }), ["bill", "rights", "free", "speech"]);
});

test("a spoken answer picks the option it means, or none", () => {
  const options = ["The legislative branch makes laws.", "The executive branch carries out laws.", "The judicial branch interprets laws."];
  assert.equal(spokenAnswer("um the legislative branch makes the laws", options), 0);
  assert.equal(spokenAnswer("judicial", options), 2);
  assert.equal(spokenAnswer("the second one", options), 1);
  assert.equal(spokenAnswer("the last one", options), 2);
  assert.equal(spokenAnswer("branch laws", options), null, "words that fit every option choose none");
  assert.equal(spokenAnswer("I like pizza", options), null);
  assert.equal(spokenAnswer("", options), null);
  assert.equal(spokenAnswer("Congress", ["Congress", "president"]), 0);
});

import assert from "node:assert/strict";
import { test } from "node:test";
import type { LearningEvent } from "@studigo/learning";
import { fromGradedAttempt, profileTopicView, type GradedAttempt } from "./learner-profile";
import { loopFacts, testMoment } from "./learning-loop";
import { progressHeadline } from "./progress-view";
import type { Topic } from "./rooms";
import { rankWeakAreas, type PracticeEvidence } from "./study-planning";

const DAY = 86_400_000;
const NOW = Date.parse("2026-01-10T17:00:00Z");
const now = new Date(NOW).toISOString();
let made = 0;
const attempt = (topicId: string, days: number, right: boolean, confidence = 2): GradedAttempt => {
  made += 1;
  return { id: `a${made}`, owner_id: "u", room_id: "r", topic_id: topicId, source: "quiz", score: right ? 100 : 0, is_correct: right, confidence,
    created_at: new Date(NOW - days * DAY).toISOString(), question_id: `q${made}`, question_kind: "short_answer", practice_test_id: null } as GradedAttempt;
};
const FRACTIONS = { id: "fractions", title: "Fractions", objective: "Add fractions.", key_terms: ["denominator"] };
const EQUATIONS = { id: "equations", title: "Equations", objective: "Solve an equation with fractions in it.", key_terms: ["variable"] };
const SHAPES = { id: "shapes", title: "Shapes", objective: "Name each polygon.", key_terms: ["polygon"] };

function room(rows: GradedAttempt[], options: { testDate?: string; loop?: boolean } = {}) {
  const history = new Map<string, LearningEvent[]>();
  for (const row of rows) history.set(row.topic_id!, [...(history.get(row.topic_id!) ?? []), fromGradedAttempt(row)]);
  const topics = [FRACTIONS, EQUATIONS, SHAPES].map((topic, order_index) => profileTopicView({ ...topic, room_id: "r", status: "not_started", mastery_score: 0, last_practiced_at: null,
    priority: 50, order_index, origin: "study_guide", learner_edited: false } as Topic, { userId: "u", events: history.get(topic.id) ?? [], now, supported: true }) as Topic);
  const streaks = Object.fromEntries(topics.map(({ id }) => {
    const answers = rows.filter((row) => row.topic_id === id).sort((a, b) => b.created_at.localeCompare(a.created_at));
    const right = answers.findIndex((row) => row.is_correct);
    return [id, right < 0 ? answers.length : right];
  }));
  const facts = loopFacts({ topics, history, streaks, testDate: options.testDate ?? null, now });
  const evidence = rows.map(({ topic_id, source, score, is_correct, created_at, confidence }) => ({ topic_id, source, score, is_correct, created_at, confidence })) as PracticeEvidence[];
  const seen = options.loop === false ? topics : topics.map((topic) => ({ ...topic, canonical: { ...topic.canonical!, loop: facts[topic.id]! } }));
  return { topics: seen, facts, areas: rankWeakAreas(seen, evidence, NOW) };
}
const missedThree = () => [2.02, 2.01, 2].map((days) => attempt("equations", days, false));

test("a topic that keeps going wrong sends the student to the one it is built on, and says why", () => {
  const { areas, topics } = room(missedThree());
  assert.equal(areas[0]!.topic.id, "fractions");
  assert.equal(areas[0]!.recommendation, "learn");
  assert.deepEqual([areas[0]!.label, areas[0]!.reasons], ["Builds up", ["This one helps with Equations. Let's get it solid first."]]);
  assert.equal(progressHeadline(topics, areas, null).line, "Fractions is what makes Equations work. Let's get it solid first.");
  assert.deepEqual(room(missedThree(), { loop: false }).areas[0]!.reasons, ["You haven't tried this one yet."]);
});

test("a topic known alone is not asked for again until it is due, unless a test is near", () => {
  const rows = [...["fractions", "equations", "shapes"].flatMap((id) => [0.2, 0.19, 0.18, 0.17, 0.16].map((days) => attempt(id, days, true)))];
  assert.deepEqual(room(rows).areas, []);
  const { areas } = room(rows, { testDate: "2026-01-15" });
  assert.equal(areas.length, 3);
  assert.ok(areas.every((area) => area.label === "Go further" && area.recommendation === "quiz"));
});

test("sure and wrong still comes first, in the words it had before", () => {
  const { areas } = room([...missedThree(), attempt("shapes", 1, false, 3)]);
  assert.equal(areas[0]!.topic.id, "shapes");
  assert.match(areas[0]!.reasons[0]!, /felt sure about an answer that was wrong/);
});

test("a topic that slipped comes back at once", () => {
  const { areas } = room([attempt("shapes", 6, true), attempt("shapes", 5.99, true), attempt("shapes", 0.5, false)]);
  const shapes = areas.find((area) => area.topic.id === "shapes")!;
  assert.equal(shapes.label, "Take another look");
  assert.equal(areas[0]!.topic.id, "shapes");
});

test("the estimate exists only where there are answers, and drops with a miss on what it builds on", () => {
  const some = room([attempt("equations", 1, true)]);
  assert.equal(some.facts.shapes!.chance, null);
  const chance = some.facts.equations!.chance!;
  assert.ok(chance > 0 && chance < 1);
  assert.ok(room([attempt("equations", 1, true), ...[1.3, 1.2, 1.1].map((days) => attempt("fractions", days, false))]).facts.equations!.chance! < chance);
});

test("the whole day of a test still counts as before it", () => {
  assert.equal(testMoment("2026-01-10T00:00:00Z"), "2026-01-10T23:59:59.999Z");
  assert.equal(testMoment(null), null);
  assert.equal(testMoment("soon"), null);
});

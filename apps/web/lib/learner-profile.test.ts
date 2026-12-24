import assert from "node:assert/strict";
import { test } from "node:test";
import type { SupabaseClient } from "@supabase/supabase-js";
import { fromGradedAttempt, loadLearnerHistory, loadLessonTimes, profileTopicView, type GradedAttempt } from "./learner-profile";
import { buildHomeNext } from "./home-next";
import { progressHeadline, stampsFor, surenessLine, topicEvidenceLabel, topicLine, whenItIs } from "./progress-view";
import type { Topic } from "./rooms";
import { buildStudyPlan, rankWeakAreas, type PracticeEvidence } from "./study-planning";

const DAY = 86_400_000;
const NOW = Date.parse("2026-01-10T17:00:00Z");
const ago = (days: number) => new Date(NOW - days * DAY).toISOString();
let made = 0;
const attempt = (topicId: string, days: number, right: boolean, extra: Partial<GradedAttempt> = {}): GradedAttempt => {
  made += 1;
  return { id: `a${made}`, owner_id: "u", room_id: "r", topic_id: topicId, source: "quiz", score: right ? 100 : 0, is_correct: right, confidence: 2,
    created_at: ago(days), question_id: `q${made}`, question_kind: "short_answer", practice_test_id: null, ...extra } as GradedAttempt;
};
const base = (id: string, order = 0) => ({ id, room_id: "r", title: `Topic ${id}`, objective: null, key_terms: [], status: "not_started", mastery_score: 0, last_practiced_at: null,
  priority: 50, order_index: order, origin: "study_guide", learner_edited: false }) as unknown as Topic;
const seen = (id: string, rows: GradedAttempt[], options: { order?: number; reminders?: string[]; supported?: boolean } = {}) =>
  profileTopicView(base(id, options.order), { userId: "u", events: rows.map(fromGradedAttempt), reminders: options.reminders, now: new Date(NOW).toISOString(), supported: options.supported ?? true }) as Topic;
const evidence = (rows: GradedAttempt[]) => rows.map(({ topic_id, source, score, is_correct, created_at, confidence }) => ({ topic_id, source, score, is_correct, created_at, confidence })) as PracticeEvidence[];
const stamps = (topic: Topic) => stampsFor(topic.canonical!.profile!).filter((stamp) => stamp.earned).map((stamp) => stamp.id);

test("a quiz answer is the student's own work, unless it was a lucky guess", () => {
  assert.deepEqual([fromGradedAttempt(attempt("a", 0, true)).evidence, fromGradedAttempt(attempt("a", 0, true)).scaffoldUsed], ["assessed", 0]);
  assert.equal(fromGradedAttempt(attempt("a", 0, true, { confidence: 1 })).scaffoldUsed, null);
  assert.equal(fromGradedAttempt(attempt("a", 0, false, { confidence: 1 })).scaffoldUsed, 0);
  assert.notEqual(fromGradedAttempt(attempt("a", 0, true, { source: "flashcard" })).evidence, "assessed");
  assert.deepEqual(stamps(seen("a", [attempt("a", 0, true, { confidence: 1 })])), []);
});

test("doing it once earns one stamp, and doing it after a night away earns the next", () => {
  const today = seen("a", [attempt("a", 0, true)]);
  assert.deepEqual([stamps(today), today.status, today.canonical!.reviewDue], [["own"], "learning", false]);
  const later = seen("a", [attempt("a", 2, true), attempt("a", 0, true)]);
  assert.deepEqual([stamps(later), later.status], [["own", "still"], "mastered"]);
  const reminded = seen("a", [attempt("a", 2, true), attempt("a", 0, true)], { reminders: [ago(0.01)] });
  assert.deepEqual(stamps(reminded), ["own"], "Reading the lesson just before is a reminder, not memory.");
  const slipped = seen("a", [attempt("a", 5, true), attempt("a", 3, true), attempt("a", 0, false)]);
  assert.deepEqual([stamps(slipped), slipped.status, slipped.canonical!.needsCheck], [["own"], "learning", true]);
});

test("the labels say what happened in words a student uses", () => {
  assert.equal(topicEvidenceLabel(seen("a", [])), "New");
  assert.equal(topicEvidenceLabel(seen("a", [attempt("a", 0, false)])), "Started");
  assert.equal(topicEvidenceLabel(seen("a", [attempt("a", 0, true)])), "On your own");
  assert.equal(topicEvidenceLabel(seen("a", [attempt("a", 2, true)])), "On your own · Ready for a memory check");
  assert.equal(topicEvidenceLabel(seen("a", [attempt("a", 5, true), attempt("a", 0, false)])), "Take another look");
  assert.equal(topicEvidenceLabel(seen("a", [], { supported: false })), "Its pages are missing");
});

test("sure and wrong comes first, a rested topic waits, and a finished one is left in peace", () => {
  const rows = { sure: [attempt("sure", 0, false, { confidence: 3 })], due: [attempt("due", 2, true)], fresh: [attempt("fresh", 0, true)], never: [] };
  const topics = [seen("never", rows.never, { order: 0 }), seen("fresh", rows.fresh, { order: 1 }), seen("due", rows.due, { order: 2 }), seen("sure", rows.sure, { order: 3 })];
  const areas = rankWeakAreas(topics, evidence(Object.values(rows).flat()), NOW);
  assert.equal(areas[0].topic.id, "sure");
  assert.match(areas[0].reasons[0], /^You felt sure about an answer that was wrong/);
  assert.ok(!areas.some((area) => area.topic.id === "fresh"));
  assert.deepEqual(areas.map((area) => area.urgency), [3, 2, 1]);
  assert.equal(areas.find((area) => area.topic.id === "due")?.label, "Memory check");
  assert.equal(areas.find((area) => area.topic.id === "never")?.recommendation, "learn");
  const fixed = [...rows.sure, attempt("sure", -0.01, true)];
  assert.equal(rankWeakAreas([seen("sure", fixed)], evidence(fixed), NOW).length, 0, "A right answer since then clears it.");
});

test("Studigo's headline names one thing to do, or a real reason to stop", () => {
  const now = new Date(NOW);
  const head = (topics: Topic[], rows: GradedAttempt[] = []) => progressHeadline(topics, rankWeakAreas(topics, evidence(rows), NOW), now);
  assert.equal(head([seen("a", [])]).title, "Let's earn your first stamp.");
  const rested = head([seen("a", [attempt("a", 0, true)])]);
  assert.deepEqual([rested.title, rested.action], ["All caught up. Look at you!", null]);
  assert.match(rested.line, /^Your next memory check is tomorrow/);
  assert.equal(head([seen("a", [attempt("a", 2, true)])]).action?.label, "Start a memory check");
  assert.match(head([seen("a", [attempt("a", 5, true), attempt("a", 0, false)])]).title, /slipped/);
  const sure = [attempt("a", 0, false, { confidence: 3 })];
  assert.match(head([seen("a", sure)], sure).line, /felt sure about Topic a/);
  assert.equal(head([seen("a", [attempt("a", 0, true)]), seen("b", [], { order: 1 })]).title, "1 stamp so far. Want another?");
});

test("each topic gets one line, and it never promises a day the browser has not worked out", () => {
  const line = (topic: Topic, now: Date | null = new Date(NOW)) => topicLine(topic.canonical as Parameters<typeof topicLine>[0], now);
  assert.equal(line(seen("a", [attempt("a", 0, true)])), "Let it rest. Come back tomorrow and see if it stuck.");
  assert.equal(line(seen("a", [attempt("a", 0, true)]), null), "Let it rest. Come back after a good night's sleep and see if it stuck.");
  assert.match(line(seen("a", [attempt("a", 2, true), attempt("a", 0, true)])), /^It stuck! I'll check again on /);
  assert.equal(line(seen("a", [], { supported: false })), "Its pages are missing. Add them again to keep going.");
});

test("days are said the way a student would", () => {
  const now = new Date(2026, 0, 10, 15);
  const on = (days: number, hour = 15) => new Date(2026, 0, 10 + days, hour).toISOString();
  assert.deepEqual([on(0, 9), on(0, 20), on(1, 7), on(3), on(8), on(14)].map((iso) => whenItIs(iso, now)), ["now", "later today", "tomorrow", "on Tuesday", "next week", "in about two weeks"]);
});

test("how sure a student feels is only described once there is enough to go on", () => {
  assert.equal(surenessLine({ label: "Not enough data", blindSpots: 1, underconfident: 0 }), null);
  assert.match(surenessLine({ label: "Overconfident", blindSpots: 1, underconfident: 0 })!.line, /missed once/);
  assert.match(surenessLine({ label: "Underconfident", blindSpots: 0, underconfident: 3 })!.line, /3 times/);
});

test("Home and the plan speak from the profile too", () => {
  const room = { id: "r", title: "Science", test_date: null, updated_at: ago(0) };
  const counts = { topicCount: 1, practicedTopicCount: 1, masteredCount: 0 };
  assert.equal(buildHomeNext(room, [], counts, NOW, true).heading, "You're all caught up");
  assert.notEqual(buildHomeNext(room, [], counts, NOW).heading, "You're all caught up");
  const topics = [seen("a", [attempt("a", 0, false)])];
  const plan = JSON.stringify(buildStudyPlan({ topics, areas: rankWeakAreas(topics, [], NOW), testDate: null, cardsDue: 0, events: [], now: NOW }));
  assert.match(plan, /Answer a few on your own/);
  assert.doesNotMatch(plan, /update mastery/);
});

type Row = Record<string, unknown>;
/** A stand-in for the database that honours the filters and hands back at most 1,000 rows, as the real one does. */
function database(tables: Record<string, Row[]>, broken?: string) {
  return { from: (table: string) => {
    let rows = tables[table] ?? [];
    const query = {
      select: () => query, order: () => query,
      eq: (column: string, value: unknown) => { rows = rows.filter((row) => row[column] === value); return query; },
      match: (wanted: Row) => { rows = rows.filter((row) => Object.entries(wanted).every(([column, value]) => row[column] === value)); return query; },
      range: async (from: number, to: number) => table === broken ? { data: null, error: { message: "down" } } : { data: rows.slice(from, Math.min(to + 1, from + 1000)), error: null }
    };
    return query;
  } } as unknown as SupabaseClient;
}

test("a long history is read to the end, for this student and room only", async () => {
  const mine = Array.from({ length: 2300 }, () => ({ ...attempt("a", 1, true) }) as Row);
  const tables = { quiz_attempts: [...mine, { ...attempt("a", 1, true), owner_id: "someone else" }, { ...attempt("a", 1, true), room_id: "another room" }, { ...attempt("a", 1, true), topic_id: null }], quiz_questions: [], learning_events: [] };
  const history = await loadLearnerHistory({ supabase: database(tables), userId: "u", roomId: "r" });
  assert.deepEqual([...history].map(([topic, events]) => [topic, events.length]), [["a", 2300]]);
});

test("a read that fails is an error, never an empty profile", async () => {
  for (const broken of ["quiz_attempts", "quiz_questions", "learning_events"]) {
    await assert.rejects(loadLearnerHistory({ supabase: database({}, broken), userId: "u", roomId: "r" }), /Could not read your saved practice/);
  }
  await assert.rejects(loadLessonTimes(database({}, "learn_mission_receipts"), "u", "r"));
});

test("lesson times are kept by topic, from either shape of receipt", async () => {
  const receipt = (extra: Row) => ({ owner_id: "u", room_id: "r", created_at: ago(1), lesson: null, asked: null, ...extra });
  const times = await loadLessonTimes(database({ learn_mission_receipts: [receipt({ lesson: "a" }), receipt({ asked: "b" }), receipt({}), receipt({ lesson: "a", owner_id: "someone else" })] }), "u", "r");
  assert.deepEqual([...times].map(([topic, at]) => [topic, at.length]), [["a", 1], ["b", 1]]);
});

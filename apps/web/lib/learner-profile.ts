import type { SupabaseClient } from "@supabase/supabase-js";
import { learnerProfile, projectConcept, type LearnerProfile, type LearningEvent } from "@studigo/learning";
import { projectTopicView, type CanonicalTopicEvidence } from "./canonical-topic-view";
import { loopFacts } from "./learning-loop";
import { fromExistingAttempt, fromObservationRow, type ExistingAttempt } from "./learning/persistence";
import { loadUsableSessionDocuments } from "./learning/session-service";
import { programFlag } from "./program-flags";
import type { Topic } from "./rooms";

// ---------------------------------------------------------------------------
// One profile per topic, read from the evidence the app already saves. Nothing
// is stored here, so it can never disagree with what the student really did.
// ---------------------------------------------------------------------------

export type GradedAttempt = ExistingAttempt & { confidence: number | null };

/**
 * A quiz or practice test answer. The server graded it and those pages offer no
 * help, so it is the student's own work. The exception is an answer that was
 * right by guessing, which says nothing about how it was reached. Rating your
 * own flashcard is still only your word for it.
 */
export function fromGradedAttempt(row: GradedAttempt): LearningEvent {
  const event = fromExistingAttempt(row);
  if (row.source === "flashcard") return event;
  return { ...event, evidence: "assessed", scaffoldUsed: row.is_correct && row.confidence === 1 ? null : 0 };
}

const PAGE = 1000;
/** Reads every row. A history cut short would quietly take credit away from the student. */
export async function readAll<T>(read: (from: number, to: number) => PromiseLike<{ data: unknown; error: unknown }>): Promise<T[]> {
  const rows: T[] = [];
  for (;;) {
    const { data, error } = await read(rows.length, rows.length + PAGE - 1);
    if (error || !Array.isArray(data)) throw new Error("Could not read your saved practice.");
    rows.push(...data as T[]);
    if (data.length < PAGE) return rows;
  }
}

type AttemptRow = Omit<GradedAttempt, "question_kind" | "practice_test_id" | "topic_id"> & { topic_id: string | null };
type Scope = { supabase: SupabaseClient; userId: string; roomId: string };

/** Everything the student did in a room, by topic. Needs the student's own client: the database decides whose rows these are. */
export async function loadLearnerHistory({ supabase, userId, roomId, topicId }: Scope & { topicId?: string }): Promise<Map<string, LearningEvent[]>> {
  const mine = { room_id: roomId, owner_id: userId, ...(topicId ? { topic_id: topicId } : {}) };
  const [observations, attempts, questions] = await Promise.all([
    readAll<Parameters<typeof fromObservationRow>[0]>((from, to) =>
      supabase.from("learning_events").select("*").match(mine).order("created_at").order("id").range(from, to)),
    readAll<AttemptRow>((from, to) =>
      supabase.from("quiz_attempts").select("id, owner_id, room_id, topic_id, source, score, is_correct, confidence, created_at, question_id")
        .match(mine).order("created_at").order("id").range(from, to)),
    readAll<{ id: string; kind: string; practice_test_id: string | null }>((from, to) =>
      supabase.from("quiz_questions").select("id, kind, practice_test_id").match(topicId ? { room_id: roomId, topic_id: topicId } : { room_id: roomId }).order("id").range(from, to))
  ]);
  const asked = new Map(questions.map((question) => [question.id, question]));
  const history = new Map<string, LearningEvent[]>();
  const add = (event: LearningEvent) => history.set(event.topicId, [...(history.get(event.topicId) ?? []), event]);
  for (const row of attempts) {
    if (!row.topic_id) continue;
    const question = row.question_id ? asked.get(row.question_id) : undefined;
    add(fromGradedAttempt({ ...row, topic_id: row.topic_id, question_kind: question?.kind ?? null, practice_test_id: question?.practice_test_id ?? null }));
  }
  for (const row of observations) add(fromObservationRow(row));
  return history;
}

/** When the student was last in each topic's lesson, in one room or in all of them. Reading it again right before a quiz is a reminder, not memory. */
export async function loadLessonTimes(service: SupabaseClient, userId: string, roomId?: string): Promise<Map<string, string[]>> {
  const rows = await readAll<{ created_at: string; lesson: string | null; asked: string | null }>((from, to) =>
    service.from("learn_mission_receipts").select("created_at, lesson:snapshot->mission->>topic_id, asked:fingerprint->>topic")
      .match({ owner_id: userId, ...(roomId ? { room_id: roomId } : {}) }).order("created_at").order("request_id").range(from, to));
  const times = new Map<string, string[]>();
  for (const row of rows) {
    const topicId = row.lesson ?? row.asked;
    if (topicId) times.set(topicId, [...(times.get(topicId) ?? []), row.created_at]);
  }
  return times;
}

const SCORE: Record<LearnerProfile["stage"], number> = { unseen: 0, introduced: 15, assisted: 35, independent: 60, transfer: 85, retained: 100 };
/** The older stage names, for the shared ordering. It has no word for "remembered later", which includes being able to do it alone. */
const STAGE: Record<LearnerProfile["stage"], CanonicalTopicEvidence["stage"]> = {
  unseen: "not_checked", introduced: "practicing", assisted: "practicing", independent: "independent", transfer: "transfer", retained: "independent"
};

type TopicRow = { id: string; room_id: string; mastery_score: number; status: string; last_practiced_at: string | null };

export function profileTopicView<T extends TopicRow>(topic: T, args: {
  userId: string; events: readonly LearningEvent[]; reminders?: readonly string[]; now: string; supported: boolean;
}) {
  const key = { userId: args.userId, roomId: topic.room_id, topicId: topic.id };
  const profile = learnerProfile(key, args.events, args.reminders);
  const view = projectTopicView(topic, projectConcept(key, args.events), args.now, args.supported);
  const solid = !profile.needsCheck && (profile.retained.earned || profile.transfer.earned);
  return {
    ...view,
    mastery_score: profile.needsCheck ? Math.min(SCORE.assisted, SCORE[profile.stage]) : SCORE[profile.stage],
    status: solid ? "mastered" as const : profile.stage === "unseen" ? "not_started" as const : "learning" as const,
    canonical: {
      ...view.canonical, stage: STAGE[profile.stage], needsCheck: profile.needsCheck, dueAt: profile.checkAt,
      reviewDue: profile.checkAt !== null && Date.parse(profile.checkAt) <= Date.parse(args.now), profile
    }
  };
}

/** A read that fails is an error on the page. It never turns into an empty or a generous profile. */
export async function loadTopicProfiles<T extends TopicRow>(args: Scope & { service: SupabaseClient; topics: T[]; now: string }) {
  if (args.topics.some((topic) => topic.room_id !== args.roomId)) throw new Error("Those topics belong to another room.");
  const [history, lessons, ready, sources, testDate] = await Promise.all([
    loadLearnerHistory(args),
    loadLessonTimes(args.service, args.userId, args.roomId),
    loadUsableSessionDocuments(args.supabase, args.roomId),
    readAll<{ id: string; source_document_ids: string[] | null }>((from, to) =>
      args.supabase.from("topics").select("id, source_document_ids").eq("room_id", args.roomId).eq("active", true).order("id").range(from, to)),
    programFlag("STUDIGO_LEARNING_LOOP") ? loadTestDate(args.supabase, args.roomId) : undefined
  ]);
  const files = new Map(sources.map((topic) => [topic.id, topic.source_document_ids ?? []]));
  const views = args.topics.map((topic) => {
    const from = files.get(topic.id);
    return profileTopicView(topic, {
      userId: args.userId, events: history.get(topic.id) ?? [], reminders: lessons.get(topic.id), now: args.now,
      supported: from !== undefined && (from.length ? from.some((id) => ready.has(id)) : ready.size > 0)
    });
  });
  if (testDate === undefined) return views;
  const streaks = Object.fromEntries(args.topics.map(({ id, room_id }) =>
    [id, projectConcept({ userId: args.userId, roomId: room_id, topicId: id }, history.get(id) ?? []).state.failureStreak]));
  const facts = loopFacts({ topics: args.topics as unknown as Topic[], history, streaks, testDate, now: args.now });
  return views.map((view) => ({ ...view, canonical: { ...view.canonical, loop: facts[view.id] } }));
}

async function loadTestDate(supabase: SupabaseClient, roomId: string): Promise<string | null> {
  const { data, error } = await supabase.from("study_rooms").select("test_date").eq("id", roomId).single();
  if (error) throw new Error("Could not read the test date.");
  return data.test_date as string | null;
}

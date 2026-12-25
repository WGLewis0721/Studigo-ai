import { cache } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { findsIn, learnerProfile, type Deed, type Found, type FindTopic, type LearningEvent } from "@studigo/learning";
import type { ClosetCounts } from "./closet";
import { fromGradedAttempt, loadLessonTimes, readAll, type GradedAttempt } from "./learner-profile";
import { fromObservationRow } from "./learning/persistence";
import { serverLocalSession } from "./local-beta-context";
import { sameQuestion } from "./practice-plan";
import { playFirst, programFlag } from "./program-flags";
import { createServerSupabaseClient } from "./supabase/server";
import { createServiceSupabaseClient } from "./supabase/service";

type Asked = { kind: string; prompt: string; practice_test_id: string | null };
type AttemptRow = Omit<GradedAttempt, "question_kind" | "practice_test_id" | "topic_id"> & { topic_id: string | null; question: Asked | null };

const said = (confidence: number | null): Deed["said"] => (confidence === 3 ? "sure" : confidence === 1 ? "guess" : null);

export function deedOf({ question, ...row }: AttemptRow): Deed | null {
  if (!row.topic_id) return null;
  return {
    event: fromGradedAttempt({ ...row, topic_id: row.topic_id, question_kind: question?.kind ?? null, practice_test_id: question?.practice_test_id ?? null }),
    question: question && row.source === "quiz" ? sameQuestion({ topicId: row.topic_id, kind: question.kind, prompt: question.prompt }) : null,
    said: said(row.confidence)
  };
}

type History = { deeds: Deed[]; topics: FindTopic[]; reminders: Map<string, readonly string[]> };

export const findsOn = async () => playFirst() && programFlag("STUDIGO_LEARNER_PROFILE") && !await serverLocalSession();

/** Everything a student has done, over every class. */
async function historyOf(supabase: SupabaseClient, userId: string): Promise<History> {
  const [attempts, observations, topics, reminders] = await Promise.all([
    readAll<AttemptRow>((from, to) => supabase.from("quiz_attempts")
      .select("id, owner_id, room_id, topic_id, source, score, is_correct, confidence, created_at, question_id, question:quiz_questions!quiz_attempts_question_id_fkey(kind, prompt, practice_test_id)")
      .eq("owner_id", userId).order("created_at").order("id").range(from, to)),
    readAll<Parameters<typeof fromObservationRow>[0]>((from, to) => supabase.from("learning_events").select("*").eq("owner_id", userId).order("created_at").order("id").range(from, to)),
    readAll<{ id: string; room_id: string; created_at: string }>((from, to) => supabase.from("topics").select("id, room_id, created_at").eq("owner_id", userId).eq("active", true).order("id").range(from, to)),
    loadLessonTimes(createServiceSupabaseClient(), userId)
  ]);
  const seen = observations.map((row): { event: LearningEvent; question: null; said: null } => ({ event: fromObservationRow(row), question: null, said: null }));
  return { deeds: [...attempts.flatMap((row) => deedOf(row) ?? []), ...seen], topics: topics.map((topic) => ({ id: topic.id, roomId: topic.room_id, createdAt: topic.created_at })), reminders };
}
const myHistory = cache(async (): Promise<History | null> => {
  if (!await findsOn()) return null;
  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();
  return user ? historyOf(supabase, user.id) : null;
});

/**
 * What has turned up for this student, over every class. Null when finds are off. Worked out from the saved
 * answers each time and never stored, so it cannot disagree with what they did.
 */
export const loadFinds = cache(async (): Promise<Found[] | null> => { const history = await myHistory(); return history && findsIn(history); });

/** What opens the closet. A topic that has left the class's list still counts, so nothing opened closes again. */
export function countsIn(history: History): ClosetCounts {
  const events = new Map<string, LearningEvent[]>();
  for (const { event } of history.deeds) events.set(event.topicId, [...(events.get(event.topicId) ?? []), event]);
  const profiles = [...events].map(([topicId, mine]) => learnerProfile({ userId: mine[0]!.userId, roomId: mine[0]!.roomId, topicId }, mine, history.reminders.get(topicId)));
  return { gems: profiles.filter((profile) => profile.independent.earned).length, kept: profiles.filter((profile) => profile.retained.earned).length, finds: findsIn(history).length };
}
export const loadCounts = cache(async (): Promise<ClosetCounts | null> => { const history = await myHistory(); return history && countsIn(history); });
/** For a request that brings its own sign-in, like the phone app's. */
export const countsFor = async (supabase: SupabaseClient, userId: string): Promise<ClosetCounts> => countsIn(await historyOf(supabase, userId));

import { cache } from "react";
import { findsIn, type Deed, type Found, type LearningEvent } from "@studigo/learning";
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

/**
 * What has turned up for this student, over every class. Null when finds are off. Worked out from the saved
 * answers each time and never stored, so it cannot disagree with what they did.
 */
export const loadFinds = cache(async (): Promise<Found[] | null> => {
  if (!playFirst() || !programFlag("STUDIGO_LEARNER_PROFILE") || await serverLocalSession()) return null;
  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;
  const [attempts, observations, topics, reminders] = await Promise.all([
    readAll<AttemptRow>((from, to) => supabase.from("quiz_attempts")
      .select("id, owner_id, room_id, topic_id, source, score, is_correct, confidence, created_at, question_id, question:quiz_questions!quiz_attempts_question_id_fkey(kind, prompt, practice_test_id)")
      .eq("owner_id", user.id).order("created_at").order("id").range(from, to)),
    readAll<Parameters<typeof fromObservationRow>[0]>((from, to) => supabase.from("learning_events").select("*").eq("owner_id", user.id).order("created_at").order("id").range(from, to)),
    readAll<{ id: string; room_id: string; created_at: string }>((from, to) => supabase.from("topics").select("id, room_id, created_at").eq("owner_id", user.id).eq("active", true).order("id").range(from, to)),
    loadLessonTimes(createServiceSupabaseClient(), user.id)
  ]);
  const seen = observations.map((row): { event: LearningEvent; question: null; said: null } => ({ event: fromObservationRow(row), question: null, said: null }));
  return findsIn({
    deeds: [...attempts.flatMap((row) => deedOf(row) ?? []), ...seen], reminders,
    topics: topics.map((topic) => ({ id: topic.id, roomId: topic.room_id, createdAt: topic.created_at }))
  });
});

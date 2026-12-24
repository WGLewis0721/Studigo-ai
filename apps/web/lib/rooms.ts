import { cache } from "react";
import { notFound } from "next/navigation";
import type { PageCoverageEntry, SourceType } from "@studigo/documents";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import type { CoachPreferences } from "./coach-preferences";
import type { LearnPreferences } from "./learn-preferences";
import { serverLocalSession } from './local-beta-context';
import { integratedRooms, integratedTopics, integratedDocuments, integratedReadiness } from './integrated-beta';
import { loadCanonicalTopicViews, type CanonicalTopicEvidence } from './canonical-topic-view';
import { loadTopicProfiles } from './learner-profile';
import { programFlag } from './program-flags';
import { createServiceSupabaseClient } from './supabase/service';

export type StudyRoom = {
  id: string;
  title: string;
  subject: string | null;
  course_name: string | null;
  test_date: string | null;
  /** One global explanation level for this Study Room. Coach and Learn both read it. */
  explain_level: "simpler" | "standard" | "deeper";
  coach_preferences?: Omit<CoachPreferences, "explainLevel">;
  learn_preferences?: LearnPreferences;
  created_at: string;
  updated_at: string;
};

export type StudyDocument = {
  id: string;
  room_id: string;
  name: string;
  mime_type: string;
  size_bytes: number;
  source_type: SourceType;
  status: "uploaded" | "queued" | "processing" | "ready" | "partial" | "failed";
  error_message: string | null;
  page_count: number | null;
  page_label: string;
  ocr_page_count: number;
  chunk_count: number;
  page_coverage?: PageCoverageEntry[];
  created_at: string;
};

export type Topic = {
  id: string;
  room_id: string;
  title: string;
  objective: string | null;
  key_terms: string[];
  priority: number;
  order_index: number;
  origin: string;
  mastery_score: number;
  status: "not_started" | "learning" | "mastered";
  last_practiced_at: string | null;
  learner_edited: boolean;
  canonical?: CanonicalTopicEvidence;
};

export const DOCUMENT_COLUMNS =
  "id, room_id, name, mime_type, size_bytes, source_type, status, error_message, page_count, page_label, ocr_page_count, chunk_count, page_coverage, created_at";

export const TOPIC_COLUMNS =
  "id, room_id, title, objective, key_terms, priority, order_index, origin, mastery_score, status, last_practiced_at, learner_edited";

export async function listRooms(): Promise<Array<StudyRoom & { document_count: number }>> {
  const local=await serverLocalSession();if(local)return integratedRooms(local.state);
  // Guest/testing shell: with no Supabase session (or when browser-safe env is
  // absent, as in the sandbox preview) there are no rooms to show. Degrade to
  // an empty list instead of crashing the /app shell.
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
    return [];
  }
  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase
    .from("study_rooms")
    .select(
      "id, title, subject, course_name, test_date, created_at, updated_at, documents!documents_room_id_fkey(count)"
    )
    .order("updated_at", { ascending: false });

  if (error) throw new Error(error.message);

  return (data ?? []).map((room) => {
    const { documents, ...rest } = room as typeof room & {
      documents: Array<{ count: number }> | null;
    };
    return { ...(rest as StudyRoom), document_count: documents?.[0]?.count ?? 0 };
  });
}

/**
 * Immediately after createRoomAction's insert-and-redirect, the very next
 * request's read can come back empty even though the row and the caller's
 * RLS-owning session are both confirmed correct — a read-after-write race
 * against the data API rather than a missing room. A few short retries
 * absorb that race without masking a genuinely missing/foreign room, which
 * still 404s once retries are exhausted.
 */
async function fetchRoom(roomId: string): Promise<StudyRoom | null> {
  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase
    .from("study_rooms")
    .select("id, title, subject, course_name, test_date, explain_level, coach_preferences, learn_preferences, created_at, updated_at")
    .eq("id", roomId)
    .maybeSingle();
  // A real query failure (bad schema, connection issue, ...) is not "not
  // found" and must not be retried or masked as a 404 — retrying an invalid
  // query just repeats the same failure until the retries run out.
  if (error) throw new Error(error.message);
  return (data as StudyRoom) ?? null;
}

export async function getRoom(roomId: string): Promise<StudyRoom> {
  const local=await serverLocalSession();if(local){const room=integratedRooms(local.state).find(r=>r.id===roomId);if(!room)notFound();return room;}
  const delaysMs = [0, 150, 350, 750];
  for (const delay of delaysMs) {
    if (delay) await new Promise((resolve) => setTimeout(resolve, delay));
    const room = await fetchRoom(roomId);
    if (room) return room;
  }

  // RLS makes another learner's room indistinguishable from a missing one.
  notFound();
}

export async function listDocuments(roomId: string): Promise<StudyDocument[]> {
  const local=await serverLocalSession();if(local)return integratedDocuments(local.state,roomId);
  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase
    .from("documents")
    .select(DOCUMENT_COLUMNS)
    .eq("room_id", roomId)
    .order("created_at", { ascending: false });

  if (error) throw new Error(error.message);
  return (data ?? []) as StudyDocument[];
}

const readsEvidence = () => programFlag("STUDIGO_LEARNER_PROFILE") || process.env.STUDIGO_ADAPTIVE_SESSION === '1';

/** The page and its readiness both need the topics, so one request reads them once. */
export const listTopics = cache(async (roomId: string): Promise<Topic[]> => {
  const local=await serverLocalSession();if(local)return integratedTopics(local.state,roomId);
  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase
    .from("topics")
    .select(TOPIC_COLUMNS).eq("active", true)
    .eq("room_id", roomId)
    .order("order_index", { ascending: true });

  if (error) throw new Error(error.message);
  const topics=(data ?? []) as Topic[];
  if(!readsEvidence())return topics;
  const {data:auth,error:authError}=await supabase.auth.getUser();
  if(authError||!auth.user)throw new Error('Could not verify canonical learner identity');
  const scope={supabase,userId:auth.user.id,roomId,topics,now:new Date().toISOString()};
  return programFlag("STUDIGO_LEARNER_PROFILE")?loadTopicProfiles({...scope,service:createServiceSupabaseClient()}):loadCanonicalTopicViews(scope);
});

export type RoomReadiness = {
  readiness: number;
  averageMastery: number;
  topicCount: number;
  practicedTopicCount: number;
  masteredCount: number;
  questionsAnswered: number;
  correctAnswers: number;
  cardsDue: number;
};

/**
 * Readiness is derived from what the learner has actually done: unpracticed
 * topics count as zero, because "ready" means ready for the whole test.
 */
export async function getRoomReadiness(roomId: string): Promise<RoomReadiness> {
  const local=await serverLocalSession();if(local)return integratedReadiness(local.state,roomId);
  const supabase = await createServerSupabaseClient();

  const [topicsResult, attemptsResult, dueResult] = await Promise.all([
    supabase.from("topics").select("mastery_score, status, last_practiced_at").eq("room_id", roomId).eq("active", true),
    supabase.from("quiz_attempts").select("is_correct").eq("room_id", roomId).eq("source", "quiz"),
    supabase
      .from("flashcards")
      .select("id", { count: "exact", head: true })
      .eq("room_id", roomId)
      .lte("due_at", new Date().toISOString())
  ]);

  if(topicsResult.error||attemptsResult.error||dueResult.error)throw new Error('Could not load study progress');
  const topics = (readsEvidence()?await listTopics(roomId):topicsResult.data ?? []) as Array<{
    mastery_score: number;
    status: string;
    last_practiced_at: string | null;
  }>;
  const attempts = (attemptsResult.data ?? []) as Array<{ is_correct: boolean }>;

  const totalMastery = topics.reduce((sum, topic) => sum + Number(topic.mastery_score), 0);
  const practiced = topics.filter((topic) => topic.last_practiced_at !== null);

  return {
    readiness: topics.length ? Math.round(totalMastery / topics.length) : 0,
    averageMastery: practiced.length
      ? Math.round(
          practiced.reduce((sum, topic) => sum + Number(topic.mastery_score), 0) / practiced.length
        )
      : 0,
    topicCount: topics.length,
    practicedTopicCount: practiced.length,
    masteredCount: topics.filter((topic) => topic.status === "mastered").length,
    questionsAnswered: attempts.length,
    correctAnswers: attempts.filter((attempt) => attempt.is_correct).length,
    cardsDue: dueResult.count ?? 0
  };
}

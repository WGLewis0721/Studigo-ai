import { randomUUID } from "node:crypto";
import { guardAiRequest } from "@/lib/ai-admission";
import { QUESTION_KINDS, generateQuizQuestions, type QuestionKind } from "@studigo/ai";
import { createServiceSupabaseClient } from "@/lib/supabase/service";
import { requireApiUser } from "@/lib/auth";
import { loadTopicProfiles } from "@/lib/learner-profile";
import { assertRoomAccess, fetchChunksByIds, markersToCitations, retrieveForRoom } from "@/lib/retrieval";
import { materialReader } from "@/lib/math-material";
import { buildSmartQuiz, comebacksReady, loadPracticeHistory, loadQuestionRows, questionWriter, type SmartQuiz } from "@/lib/practice-build";
import type { ComebackNote } from "@/lib/practice-comeback";
import { programFlag } from "@/lib/program-flags";
import { selectPracticeTopics } from "@/lib/practice-topic-selection";
import { loadStudyEvidence } from "@/lib/study-evidence";
import { allocateTestQuestions, rankWeakAreas } from "@/lib/study-planning";
import { TOPIC_COLUMNS, type Topic } from "@/lib/rooms";

export const runtime = "nodejs";
export const maxDuration = 180;

const MAX_QUESTIONS = 10;

/** How many questions are ready for another try, by topic. */
export async function GET(request: Request) {
  const { supabase, user, unauthorized } = await requireApiUser();
  if (!user) return unauthorized;
  const roomId = new URL(request.url).searchParams.get("roomId")?.trim();
  if (!roomId) return Response.json({ error: "roomId is required" }, { status: 400 });
  if (!programFlag("STUDIGO_SMART_PRACTICE")) return Response.json({ comebacks: {} });
  if (!await assertRoomAccess(supabase, roomId)) return Response.json({ error: "Study Room not found" }, { status: 404 });
  try {
    return Response.json({ comebacks: comebacksReady(await loadPracticeHistory(supabase, roomId), Date.now()) });
  } catch {
    return Response.json({ error: "Could not load your earlier practice." }, { status: 500 });
  }
}

/**
 * Builds a quiz from this room's materials. When a topic is given, the quiz
 * targets it; otherwise it aims at the topics the learner is weakest on, so
 * practice goes where it is needed.
 */
async function guardedPost(request: Request) {
  const { supabase, user, unauthorized } = await requireApiUser();
  if (!user) return unauthorized;

  const body = (await request.json().catch(() => null)) as
    | { roomId?: string; topicId?: string | null; topicIds?: unknown; count?: number; kinds?: unknown }
    | null;
  const roomId = body?.roomId?.trim();
  if (!roomId) return Response.json({ error: "roomId is required" }, { status: 400 });

  const room = await assertRoomAccess(supabase, roomId);
  if (!room) return Response.json({ error: "Study Room not found" }, { status: 404 });

  const count = Math.min(MAX_QUESTIONS, Math.max(1, Math.round(body?.count ?? 5)));

  // Preserve mixed sets for old clients, but never silently replace a learner's
  // explicit selection with an unwanted question type.
  const hasKinds = body?.kinds !== undefined;
  const validKinds = Array.isArray(body?.kinds)
    && body.kinds.length > 0
    && body.kinds.length <= QUESTION_KINDS.length
    && body.kinds.every((kind: unknown) => typeof kind === "string" && (QUESTION_KINDS as readonly string[]).includes(kind))
    && new Set(body.kinds).size === body.kinds.length;
  if (hasKinds && !validKinds) {
    return Response.json({ error: "Select one or more valid question types." }, { status: 400 });
  }
  const requestedKinds = validKinds ? body!.kinds as QuestionKind[] : undefined;

  const { data: rows, error: topicError } = await supabase.from("topics")
    .select(TOPIC_COLUMNS).eq("active", true).eq("room_id", roomId);
  if (topicError) return Response.json({ error: "Could not load the current study scope." }, { status: 500 });
  const service = createServiceSupabaseClient();
  let available = (rows ?? []) as Topic[];
  let nextTopic: Topic | undefined;
  if (programFlag("STUDIGO_LEARNER_PROFILE")) {
    try {
      available = await loadTopicProfiles({ supabase, service, userId: user.id, roomId, topics: available, now: new Date().toISOString() });
      if (programFlag("STUDIGO_LEARNING_LOOP") && !body?.topicId && body?.topicIds === undefined) nextTopic = rankWeakAreas(available, (await loadStudyEvidence(roomId)).evidence)[0]?.topic;
    } catch (error) {
      return Response.json({ error: error instanceof Error ? error.message : "Could not read your saved practice." }, { status: 503 });
    }
  }
  const selected = body?.topicIds === undefined ? null : selectPracticeTopics(available, body.topicIds);
  if (body?.topicIds !== undefined && !selected) return Response.json({ error: "Select one or more current topics in this room." }, { status: 400 });
  // Existing clients still target one topic or the weakest one.
  const legacy = body?.topicId
    ? available.find((topic) => topic.id === body.topicId)
    : nextTopic ?? [...available].sort((a, b) => a.mastery_score - b.mastery_score || b.priority - a.priority)[0];
  if (body?.topicId && !legacy) return Response.json({ error: "That topic is no longer in this room." }, { status: 400 });
  const scope = selected ?? (legacy ? [legacy] : []);
  const allocation = allocateTestQuestions(scope, count);
  if (!allocation.length) return Response.json({ error: "Add a study topic before building a quiz." }, { status: 400 });

  const questions: Array<Record<string, unknown>> = [];
  const comebacks = new Map<string, ComebackNote>();
  if (programFlag("STUDIGO_SMART_PRACTICE")) {
    let quiz: SmartQuiz;
    try {
      const history = await loadPracticeHistory(supabase, roomId);
      const seed = randomUUID();
      const writer = await questionWriter({
        topics: available, history, seed,
        reader: materialReader({ supabase, roomId, fetchChunks: fetchChunksByIds }),
        retrieve: (topic, topicCount) => retrieveForRoom({
          supabase, roomId,
          query: [topic.title, topic.objective, topic.key_terms?.join(", ")].filter(Boolean).join(". "),
          matchCount: Math.min(16, Math.max(6, topicCount * 3))
        })
      });
      quiz = await buildSmartQuiz({
        topics: scope, count, kinds: requestedKinds ?? null, history, writer, seed, now: Date.now(),
        loadRows: (ids) => loadQuestionRows({ service, supabase, roomId, ownerId: user.id, ids })
      });
    } catch (error) {
      return Response.json({ error: error instanceof Error ? error.message : "Could not build this quiz." }, { status: 422 });
    }
    for (const { row, comeback } of quiz) {
      const id = randomUUID();
      questions.push({ id, room_id: roomId, owner_id: user.id, ...row });
      if (comeback) comebacks.set(id, comeback);
    }
  } else try {
    // Bound concurrent generation while covering each selected topic separately.
    for (let offset = 0; offset < allocation.length; offset += 2) {
      const batches = await Promise.all(allocation.slice(offset, offset + 2).map(async ({ topic, count: topicCount }) => {
        const chunks = await retrieveForRoom({
          supabase, roomId,
          query: [topic.title, topic.objective, topic.key_terms?.join(", ")].filter(Boolean).join(". "),
          matchCount: Math.min(16, Math.max(6, topicCount * 3))
        });
        if (!chunks.length) throw new Error(`Add supporting material for “${topic.title}” before quizzing it.`);
        const generated = await generateQuizQuestions({ chunks, topicTitle: topic.title, objective: topic.objective ?? undefined, count: topicCount, kinds: requestedKinds });
        if (generated.length < topicCount) generated.push(...await generateQuizQuestions({
          chunks, topicTitle: topic.title, objective: topic.objective ?? undefined,
          count: topicCount - generated.length, kinds: requestedKinds,
          avoidPrompts: generated.map((question) => question.prompt)
        }));
        if (generated.length < topicCount) throw new Error(`Studigo couldn't build enough grounded questions for “${topic.title}”. Try fewer questions or more material.`);
        return generated.slice(0, topicCount).map((question) => ({
          room_id: roomId, owner_id: user.id, topic_id: topic.id,
          kind: question.kind, prompt: question.prompt, choices: question.choices,
          correct_choice: question.correctChoice, expected_answer: question.expectedAnswer,
          accepted_answers: question.acceptedAnswers, explanation: question.explanation,
          difficulty: question.difficulty, citations: markersToCitations(question.sourceMarkers, chunks)
        }));
      }));
      questions.push(...batches.flat());
    }
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "Could not build this quiz." }, { status: 422 });
  }

  const { data: inserted, error } = await service
    .from("quiz_questions")
    .insert(questions)
    .select("id, kind, prompt, choices, difficulty, topic_id");

  if (error) {
    return Response.json({ error: "Saving the quiz failed" }, { status: 500 });
  }

  // A quiz opens with something new and mixes the comebacks in, so the order matters.
  const order = new Map(questions.map((question, index) => [question.id, index]));
  if (order.size === inserted.length) inserted.sort((a, b) => order.get(a.id)! - order.get(b.id)!);

  // The answer key stays server-side until the learner answers.
  return Response.json({
    topic: allocation.length === 1 ? { id: allocation[0].topic.id, title: allocation[0].topic.title } : null,
    questions: comebacks.size ? inserted.map((question) => ({ ...question, comeback: comebacks.get(question.id) ?? null })) : inserted
  });
}

export async function POST(request: Request) {
  return guardAiRequest(request, "quiz-generate", guardedPost);
}

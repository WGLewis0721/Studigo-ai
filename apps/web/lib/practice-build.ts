import type { SupabaseClient } from "@supabase/supabase-js";
import type { GeneratedQuestion, QuestionKind, RetrievedChunk } from "@studigo/ai";
import { levelOf } from "@studigo/learning";
import { relatedProblem } from "@studigo/math";
import { topicForProblem, type MaterialReader } from "./math-material";
import { answerable, mathQuestion, modelMathVerdict, practiceLike, problemAsked, type MathQuestion } from "./math-practice";
import { dueComebacks, interleave, planPractice, type AskedQuestion, type Comeback } from "./practice-plan";
import type { ComebackNote } from "./practice-comeback";
import { buildPracticeQuestionSet, dedupeQuestions, type GenerateQuizQuestionsFn } from "./recommendation-engine";
import { markersToCitations } from "./retrieval";
import type { Topic } from "./rooms";
import type { PracticeEvidence } from "./study-planning";

// ---------------------------------------------------------------------------
// Builds a quiz from what the student already did. Missed questions return,
// new ones go where they are needed, and the engine writes and checks math.
// ---------------------------------------------------------------------------

type Citation = ReturnType<typeof markersToCitations>[number];
export type QuestionRow = {
  topic_id: string; kind: QuestionKind; prompt: string; choices: string[]; correct_choice: number | null;
  expected_answer: string | null; accepted_answers: string[]; explanation: string | null; difficulty: GeneratedQuestion["difficulty"]; citations: Citation[];
};
export const QUESTION_ROW_COLUMNS = "id, topic_id, kind, prompt, choices, correct_choice, expected_answer, accepted_answers, explanation, difficulty, citations";

export type PracticeHistory = {
  asked: AskedQuestion[];
  evidence: PracticeEvidence[];
  /** Question text already used in this room, newest first, answered or not. */
  prompts: Array<{ topicId: string | null; prompt: string }>;
};

export async function loadPracticeHistory(supabase: SupabaseClient, roomId: string): Promise<PracticeHistory> {
  const [attempts, questions] = await Promise.all([
    supabase.from("quiz_attempts").select("question_id, topic_id, source, score, is_correct, confidence, created_at")
      .eq("room_id", roomId).order("created_at", { ascending: false }).limit(1000),
    supabase.from("quiz_questions").select("id, topic_id, kind, prompt")
      .eq("room_id", roomId).order("created_at", { ascending: false }).limit(1000)
  ]);
  if (attempts.error || questions.error) throw new Error("Could not load your earlier practice.");
  const rows = new Map(questions.data.map((question) => [question.id as string, question]));
  return {
    evidence: attempts.data as PracticeEvidence[],
    prompts: questions.data.map((question) => ({ topicId: question.topic_id, prompt: question.prompt })),
    asked: attempts.data.flatMap((attempt) => {
      const question = attempt.source === "quiz" ? rows.get(attempt.question_id) : undefined;
      return question ? [{
        questionId: question.id, topicId: question.topic_id, kind: question.kind, prompt: question.prompt,
        isCorrect: attempt.is_correct, confidence: attempt.confidence, answeredAt: attempt.created_at
      }] : [];
    })
  };
}

/**
 * Whole question rows, answer key included, so only for the server. The
 * student's own client decides which of the cited documents are still there.
 */
export async function loadQuestionRows(args: {
  service: SupabaseClient; supabase: SupabaseClient; roomId: string; ownerId: string; ids: string[];
}): Promise<Array<QuestionRow & { id: string }>> {
  const { data, error } = await args.service.from("quiz_questions").select(QUESTION_ROW_COLUMNS)
    .in("id", args.ids).eq("room_id", args.roomId).eq("owner_id", args.ownerId);
  if (error) throw new Error("Could not load your earlier questions.");
  const rows = data as unknown as Array<QuestionRow & { id: string }>;
  const cited = [...new Set(rows.flatMap((row) => (row.citations ?? []).map((citation) => citation.documentId)))];
  if (!cited.length) return [];
  const { data: documents, error: documentError } = await args.supabase.from("documents").select("id").eq("room_id", args.roomId).in("id", cited);
  if (documentError) throw new Error("Could not check your materials.");
  const present = new Set(documents.map((document) => document.id as string));
  return rows.filter((row) => (row.citations ?? []).some((citation) => present.has(citation.documentId)));
}

const MATH_KINDS: readonly QuestionKind[] = ["fill_blank", "multiple_choice", "true_false"];

const mathRow = (question: MathQuestion, topicId: string, citations: Citation[], note: string): QuestionRow => ({
  topic_id: topicId, kind: question.kind, prompt: question.prompt, choices: question.choices, correct_choice: question.correctChoice,
  expected_answer: question.expectedAnswer, accepted_answers: question.acceptedAnswers,
  explanation: `${question.explanation} ${note}`, difficulty: "core", citations
});

export type QuestionWriter = {
  /** Does this topic have printed math the engine can work with? */
  hasMath(topic: Topic): boolean;
  /** `count` new questions for a topic, or a clear error. `kinds` null means any mix. `already` is what this set asks so far. With `fewer`, a topic short of questions gives what it has. */
  write(args: { topic: Topic; count: number; kinds: QuestionKind[] | null; needsSource?: boolean; already?: QuestionRow[]; fewer?: boolean }): Promise<QuestionRow[]>;
};

/**
 * Every topic writes its share, two at a time to keep the pressure on the model low. When a topic comes up short, or has
 * no pages at all, the topics that filled theirs make up the rest, so one thin topic does not cost the student the set.
 * Fails only when no topic could write anything. Groups come back in the order of `shares`.
 */
export async function writeShares<Share extends { count: number }, Row>(
  shares: Share[], write: (share: Share, already: Row[]) => Promise<Row[]>, first: Row[] = []
): Promise<Row[][]> {
  const written: Row[][] = shares.map(() => []);
  let failure: unknown = null;
  const round = async (counts: number[]) => {
    const asked = counts.flatMap((count, at) => count > 0 ? [at] : []);
    for (let from = 0; from < asked.length; from += 2) {
      const already = [...first, ...written.flat()];
      await Promise.all(asked.slice(from, from + 2).map(async (at) => {
        try {
          written[at]!.push(...(await write({ ...shares[at]!, count: counts[at]! }, already)).slice(0, counts[at]));
        } catch (error) {
          failure ??= error;
        }
      }));
    }
  };
  await round(shares.map((share) => share.count));
  const full = shares.flatMap((share, at) => written[at]!.length >= share.count ? [at] : []);
  const short = shares.reduce((sum, share, at) => sum + share.count - written[at]!.length, 0);
  if (short && full.length) {
    const extra = shares.map(() => 0);
    for (let turn = 0; turn < short; turn += 1) extra[full[turn % full.length]!]! += 1;
    await round(extra);
  }
  if (!written.some((rows) => rows.length)) throw failure ?? new Error("Studigo couldn't build enough good questions. Try fewer questions or add more material.");
  return written;
}

export async function questionWriter(args: {
  topics: Topic[];
  history: PracticeHistory;
  seed: string;
  reader: Pick<MaterialReader, "all">;
  retrieve: (topic: Topic, count: number) => Promise<RetrievedChunk[]>;
  generate?: GenerateQuizQuestionsFn;
}): Promise<QuestionWriter> {
  const byTopic = new Map<string, Array<{ problem: Parameters<typeof answerable>[0]; number: number; chunk: RetrievedChunk }>>();
  for (const { read, number, chunk, doubts } of await args.reader.all()) {
    const topic = answerable(read.problem) && !doubts.length ? topicForProblem(args.topics, read.problem) : undefined;
    if (topic) byTopic.set(topic.id, [...(byTopic.get(topic.id) ?? []), { problem: read.problem, number, chunk }]);
  }
  const seen = seenProblems(args.history);

  const calculations = (topic: Topic, count: number, kinds: readonly QuestionKind[], round: string): QuestionRow[] =>
    practiceLike(byTopic.get(topic.id) ?? [], { count, seed: `${args.seed}:${round}`, seen }).flatMap(({ problem, from }, at) => {
      const question = mathQuestion(problem, kinds[at % kinds.length]!, args.seed);
      if (!question) return [];
      seen.push(problem.text);
      return [mathRow(question, topic.id, markersToCitations([1], [from.chunk]), `This is a practice problem like number ${from.number} in your pages.`)];
    });

  return {
    hasMath: (topic) => byTopic.has(topic.id),
    async write({ topic, count, kinds, needsSource, already = [], fewer = false }) {
      seen.push(...already.flatMap((row) => problemAsked(row.prompt)?.text ?? []));
      const mathKinds = MATH_KINDS.filter((kind) => !kinds || kinds.includes(kind));
      const canCalculate = byTopic.has(topic.id) && mathKinds.length > 0;
      // Mostly working problems out, with some questions about the ideas behind them.
      const rows = canCalculate ? calculations(topic, Math.ceil((count * 2) / 3), mathKinds, "main") : [];
      let failure: unknown = null;
      if (rows.length < count) {
        try {
          rows.push(...await ideas(topic, count - rows.length, kinds, needsSource ?? false, already));
        } catch (error) {
          failure = error;
        }
      }
      if (rows.length < count && canCalculate) rows.push(...calculations(topic, count - rows.length, mathKinds, "fill"));
      if (rows.length >= count || (fewer && rows.length)) return rows.slice(0, count);
      if (failure) throw failure;
      throw new Error(`Studigo couldn't build enough good questions for “${topic.title}”. Try fewer questions or add more material.`);
    }
  };

  async function ideas(topic: Topic, count: number, kinds: QuestionKind[] | null, needsSource: boolean, already: QuestionRow[]): Promise<QuestionRow[]> {
    const chunks = await args.retrieve(topic, count);
    if (!chunks.length) throw new Error(`Add supporting material for “${topic.title}” before quizzing it.`);
    const accept = (question: GeneratedQuestion): boolean =>
      (!needsSource || question.sourceMarkers.length > 0) && dedupeQuestions([question], already.map((row) => row.prompt)).length > 0 && ["none", "agrees"].includes(modelMathVerdict(question, byTopic.has(topic.id)));
    const written = await buildPracticeQuestionSet({
      chunks, topicTitle: topic.title, objective: topic.objective ?? undefined, count, accept, allowRepeats: true,
      priorPrompts: [
        ...args.history.prompts.filter((entry) => entry.topicId === topic.id).slice(0, 40).reverse().map((entry) => entry.prompt),
        ...already.filter((row) => row.topic_id === topic.id).map((row) => row.prompt)
      ],
      ...(kinds ? { kinds } : {}), ...(topic.canonical?.loop ? { level: levelOf(topic.canonical.loop.chance) } : {}), ...(args.generate ? { generate: args.generate } : {})
    });
    return written.map((question) => ({
      topic_id: topic.id, kind: question.kind, prompt: question.prompt, choices: question.choices, correct_choice: question.correctChoice,
      expected_answer: question.expectedAnswer, accepted_answers: question.acceptedAnswers, explanation: question.explanation,
      difficulty: question.difficulty, citations: markersToCitations(question.sourceMarkers, chunks)
    }));
  }
}

const seenProblems = (history: PracticeHistory): string[] =>
  history.prompts.flatMap(({ prompt }) => {
    const problem = problemAsked(prompt);
    return problem ? [problem.text] : [];
  });

/** Moves the options along so the right one is not simply where it was last time. */
function moveChoices(row: QuestionRow, by: number): QuestionRow {
  const size = row.choices.length;
  if (row.kind !== "multiple_choice" || row.correct_choice === null || size < 3) return row;
  if (row.choices.some((choice) => /\b(all|none|both|neither) of\b/i.test(choice) || /\b[A-D] and [A-D]\b/.test(choice))) return row;
  const shift = 1 + (by % (size - 1));
  return { ...row, choices: row.choices.map((_, at) => row.choices[(at + shift) % size]!), correct_choice: (row.correct_choice - shift + size) % size };
}

/** The question again, or the same type of problem with new numbers. */
function askAgain(row: QuestionRow, comeback: Comeback, kinds: QuestionKind[] | null, seed: string, seen: string[]): { row: QuestionRow; note: ComebackNote } | null {
  const problem = problemAsked(row.prompt);
  const kind = !kinds || kinds.includes(row.kind) ? row.kind : problem ? MATH_KINDS.find((candidate) => kinds.includes(candidate)) : undefined;
  if (!kind) return null;
  const note = { missedAt: comeback.missedAt, guessed: comeback.guessed };
  const fresh = problem && relatedProblem(problem, { seed: `${seed}:${comeback.questionId}`, avoid: seen });
  const question = fresh && mathQuestion(fresh, kind, seed);
  if (question) {
    seen.push(fresh.text);
    return { row: mathRow(question, comeback.topicId, row.citations, "This is a practice problem like one you missed before."), note: { ...note, similar: true } };
  }
  return kind === row.kind ? { row: moveChoices({ ...row, topic_id: comeback.topicId }, comeback.missedAt.length + row.prompt.length), note: { ...note, similar: false } } : null;
}

export type SmartQuiz = Array<{ row: QuestionRow; comeback: ComebackNote | null }>;

export async function buildSmartQuiz(args: {
  topics: Topic[];
  count: number;
  kinds: QuestionKind[] | null;
  history: PracticeHistory;
  writer: QuestionWriter;
  /** Full rows for these questions, only where their source pages are still in the room. */
  loadRows: (ids: string[]) => Promise<Array<QuestionRow & { id: string }>>;
  seed: string;
  now: number;
}): Promise<SmartQuiz> {
  const due = dueComebacks(args.history.asked, args.now).filter((comeback) => args.topics.some((topic) => topic.id === comeback.topicId));
  const candidates = due.slice(0, args.count * 2);
  const stored = new Map((candidates.length ? await args.loadRows(candidates.map((comeback) => comeback.questionId)) : []).map(({ id, ...row }) => [id, row]));
  const seen = seenProblems(args.history);
  const again = new Map<string, NonNullable<ReturnType<typeof askAgain>>>();
  for (const comeback of candidates) {
    const row = stored.get(comeback.questionId);
    const entry = row && askAgain(row, comeback, args.kinds, args.seed, seen);
    if (entry) again.set(comeback.questionId, entry);
  }

  const plan = planPractice({
    topics: args.topics, count: args.count, evidence: args.history.evidence, now: args.now,
    comebacks: candidates.filter((comeback) => again.has(comeback.questionId))
  });
  const returning = plan.comebacks.map((comeback) => again.get(comeback.questionId)!);
  const already = returning.map(({ row }) => row);
  const written = plan.fresh.length
    ? await writeShares(plan.fresh, ({ topic, count }, asked: QuestionRow[]) => args.writer.write({ topic, count, kinds: args.kinds, already: asked, fewer: true }), already)
    : [];
  return interleave<SmartQuiz[number]>(
    takeTurns(written).map((row) => ({ row, comeback: null })),
    returning.map(({ row, note }) => ({ row, comeback: note }))
  );
}

/** One from each topic, then around again. Mixing topics makes a student choose the method, which is what a test asks for. */
export function takeTurns<T>(groups: T[][]): T[] {
  const mixed: T[] = [];
  for (let at = 0; groups.some((group) => at < group.length); at += 1) {
    for (const group of groups) if (at < group.length) mixed.push(group[at]!);
  }
  return mixed;
}

/** How many comebacks are waiting in each topic. */
export function comebacksReady(history: PracticeHistory, now: number): Record<string, number> {
  const ready: Record<string, number> = {};
  for (const { topicId } of dueComebacks(history.asked, now)) ready[topicId] = (ready[topicId] ?? 0) + 1;
  return ready;
}


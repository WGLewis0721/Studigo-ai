import { createHash, randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  IDLE_COACH_STATE,
  citationsUsedIn,
  toCitations,
  type Citation,
  type CoachEvaluation,
  type CoachState,
  type ExpectedConcept,
  type IssuedChallenge,
  type RetrievedChunk,
  type TurnIntent,
  type answerFromRetrievedContext
} from "@studigo/ai";
import { problemAnswer, readProblem } from "@studigo/math";
import { REASONING_LADDER, type LearningEvent } from "@/lib/learning";
import { coachEventScope, type CoachEventPart, type CoachEventScope, type CoachInteraction } from "./coach-learning-events";
import { parseIssuedSpec } from "./coach-render";
import {
  afterClarification,
  goodbye,
  notFound,
  nothingMore,
  openAnother,
  openChoice,
  openPrinted,
  openTyped,
  parseMathState,
  referencedNumber,
  respond,
  saveMathState,
  wantsTopic,
  withoutCredit,
  type MathContext,
  type MathNeed,
  type MathState,
  type MathTurn
} from "./math-coach";
import { materialReader, topicForProblem, type MaterialProblem, type MaterialReader } from "./math-material";
import { asksForMath } from "./math-segment";
import { formatMathMessage } from "./math-view";
import type { fetchChunksByIds, retrieveForRoom } from "./retrieval";
import type { Topic } from "./rooms";

// ---------------------------------------------------------------------------
// Connects the math coach to the room: finds problems in the student's pages,
// issues the encounter, records what happened, and saves the state. It decides
// nothing about math (math-coach.ts and @studigo/math do) and nothing about
// progression (the learning control plane does).
// ---------------------------------------------------------------------------

export type MathTurnHost = {
  supabase: SupabaseClient;
  roomId: string;
  userId?: string;
  interaction?: CoachInteraction;
  topics: Topic[];
  /** Atomic turns need every graded answer accepted before it is recorded. */
  atomic: boolean;
  fetchChunksByIds: typeof fetchChunksByIds;
  retrieveForRoom: typeof retrieveForRoom;
  answerFromRetrievedContext: typeof answerFromRetrievedContext;
  issueFor(topic: Topic): Promise<IssuedChallenge | undefined>;
  encounterExists(encounterId: string): Promise<boolean>;
  acceptEvaluation(args: { encounterId: string; fingerprint: Record<string, unknown>; evaluation: CoachEvaluation }): Promise<unknown>;
  event(scope: CoachEventScope, part: CoachEventPart, result: LearningEvent["result"], scaffoldUsed: number | null, offsetMs: number): LearningEvent;
  record(events: LearningEvent[]): Promise<void>;
  recordSkip(state: CoachState): Promise<void>;
  commit(state: CoachState): Promise<void>;
};

export type MathTurnResult =
  | { handled: true; answer: { text: string; citations: Citation[]; grounded: boolean }; outcome: MathTurn["outcome"]; stateAfter: CoachState["kind"] }
  /** Not a math turn. `state` is what the rest of the Coach should carry on from. */
  | { handled: false; state: CoachState };

const ANSWER_CONCEPT = "math-answer";
const PENDING_REQUEST = /^\s*(?:(?:can|could|will) (?:you|we) |please |i (?:need|want) (?:to )?|let'?s )?(?:help|solve|do|work on|start|coach)\b/i;

export async function runMathTurn(
  host: MathTurnHost,
  input: { state: CoachState; question: string; intent: TurnIntent; context: MathContext }
): Promise<MathTurnResult> {
  const { state, question, intent } = input;
  const reader = materialReader({ supabase: host.supabase, roomId: host.roomId, fetchChunks: host.fetchChunksByIds });
  const id = host.interaction?.id ?? randomUUID();
  const saved = state.kind === "idle" ? null : parseMathState(state.math);

  if (!saved) {
    // A half-written or unreadable math state is dropped, never graded as a normal question.
    const from: CoachState = state.kind !== "idle" && state.math ? IDLE_COACH_STATE : state;
    // Looking for a printed problem is optional. If the search fails, the rest of the Coach still runs.
    const opened = await open(reader, question, input.context, { id, done: [] }, host.topics, from).catch((error: unknown) => {
      console.error("Could not look for a math problem in this room.", error);
      return null;
    });
    if (!opened) return { handled: false, state: from };
    await host.recordSkip(from);
    return settle(host, reader, opened, null);
  }

  const context: MathContext = { ...input.context, scaffold: plannedScaffold(state) };
  const next = respond(saved, question, intent, context);
  if (!("need" in next)) return settle(host, reader, { turn: next }, state);

  const working = saved.stage === "work";
  const leaveProblem = async () => {
    if (working) await host.recordSkip(state);
  };
  const opening = { id, done: saved.done };
  const replies: { [Need in MathNeed["need"]]: (need: Extract<MathNeed, { need: Need }>) => Promise<MathTurnResult> } = {
    async reference(need) {
      const found = await openNumber(reader, need.number, { ...opening, pending: need.pending });
      if (!found) return settle(host, reader, { turn: notFound(saved, need.number) }, state);
      await leaveProblem();
      return settle(host, reader, found, null);
    },
    async next() {
      const found = await reader.next({
        after: saved.source ?? undefined,
        accept: (read) => read.status === "ambiguous" || (read.status === "ok" && !saved.done.includes(read.problem.text))
      });
      await leaveProblem();
      return settle(host, reader, found ? printed(found, opening) : { turn: nothingMore(saved, "next") }, null);
    },
    async another() {
      const turn = openAnother(saved, context, id) ?? nothingMore(saved, "another");
      await leaveProblem();
      return settle(host, reader, { turn }, null);
    },
    async stop() {
      await leaveProblem();
      return settle(host, reader, { turn: goodbye(saved) }, null);
    },
    async clarify() {
      const answer = await clarify(host, question);
      return settle(host, reader, { turn: afterClarification(saved, answer?.text ?? null, context), citations: answer?.citations }, state);
    },
    async leave() {
      await leaveProblem();
      const opened = await open(reader, question, input.context, opening, host.topics, IDLE_COACH_STATE);
      if (opened) return settle(host, reader, opened, null);
      const topicId = state.kind === "idle" ? null : state.topicId;
      return { handled: false, state: { version: 1, kind: "awaiting_control", action: "next_question", topicId, sourceChunkIds: [] } };
    }
  };
  return (replies[next.need] as (need: MathNeed) => Promise<MathTurnResult>)(next);
}

// --- Opening ------------------------------------------------------------------

/** A turn, plus the pages its [n] markers point to. */
type Reply = { turn: MathTurn; chunks?: RetrievedChunk[]; citations?: Citation[] };
type Opening = { id: string; done: string[]; pending?: string[] };

const sourceOf = (problem: MaterialProblem) => ({
  chunkId: problem.chunk.id,
  documentId: problem.chunk.documentId,
  documentName: problem.chunk.documentName,
  page: problem.chunk.pageNumber ? `page ${problem.chunk.pageNumber}` : null,
  number: problem.number
});

const printed = (problem: MaterialProblem, opening: Opening): Reply => ({
  turn: openPrinted({ ...problem, source: sourceOf(problem) }, opening),
  chunks: [problem.chunk]
});

async function openNumber(reader: MaterialReader, number: number, opening: Opening): Promise<Reply | null> {
  const found = await reader.byNumber(number);
  if (!found.length) return null;
  if (found.length === 1) return printed(found[0]!, opening);
  return { turn: openChoice(found.map((problem) => ({ text: problem.text, source: sourceOf(problem), picture: problem.picture, doubts: problem.doubts })), opening) };
}

/** Does this message start a math problem? Null leaves it to the rest of the Coach. */
async function open(
  reader: MaterialReader,
  question: string,
  context: MathContext,
  opening: Opening,
  topics: Topic[],
  state: CoachState
): Promise<Reply | null> {
  // While a question about the material is waiting, only a clear request changes the subject.
  if (state.kind === "awaiting_answer" && !PENDING_REQUEST.test(question)) return null;
  const number = referencedNumber(question);
  if (number !== null) {
    const found = await openNumber(reader, number, { ...opening, pending: question.split(/\r?\n/).slice(1) });
    if (found) return found;
  }
  if (wantsTopic(question)) {
    const topic = topics.length === 1 ? topics[0]! : topics.find((entry) => question.toLowerCase().includes(entry.title.toLowerCase()));
    if (!topic) return null;
    const found = await reader.next({ accept: (read) => read.status === "ok" && topicForProblem([topic], read.problem) !== undefined });
    return found ? printed(found, opening) : null;
  }
  if (!asksForMath(question)) return null;
  const turn = openTyped(question, context, opening);
  return turn ? { turn } : null;
}

/** Answers a side question from the student's own materials. Null when they do not cover it or the model is down. */
async function clarify(host: MathTurnHost, question: string): Promise<{ text: string; citations: Citation[] } | null> {
  try {
    const chunks = await host.retrieveForRoom({ supabase: host.supabase, roomId: host.roomId, query: question, matchCount: 8 });
    if (!chunks.length) return null;
    const answer = await host.answerFromRetrievedContext({
      question,
      chunks,
      instructions:
        "The student is in the middle of a math problem and asked a side question. Answer in at most three short sentences a ten-year-old can read. Never solve their problem, and never say whether their work is right or wrong."
    });
    return answer.grounded ? { text: answer.text, citations: answer.citations } : null;
  } catch {
    return null;
  }
}

// --- Saving and recording -------------------------------------------------------

const plannedScaffold = (state: CoachState): number | undefined =>
  state.kind === "idle" ? undefined : parseIssuedSpec(state.issuedChallenge?.spec)?.scaffoldLevel;

const fingerprint = (chunk: RetrievedChunk): string =>
  createHash("sha256").update(JSON.stringify([chunk.documentId, chunk.content, chunk.pageNumber ?? null])).digest("hex");

const tracked = (state: MathState | null): state is MathState =>
  state !== null && state.credit && state.source !== null && (state.stage === "confirm" || state.stage === "work");

type Encounter = Extract<CoachState, { kind: "awaiting_answer" }> & { issuedChallenge: IssuedChallenge };

/** The encounter this turn continues, or null when it can no longer be trusted as evidence. */
async function currentEncounter(host: MathTurnHost, state: CoachState | null): Promise<Encounter | null> {
  if (state?.kind !== "awaiting_answer" || !state.issuedChallenge) return null;
  if (!host.topics.some((topic) => topic.id === state.topicId)) return null;
  const [chunk] = await host.fetchChunksByIds(host.supabase, host.roomId, state.sourceChunkIds);
  if (!chunk || state.issuedChallenge.sourceRevisions?.[0]?.sha256 !== fingerprint(chunk)) return null;
  if (host.atomic && !(await host.encounterExists(state.issuedChallenge.encounterId))) return null;
  return state as Encounter;
}

/** Asks the control plane for the task, then narrows it to what working a problem can show. */
async function issue(host: MathTurnHost, math: MathState): Promise<Encounter | null> {
  const read = readProblem(math.text);
  if (!host.userId || !host.interaction || read.status !== "ok" || !math.source) return null;
  const topic = topicForProblem(host.topics, read.problem);
  if (!topic) return null;
  const [chunk] = await host.fetchChunksByIds(host.supabase, host.roomId, [math.source.chunkId]);
  if (!chunk) return null;
  const issued = await host.issueFor(topic);
  const spec = parseIssuedSpec(issued?.spec);
  if (!issued || !spec) return null;
  const reasoningLevel = Math.min(spec.reasoningLevel, REASONING_LADDER.indexOf("apply")) as typeof spec.reasoningLevel;
  const answer = problemAnswer(read.problem);
  const expectedConcepts: ExpectedConcept[] = [
    { id: ANSWER_CONCEPT, description: answer ? `States the answer ${answer.fraction}` : "States the correct answer", weight: 1, critical: true }
  ];
  return {
    version: 1,
    kind: "awaiting_answer",
    question: math.text,
    topicId: topic.id,
    expectedConcepts,
    sourceChunkIds: [chunk.id],
    askedAt: host.interaction.createdAt,
    issuedChallenge: {
      ...issued,
      spec: { ...spec, reasoningLevel, challengeKind: REASONING_LADDER[reasoningLevel], constraints: { ...spec.constraints, requireNewContext: false } },
      scaffoldUsed: 0,
      contextId: null,
      schemaVersion: 1,
      generatorVersion: "math-problem-1",
      evaluatorVersion: "math-engine-1",
      sourceRevisions: [{ id: chunk.id, sha256: fingerprint(chunk) }]
    }
  };
}

const CONCEPT_STATUS = { correct: "demonstrated", partial: "partial", incorrect: "contradicted" } as const;

/** `from` is the state this turn continues. Null when the turn opened something new. */
async function settle(host: MathTurnHost, reader: MaterialReader, reply: Reply, from: CoachState | null): Promise<MathTurnResult> {
  let { turn } = reply;
  const previous = await currentEncounter(host, from);
  // Without a trusted encounter behind it, continued work still gets coached but counts for nothing.
  const lost = from?.kind === "awaiting_answer" && !previous;
  if (lost) turn = withoutCredit(turn);

  const before = previous?.issuedChallenge.scaffoldUsed ?? 0;
  const after = Math.max(before, turn.evidence.support?.level ?? 0);
  if (previous) await recordWork(host, previous, turn, before, after);

  // The encounter starts when the problem is shown, so work sent along with "yes" still counts.
  const encounter = !tracked(turn.state) ? null : (previous ?? (await issue(host, turn.state)));
  const next = nextState(turn.state, encounter, previous ? after : (turn.evidence.support?.level ?? 0), from);

  const quote = turn.quote ? await reader.sentence(turn.quote).catch(() => null) : null;
  const words = quote ? `${turn.words}\n\nYour own pages say: "${quote.text}" [1]` : turn.words;
  await host.commit(next);
  const citations = reply.citations ?? citationsUsedIn(words, toCitations(quote ? [quote.chunk] : (reply.chunks ?? [])));
  return {
    handled: true,
    answer: { text: formatMathMessage(turn.view, words), citations, grounded: citations.length > 0 },
    outcome: turn.outcome,
    stateAfter: next.kind
  };
}

async function recordWork(host: MathTurnHost, encounter: Encounter, turn: MathTurn, before: number, after: number): Promise<void> {
  const { attempt, support } = turn.evidence;
  if ((!attempt && !support) || !host.userId || !host.interaction) return;
  const { issuedChallenge } = encounter;
  const scope = coachEventScope({ issued: issuedChallenge, userId: host.userId, roomId: host.roomId, pendingTopicId: encounter.topicId });
  if (attempt && host.atomic) {
    await host.acceptEvaluation({
      encounterId: issuedChallenge.encounterId,
      fingerprint: { question: encounter.question, expectedConcepts: encounter.expectedConcepts, sourceRevisions: issuedChallenge.sourceRevisions ?? [], response: turn.view.lines },
      evaluation: { intent: "answer", concepts: [{ id: ANSWER_CONCEPT, status: CONCEPT_STATUS[attempt] }] }
    });
  }
  await host.record([
    ...(attempt ? [host.event(scope, "attempt", attempt, before, 0)] : []),
    ...(support ? [host.event(scope, "support", support.result, after, 1)] : [])
  ]);
}

function nextState(math: MathState | null, encounter: Encounter | null, scaffoldUsed: number, from: CoachState | null): CoachState {
  if (!math) return IDLE_COACH_STATE;
  if (encounter) return { ...encounter, math: saveMathState(math), issuedChallenge: { ...encounter.issuedChallenge, scaffoldUsed } };
  return {
    version: 1,
    kind: "awaiting_control",
    action: "next_question",
    topicId: from && from.kind !== "idle" ? from.topicId : null,
    sourceChunkIds: math.source && math.credit ? [math.source.chunkId] : [],
    math: saveMathState(math)
  };
}

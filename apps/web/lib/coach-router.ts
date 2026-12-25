import type { SupabaseClient } from "@supabase/supabase-js";
import {
  IDLE_COACH_STATE,
  SHOW_ANSWER_INSTRUCTIONS,
  answerFromRetrievedContext,
  assessLanguageFloor,
  enforceLanguageFloor,
  rewriteCoachQuestion,
  citationsUsedIn,
  decideOutcome,
  detectTurnIntent,
  evaluateCoachAnswer,
  generateCoachFeedback,
  generateCoachQuestion,
  parseCoachState,
  renderCoachSupport,
  scoreConcepts,
  toCitations,
  type Citation,
  type IssuedChallenge,
  type LanguageFloorEnforcement,
  type LanguageFloorReport,
  type CoachControlAction,
  type CoachOutcome,
  type CoachState,
  type MissStep,
  type RetrievedChunk,
  type GroundedStreamEvent
} from "@studigo/ai";
import { findNamedTopic } from "@/lib/recommendation-engine";
import { fetchChunksByIds, retrieveForQuestion, retrieveForRoom } from "@/lib/retrieval";
import { awardForPendingChallenge, type Corpus } from "@/lib/source-freshness";
import type { Topic } from "@/lib/rooms";
import { randomUUID, createHash } from "node:crypto";
import { learningControlPlaneDirector, type CoachDirector } from "@/lib/coach-director";
import { parseIssuedSpec, renderChallengeGuidance, renderRouteGuidance } from "@/lib/coach-render";
import type { ChallengeRequest, ChallengeSpec, LearningEvent, LearningRoute } from "@/lib/learning";
import { learningEventStore, type CoachEvidenceStore } from "@/lib/coach-evidence-store";
import { commitAdaptiveCoachTurn,readCommittedCoachAnswer,hasIssuedCoachEncounter,readAcceptedEvaluation,acceptEvaluation, type AdaptiveCoachCommit } from './learning/atomic-coach';
import { exampleTurn, hintStreak, nextHint } from "./coach-help";
import { comboFromQuestion, formatCombo } from "./math-combo";
import { gradeMath, mathModelFromPrompt } from "./math-model";
import { gaugeOutcome } from "./accuracy-bar";
import { followUpQuestion, recentlyAsked } from "./coach-follow-up";
import { runMathTurn } from "./math-coach-turn";
import { programFlag } from "./program-flags";
import { NOT_IN_THE_PAGES, OWN_ANSWER_STYLE, isOwnQuestion, ownQuestion } from "./own-question";
import { ANOTHER_ONE, tryOne } from "./practice-offer";
import type { Level, MathMode } from "./math-coach-words";
import {
  buildCoachEvent,
  coachEventId,
  coachEventScope,
  type CoachEventPart,
  type CoachEventScope,
  type CoachInteraction
} from "@/lib/coach-learning-events";

const CONTROL_ACTION_PROMPTS: Record<CoachControlAction, string> = {
  more_practice: "Give me another practice question on this.",
  next_question: "Move on to the next question.",
  explain_again: "Explain that again."
};

/** Local mirror of engine.ts's EngineDirective — deliberately not imported
 *  from @/lib/engine to avoid a circular import (engine.ts imports this
 *  module). Same shape: a named teaching-style/tradition choice from the UI,
 *  sanitized before it ever reaches a system prompt. */
type PedagogyDirective = { name: string; instruction: string };

/** Formats directives exactly like engine.ts does for Ask mode, so Coach and
 *  Ask read identically to the model. Phrasing-only — see coach.ts. */
function formatPedagogyDirectives(directives: PedagogyDirective[] | undefined): string[] {
  return (directives ?? []).map((directive) => `[${directive.name.toUpperCase()}] ${directive.instruction}`);
}

/**
 * Resolves the [n] markers actually present in Coach prose (a question or a
 * feedback message) to real Citation[] for the chunks it was generated
 * from. This reuses the same conversion Ask mode uses (`toCitations` +
 * `citationsUsedIn` from @studigo/ai/grounding) instead of inventing a
 * second citation representation for Coach: `toCitations(chunks)` assigns
 * marker `index + 1` to each chunk in the order it was presented to the
 * model — the exact order `buildContextBlock` used to build that prompt —
 * so a `[1]` in the text always resolves to chunk 0, in that same source
 * order, regardless of which subset the model actually cited.
 */
function citationsIn(text: string, chunks: RetrievedChunk[]): Citation[] {
  return citationsUsedIn(text, toCitations(chunks));
}

/**
 * The model/retrieval calls `runCoachTurn` makes, gathered into one
 * injectable surface. Defaults are the real `@studigo/ai` and
 * `@/lib/retrieval` implementations; tests override individual entries
 * (e.g. a fake `evaluateCoachAnswer`, or a `retrieveForRoom` spy) so the
 * deterministic state-machine behavior can be verified without calling
 * out to a model, and so tests can assert *which* calls happened — e.g.
 * that answering a pending question never re-retrieves using the raw
 * learner reply.
 */
type CoachRouterDeps = {
  retrieveForRoom: typeof retrieveForRoom;
  fetchChunksByIds: typeof fetchChunksByIds;
  evaluateCoachAnswer: typeof evaluateCoachAnswer;
  generateCoachQuestion: typeof generateCoachQuestion;
  generateCoachFeedback: typeof generateCoachFeedback;
  /** Grounded RAG used to answer a learner's mid-answer clarification
   *  ("What does inherited mean?") from the room's own material, reusing the
   *  same cited-answer path Ask mode uses rather than a second grounding
   *  implementation. */
  answerFromRetrievedContext: typeof answerFromRetrievedContext;
  /** Renders "make it simpler" / "show me an example" support text. */
  renderCoachSupport: typeof renderCoachSupport;
  /** The single constrained rewrite `enforceLanguageFloor` may request. */
  rewriteCoachQuestion: typeof rewriteCoachQuestion;
  /** The learning-control plane. The Coach asks it for the next
   *  ChallengeSpec and renders it; it never decides progression. */
  director: CoachDirector;
  /** Where learning evidence is recorded (service role, after scope checks). */
  evidence: CoachEvidenceStore;
};

const defaultDeps: CoachRouterDeps = {
  retrieveForRoom,
  fetchChunksByIds,
  evaluateCoachAnswer,
  generateCoachQuestion,
  generateCoachFeedback,
  answerFromRetrievedContext,
  renderCoachSupport,
  rewriteCoachQuestion,
  director: learningControlPlaneDirector,
  evidence: learningEventStore
};

/** Debug/telemetry shape for one Coach turn. Not persisted — logged only. */
/** `went` is how a checked answer turned out, so the app can react. It is only on the reply to an answer. */
export type CoachTurnEvent = GroundedStreamEvent & { responseStored?: true; went?: "correct" | "partial" | "incorrect" };

export type CoachTurnLog = {
  stateBefore: CoachState["kind"];
  turnIntent: string;
  semanticScore: number | null;
  outcome: CoachOutcome | "new_question" | "clarification" | "show_answer" | "simplified" | "example";
  stateAfter: CoachState["kind"];
  /** Deterministic language-floor metrics for the question Coach asked this turn. */
  languageFloor?: LanguageFloorReport;
  /** What enforcement did: passed as generated, rewritten once, or kept. */
  languageFloorEnforcement?: LanguageFloorEnforcement;
};

/**
 * Help actually given on an encounter, on the SCAFFOLD_LADDER scale, keyed by
 * what the Coach DID this turn (from the effective, resolved intent/outcome,
 * never only the regex's first read). Only ever raised, never lowered, so a
 * later correct answer on the same encounter can never look independent.
 *  - simplify: reworded question (gentle prompt)
 *  - hint / clarification / irrelevant redirect: feedback that carries a clue
 *  - example: a concrete example
 *  - reveal / incorrect correction: the right idea was stated to the learner
 */
const SUPPORT_GIVEN = {
  simplify: 1,
  partial_nudge: 1,
  hint: 2,
  clarification: 2,
  irrelevant_redirect: 2,
  stronger_clue: 3,
  example: 3,
  correction: 5,
  reveal: 5
} as const;

/** Two clues before the answer, on the same count as the Hint button. */
function missStep(outcome: CoachOutcome, used: number): MissStep | null {
  if (outcome !== "incorrect" && outcome !== "partial") return null;
  return used === 0 ? "clue" : used < 3 ? "stronger" : "tell";
}
const LET_IT_GO = "Good try. That's a tricky one, so let's leave this one for now.";
/** Fixed lines, so a joke can never win the answer. They also suit a real try that was misread. */
const PUZZLED = ["Hmm, that one's got me puzzled! Have another look at the question, or ask me for a hint.", "I'm still puzzled! Say it another way, or ask me for a hint."] as const;

/** Support implied by graded feedback; 0 when the feedback gives no help. */
function feedbackSupport(outcome: CoachOutcome): number {
  // Partial feedback explicitly asks for the one missing piece, so it is a
  // gentle prompt on this encounter. Persist it as support before a retry can
  // be credited; otherwise a prompted correction could look independent.
  if (outcome === "partial") return SUPPORT_GIVEN.partial_nudge;
  if (outcome === "help") return SUPPORT_GIVEN.hint;
  if (outcome === "irrelevant") return SUPPORT_GIVEN.irrelevant_redirect;
  if (outcome === "incorrect") return SUPPORT_GIVEN.correction;
  return 0;
}

/** Does this spec's task demand reasoning (vs. a short recognized/recalled fact)? */
function requiresReasoning(spec: ChallengeSpec | undefined): boolean {
  return !spec || (spec.challengeKind !== "recognize" && spec.challengeKind !== "recall");
}

function wordCount(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

function extractAnswerChoices(question: string): string | null {
  const a = question.match(/\bA\)\s*([\s\S]*?)(?=\s+B\)|$)/i)?.[1]?.trim();
  const b = question.match(/\bB\)\s*([\s\S]*?)(?=\s+C\)|\s+Why\?|\s+Explain\b|$)/i)?.[1]?.trim();
  if (!a || !b) return null;
  return `A) ${a}\nB) ${b}\n\nPick A or B.`;
}

function withSupport<T extends CoachState>(state: T, level: number): T {
  if (state.kind === "idle" || !state.issuedChallenge) return state;
  const used = state.issuedChallenge.scaffoldUsed;
  return { ...state, issuedChallenge: { ...state.issuedChallenge, scaffoldUsed: used === null ? null : Math.max(used, level) } };
}

async function readCorpusRevision(supabase: SupabaseClient, roomId: string): Promise<number | null> {
  try {
    const table = supabase.from("study_rooms") as unknown as {
      select: (columns: string) => {
        eq: (column: string, value: string) => {
          maybeSingle: () => Promise<{ data: { corpus_revision?: unknown } | null; error: { message: string } | null }>;
        };
      };
    };
    if (!table || typeof table.select !== "function") return null;
    const { data, error } = await table.select("corpus_revision").eq("id", roomId).maybeSingle();
    if (error || !data || typeof data.corpus_revision !== "number" || !Number.isSafeInteger(data.corpus_revision)) return null;
    return data.corpus_revision;
  } catch {
    return null;
  }
}

/**
 * A Supabase read/write failure here means the Coach protocol can no longer
 * trust what "state" the conversation is in — silently falling back to
 * `IDLE_COACH_STATE` would let the model grade an answer against the wrong
 * question, or lose a pending question without the learner ever knowing
 * why. Throwing surfaces the failure as a controlled "error" SSE event
 * (via the try/catch in the chat route) instead of a silent state reset.
 */
async function loadCoachState(supabase: SupabaseClient, conversationId: string): Promise<{state:CoachState;revision:number}> {
  const { data, error } = await supabase
    .from("conversations")
    .select(process.env.STUDIGO_ATOMIC_COACH==='1'?"coach_state, learning_revision":"coach_state")
    .eq("id", conversationId)
    .maybeSingle();
  if (error) {
    throw new Error(`Could not load Coach state for conversation ${conversationId}: ${error.message}`);
  }
  return {state:parseCoachState((data as { coach_state?: unknown } | null)?.coach_state),revision:Number((data as {learning_revision?:number}|null)?.learning_revision??0)};
}

async function saveCoachState(supabase: SupabaseClient, conversationId: string, state: CoachState): Promise<void> {
  const { error } = await supabase.from("conversations").update({ coach_state: state }).eq("id", conversationId);
  if (error) {
    throw new Error(`Could not save Coach state for conversation ${conversationId}: ${error.message}`);
  }
}

function pickTopic(topics: Topic[], question: string): Topic | undefined {
  return (
    findNamedTopic(topics, question) ??
    [...topics].sort((a, b) => b.priority - a.priority || a.order_index - b.order_index)[0]
  );
}

/**
 * Runs one turn of the Coach protocol. This is the state machine described
 * in the Coach spec: deterministic conversation-control detection first,
 * then — depending on `coach_state` — either grade the pending question,
 * execute a pending control action, or open a new question. It always
 * ends by persisting the resulting `coach_state`, so the next turn is
 * routed against a durable record rather than re-inferred from prose.
 */
type CoachTurnArgs = {
  supabase: SupabaseClient;
  /** Trusted server-only writer. Production supplies the service-role client;
   * tests may omit it and keep using their fake user-scoped client. */
  stateSupabase?: SupabaseClient;
  roomId: string;
  conversationId: string;
  question: string;
  topics: Topic[];
  /** Sanitized teaching-style/tradition directives from the UI, same as
   *  Ask mode's EngineDirective[]. Only affects how Coach phrases questions
   *  and feedback — never the deterministic score, outcome, or source
   *  truth (see coach.ts generateCoachQuestion/generateCoachFeedback). */
  directives?: PedagogyDirective[];
  /** Selected learning route. Changes teaching, never correctness. */
  route?: LearningRoute;
  /** Authenticated learner; without it no ChallengeSpec can be requested. */
  userId?: string;
  /** The persisted user message for this submission (ID + server time).
   *  Required for learning evidence; without it nothing is recorded. */
  interaction?: CoachInteraction;
  deps?: Partial<CoachRouterDeps>;
  /** 50 (cold) to 100 (hot). Omitted keeps the default bar. */
  gauge?: number;
  /** The learner's Coach mode and explanation level. Shapes math help, never what is correct. */
  coaching?: { mode: MathMode; level: Level };
  history?: Array<{ role: "user" | "assistant"; content: string }>;
};

/** Atomic turns publish only their immutable committed reply. Old retries never
 * enter the current encounter's evaluator, and assistant history shares the commit. */
export async function* runCoachTurn(args:CoachTurnArgs):AsyncGenerator<CoachTurnEvent,CoachTurnLog> {
  const atomic=process.env.STUDIGO_ATOMIC_COACH==='1'&&Boolean(args.userId&&args.interaction&&args.stateSupabase);
  if(!atomic)return yield* runCoachTurnImpl(args);
  const prior=await readCommittedCoachAnswer(args.stateSupabase!,args.userId!,args.conversationId,args.interaction!.id);
  if(prior) {
    yield {type:'delta',text:prior.text};
    yield {type:'done',answer:prior,responseStored:true};
    return {stateBefore:'idle',turnIntent:'retry',semanticScore:null,outcome:'control',stateAfter:'idle'};
  }
  let deferred:AdaptiveCoachCommit|null=null;
  const common={reader:args.supabase,writer:args.stateSupabase!,conversationId:args.conversationId,userId:args.userId!,interactionId:args.interaction!.id};
  const generator=runCoachTurnImpl(args,{
    snapshot:({state,revision})=>{deferred={...common,expectedRevision:revision,state:{...state,lastInteractionId:args.interaction!.id},events:[]};},
    commit:(state,events,revision)=>{deferred={...common,expectedRevision:revision,state,events};}
  });
  let next=await generator.next();
  while(!next.done) {
    if(next.value.type==='done') {
      const pendingCommit=deferred as AdaptiveCoachCommit|null;
      if(!pendingCommit)throw new Error('Coach reply has no trusted state snapshot');
      const committed=await commitAdaptiveCoachTurn({...pendingCommit,answer:next.value.answer});
      yield {type:'delta',text:committed.answer.text};
      yield {type:'done',answer:committed.answer,responseStored:true,...(next.value.went?{went:next.value.went}:{})};
    }
    next=await generator.next();
  }
  return next.value;
}

async function* runCoachTurnImpl(args:CoachTurnArgs,hooks?:{
  snapshot:(snapshot:{state:CoachState;revision:number})=>void;
  commit:(state:CoachState,events:LearningEvent[],revision:number)=>void;
}):AsyncGenerator<CoachTurnEvent,CoachTurnLog> {
  const { supabase, roomId, conversationId, question, topics, interaction } = args;
  const deps: CoachRouterDeps = { ...defaultDeps, ...args.deps };
  const pedagogyDirectives = formatPedagogyDirectives(args.directives);
  const snapshot = await loadCoachState(supabase, conversationId);
  hooks?.snapshot(snapshot);
  let state=snapshot.state;
  const atomic=process.env.STUDIGO_ATOMIC_COACH==='1'&&Boolean(args.userId&&interaction&&args.stateSupabase);
  const bufferedEvents:LearningEvent[]=[];
  const intent = detectTurnIntent(question, state);
  const route: LearningRoute = args.route ?? "studigo_default";
  const selectTopic=async (question:string):Promise<Topic|undefined>=>{
    const explicit=findNamedTopic(topics,question);
    if(process.env.STUDIGO_ADAPTIVE_SESSION!=='1'||!args.userId||!deps.director.recommendTopic)return explicit??pickTopic(topics,question);
    const selectedId=await deps.director.recommendTopic({supabase,userId:args.userId,roomId,topics,
      now:interaction?.createdAt??new Date().toISOString(),selectedTopicId:explicit?.id});
    return topics.find(t=>t.id===selectedId);
  };

  // A transport retry of a submission that was already fully processed:
  // nothing is re-graded or re-recorded.
  if (interaction && state.lastInteractionId === interaction.id) {
    const text = "I already have that one. Carry on whenever you're ready.";
    yield { type: "delta", text };
    yield { type: "done", answer: { text, citations: [], grounded: false } };
    return { stateBefore: state.kind, turnIntent: intent, semanticScore: null, outcome: "control", stateAfter: state.kind };
  }

  /** Every state write carries this submission's ID, and is retried once. A
   *  second failure surfaces as a retryable error; the learner's retry reuses
   *  the same interaction ID, so already-recorded evidence is idempotent. */
  const commit = async (next: CoachState): Promise<void> => {
    const stamped: CoachState = interaction ? { ...next, lastInteractionId: interaction.id } : next;
    if(atomic) {
      if(!hooks)throw new Error('Atomic Coach commit requires response buffering');
      hooks.commit(stamped,bufferedEvents,snapshot.revision);
      return;
    }
    try {
      await saveCoachState(args.stateSupabase ?? supabase, conversationId, stamped);
    } catch {
      await saveCoachState(args.stateSupabase ?? supabase, conversationId, stamped);
    }
  };

  /** Evidence scope for a pending encounter, verified against the
   *  authenticated learner, this room and the pending topic. Null when there
   *  is no issued challenge or no persisted interaction to record against. */
  const scopeOf = (s: CoachState): CoachEventScope | null => {
    if (s.kind === "idle" || !s.issuedChallenge || !args.userId || !interaction) return null;
    return coachEventScope({ issued: s.issuedChallenge, userId: args.userId, roomId, pendingTopicId: s.topicId });
  };
  const record = async (events: LearningEvent[]): Promise<void> => {
    if(atomic){bufferedEvents.push(...events);return;}
    for (const event of events) await deps.evidence.record(event);
  };
  const event = (
    scope: CoachEventScope,
    part: CoachEventPart,
    result: LearningEvent["result"],
    scaffoldUsed: number | null,
    offsetMs: number
  ) => buildCoachEvent({ scope, interaction: interaction!, part, result, scaffoldUsed, offsetMs });

  // A failed control-plane read cannot issue an untracked assessed task.
  const issueFor = async (topic: Topic, challengeRequest: ChallengeRequest): Promise<IssuedChallenge | undefined> => {
    if (!args.userId) return undefined;
      const spec = await deps.director.challengeFor({ supabase, userId: args.userId, roomId, topic, route, challengeRequest,now:interaction?.createdAt,
        ...(atomic?{pendingEvents:bufferedEvents}: {}) });
      return {
        spec: spec as unknown as Record<string, unknown>,
        encounterId: randomUUID(),
        scaffoldUsed: spec.scaffoldLevel,
        contextId: null
      };
  };

  /** An issued question left unanswered is recorded as skipped, never as
   *  success or failure. */
  const recordSkip = async (s: CoachState): Promise<void> => {
    const scope = scopeOf(s);
    if (scope && s.kind === "awaiting_answer") {
      await record([event(scope, "skip", "skipped", s.issuedChallenge?.scaffoldUsed ?? null, 0)]);
    }
  };

  // Math from the student's own pages is checked by code, not by a model.
  if (programFlag("STUDIGO_MATH_COACH")) {
    const math = await runMathTurn({
      supabase, roomId, userId: args.userId, interaction, topics, atomic,
      fetchChunksByIds: deps.fetchChunksByIds,
      retrieveForRoom: deps.retrieveForRoom,
      answerFromRetrievedContext: deps.answerFromRetrievedContext,
      issueFor: (topic) => issueFor(topic, "normal"),
      encounterExists: (encounterId) => hasIssuedCoachEncounter(args.stateSupabase!, args.userId!, conversationId, encounterId),
      acceptEvaluation: (accepted) => acceptEvaluation({
        writer: args.stateSupabase!, userId: args.userId!, interactionId: interaction!.id, evaluatorVersion: "math-engine-1", ...accepted
      }),
      event, record, recordSkip, commit
    }, { state, question, intent, context: args.coaching ?? { mode: "coach", level: "standard" } });
    if (math.handled) {
      yield { type: "delta", text: math.answer.text };
      yield { type: "done", answer: math.answer };
      return { stateBefore: state.kind, turnIntent: intent, semanticScore: null, outcome: math.outcome, stateAfter: math.stateAfter };
    }
    state = math.state;
  }

  const pendingTopicId = state.kind === "idle" ? null : state.topicId;
  if(atomic&&state.kind==='awaiting_answer'&&!topics.some(t=>t.id===pendingTopicId)) {
    await commit(IDLE_COACH_STATE);
    const text="That topic is no longer in your study scope. Let's pick a fresh topic.";
    yield {type:'delta',text};yield {type:'done',answer:{text,citations:[],grounded:false}};
    return {stateBefore:state.kind,turnIntent:intent,semanticScore:null,outcome:'control',stateAfter:'idle'};
  }
  if(atomic&&state.kind==='awaiting_answer'
    &&(!state.issuedChallenge||!state.issuedChallenge.sourceRevisions?.length||!await hasIssuedCoachEncounter(args.stateSupabase!,args.userId!,conversationId,state.issuedChallenge.encounterId))) {
    await commit(IDLE_COACH_STATE);
    const text="That earlier question has no verified encounter record. Let's start a fresh question from your materials.";
    yield {type:'delta',text};yield {type:'done',answer:{text,citations:[],grounded:false}};
    return {stateBefore:state.kind,turnIntent:intent,semanticScore:null,outcome:'control',stateAfter:'idle'};
  }

  // 1. A pending control action ("Want another one?" -> "yes") is executed
  //    directly. It never goes through retrieval or grading — the learner's
  //    reply here is a discourse move, not content.
  if (state.kind === "awaiting_control") {
    if (intent === "conversation_control") {
      const control = classifyAffirmOrDecline(question);
      if (control === "decline") {
        await commit(IDLE_COACH_STATE);
        const text = "No problem. Say the word whenever you want to pick this back up.";
        yield { type: "delta", text };
        // Pure conversational acknowledgement — no course fact is stated, so
        // this is never "grounded" no matter how it reads.
        yield { type: "done", answer: { text, citations: [], grounded: false } };
        return { stateBefore: state.kind, turnIntent: intent, semanticScore: null, outcome: "control", stateAfter: "idle" };
      }
      // affirm/next: replay the pending action as the effective question.
      const effectiveQuestion = CONTROL_ACTION_PROMPTS[state.action];
      const topic = (state.action === 'more_practice' ? topics.find((t) => t.id === state.topicId) : findNamedTopic(topics,effectiveQuestion)) ?? await selectTopic(effectiveQuestion);
      // "Another one" asks the control plane again, at normal demand. The
      // director reloads persisted evidence, so it sees the answer just recorded.
      const issued = topic ? await issueFor(topic, "normal") : undefined;
      const log = yield* openCoachQuestion({ supabase, roomId, commit, topics, topic, deps, pedagogyDirectives, issued, alreadyAsked: recentlyAsked(args.history ?? []) });
      return { ...log, stateBefore: state.kind, turnIntent: intent };
    }
    // A genuinely new message while a control action is pending — most
    // likely the learner asking something else entirely. Fall through to
    // treat it as a fresh question rather than forcing the stale control
    // action on unrelated input.
  }

  // "Challenge me": the ONLY request for a stretch. The director decides the
  // spec (a due rematch still wins); the Coach renders it unchanged and has no
  // difficulty ladder of its own. An unanswered pending question is recorded
  // as skipped first.
  if (intent === "challenge") {
    const topic = (state.kind !== "idle" ? topics.find((t) => t.id === state.topicId) : undefined) ?? await selectTopic(question);
    await recordSkip(state);
    const issued = topic ? await issueFor(topic, "stretch") : undefined;
    const log = yield* openCoachQuestion({ supabase, roomId, commit, topics, topic, deps, pedagogyDirectives, issued, alreadyAsked: recentlyAsked(args.history ?? []) });
    return { ...log, stateBefore: state.kind, turnIntent: intent };
  }

  // 2. A pending question is being answered (or the learner is asking for
  //    help, the answer, or trying to move on).
  if (state.kind === "awaiting_answer") {
    // Verified before anything is generated or written; a mismatch fails closed.
    const scope = scopeOf(state);
    const scaffoldBefore = state.issuedChallenge?.scaffoldUsed ?? null;
    /** A support observation on this encounter, carrying the accumulated
     *  support after this turn's help (monotonic, same encounter). */
    const supportEvents = (result: "help" | "revealed", level: number, offsetMs: number): LearningEvent[] =>
      scope ? [event(scope, "support", result, withSupport(state, level).issuedChallenge?.scaffoldUsed ?? null, offsetMs)] : [];

    if (intent === "conversation_control") {
      // "next" / "stop" while a question is pending: the learner skipped it.
      await recordSkip(state);
      await commit(IDLE_COACH_STATE);
      const text = "Sure, let's move on. What would you like to work on?";
      yield { type: "delta", text };
      // Pure conversational acknowledgement — no course fact is stated.
      yield { type: "done", answer: { text, citations: [], grounded: false } };
      return { stateBefore: state.kind, turnIntent: intent, semanticScore: null, outcome: "control", stateAfter: "idle" };
    }

    // Re-fetch the question's source chunks under this request's RLS
    // boundary rather than trusting the cached copy from when it was asked.
    // A partial result (some chunk ids no longer resolve) is treated the
    // same as a total loss: grading against a subset of the original
    // material isn't fair to the learner, since the question may reference
    // a concept that lived in exactly the chunk that's now missing.
    const chunks = await deps.fetchChunksByIds(supabase, roomId, state.sourceChunkIds);
    const evidenceRevision = state.issuedChallenge?.corpusRevision;
    if (typeof evidenceRevision === "number") {
      const corpusRevision = await readCorpusRevision(supabase, roomId);
      if (corpusRevision !== null && corpusRevision !== evidenceRevision) {
        let fresh: RetrievedChunk[] = [];
        try {
          fresh = await deps.retrieveForRoom({ supabase, roomId, query: state.question, matchCount: 4 });
        } catch {
          fresh = [];
        }
        const corpus: Corpus = {
          revision: corpusRevision,
          sources: fresh.map((chunk) => ({ id: chunk.documentId, revision: corpusRevision, present: true }))
        };
        const decision = awardForPendingChallenge({
          corpus,
          challenge: {
            evidenceRevision,
            sourceId: chunks[0]?.documentId ?? "stale-source",
            sourceRevision: evidenceRevision,
            factText: state.question
          },
          currentFacts: fresh.map((chunk) => ({
            id: chunk.id,
            sourceId: chunk.documentId,
            sourceRevision: corpusRevision,
            text: chunk.content
          })),
          evidence: { receipts: [], mastery: 0, messages: [] }
        });
        const offer = decision.awardMastery ? null : decision.offer;
        const text = offer
          ? `That question used an outdated source, so it was not graded. Try this instead: ${offer.text}`
          : "That question used an outdated source, so it was not graded.";
        if (offer && state.issuedChallenge) {
          await commit({
            version: 1,
            kind: "awaiting_answer",
            question: offer.text,
            topicId: state.topicId,
            expectedConcepts: [{ id: offer.id, description: offer.text.slice(0, 280), weight: 1, critical: true }],
            sourceChunkIds: [offer.id],
            askedAt: new Date().toISOString(),
            issuedChallenge: {
              spec: state.issuedChallenge.spec,
              encounterId: `${state.issuedChallenge.encounterId}:current`,
              scaffoldUsed: null,
              contextId: null,
              corpusRevision
            }
          });
        } else {
          await commit(IDLE_COACH_STATE);
        }
        yield { type: "delta", text };
        yield { type: "done", answer: { text, citations: [], grounded: false } };
        return {
          stateBefore: state.kind,
          turnIntent: intent,
          semanticScore: null,
          outcome: "control",
          stateAfter: offer ? "awaiting_answer" : "idle"
        };
      }
    }
    const sourceChanged=state.issuedChallenge?.sourceRevisions?.some(source=>{
      const chunk=chunks.find(c=>c.id===source.id);
      return !chunk||createHash('sha256').update(JSON.stringify([chunk.documentId,chunk.content,chunk.pageNumber??null])).digest('hex')!==source.sha256;
    });
    if (chunks.length < state.sourceChunkIds.length || sourceChanged) {
      await commit(IDLE_COACH_STATE);
      const text =
        "The material behind that question isn't available anymore, so I can't grade it fairly. Let's pick a fresh topic.";
      yield { type: "delta", text };
      yield { type: "done", answer: { text, citations: [], grounded: false } };
      return { stateBefore: state.kind, turnIntent: intent, semanticScore: null, outcome: "control", stateAfter: "idle" };
    }

    // "Show me the answer": a complete, source-grounded answer to the
    // *pending* question from its own re-fetched chunks, never a fresh
    // retrieval keyed on the raw reply. Reached from the deterministic intent
    // OR from the evaluator's resolved intent, and either way recorded as a
    // reveal on the same encounter BEFORE it is shown.
    const reveal = async function* (resolvedIntent: string): AsyncGenerator<GroundedStreamEvent, CoachTurnLog> {
      const grounded = await deps.answerFromRetrievedContext({
        question: state.question,
        chunks,
        format: "outline",
        instructions: [SHOW_ANSWER_INSTRUCTIONS, ...pedagogyDirectives].join("\n")
      });
      await record(supportEvents("revealed", SUPPORT_GIVEN.reveal, 0));
      await commit(withSupport(state, SUPPORT_GIVEN.reveal));
      yield { type: "delta", text: grounded.text };
      yield {
        type: "done",
        answer: { text: grounded.text, citations: grounded.citations, grounded: grounded.grounded }
      };
      return { stateBefore: state.kind, turnIntent: resolvedIntent, semanticScore: null, outcome: "show_answer", stateAfter: "awaiting_answer" };
    };
    if (intent === "show_answer") return yield* reveal(intent);

    // The pending question is always rendered against the spec it was issued for.
    const pendingSpec = parseIssuedSpec(state.issuedChallenge?.spec);
    const routeGuidance = pendingSpec ? renderRouteGuidance(pendingSpec, args.route) : undefined;

    // "Make it simpler": wording only. Repeated requests get progressively
    // shorter, but never silently add answer choices or lower the reasoning task.
    if (intent === "simplify") {
      const currentWords = wordCount(state.question);
      const maxWords = scaffoldBefore !== null && scaffoldBefore >= SUPPORT_GIVEN.simplify
        ? Math.min(10, Math.max(6, currentWords - 3))
        : Math.min(14, Math.max(8, currentWords - 2));
      const simpler = await deps.rewriteCoachQuestion({
        question: state.question,
        violations: [`is too wordy for this learner's explicit simplify request; use at most ${maxWords} words`],
        expectedConcepts: state.expectedConcepts,
        chunks,
        challengeGuidance: pendingSpec ? renderChallengeGuidance(pendingSpec, args.route) : undefined,
        maxWords
      });
      const nextQuestion = simpler || state.question;
      await record(supportEvents("help", SUPPORT_GIVEN.simplify, 0));
      await commit(withSupport({ ...state, question: nextQuestion }, SUPPORT_GIVEN.simplify));
      const citations = citationsIn(nextQuestion, chunks);
      yield { type: "delta", text: nextQuestion };
      yield { type: "done", answer: { text: nextQuestion, citations, grounded: citations.length > 0 } };
      return {
        stateBefore: state.kind,
        turnIntent: intent,
        semanticScore: null,
        outcome: "simplified",
        stateAfter: "awaiting_answer",
        languageFloor: assessLanguageFloor(nextQuestion)
      };
    }

    // "Show me an example": arithmetic plays as a combo. Anything else keeps
    // the answer shape, then the same pending question.
    if (intent === "example") {
      const combo = comboFromQuestion(state.question, {
        hideLast: scaffoldBefore !== null && scaffoldBefore >= SUPPORT_GIVEN.example
      });
      if (combo) {
        await record(supportEvents("help", SUPPORT_GIVEN.example, 0));
        await commit(withSupport(state, SUPPORT_GIVEN.example));
        const text = formatCombo(combo, state.question);
        yield { type: "delta", text };
        yield { type: "done", answer: { text, citations: [], grounded: false } };
        return { stateBefore: state.kind, turnIntent: intent, semanticScore: null, outcome: "example", stateAfter: "awaiting_answer" };
      }
      const support = await deps.renderCoachSupport({
        support: "example",
        question: state.question,
        expectedConcepts: state.expectedConcepts,
        chunks,
        routeGuidance,
        pedagogyDirectives
      });
      const expectedShape = state.expectedConcepts.map((concept) => concept.description.trim()).filter(Boolean).join(" ");
      const turned = exampleTurn(state.question, expectedShape);
      await record(supportEvents("help", SUPPORT_GIVEN.example, 0));
      await commit(withSupport(state, SUPPORT_GIVEN.example));
      const returnPrompt = `\n\n${turned.example}\n\nYour turn: ${turned.question}`;
      const text = support + returnPrompt;
      const citations = citationsIn(text, chunks);
      yield { type: "delta", text: support };
      yield { type: "delta", text: returnPrompt };
      yield { type: "done", answer: { text, citations, grounded: citations.length > 0 } };
      return { stateBefore: state.kind, turnIntent: intent, semanticScore: null, outcome: "example", stateAfter: "awaiting_answer" };
    }

    // "What are the answer choices?" refers to the current Coach state, not
    // the Study Room corpus. Never RAG-search the learner's meta-question.
    if (intent === "repeat_choices") {
      const existing = extractAnswerChoices(state.question);
      if (existing) {
        await commit(state);
        yield { type: "delta", text: existing };
        yield { type: "done", answer: { text: existing, citations: [], grounded: false } };
        return { stateBefore: state.kind, turnIntent: intent, semanticScore: null, outcome: "help", stateAfter: "awaiting_answer" };
      }

      const choiceQuestion = await deps.renderCoachSupport({
        support: "choice",
        question: state.question,
        expectedConcepts: state.expectedConcepts,
        chunks,
        routeGuidance,
        pedagogyDirectives
      });
      const nextState = withSupport({ ...state, question: choiceQuestion }, 4);
      await record(supportEvents("help", 4, 0));
      await commit(nextState);
      const citations = citationsIn(choiceQuestion, chunks);
      yield { type: "delta", text: choiceQuestion };
      yield { type: "done", answer: { text: choiceQuestion, citations, grounded: citations.length > 0 } };
      return { stateBefore: state.kind, turnIntent: intent, semanticScore: null, outcome: "help", stateAfter: "awaiting_answer" };
    }

    // Three "Give me a hint" presses on the same question: a short clue, a more
    // direct clue, then the answer. scaffoldUsed is the only numeric field, so
    // the streak lives on that ladder: level 2 = one hint, level 3 = two hints.
    // Null support cannot store a count (treat it as 0). The third hint uses
    // reveal(), which records a reveal and does not mark the answer correct.
    // A hint never becomes an example, choices, or a different question.
    const supportLearner = async function* (resolvedIntent: string): AsyncGenerator<GroundedStreamEvent, CoachTurnLog> {
      const stored = scaffoldBefore ?? 0;
      const hintsAlreadyGiven = stored >= 3 ? 2 : stored >= 2 ? 1 : 0;
      const streak = hintStreak(hintsAlreadyGiven, "hint");
      const step = nextHint(streak);
      if (step === "reveal") {
        const support = await deps.renderCoachSupport({
          support: "worked_example",
          question: state.question,
          expectedConcepts: state.expectedConcepts,
          chunks,
          routeGuidance: [...(routeGuidance ?? []), "State the answer to this question. Do not ask a different question."],
          pedagogyDirectives
        });
        const text = `Answer: ${support}\n\nYour turn is still: ${state.question}`;
        await record(supportEvents("revealed", SUPPORT_GIVEN.reveal, 0));
        await commit(withSupport(state, SUPPORT_GIVEN.reveal));
        const citations = citationsIn(text, chunks);
        yield { type: "delta", text };
        yield { type: "done", answer: { text, citations, grounded: citations.length > 0 } };
        return { stateBefore: state.kind, turnIntent: resolvedIntent, semanticScore: null, outcome: "show_answer", stateAfter: "awaiting_answer" };
      }

      const clueInstruction = step === "stronger"
        ? "Give a more direct clue that points closer to the answer. Do not state the complete answer. Do not give an example and do not ask a different question."
        : "Give one short clue only. Do not state the answer. Do not give an example and do not ask a different question.";
      const support = await deps.renderCoachSupport({
        support: "hint",
        question: state.question,
        expectedConcepts: state.expectedConcepts,
        chunks,
        routeGuidance: [...(routeGuidance ?? []), clueInstruction],
        pedagogyDirectives
      });
      const nextLevel = step === "stronger" ? 3 : SUPPORT_GIVEN.hint;
      const text = step === "stronger" ? `More direct clue: ${support}` : support;
      await record(supportEvents("help", nextLevel, 0));
      await commit(withSupport(state, nextLevel));
      const citations = citationsIn(text, chunks);
      yield { type: "delta", text };
      yield { type: "done", answer: { text, citations, grounded: citations.length > 0 } };
      return { stateBefore: state.kind, turnIntent: resolvedIntent, semanticScore: null, outcome: "help", stateAfter: "awaiting_answer" };
    };

    if (intent === "help_request") return yield* supportLearner(intent);

    let evaluation = atomic?await readAcceptedEvaluation(supabase,interaction!.id):null;
    const priorCoach = [...(args.history ?? [])].reverse().find((turn) => turn.role === "assistant")?.content ?? "";
    // With another go to come, only the application moves the question. A question inside a clue is just a clue.
    const tryAgain = programFlag("STUDIGO_TRY_AGAIN") && scaffoldBefore !== null;
    const asked = tryAgain ? null : followUpQuestion(state.question, priorCoach);
    const math = mathModelFromPrompt(asked ?? state.question);
    let followScore: number | null = null;
    let feedbackQuestion = state.question;
    let feedbackConcepts = state.expectedConcepts;
    let feedbackEvaluated: Array<{ id: string; status: "demonstrated" | "partial" | "absent" | "contradicted" }> | null = null;
    if (!evaluation && asked) {
      const followConcepts = [{ id: "follow-up", description: `${asked} Accept any part the learner got. A missing part is partial, not a contradiction.`, weight: 1, critical: false }];
      const follow = await deps.evaluateCoachAnswer({
        question: asked,
        expectedConcepts: followConcepts,
        learnerResponse: question,
        chunks
      });
      const softened = follow.concepts.map((concept) => concept.status === "contradicted" ? { ...concept, status: "partial" as const } : concept);
      followScore = scoreConcepts(followConcepts, softened);
      feedbackQuestion = asked;
      feedbackConcepts = followConcepts;
      feedbackEvaluated = softened;
      evaluation = {
        intent: "answer",
        concepts: state.expectedConcepts.map((concept) => ({ id: concept.id, status: "absent" as const }))
      };
    }
    if (!evaluation && math) {
      const correct = gradeMath(math, question);
      evaluation = {
        intent: "answer",
        concepts: state.expectedConcepts.map((concept) => ({ id: concept.id, status: correct ? "demonstrated" as const : "absent" as const }))
      };
    }
    evaluation ??= await deps.evaluateCoachAnswer({
      question: feedbackQuestion,
      expectedConcepts: feedbackConcepts,
      learnerResponse: question,
      chunks
    });
    if(atomic&&state.issuedChallenge) {
      const known=new Set(state.expectedConcepts.map(c=>c.id));
      if(!['answer','conversation_control','clarification','irrelevant','help_request','show_answer'].includes(evaluation.intent)
        ||evaluation.concepts.some(c=>!known.has(c.id)||!['demonstrated','partial','absent','contradicted'].includes(c.status))
        ||new Set(evaluation.concepts.map(c=>c.id)).size!==evaluation.concepts.length
        ||['answer','conversation_control'].includes(evaluation.intent)&&evaluation.concepts.length!==known.size)throw new Error('The evaluator could not verify this answer. No learning credit was recorded. Please retry.');
      evaluation=await acceptEvaluation({writer:args.stateSupabase!,userId:args.userId!,interactionId:interaction!.id,encounterId:state.issuedChallenge.encounterId,
        fingerprint:{question:state.question,expectedConcepts:state.expectedConcepts,sourceRevisions:state.issuedChallenge.sourceRevisions??[],response:question},evaluation});
    }

    // A transport retry of an assessed answer keeps the result committed the
    // first time; re-grading could otherwise produce a conflicting event.
    const recorded = scope
      ? await deps.evidence.recordedResult(supabase, coachEventId(interaction!.id, "attempt"))
      : null;
    const recordedOutcome: CoachOutcome | null =
      recorded === "correct" || recorded === "partial" || recorded === "incorrect" ? recorded : null;

    // The model's own intent read can refine a deterministic "answer" into
    // irrelevant/help_request/show_answer for things regex can't catch (e.g.
    // off-topic content like "pizza"). It must never promote a reply into
    // "conversation_control" itself — only the deterministic state router
    // (detectTurnIntent, above) is authorized to trigger a control
    // transition. Without this guard, the model could invent a "yes"/"next"
    // reading of ordinary answer prose and silently skip grading.
    const effectiveIntent = recordedOutcome
      ? "answer"
      : intent === "answer" && evaluation.intent !== "conversation_control" ? evaluation.intent : intent;

    // The evaluator resolved an apparent answer into "show me the answer":
    // take the same reveal path so what is recorded matches what was given.
    if (effectiveIntent === "show_answer") return yield* reveal(effectiveIntent);
    if (effectiveIntent === "help_request") return yield* supportLearner(effectiveIntent);

    // The learner asked their own genuine question instead of answering
    // ("What does inherited mean?"). Only the semantic evaluator can spot
    // this — the deterministic regex layer reads it as an answer attempt,
    // and we deliberately do not decide it from lexical overlap with the
    // question. It must not be graded as a wrong answer. Answer it from the
    // room's own material with a fresh retrieval, then explicitly hand the
    // pending question back so the learner is never quietly bumped off it.
    // A question about something else entirely gets the same honest look in their pages.
    const ownNow = programFlag("STUDIGO_OWN_QUESTIONS") && isOwnQuestion(question);
    if (effectiveIntent === "clarification" || (effectiveIntent === "irrelevant" && ownNow)) {
      const clarificationChunks = await retrieveForQuestion({
        supabase,
        roomId,
        query: question,
        matchCount: 8
      }, deps.retrieveForRoom);
      const found = await deps.answerFromRetrievedContext({
        question,
        chunks: clarificationChunks,
        ...(ownNow ? {} : { format: "outline" as const }),
        instructions: [...pedagogyDirectives, ...(ownNow ? [OWN_ANSWER_STYLE] : [])].join("\n") || undefined
      });
      const grounded = ownNow && !found.grounded ? { text: NOT_IN_THE_PAGES, citations: [], grounded: false } : found;

      // The pending question is preserved and re-persisted, so the next turn
      // is still routed as an answer to it. The answer to the learner's own
      // question is assistance on this encounter. Not finding it is none.
      const helped = grounded.text !== NOT_IN_THE_PAGES;
      if (helped) await record(supportEvents("help", SUPPORT_GIVEN.clarification, 0));
      await commit(helped ? withSupport(state, SUPPORT_GIVEN.clarification) : state);

      const returnPrompt = `\n\nNow, back to the question: ${state.question}`;
      yield { type: "delta", text: grounded.text };
      yield { type: "delta", text: returnPrompt };
      const text = grounded.text + returnPrompt;
      yield {
        type: "done",
        answer: { text, citations: grounded.citations, grounded: grounded.grounded }
      };
      return {
        stateBefore: state.kind,
        turnIntent: "clarification",
        semanticScore: null,
        outcome: "clarification",
        stateAfter: "awaiting_answer"
      };
    }

    const mathScore = math && evaluation?.intent === "answer" && followScore == null ? (gradeMath(math, question) ? 1 : 0) : null;
    const score = followScore ?? mathScore ?? scoreConcepts(state.expectedConcepts, evaluation.concepts);
    const criticalContradicted = !asked && state.expectedConcepts.some((concept) => concept.critical && evaluation.concepts.some((item) => item.id === concept.id && item.status === "contradicted"));
    const outcome =
      recordedOutcome ??
      (criticalContradicted
        ? "incorrect"
        : effectiveIntent === "irrelevant"
        ? "irrelevant"
        : typeof args.gauge === "number"
          ? gaugeOutcome(score, args.gauge)
          : decideOutcome({
              intent: effectiveIntent,
              expectedConcepts: feedbackConcepts,
              evaluated: evaluation.concepts,
              score
            }));

    // Commit order for an assessed answer: the attempt is recorded with the
    // support that existed BEFORE this reply, and before any feedback exists.
    const assessed = outcome === "correct" || outcome === "partial" || outcome === "incorrect";
    if (scope && assessed && !asked) await record([event(scope, "attempt", outcome, scaffoldBefore, 0)]);

    if (tryAgain && outcome === "incorrect" && scaffoldBefore === SUPPORT_GIVEN.reveal) {
      const text = `${LET_IT_GO}${topics.length ? "\n\nWant to try one from your pages?" : ""}`;
      await commit(topics.length ? { version: 1, kind: "awaiting_control", action: "more_practice", topicId: state.topicId, sourceChunkIds: state.sourceChunkIds } : IDLE_COACH_STATE);
      yield { type: "delta", text };
      yield { type: "done", answer: { text, citations: [], grounded: false } };
      return { stateBefore: state.kind, turnIntent: effectiveIntent, semanticScore: score, outcome, stateAfter: topics.length ? "awaiting_control" : "idle" };
    }
    if (tryAgain && outcome === "irrelevant") {
      const text = priorCoach.startsWith(PUZZLED[0]) ? PUZZLED[1] : PUZZLED[0];
      await commit(state);
      yield { type: "delta", text };
      yield { type: "done", answer: { text, citations: [], grounded: false } };
      return { stateBefore: state.kind, turnIntent: effectiveIntent, semanticScore: score, outcome, stateAfter: "awaiting_answer" };
    }
    const step = tryAgain ? missStep(outcome, scaffoldBefore) : null;

    const feedback = await deps.generateCoachFeedback({
      question: feedbackQuestion,
      expectedConcepts: feedbackConcepts,
      evaluated: feedbackEvaluated ?? evaluation.concepts,
      learnerResponse: question,
      outcome,
      ...(step ? { step } : {}),
      chunks,
      pedagogyDirectives,
      routeGuidance
    });

    // Real citations: a [n] marker in the feedback prose resolves to the
    // citation for source chunk n (chunks are in the same order they were
    // presented to the model, so marker order == chunk order). Grounded is
    // never true unless the feedback actually cited a source chunk — this
    // is what stops "grounded: true" with zero citations for feedback that
    // is really just conversational (e.g. a bare "Nice, that's it!").
    const feedbackCitations = citationsIn(feedback, chunks);

    if (outcome === "correct") {
      const nextAction: CoachControlAction = "more_practice";
      const nextState: CoachState = {
        version: 1,
        kind: "awaiting_control",
        action: nextAction,
        topicId: state.topicId,
        sourceChunkIds: state.sourceChunkIds,
        ...(state.issuedChallenge ? { issuedChallenge: state.issuedChallenge } : {})
      };
      await commit(nextState);
      const prompt = ` ${ANOTHER_ONE}`;
      yield { type: "delta", text: feedback };
      yield { type: "delta", text: prompt };
      const text = feedback + prompt;
      yield {
        type: "done",
        answer: { text, citations: feedbackCitations, grounded: feedbackCitations.length > 0 },
        went: outcome
      };
      return { stateBefore: state.kind, turnIntent: effectiveIntent, semanticScore: score, outcome, stateAfter: "awaiting_control" };
    }

    // Help carried by the feedback (a clue, a redirect clue, or a stated
    // correction) is recorded on the SAME encounter, from the resolved
    // outcome, strictly after any attempt (base + 1 ms) and before it is shown.
    // An irrelevant reply is never an attempt: only its redirect clue is recorded.
    const support = step === "tell" ? SUPPORT_GIVEN.reveal : step === "stronger" ? SUPPORT_GIVEN.stronger_clue : step && outcome === "incorrect" ? SUPPORT_GIVEN.hint : feedbackSupport(outcome);
    const nextAsked = tryAgain ? null : followUpQuestion(feedbackQuestion, feedback);
    const moved = nextAsked ?? asked;
    const pending = moved
      ? { ...state, question: moved, expectedConcepts: [{ id: "follow-up", description: moved.slice(0, 280), weight: 1, critical: false }] }
      : state;
    if (!moved && support > 0) {
      await record(supportEvents((step ? step === "tell" : outcome === "incorrect") ? "revealed" : "help", support, assessed ? 1 : 0));
      await commit(withSupport(state, support));
    } else if (moved) {
      await commit(withSupport(pending, support));
    } else if (interaction) {
      await commit(state);
    }

    // Stay on the same pending question — the learner gets another try with
    // the hint/correction (or, for partial, the follow-up already embedded in
    // the feedback), instead of silently moving on.
    yield { type: "delta", text: feedback };
    yield {
      type: "done",
      answer: { text: feedback, citations: feedbackCitations, grounded: feedbackCitations.length > 0 },
      ...(outcome === "partial" || outcome === "incorrect" ? { went: outcome } : {})
    };
    return { stateBefore: state.kind, turnIntent: effectiveIntent, semanticScore: score, outcome, stateAfter: "awaiting_answer" };
  }

  // 3. Nothing is pending and the learner asked something of their own. Answer it
  //    from their pages, then offer practice. No encounter is open, so nothing
  //    about this is recorded as evidence.
  const own = programFlag("STUDIGO_OWN_QUESTIONS")
    ? ownQuestion(question, (text) => detectTurnIntent(text, state), (args.history ?? []).filter((turn) => turn.role === "user").map((turn) => turn.content))
    : null;
  if (own) {
    const chunks = await retrieveForQuestion({ supabase, roomId, query: own.question, matchCount: 8 }, deps.retrieveForRoom);
    const found = chunks.length
      ? await deps.answerFromRetrievedContext({ question: own.question, chunks, instructions: [...pedagogyDirectives, OWN_ANSWER_STYLE, ...(own.again ? [own.again] : [])].join("\n") })
      : null;
    const answer = found?.grounded ? found : { text: NOT_IN_THE_PAGES, citations: [], grounded: false };
    const named = findNamedTopic(topics, own.question) ?? (answer.grounded ? findNamedTopic(topics, answer.text) : undefined);
    const offer = topics.length ? `\n\n${tryOne(answer.grounded ? named?.title : undefined)}` : "";
    await commit(offer
      ? { version: 1, kind: "awaiting_control", action: "more_practice", topicId: named?.id ?? null, sourceChunkIds: answer.citations.map((citation) => citation.chunkId) }
      : IDLE_COACH_STATE);
    const text = answer.text + offer;
    yield { type: "delta", text };
    yield { type: "done", answer: { text, citations: answer.citations, grounded: answer.grounded } };
    return { stateBefore: state.kind, turnIntent: "clarification", semanticScore: null, outcome: "help", stateAfter: offer ? "awaiting_control" : "idle" };
  }

  // 4. Open a new question on the topic the learner named (or the
  //    highest-priority one).
  const topic = await selectTopic(question);
  const issued = topic ? await issueFor(topic, "normal") : undefined;
  const log = yield* openCoachQuestion({ supabase, roomId, commit, topics, topic, deps, pedagogyDirectives, issued, alreadyAsked: recentlyAsked(args.history ?? []) });
  return { ...log, stateBefore: state.kind, turnIntent: intent };
}

function classifyAffirmOrDecline(text: string): "affirm" | "decline" {
  return /^(no|nope|nah|not\s+now|stop|that'?s\s+all|i'?m\s+done|no\s+thanks)[.!]?$/i.test(text.trim())
    ? "decline"
    : "affirm";
}

async function* openCoachQuestion(args: {
  supabase: SupabaseClient;
  roomId: string;
  commit: (state: CoachState) => Promise<void>;
  topics: Topic[];
  topic: Topic | undefined;
  deps: CoachRouterDeps;
  pedagogyDirectives?: string[];
  issued?: IssuedChallenge;
  alreadyAsked?: string[];
}): AsyncGenerator<GroundedStreamEvent, CoachTurnLog> {
  if (!args.topic) {
    const text = "Add a study guide topic first. I need at least one active topic in this room before I can coach it.";
    yield { type: "delta", text };
    yield { type: "done", answer: { text, citations: [], grounded: false } };
    return { stateBefore: "idle", turnIntent: "answer", semanticScore: null, outcome: "irrelevant", stateAfter: "idle" };
  }

  const query = [args.topic.title, args.topic.objective, args.topic.key_terms.join(", ")].filter(Boolean).join(". ");
  const chunks: RetrievedChunk[] = await args.deps.retrieveForRoom({
    supabase: args.supabase,
    roomId: args.roomId,
    query,
    matchCount: 10
  });

  if (!chunks.length) {
    const text = `There isn't enough processed material on "${args.topic.title}" yet. Add the source that covers it and ask me again.`;
    yield { type: "delta", text };
    yield { type: "done", answer: { text, citations: [], grounded: false } };
    return { stateBefore: "idle", turnIntent: "answer", semanticScore: null, outcome: "irrelevant", stateAfter: "idle" };
  }

  const spec = parseIssuedSpec(args.issued?.spec);
  const coachQuestion = await args.deps.generateCoachQuestion({
    topicTitle: args.topic.title,
    objective: args.topic.objective,
    chunks,
    pedagogyDirectives: args.pedagogyDirectives,
    challengeGuidance: spec ? renderChallengeGuidance(spec) : undefined,
    ...(args.alreadyAsked?.length ? { alreadyAsked: args.alreadyAsked } : {})
  });
  if(args.issued&&process.env.STUDIGO_ATOMIC_COACH==='1') {
    const knownSources=new Set(chunks.map(c=>c.id));
    if(!coachQuestion.question.trim()||!coachQuestion.expectedConcepts.length||!coachQuestion.sourceChunkIds.length
      ||coachQuestion.sourceChunkIds.some(id=>!knownSources.has(id))
      ||new Set(coachQuestion.sourceChunkIds).size!==coachQuestion.sourceChunkIds.length
      ||new Set(coachQuestion.expectedConcepts.map(c=>c.id)).size!==coachQuestion.expectedConcepts.length
      ||coachQuestion.expectedConcepts.some(c=>!c.id.trim()||!c.description.trim()||!Number.isFinite(c.weight)||c.weight<=0||typeof c.critical!=='boolean'))
      throw new Error('The generator could not create a supported question and rubric. No encounter was issued. Please retry.');
  }

  // Enforce the language floor: at most one constrained rewrite. Concepts,
  // sources and the issued spec come from the original generation and are
  // never outputs of the rewrite.
  const floor = await enforceLanguageFloor({
    question: coachQuestion.question,
    requiresReasoning: requiresReasoning(spec),
    rewrite: (violations) =>
      args.deps.rewriteCoachQuestion({
        question: coachQuestion.question,
        violations,
        expectedConcepts: coachQuestion.expectedConcepts,
        chunks,
        challengeGuidance: spec ? renderChallengeGuidance(spec) : undefined
      })
  });
  const questionText = floor.question;
  const corpusRevision = await readCorpusRevision(args.supabase, args.roomId);
  if(args.issued&&spec?.constraints.requireNewContext) {
    // Content identity, rather than a fresh random label, prevents replaying a
    // repeated question as evidence of transfer to a new context.
    const contextId='coach-context:'+createHash('sha256').update(questionText.toLowerCase().replace(/\s+/g,' ').trim()).digest('hex');
    if(process.env.STUDIGO_ADAPTIVE_SESSION==='1'&&args.deps.director.contextUnused
      &&!await args.deps.director.contextUnused({supabase:args.supabase,userId:spec.concept.userId,roomId:args.roomId,topicId:args.topic.id,contextId}))
      throw new Error('The generated question repeated an earlier context. No encounter was issued. Please try again.');
    args.issued={...args.issued,contextId};
  }

  const nextState: CoachState = {
    version: 1,
    kind: "awaiting_answer",
    question: questionText,
    topicId: args.topic.id,
    expectedConcepts: coachQuestion.expectedConcepts,
    sourceChunkIds: coachQuestion.sourceChunkIds,
    askedAt: new Date().toISOString(),
    ...(args.issued ? { issuedChallenge: {...args.issued,schemaVersion:1,generatorVersion:'grounded-coach-1',evaluatorVersion:'semantic-concepts-1',
      sourceRevisions:chunks.filter(c=>coachQuestion.sourceChunkIds.includes(c.id)).map(c=>({id:c.id,sha256:createHash('sha256').update(JSON.stringify([c.documentId,c.content,c.pageNumber??null])).digest('hex')})),
      ...(corpusRevision === null ? {} : { corpusRevision }) } } : {})
  };
  await args.commit(nextState);

  // Real citations: a [n] marker in the generated question resolves to the
  // chunk it actually references, in source order. A Socratic question that
  // is purely a prompt to explain ("Explain how X varies") legitimately
  // carries no citation — it is grounded in the topic's material without
  // stating a citable fact — so grounded correctly reads false in that case.
  const questionCitations = citationsIn(questionText, chunks);

  yield { type: "delta", text: questionText };
  yield {
    type: "done",
    answer: { text: questionText, citations: questionCitations, grounded: questionCitations.length > 0 }
  };
  return {
    stateBefore: "idle",
    turnIntent: "answer",
    semanticScore: null,
    outcome: "new_question",
    stateAfter: "awaiting_answer",
    languageFloor: assessLanguageFloor(questionText),
    languageFloorEnforcement: floor.enforcement
  };
}

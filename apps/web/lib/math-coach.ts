import {
  checkWork,
  evaluateSteps,
  parse,
  problemAnswer,
  readProblem,
  relatedProblem,
  simplify,
  solve,
  substitutionCheck,
  type Diagnosis,
  type LineVerdict,
  type Problem,
  type ProblemResult
} from "@studigo/math";
import type { MathStatePayload, TurnIntent } from "@studigo/ai";
import { mathSegment } from "./math-segment";
import {
  AMBIGUOUS_WORDS,
  CAN_CHECK,
  arithmeticWords,
  cannotCheck,
  cheerDone,
  cheerStep,
  explainTerm,
  goalWords,
  readingCare,
  ruleWords,
  slipNext,
  slipOpener,
  slipWhy,
  RULE_IN_MATERIAL,
  type HintWords,
  type InMaterial,
  type Level,
  type MathMode
} from "./math-coach-words";
import type { PageReading } from "./math-material";
import type { MathChip, MathLine, MathView } from "./math-view";

// ---------------------------------------------------------------------------
// One math problem, coached step by step.
//
// Pure and deterministic: the same state and message always give the same
// reply, state and evidence, so a resent message cannot be graded twice in two
// ways. Every verdict comes from @studigo/math. No model is asked whether math
// is right. math-coach-turn.ts owns loading, saving and recording.
// ---------------------------------------------------------------------------

export type MathSource = { chunkId: string; documentId: string; documentName: string; page: string | null; number: number };
type SavedLine = { text: string; by: "student" | "studigo"; note?: string };
type Option = { text: string; source: MathSource | null } & Partial<PageReading>;

export type MathState = {
  v: 1;
  stage: "confirm" | "choose" | "fix" | "work" | "offer";
  /** Stable for one problem. Seeds the wording and the practice problems. */
  id: string;
  text: string;
  /** The problem that practice ones are modeled on. */
  base: string;
  options: Option[];
  source: MathSource | null;
  /** True when the reading came from the student's own page, so the work can count for a topic. */
  credit: boolean;
  practice: boolean;
  lines: SavedLine[];
  /** Work sent before the reading was confirmed. */
  pending: string[];
  hints: number;
  slips: number;
  last: Diagnosis | null;
  /** Problems already used in this conversation. */
  done: string[];
};

export type MathEvidence = {
  attempt?: "correct" | "partial" | "incorrect";
  support?: { result: "help" | "revealed"; level: 1 | 2 | 3 | 5 };
};

export type MathTurn = {
  words: string;
  view: MathView;
  /** Null ends the math encounter. */
  state: MathState | null;
  /** A problem was just handed to the student, so a new encounter starts. */
  begins: boolean;
  evidence: MathEvidence;
  /** A rule worth quoting from the student's own pages, if they have it. */
  quote?: InMaterial;
  outcome: "new_question" | "correct" | "partial" | "incorrect" | "help" | "show_answer" | "simplified" | "example" | "clarification" | "control";
};

/** What has to be fetched or decided outside this module before a reply can be written. */
export type MathNeed =
  | { need: "reference"; number: number; pending: string[] }
  | { need: "next" }
  | { need: "another" }
  | { need: "stop" }
  | { need: "clarify" }
  | { need: "leave" };

export type MathContext = {
  mode: MathMode;
  level: Level;
  /** Support the learning control plane asked for on this task. */
  scaffold?: number;
};

const MAX_LINES = 40;
const MAX_DONE = 24;
const NO_EVIDENCE: MathEvidence = {};

// --- State ------------------------------------------------------------------

const isText = (value: unknown): value is string => typeof value === "string";

function isSource(value: unknown): value is MathSource {
  if (!value || typeof value !== "object") return false;
  const source = value as Partial<MathSource>;
  return (
    isText(source.chunkId) &&
    isText(source.documentId) &&
    isText(source.documentName) &&
    (source.page === null || isText(source.page)) &&
    Number.isInteger(source.number)
  );
}

export function parseMathState(raw: MathStatePayload | undefined): MathState | null {
  if (!raw) return null;
  const value = raw as Partial<MathState>;
  const ok =
    value.v === 1 &&
    ["confirm", "choose", "fix", "work", "offer"].includes(value.stage as string) &&
    isText(value.id) &&
    isText(value.text) &&
    isText(value.base) &&
    typeof value.credit === "boolean" &&
    typeof value.practice === "boolean" &&
    (value.source === null || isSource(value.source)) &&
    Array.isArray(value.options) &&
    value.options.every((option) => option && isText(option.text) && (option.source === null || isSource(option.source)) && (option.doubts === undefined || (Array.isArray(option.doubts) && option.doubts.every(isText)))) &&
    Array.isArray(value.lines) &&
    value.lines.every((line) => line && isText(line.text) && (line.by === "student" || line.by === "studigo")) &&
    Array.isArray(value.pending) &&
    value.pending.every(isText) &&
    Array.isArray(value.done) &&
    value.done.every(isText) &&
    Number.isInteger(value.hints) &&
    Number.isInteger(value.slips);
  if (!ok) return null;
  const state = value as MathState;
  // A saved problem the engine can no longer read is dropped, never guessed at.
  const needsProblem = state.stage === "work" || state.stage === "confirm";
  return needsProblem && readProblem(state.text).status !== "ok" ? null : state;
}

export const saveMathState = (state: MathState): MathStatePayload => state as unknown as MathStatePayload;

function freshState(id: string, source: MathSource | null, done: string[]): MathState {
  return {
    v: 1, stage: "work", id, text: "", base: "", options: [], source, credit: false, practice: false,
    lines: [], pending: [], hints: 0, slips: 0, last: null, done
  };
}

function problemOf(state: MathState): Problem {
  const read = readProblem(state.text);
  if (read.status !== "ok") throw new Error("Saved math problem is not readable");
  return read.problem;
}

const variableOf = (problem: Problem): string | null => (problem.kind === "arithmetic" ? null : problem.variable);

const withLines = (state: MathState, lines: SavedLine[]): MathState => ({
  ...state, lines: [...state.lines, ...lines].slice(-MAX_LINES), hints: 0, slips: 0, last: null
});

// --- View -------------------------------------------------------------------

const YES: MathChip = { label: "Yes, that's it", send: "Yes, that's it" };
const NO: MathChip = { label: "Not quite", send: "Not quite" };
const HINT: MathChip = { label: "Hint", send: "Give me a hint" };
const WHY: MathChip = { label: "Why?", send: "Why?" };
const EXAMPLE: MathChip = { label: "Show me one like it", send: "Show me an example" };
const REVEAL: MathChip = { label: "Show the answer", send: "Show me the answer" };
const SKIP: MathChip = { label: "Skip it", send: "Next problem" };
const ANOTHER: MathChip = { label: "One more like it", send: "Give me one like it" };
const NEXT: MathChip = { label: "Next problem", send: "Next problem" };
const DONE: MathChip = { label: "I'm done", send: "I'm done" };

const placeOf = (source: MathSource | null): string | null =>
  source ? [source.documentName, source.page].filter(Boolean).join(", ") : null;

function viewOf(state: MathState, stage: MathView["stage"], chips: MathChip[], extra: Partial<MathView> = {}): MathView {
  const read = state.text ? readProblem(state.text) : null;
  return {
    v: 1,
    stage,
    problem: state.text || null,
    label: state.practice ? "Practice" : state.source ? `Problem ${state.source.number}` : null,
    source: state.practice || !state.credit ? null : placeOf(state.source),
    practice: state.practice,
    lines: state.lines.map((line) => ({
      text: line.text,
      mark: line.by === "studigo" ? ("shown" as const) : ("ok" as const),
      ...(line.note ? { note: line.note } : {})
    })),
    chips,
    moment: null,
    entry: stage === "work" || stage === "fix",
    variable: read?.status === "ok" ? variableOf(read.problem) : null,
    ...extra
  };
}

function turn(
  state: MathState | null,
  view: MathView,
  words: string | (string | null)[],
  outcome: MathTurn["outcome"],
  evidence: MathEvidence = NO_EVIDENCE,
  begins = false
): MathTurn {
  const moment = outcome === "correct" ? "solved" : evidence.attempt ? "slip" : outcome === "partial" ? "step" : null;
  return { state, view: { ...view, moment }, words: Array.isArray(words) ? words.filter(Boolean).join(" ") : words, outcome, evidence, begins };
}

const help = (level: 1 | 2 | 3): MathEvidence => ({ support: { result: "help", level } });
const seedOf = (state: MathState): string => `${state.id}:${state.lines.length}:${state.slips}:${state.hints}`;
const offerChips = (state: MathState): MathChip[] => (state.source ? [ANOTHER, NEXT, DONE] : [ANOTHER, DONE]);

// --- Opening a problem --------------------------------------------------------

type Opening = { id: string; done: string[]; pending?: string[] };

/** A problem found on the student's page. Its reading is always confirmed before any coaching. */
export function openPrinted(found: { text: string; read: ProblemResult; source: MathSource } & Partial<PageReading>, opening: Opening): MathTurn {
  const state: MathState = { ...freshState(opening.id, found.source, opening.done), credit: true, pending: opening.pending ?? [] };
  const where = `problem ${found.source.number} on ${placeOf(found.source)}`;
  const { read } = found;
  const care = readingCare(found);
  if (read.status === "ok") {
    const ready: MathState = { ...state, stage: "confirm", text: read.problem.text, base: read.problem.text };
    return turn(ready, viewOf(ready, "confirm", [YES, NO]), `I found ${where}. [1]\n${care ? `${care} ` : ""}Did I read it right?`, "control");
  }
  if (read.status === "ambiguous") {
    return choose(
      { ...state, options: read.readings.map((reading) => ({ text: reading.text, source: found.source })) },
      `I found ${where}. [1] ${AMBIGUOUS_WORDS[read.reason]} Which one matches your page?`
    );
  }
  if (read.status === "unsupported") {
    const offer: MathState = { ...state, stage: "offer" };
    const view = viewOf(offer, "unsupported", [{ label: "Pick another", send: "Next problem" }, DONE], { problem: mathSegment(found.text) ?? found.text });
    return turn(offer, view, `I found ${where}. [1]\nI can't check ${cannotCheck(read.reason)} yet, so I won't guess at this one. ${CAN_CHECK}`, "control");
  }
  const fix: MathState = { ...state, stage: "fix", credit: false };
  return turn(fix, viewOf(fix, "fix", []), `I found ${where}, but I can't read it clearly. [1] Can you type it for me?`, "control");
}

/** The same problem number in more than one document. */
export function openChoice(options: Array<{ text: string; source: MathSource } & Partial<PageReading>>, opening: Opening): MathTurn {
  const state: MathState = { ...freshState(opening.id, null, opening.done), credit: true, pending: opening.pending ?? [], options };
  return choose(state, `I found a problem ${options[0]!.source.number} in ${options.length} places. Which one do you want?`);
}

function choose(state: MathState, words: string): MathTurn {
  const waiting: MathState = { ...state, stage: "choose", options: state.options.slice(0, 4) };
  const letter = (at: number) => String.fromCharCode(65 + at);
  const chips = waiting.options.map((option, at) => ({ label: `${letter(at)}: ${option.text}`, send: letter(at) }));
  const list = waiting.options.map((option, at) => {
    const place = state.source ? null : placeOf(option.source);
    return `${letter(at)}) \`${option.text}\`${place ? ` from ${place}` : ""}`;
  });
  return turn(waiting, viewOf(waiting, "choose", chips), [words, ...list].join("\n"), "control");
}

/** A problem the student typed. Null when the text holds no problem the engine knows as math. */
export function openTyped(text: string, context: MathContext, opening: Opening): MathTurn | null {
  const lines = text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  const start = lines.findIndex((line) => mathSegment(line) !== null);
  if (start < 0) return null;
  const segment = mathSegment(lines[start]!)!;
  const read = readProblem(segment);
  const state: MathState = { ...freshState(opening.id, null, opening.done), pending: lines.slice(start + 1) };
  if (read.status === "invalid") return null;
  if (read.status === "unsupported") {
    const view = viewOf(state, "unsupported", [], { problem: segment });
    return turn(null, view, `I can't check ${cannotCheck(read.reason)} yet, so I won't guess at this one. ${CAN_CHECK}`, "control");
  }
  if (read.status === "ambiguous") {
    return choose({ ...state, options: read.readings.map((reading) => ({ text: reading.text, source: null })) }, `${AMBIGUOUS_WORDS[read.reason]} Which one do you mean?`);
  }
  // "x = 4" is an answer, not a problem to solve.
  if (checkWork(read.problem, [read.problem.text]).solved) return null;
  return begin({ ...state, text: read.problem.text, base: read.problem.text }, context);
}

/** A new problem with the same shape, or null when the engine can't make a good one. */
export function openAnother(state: MathState, context: MathContext, id: string): MathTurn | null {
  const read = readProblem(state.base || state.text);
  if (read.status !== "ok") return null;
  const next = relatedProblem(read.problem, { seed: id, avoid: state.done });
  if (!next) return null;
  return begin({ ...freshState(id, state.source, state.done), credit: state.credit, practice: true, text: next.text, base: read.problem.text }, context);
}

/** Hands the problem to the student in the way their Coach mode asks for. */
export function begin(state: MathState, context: MathContext): MathTurn {
  const problem = problemOf(state);
  const started: MathState = {
    ...state, stage: "work", options: [], pending: [], lines: [], hints: 0, slips: 0, last: null,
    done: [...new Set([...state.done, state.text])].slice(-MAX_DONE)
  };
  if (state.pending.length) {
    const lines = workLines(state.pending.join("\n"), problem);
    if (lines.length) return { ...check(started, lines, context), begins: true };
  }
  const intro = state.practice ? "Here's a fresh one. I made it for practice, so it isn't from your pages." : null;
  const goal = goalWords(problem.kind, variableOf(problem), context.level);
  const step = nextStep(problem, started, context.level);

  if (context.mode === "show" && step && !step.finishes) {
    const shown = addShown(started, step);
    return turn(shown, viewOf(shown, "work", [HINT, WHY, REVEAL]), [intro, goal, `Watch my first move. ${step.name}`, "Now you take the next line."],
      "new_question", help(3), true);
  }
  if (context.mode === "challenge") {
    return turn(started, viewOf(started, "work", [HINT, SKIP]), [intro, "This one's all yours. Show me each step, or just the answer if you can see it."],
      "new_question", NO_EVIDENCE, true);
  }
  if (step && (context.mode === "show" || (context.scaffold ?? 0) >= 2)) {
    const hinted: MathState = { ...started, hints: 1 };
    return turn(hinted, viewOf(hinted, "work", [HINT, EXAMPLE, SKIP]), [intro, goal, step.think], "new_question", help(1), true);
  }
  return turn(started, viewOf(started, "work", [HINT, EXAMPLE, SKIP]), [intro, goal, "What's your first move?"], "new_question", NO_EVIDENCE, true);
}

// --- Steps the engine can give ------------------------------------------------

type Step = { think: string; name: string; because: string; after: string; finishes: boolean };

/** The next correct line from where the student is, confirmed by the engine before anyone sees it. */
function nextStep(problem: Problem, state: MathState, level: Level): Step | null {
  const lines = state.lines.map((line) => line.text);
  const read = parse(lines.at(-1) ?? problem.text);
  if (read.status !== "ok") return null;
  const confirm = (words: HintWords, after: string): Step | null => {
    const verdict = checkWork(problem, [...lines, after]);
    const valid = verdict.firstInvalid === null && verdict.needsStudent === null;
    return valid ? { think: words.think, name: words.name, because: words.because[level], after, finishes: verdict.solved } : null;
  };
  if (problem.kind === "equation") {
    if (read.kind !== "equation") return null;
    const plan = solve(read.equation, problem.variable);
    const step = plan.ok ? plan.steps[0] : undefined;
    return step ? confirm(ruleWords(step.rule, step.operand, problem.variable), step.after) : null;
  }
  if (read.kind !== "expression") return null;
  if (problem.kind === "simplify") {
    const plan = simplify(read.node, problem.variable);
    const step = plan.ok ? plan.steps[0] : undefined;
    return step ? confirm(ruleWords(step.rule, null, problem.variable), step.after) : null;
  }
  const work = evaluateSteps(read.node);
  const step = work.ok ? work.steps[0] : undefined;
  if (!work.ok || !step) return null;
  const words = arithmeticWords(step, work.steps.length === 1);
  const rescaled = step.rewritten && step.rewritten !== step.focus ? step.before.replace(step.focus, step.rewritten) : null;
  return (rescaled && confirm(words, rescaled)) || confirm(words, step.after);
}

const addShown = (state: MathState, step: Step): MathState => withLines(state, [{ text: step.after, by: "studigo", note: step.because }]);

// --- Reading a message ----------------------------------------------------------

const LEAD = /^(?:(?:so|then|and|ok|okay|now|i|got|get|think|did|have|put|it|it's|its|is|equals|my|the|answer|final|maybe|um+|uh+|hmm+)\b[\s:,.]*)+/i;
const TAIL = /\s*(?:,?\s*(?:right|ok|okay|correct|yes|is (?:that|this|it) (?:right|correct|ok)))?\s*[?!.]*\s*$/i;
const ASKING = /^\s*(?:why|how(?! about)|explain|tell me|what(?! about)|what's|where|which|who|when)\b/i;
const NUMBERED_STEP = /^\s*(?:step\s*|line\s*)?\d{1,2}\s*[.):]\s+(?=\S)/i;

function mathLine(raw: string): string | null {
  const line = raw.replace(NUMBERED_STEP, "").replace(LEAD, "").replace(TAIL, "").trim();
  if (!line || !/\d/.test(line)) return null;
  if (!/[a-z]{2,}/i.test(line)) return line;
  // With words around it, only a full equation counts as work. "Do I add 4 * 2 first?" is a question.
  const segment = mathSegment(raw);
  return segment?.includes("=") ? segment : null;
}

/** The lines of work in a message. Empty when it is a question or plain talk. */
export function workLines(message: string, problem: Problem): string[] {
  if (ASKING.test(message)) return [];
  return message
    .split(/\r?\n|;|=>|->|→|⇒|,(?!\d)|\b(?:and then|then)\b/i)
    .map(mathLine)
    .filter((line): line is string => line !== null)
    .flatMap((line) => (problem.kind === "equation" ? [line] : line.split("=").map((side) => side.trim()).filter(Boolean)))
    .slice(0, MAX_LINES);
}

/** "problem 3", "#3" or "number 3". Null when no problem number is named. */
export function referencedNumber(message: string): number | null {
  const named = message.match(/(?:\b(?:problem|question|exercise)\s*#?\s*|(?:^|\s)#\s*)(\d{1,3})\b(?!\s*[=+×÷*/])/i);
  if (named) return Number(named[1]);
  // "Number 3" also turns up in ordinary sentences, so it has to be the point of a short message.
  const short = message.trim().split(/\s+/).length <= 9 && !/[=+×÷*]/.test(message);
  const number = short ? message.match(/\b(?:number|no\.)\s*(\d{1,3})\b/i) : null;
  return number ? Number(number[1]) : null;
}

const isYes = (text: string): boolean =>
  /^(?:y|yes|yep|yeah|yup|sure|ok|okay|correct|right|(?:yes,? )?that'?s (?:it|right)|looks? (?:good|right))[.! ]*$/i.test(text);
const isNo = (text: string): boolean =>
  /^(?:n|no|nope|nah|not quite|wrong|(?:no,? )?that'?s (?:not (?:it|right)|wrong))[.! ]*$/i.test(text);
const wantsAnother = (text: string): boolean =>
  /\b(?:one|another|more)\b[^.?!]*\blike (?:it|this|that)\b|^(?:another|one more|again|more)\b(?: one)?[.! ]*$/i.test(text);
const wantsNext = (text: string): boolean =>
  /^(?:(?:go (?:to )?|do )?(?:the )?next(?: (?:one|problem|question))?|skip(?: it| this| this one)?|pick another)(?: please)?[.! ]*$/i.test(text);
/** Asks to be shown one step, not the whole answer. */
const wantsStep = (text: string): boolean =>
  /^(?:please )?(?:(?:can|could|will) you )?(?:just )?(?:show|give|tell)(?: me)? (?:the |this )?(?:next |first )?(?:step|line|move)\b|^(?:the )?next (?:step|line|move)\b|^(?:please )?show me(?: how)?(?: to do (?:it|this))?(?: please)?[.!? ]*$|^(?:can|could|will) you (?:please )?(?:just )?(?:do|solve) (?:it|this)\b/i.test(text);
/** Does not know what to do next, in any of the ways a child says it. */
const wantsNudge = (text: string): boolean =>
  /^(?:(?:so|ok|okay|and|but|um+)[, ]+)*(?:what (?:do|should|can) i do|what'?s next|what now|now what|where do i (?:start|go)|how do i (?:start|do|solve)\b)/i.test(text) || soundsStuck(text);
const soundsStuck = (text: string): boolean => /\b(?:hard|tricky|confus\w*|lost|stuck|impossible|hate (?:this|math)|too much)\b/i.test(text) && !/[=+×÷*/]/.test(text);
const wantsStop = (text: string): boolean => /^(?:stop|quit|exit|i'?m done|all done|done|bye|no thanks|no more|that'?s all)[.! ]*$/i.test(text);
const wantsMisread = (text: string): boolean =>
  /\b(?:read it wrong|wrong problem|not (?:the|my) problem|you misread|that'?s not what it says)\b/i.test(text);
const wantsWhy = (text: string): boolean =>
  /^\s*(?:but )?(?:why|how come|i don'?t (?:get|understand) (?:it|this|that)|explain(?: (?:it|that|this))?|what do you mean)\b[^=]*$/i.test(text);
/** The app's own "Coach me on this topic" button. */
export const wantsTopic = (text: string): boolean => /^\s*coach me (?:through|across|on)\b/i.test(text);

/** Handles one message about the math problem in `state`. */
export function respond(state: MathState, message: string, intent: TurnIntent, context: MathContext): MathTurn | MathNeed {
  const text = message.trim();
  if (wantsTopic(text)) return { need: "leave" };
  const number = referencedNumber(text);
  if (number !== null && (number !== state.source?.number || state.practice)) {
    return { need: "reference", number, pending: text.split(/\r?\n/).slice(1) };
  }
  if (wantsStop(text)) return { need: "stop" };

  if (state.stage === "confirm") return respondToReading(state, text, context);
  if (state.stage === "choose") return respondToOptions(state, text, context);
  if (state.stage === "fix") {
    if (wantsNext(text)) return { need: "next" };
    return readFixed(state, text, context) ??
      turn(state, viewOf(state, "fix", []), "I couldn't read that as a problem. Type it like `2x + 6 = 10`, with / for a fraction.", "control");
  }
  if (state.stage === "offer") {
    if (wantsNext(text)) return { need: "next" };
    if (wantsAnother(text) || isYes(text)) return state.text ? { need: "another" } : { need: "next" };
    if (isNo(text)) return { need: "stop" };
    if (state.text && (intent === "help_request" || intent === "simplify" || intent === "show_answer")) {
      return turn(state, viewOf(state, "solved", offerChips(state)), "That one's all finished. Want another?", "control");
    }
    return { need: "leave" };
  }

  const problem = problemOf(state);
  if (wantsMisread(text)) return askForFix(state);
  if (wantsAnother(text)) return { need: "another" };
  const showsSteps = context.mode === "show" && /^next[.! ]*$/i.test(text);
  if (showsSteps || wantsStep(text)) return context.mode === "challenge" ? hint(state, context) : hint({ ...state, hints: 2 }, context);
  if (wantsNext(text)) return { need: "next" };
  if (intent === "show_answer") return reveal(state, context);
  const lines = workLines(text, problem);
  if (lines.length) return check(state, lines, context);
  if (intent === "simplify") return simplerWords(state, problem);
  if (intent === "example") return workedExample(state, problem, context);
  if (intent === "challenge") return { need: "leave" };
  if (intent === "conversation_control") return { need: "next" };
  const term = ASKING.test(text) ? explainTerm(text) : null;
  if (term) {
    return {
      ...turn(state, viewOf(state, "work", [HINT, EXAMPLE, REVEAL]), [term.meaning, "What's your next line?"], "clarification", help(2)),
      quote: term.inMaterial
    };
  }
  if (wantsWhy(text)) return explainWhy(state, problem);
  if (wantsNudge(text)) return hint(state, context, soundsStuck(text) ? "Tricky ones take a minute, and you've got time." : null);
  if (intent === "help_request" || intent === "repeat_choices" || isNo(text)) return hint(state, context);
  if (/\bcheck\b/i.test(text) || isYes(text)) {
    return turn(state, viewOf(state, "work", [HINT, EXAMPLE, REVEAL]), "Type your next line and I'll check it.", "control");
  }
  return { need: "clarify" };
}

function askForFix(state: MathState): MathTurn {
  const fix: MathState = { ...state, stage: "fix", lines: [], pending: [], credit: false, practice: false, text: "", base: "" };
  return turn(fix, viewOf(fix, "fix", []), "My mistake. Type it the way it looks on your page, and I'll use that.", "control");
}

function readFixed(state: MathState, text: string, context: MathContext): MathTurn | null {
  const typed = openTyped(text, context, { id: `${state.id}:typed`, done: state.done });
  if (!typed?.state || !state.source) return typed;
  // The page is kept so "next problem" still works. A retyped problem is not credited to it.
  return { ...typed, state: { ...typed.state, source: state.source }, view: { ...typed.view, label: `Problem ${state.source.number}` } };
}

function respondToReading(state: MathState, text: string, context: MathContext): MathTurn | MathNeed {
  if (isYes(text)) return begin(state, context);
  if (isNo(text) || wantsMisread(text)) return askForFix(state);
  if (wantsNext(text)) return { need: "next" };
  const problem = problemOf(state);
  const lines = workLines(text, problem);
  if (!lines.length) return turn(state, viewOf(state, "confirm", [YES, NO]), "Before we start, did I read the problem right?", "control");
  // Work that follows from the reading confirms it. Anything else could be a correction, so ask.
  if (checkWork(problem, lines).lines[0]?.status === "valid") return begin({ ...state, pending: lines }, context);
  const holding: MathState = { ...state, pending: lines };
  return turn(holding, viewOf(holding, "confirm", [YES, NO]), "I've got your work. First, did I read the problem right?", "control");
}

function respondToOptions(state: MathState, text: string, context: MathContext): MathTurn | MathNeed {
  const letter = text.match(/^\s*(?:option\s*)?([a-d])\s*[).:]?(?:\s|$)/i)?.[1]?.toUpperCase();
  const typed = readProblem(text);
  const at = letter ? letter.charCodeAt(0) - 65 : state.options.findIndex((option) => typed.status === "ok" && option.text === typed.problem.text);
  const option = state.options[at];
  if (option) {
    const read = readProblem(option.text);
    // Picking a file says which page to use. It does not say that a photo of that page was read right.
    const checked = read.status === "ok" && !(option.picture && option.source);
    if (checked) return begin({ ...state, source: option.source, text: read.problem.text, base: read.problem.text }, context);
    if (option.source) return openPrinted({ ...option, read, source: option.source }, { id: state.id, done: state.done, pending: state.pending });
  }
  if (wantsNext(text)) return { need: "next" };
  if (isNo(text) || wantsMisread(text)) return askForFix(state);
  return choose(state, "Tap the one that matches.");
}

// --- Checking work ----------------------------------------------------------------

export function check(state: MathState, raw: string[], context: MathContext): MathTurn {
  const problem = problemOf(state);
  const saved = state.lines.map((line) => line.text);
  const known = new Set([problem.text, ...saved]);
  const fresh = raw.filter((line) => {
    const read = parse(line);
    return !known.has(read.status === "ok" ? read.text : line);
  });
  if (!fresh.length) return turn(state, viewOf(state, "work", [HINT, EXAMPLE, REVEAL]), "I already have that line. What comes next?", "control");

  const all = [...saved, ...fresh];
  let verdict = checkWork(problem, all);
  // Anything after the answer, such as putting it back in to check, is not a step to judge.
  const finished = verdict.lines.findIndex((line, at) => at >= saved.length && line.status === "valid" && line.final);
  if (finished >= 0 && finished < all.length - 1) verdict = checkWork(problem, all.slice(0, finished + 1));

  const good = verdict.lines.slice(saved.length).filter((line) => line.status === "valid");
  const kept = good.length ? withLines(state, good.map((line) => ({ text: line.text, by: "student" as const }))) : state;
  if (verdict.solved) return solved(kept, problem);

  const bad = verdict.lines.at(-1)!;
  if (bad.status === "invalid") return slipped(kept, problem, bad, context);
  if (bad.status !== "valid") return unclear(kept, problem, bad);
  return turn(kept, viewOf(kept, "work", [HINT, EXAMPLE, REVEAL]),
    [cheerStep(seedOf(kept)), good.length > 1 ? "Every line holds up. What's next?" : "What's next?"], "partial");
}

function slipped(state: MathState, problem: Problem, bad: Extract<LineVerdict, { status: "invalid" }>, context: MathContext): MathTurn {
  const { diagnosis } = bad;
  const wrong: MathState = { ...state, slips: state.slips + 1, last: diagnosis };
  const attempt = state.lines.some((entry) => entry.by === "student") ? ("partial" as const) : ("incorrect" as const);
  const marked: MathLine[] = [...viewOf(state, "work", []).lines, { text: bad.text, mark: "wrong" }];
  const opener = slipOpener(diagnosis, marked.length, seedOf(state));
  const chips = [HINT, WHY, REVEAL];

  if (context.mode === "challenge" && wrong.slips < 3) {
    return turn(wrong, viewOf(wrong, "work", chips, { lines: marked }), [opener, "Can you find it and fix that line?"], attempt, { attempt, ...help(1) });
  }
  const why = slipWhy(diagnosis, context.level);
  // Show me gives the corrected line at once. The other modes do it only when the same step keeps going wrong.
  const right = context.mode === "show" || wrong.slips >= 3 ? correctedLine(problem, state, diagnosis, context.level) : null;
  const quote = wrong.slips === 1 ? RULE_IN_MATERIAL[diagnosis.kind] : undefined;
  if (right) {
    // The note stays with the right line for good, so it says why that line is right, not what the wrong one did.
    const step = nextStep(problem, state, context.level);
    const fixed: MathState = { ...withLines(state, [{ text: right, by: "studigo", ...(step?.after === right ? { note: step.because } : {}) }]), last: diagnosis };
    const shown = diagnosis.kind === "unclassified" ? `Here's the step in between: \`${right}\`.` : `That line should be \`${right}\`.`;
    return {
      ...turn(fixed, viewOf(fixed, "work", chips, { lines: [...marked, { text: right, mark: "shown" }] }),
        [opener, why, shown, "Now you take the next one."], attempt, { attempt, ...help(3) }),
      quote
    };
  }
  return { ...turn(wrong, viewOf(wrong, "work", chips, { lines: marked }), [opener, why, slipNext(diagnosis)], attempt, { attempt, ...help(2) }), quote };
}

/** The right version of a wrong line, only when the engine confirms it and it is not the answer itself. */
function correctedLine(problem: Problem, state: MathState, diagnosis: Diagnosis, level: Level): string | null {
  const lines = state.lines.map((line) => line.text);
  for (const candidate of [diagnosis.expected, nextStep(problem, state, level)?.after]) {
    if (!candidate) continue;
    const verdict = checkWork(problem, [...lines, candidate]);
    if (verdict.firstInvalid === null && verdict.needsStudent === null && !verdict.solved) return candidate;
  }
  return null;
}

function unclear(state: MathState, problem: Problem, bad: Exclude<LineVerdict, { status: "valid" | "invalid" }>): MathTurn {
  const lines: MathLine[] = [...viewOf(state, "work", []).lines, { text: bad.text, mark: "unclear" }];
  if (bad.status === "ambiguous") {
    const chips = bad.readings.slice(0, 3).map((reading) => ({ label: reading.text, send: reading.text }));
    return turn(state, viewOf(state, "work", chips, { lines }), `I can read your last line two ways. ${AMBIGUOUS_WORDS[bad.reason]} Which one did you mean?`, "control");
  }
  if (bad.status === "unsupported") {
    return turn(state, viewOf(state, "work", [HINT, EXAMPLE], { lines }),
      `I can't check ${cannotCheck(bad.reason)} yet, so I won't guess about that line. Can you write it another way?`, "control");
  }
  const words =
    bad.reason === "wrong_variable"
      ? bad.detail
      : problem.kind === "equation"
        ? "I couldn't read that line. Write each step like `2x = 8`, one on each line."
        : "I couldn't read that line. Write each step with numbers, like `3 + 8`.";
  return turn(state, viewOf(state, "work", [HINT, EXAMPLE], { lines }), words, "control");
}

function answerWords(state: MathState, problem: Problem): string {
  const last = state.lines.at(-1)?.text ?? problem.text;
  if (problem.kind === "simplify") return `\`${last}\` is as short as it gets.`;
  if (problem.kind === "equation" && problem.solutions.kind === "none") return "No number works here. The two sides can never be equal.";
  if (problem.kind === "equation" && problem.solutions.kind === "all") return "Every number works here. The two sides are always the same.";
  const proof = substitutionCheck(problem);
  if (proof) return `\`${variableOf(problem)} = ${proof.value}\` is right. Put ${proof.value} back in and both sides make ${proof.left}.`;
  const answer = problemAnswer(problem);
  if (!answer) return `\`${last}\` is right.`;
  const smallest = [answer.fraction, answer.mixed, answer.decimal].includes(last);
  return `\`${last}\` is right.${smallest ? "" : ` The shortest way to write it is \`${answer.fraction}\`.`}`;
}

function solved(state: MathState, problem: Problem): MathTurn {
  const offer: MathState = { ...state, stage: "offer" };
  return turn(offer, viewOf(offer, "solved", offerChips(offer)), [cheerDone(seedOf(state)), answerWords(state, problem), "Want to keep going?"], "correct", { attempt: "correct" });
}

// --- Help ----------------------------------------------------------------------

function hint(state: MathState, context: MathContext, opener: string | null = null): MathTurn {
  const step = nextStep(problemOf(state), state, context.level);
  if (!step) return turn(state, viewOf(state, "work", [EXAMPLE, REVEAL]), "You're one small step away. Write the answer on its own line.", "help", help(1));
  if (state.hints === 0) {
    const next = { ...state, hints: 1 };
    return turn(next, viewOf(next, "work", [{ ...HINT, label: "Bigger hint" }, EXAMPLE, REVEAL]), [opener ?? "", step.think], "help", help(1));
  }
  if (state.hints === 1) {
    const next = { ...state, hints: 2 };
    return turn(next, viewOf(next, "work", [{ ...HINT, label: "Show me this step" }, EXAMPLE, REVEAL]), [opener ?? "", step.name, "Try writing that line."], "help", help(2));
  }
  if (step.finishes) return reveal(state, context);
  const shown = addShown(state, step);
  return turn(shown, viewOf(shown, "work", [HINT, WHY, REVEAL]), ["Let's do this one together.", step.because, `It turns into \`${step.after}\`. You take the next one.`], "help", help(3));
}

function finishSteps(problem: Problem, from: MathState, level: Level): MathState {
  let current = from;
  for (let guard = 0; guard < MAX_LINES; guard += 1) {
    const step = nextStep(problem, current, level);
    if (!step) break;
    current = addShown(current, step);
    if (step.finishes) break;
  }
  return current;
}

function reveal(state: MathState, context: MathContext): MathTurn {
  const problem = problemOf(state);
  const offer: MathState = { ...finishSteps(problem, state, context.level), stage: "offer" };
  return turn(offer, viewOf(offer, "solved", offerChips(offer)),
    ["Here's the whole thing, one move at a time.", answerWords(offer, problem), "Watching is the warm-up. Now you try one like it."], "show_answer",
    { support: { result: "revealed", level: 5 } });
}

function workedExample(state: MathState, problem: Problem, context: MathContext): MathTurn {
  const example = relatedProblem(problem, { seed: `${state.id}:example:${state.done.length}`, avoid: state.done });
  if (!example) return hint(state, context);
  const next: MathState = { ...state, done: [...state.done, example.text].slice(-MAX_DONE) };
  const worked = finishSteps(example, { ...freshState(state.id, null, []), text: example.text }, context.level);
  const words = [
    "Here's one like it, all worked out:",
    `\`${example.text}\``,
    ...worked.lines.map((line) => `\`${line.text}\``),
    "Now use the same moves on yours."
  ].join("\n");
  return turn(next, viewOf(next, "work", [HINT, REVEAL]), words, "example", help(3));
}

function simplerWords(state: MathState, problem: Problem): MathTurn {
  const words = state.last
    ? [slipWhy(state.last, "simpler"), slipNext(state.last)]
    : [goalWords(problem.kind, variableOf(problem), "simpler"), "Just do one little move."];
  return turn(state, viewOf(state, "work", [HINT, EXAMPLE, REVEAL]), words, "simplified", help(1));
}

function explainWhy(state: MathState, problem: Problem): MathTurn {
  const shown = state.lines.at(-1);
  const words = state.last
    ? [slipWhy(state.last, "deeper"), shown?.by === "studigo" ? "What's your next line?" : slipNext(state.last)]
    : shown?.by === "studigo" && shown.note
      ? [shown.note, "What's your next line?"]
      : [goalWords(problem.kind, variableOf(problem), "deeper"), "What's your next line?"];
  return turn(state, viewOf(state, "work", [HINT, EXAMPLE, REVEAL]), words, "clarification", help(2));
}

/** Wraps an answer from the student's materials and hands the problem back. */
export function afterClarification(state: MathState, answer: string | null, context: MathContext): MathTurn {
  const step = answer ? null : nextStep(problemOf(state), state, context.level);
  const words = answer
    ? `${answer}\n\nBack to your problem. What's your next line?`
    : step
      ? `Try thinking about it this way. ${step.think}`
      : "Type your next line and I'll check it.";
  return turn(state, viewOf(state, "work", [HINT, EXAMPLE, REVEAL]), words, "clarification", answer ? help(2) : step ? help(1) : NO_EVIDENCE);
}

/** The student asked for a problem number that is not in their pages. */
export function notFound(state: MathState, number: number): MathTurn {
  const words = `I can't find a math problem ${number} in your pages. You can type it for me.`;
  if (state.stage === "work") return turn(state, viewOf(state, "work", [HINT, EXAMPLE, SKIP]), words, "control");
  const offer: MathState = { ...state, stage: "offer", text: "", base: "", lines: [], options: [] };
  return turn(offer, viewOf(offer, "solved", state.source ? [NEXT, DONE] : [DONE]), words, "control");
}

export function goodbye(state: MathState): MathTurn {
  const words = state.lines.some((line) => line.by === "student") ? "Good work today. Come find me when you want more." : "No problem. I'm here when you want to try one.";
  return turn(null, viewOf({ ...state, text: "", lines: [], source: null, practice: false }, "solved", []), words, "control");
}

/** The student's pages changed, so this work can no longer count toward them. Coaching goes on. */
export function withoutCredit(result: MathTurn): MathTurn {
  if (!result.state) return result;
  return { ...result, state: { ...result.state, credit: false }, view: { ...result.view, source: null } };
}

/** Nothing suitable was found for "next problem" or "one like it". */
export function nothingMore(state: MathState, wanted: "next" | "another"): MathTurn {
  const offer: MathState = { ...state, stage: "offer" };
  const chips = wanted === "next" ? [...(state.text ? [ANOTHER] : []), DONE] : [...(state.source ? [NEXT] : []), DONE];
  const words = wanted === "next"
    ? "That's the last one I can check on that page. You can type any problem you want."
    : "I can't make a good match for that one. You can type any problem you want.";
  return turn(offer, viewOf(offer, "solved", chips), words, "control");
}

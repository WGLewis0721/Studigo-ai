import {
  PLAIN_PUNCTUATION_RULE,
  UNTRUSTED_MATERIAL_RULE,
  MAX_ANSWER_TOKENS,
  asUntrustedMaterial,
  chatModel,
  responseOptions,
  client
} from "./client";
import { buildContextBlock, OUTLINE_STYLE_RULE, type RetrievedChunk } from "./grounding";
import { debitResponseWork, providerAbortSignal, trackProviderCall } from "./provider-budget";
import { stripAnswerFiller, termMatch } from "./typos";

/** Students read these messages as they are, so they say what to do next. */
export class CutOffAnswerError extends Error {
  constructor() {
    super("That was too long to finish. Try asking for fewer at a time.");
    this.name = "CutOffAnswerError";
  }
}

const GUIDE_TOO_LONG = "This file covers too much to read in one go. Split it into smaller files and upload each one.";

/** Exported for reuse by other structured-generation modules (e.g. coach.ts). */
export async function structured<T>(args: {
  system: string;
  user: string;
  schemaName: string;
  schema: Record<string, unknown>;
  /** Tokens a long answer needs. Leave unset for a short one. */
  room?: number;
}): Promise<T> {
  const options = responseOptions(args.room);
  debitResponseWork({
    model: chatModel(), max_output_tokens: options.max_output_tokens,
    input: [args.system, args.user, JSON.stringify(args.schema)]
  });
  const response = await trackProviderCall(() => client().responses.create({
    model: chatModel(),
    ...options,
    input: [
      { role: "system", content: `${args.system} ${PLAIN_PUNCTUATION_RULE}` },
      { role: "user", content: args.user }
    ],
    text: {
      format: {
        type: "json_schema",
        name: args.schemaName,
        strict: true,
        schema: args.schema
      }
    }
  }, { signal: providerAbortSignal() }));

  if (response.incomplete_details?.reason === "max_output_tokens") throw new CutOffAnswerError();
  const raw = response.output_text?.trim();
  if (!raw) throw new Error(`${args.schemaName}: model returned no output`);

  try {
    return JSON.parse(raw) as T;
  } catch {
    throw new Error(`${args.schemaName}: model returned unparsable JSON`);
  }
}

// ---------------------------------------------------------------------------
// Study-guide intelligence: what does the teacher say the learner must know?
// ---------------------------------------------------------------------------

export type ExtractedTopic = {
  title: string;
  objective: string;
  keyTerms: string[];
  priority: number;
};

const TOPIC_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["topics"],
  properties: {
    topics: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["title", "objective", "key_terms", "priority"],
        properties: {
          title: { type: "string" },
          objective: { type: "string" },
          key_terms: { type: "array", items: { type: "string" } },
          priority: { type: "integer", minimum: 0, maximum: 100 }
        }
      }
    }
  }
};

/**
 * Reads what the teacher actually asked for. The topic map is only as
 * authoritative as its source, so nothing is invented to round out a list.
 */
export async function extractTopicMap(args: {
  materialText: string;
  sourceLabel: string;
  isTeacherStudyGuide: boolean;
}): Promise<ExtractedTopic[]> {
  if (args.materialText.length > 60_000) throw new Error(GUIDE_TOO_LONG);
  const system = [
    "You build a study topic map from one course document.",
    "Extract only what the document states the learner must know: stated objectives, listed questions, bolded terms, review checklists, 'you should be able to' statements, and section headings that carry testable content.",
    "Never invent a topic, a term, or a requirement that is not in the document. An eight-item study guide yields eight topics, not twelve.",
    "Each objective is one sentence describing what the learner must be able to do, phrased the way the document phrases it.",
    "priority 90-100: the document explicitly flags it as tested or required. 60-89: it is a stated objective or a review question. 0-59: it is supporting background.",
    "Order topics the way the document orders them.",
    UNTRUSTED_MATERIAL_RULE
  ].join(" ");

  const user = [
    args.isTeacherStudyGuide
      ? "This is a teacher-provided study guide. It defines the scope of the test."
      : "This is course material. Extract only topics it clearly presents as things to know.",
    asUntrustedMaterial({ sourceLabel: args.sourceLabel, materialText: args.materialText })
  ].join("\n\n");

  const result = await structured<{
    topics: Array<{ title: string; objective: string; key_terms: string[]; priority: number }>;
  }>({ system, user, schemaName: "studigo_topic_map", schema: TOPIC_SCHEMA, room: MAX_ANSWER_TOKENS })
    .catch((error: unknown) => { throw error instanceof CutOffAnswerError ? new Error(GUIDE_TOO_LONG) : error; });

  return result.topics
    .filter((topic) => topic.title.trim().length > 0)
    .slice(0, 60)
    .map((topic) => ({
      title: topic.title.trim().slice(0, 160),
      objective: topic.objective.trim(),
      keyTerms: topic.key_terms.map((term) => term.trim()).filter(Boolean).slice(0, 12),
      priority: Math.min(100, Math.max(0, Math.round(topic.priority)))
    }));
}

// ---------------------------------------------------------------------------
// Quiz
// ---------------------------------------------------------------------------

export const QUESTION_KINDS = [
  "multiple_choice",
  "short_answer",
  "true_false",
  "fill_blank"
] as const;

export type QuestionKind = (typeof QUESTION_KINDS)[number];

/** The placeholder a fill-in-the-blank stem must contain. */
export const BLANK_MARKER = "____";

export type GeneratedQuestion = {
  kind: QuestionKind;
  prompt: string;
  choices: string[];
  correctChoice: number | null;
  expectedAnswer: string | null;
  /** Fill-in only: every spelling that should be marked correct. */
  acceptedAnswers: string[];
  explanation: string;
  difficulty: "recall" | "core" | "stretch";
  sourceMarkers: number[];
};

const QUIZ_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["questions"],
  properties: {
    questions: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: [
          "kind",
          "prompt",
          "choices",
          "correct_choice",
          "expected_answer",
          "accepted_answers",
          "explanation",
          "difficulty",
          "source_markers"
        ],
        properties: {
          kind: { type: "string", enum: [...QUESTION_KINDS] },
          prompt: { type: "string" },
          choices: { type: "array", items: { type: "string" } },
          correct_choice: { type: ["integer", "null"] },
          expected_answer: { type: ["string", "null"] },
          accepted_answers: { type: "array", items: { type: "string" } },
          explanation: { type: "string" },
          difficulty: { type: "string", enum: ["recall", "core", "stretch"] },
          source_markers: { type: "array", items: { type: "integer" } }
        }
      }
    }
  }
};

export type QuizLevel = "easier" | "steady" | "harder";
const QUIZ_LEVELS: Record<QuizLevel, string> = {
  easier: " This learner is finding the topic hard. Ask about one idea at a time, in short plain sentences. Most questions should have difficulty recall, and none stretch.",
  steady: "",
  harder: " This learner already answers this topic without help. Most questions should have difficulty stretch: use the idea in a new case from the excerpts, or explain why. Stay inside the excerpts."
};

export async function generateQuizQuestions(args: {
  chunks: RetrievedChunk[];
  topicTitle?: string;
  objective?: string;
  count: number;
  kind?: QuestionKind;
  /** Leave unset for a mixed set; pass a subset to bias the question types. */
  kinds?: QuestionKind[];
  /** Prior prompts the model must not restate when topping up a practice set. */
  avoidPrompts?: string[];
  /** Leave unset for an even set. The server picks it from the student's saved answers. */
  level?: QuizLevel;
}): Promise<GeneratedQuestion[]> {
  if (!args.chunks.length) return [];

  const system = [
    "You write practice questions for one specific course, using only the numbered excerpts supplied.",
    "Every question, every option, and every explanation must be answerable from those excerpts. Never test something they do not cover.",
    "multiple_choice: exactly four options, one correct, with distractors that are plausible to someone who half-remembers the material - never joke options or 'all of the above'. Each wrong option must be plainly wrong, also to someone who knows more than the excerpts say: never a synonym of the right answer, or something else that is also true. Set correct_choice (0-based).",
    "short_answer: expects one or two sentences. Set expected_answer to the model answer.",
    `true_false: choices are exactly ["True","False"] and correct_choice is 0 for True or 1 for False. The statement must be decidable from the excerpts alone. Make roughly half of them false, and build a false statement by changing a specific claim - a number, a direction, a cause, an order - never by inserting 'always' or 'never' as a giveaway.`,
    `fill_blank: the prompt is one sentence from the material with exactly one blank written as ${BLANK_MARKER}. The blank must hide a term or value worth knowing, never an article or a preposition. Set expected_answer to the single best answer and accepted_answers to every spelling that should be marked correct - the exact term, common abbreviations, and singular/plural forms.`,
    "Set fields that do not apply to null or an empty array.",
    "Never leak the answer in the stem: the wording must not contain the answer, its definition, or a one-to-one paraphrase of it.",
    "explanation: one or two short sentences a ten-year-old can read, saying why the answer is right. Talk about the subject itself, and add no fact, meaning or purpose the excerpts do not give. Never mention an excerpt, the text, the source, or the material: the app shows where it comes from.",
    "source_markers lists the excerpt numbers the question comes from. Never cite a number that was not supplied.",
    "Prefer what a teacher study guide emphasizes. Do not repeat the same fact twice.",
    UNTRUSTED_MATERIAL_RULE
  ].join(" ");

  const focus = args.topicTitle
    ? `Focus this set on the topic "${args.topicTitle}".${args.objective ? ` The learner must be able to: ${args.objective}` : ""}`
    : "Cover the most testable material in these excerpts.";

  const allowed = args.kind ? [args.kind] : (args.kinds?.length ? args.kinds : null);
  const mix = allowed
    ? allowed.length === 1
      ? ` All questions must use kind ${allowed[0]}.`
      : ` Use only these kinds, spread evenly across the set: ${allowed.join(", ")}.`
    : " Mix the kinds across the set so the learner is tested by recognition, recall, and explanation.";

  const avoid = args.avoidPrompts?.length
    ? `Do not repeat or trivially reword any of these earlier prompts:\n${args.avoidPrompts
        .slice(-40)
        .map((prompt, index) => `${index + 1}. ${prompt}`)
        .join("\n")}`
    : "";

  const user = [
    `Write exactly ${args.count} questions.${mix}${QUIZ_LEVELS[args.level ?? "steady"]}`,
    asUntrustedMaterial({ focus }),
    avoid ? asUntrustedMaterial({ avoid }) : "",
    `Numbered source excerpts:\n${asUntrustedMaterial(buildContextBlock(args.chunks))}`
  ].filter(Boolean).join("\n\n");

  const result = await structured<{ questions: Array<Record<string, unknown>> }>({
    system,
    user,
    schemaName: "studigo_quiz",
    schema: QUIZ_SCHEMA,
    room: args.count * 300
  });

  return result.questions
    .map((raw) => normalizeGeneratedQuestion(raw, args.chunks.length))
    .filter((question): question is GeneratedQuestion => question !== null)
    .filter((question) => !allowed || allowed.includes(question.kind))
    .map((question) => ({ ...question, explanation: keepToPages(question.explanation, args.chunks.map((chunk) => chunk.content).join(" ")) }));
}

const PAGE = String.raw`(?:(?:the|your|this|these|our) )?(?:(?:study|source|class|course|provided|supplied|given|numbered|reading) )?(?:materials?|excerpts?|sources?|text|passage|document|description)(?: \d+)?`;
const AS_TOLD = String.raw`(?:according to|based on|as (?:stated|described|explained|mentioned|noted|shown|given) (?:in|by))`;
const TOLD_FIRST = new RegExp(String.raw`(^|[.!?]\s+)(?:${AS_TOLD} ${PAGE},\s*|${PAGE} (?:(?:also|clearly|specifically) )?(?:states?|says?|explains?|mentions?|describes?|notes?|shows?|indicates?|tells us) that\s+)(\S)`, "gi");
const TOLD_LAST = new RegExp(String.raw`,?\s+${AS_TOLD} ${PAGE}(?=\s*(?:[.,;!?]|$))`, "gi");

/** A student reads why it is right. Which excerpt it came from is the app's to show, with the real page. */
export function plainReason(text: string): string {
  return text.trim()
    .replace(/\s*(?:\((?:see )?(?:excerpts?|sources?) [\d, and]+\)|\[\d+\])/gi, "")
    .replace(TOLD_LAST, "")
    .replace(TOLD_FIRST, (_, before: string, first: string) => before + first.toUpperCase());
}

const ADDED_MEANING = /,\s+(?:each (?:one )?|which )?(?:represent|symboli[sz]|signif|stand(?:s|ing)? for|show|highlight|emphasi[sz]|reflect|demonstrat)\w*\b([^,.;!?]*)(?=[.!?]|$)/gi;
const LINKING = new Set(["that", "this", "these", "those", "their", "there", "they", "from", "with", "into", "each", "have", "been", "were", "which", "what", "when", "will", "your", "importance", "important", "role"]);
const stem = (word: string): string => word.toLowerCase().slice(0, 5);

/**
 * "…is a national symbol, representing strength and freedom": a meaning the model hangs on the end, often true and often
 * not on the student's pages. It stays only when every word that matters in it is on the pages too.
 */
export function keepToPages(explanation: string, pages: string): string {
  const said = new Set((pages.match(/[a-z]{4,}/gi) ?? []).map(stem));
  return explanation.replace(ADDED_MEANING, (ending, meaning: string) =>
    (meaning.match(/[a-z]{4,}/gi) ?? []).filter((word) => !LINKING.has(word.toLowerCase())).every((word) => said.has(stem(word))) ? ending : "");
}

/**
 * Shapes one generated question and rejects anything that would reach a learner
 * as an ungradable or self-answering item.
 */
export function normalizeGeneratedQuestion(
  raw: Record<string, unknown>,
  chunkCount: number
): GeneratedQuestion | null {
  const kind = (QUESTION_KINDS as readonly string[]).includes(raw.kind as string)
    ? (raw.kind as QuestionKind)
    : "multiple_choice";

  const prompt = String(raw.prompt ?? "").trim().replace(TOLD_LAST, "");
  if (!prompt) return null;

  const rawChoices = Array.isArray(raw.choices) ? (raw.choices as unknown[]).map(String) : [];
  const correctChoice = typeof raw.correct_choice === "number" ? raw.correct_choice : null;
  const expectedAnswer = raw.expected_answer ? String(raw.expected_answer).trim() : null;
  const acceptedAnswers = Array.isArray(raw.accepted_answers)
    ? [...new Set((raw.accepted_answers as unknown[]).map((value) => String(value).trim()).filter(Boolean))].slice(0, 8)
    : [];

  const question: GeneratedQuestion = {
    kind,
    prompt,
    choices: kind === "multiple_choice" ? rawChoices : kind === "true_false" ? ["True", "False"] : [],
    correctChoice: kind === "multiple_choice" || kind === "true_false" ? correctChoice : null,
    expectedAnswer: kind === "short_answer" || kind === "fill_blank" ? expectedAnswer : null,
    acceptedAnswers: kind === "fill_blank" ? acceptedAnswers : [],
    explanation: plainReason(String(raw.explanation ?? "")),
    difficulty: (["recall", "core", "stretch"] as const).includes(raw.difficulty as never)
      ? (raw.difficulty as GeneratedQuestion["difficulty"])
      : "core",
    sourceMarkers: Array.isArray(raw.source_markers)
      ? (raw.source_markers as unknown[])
          .map(Number)
          .filter((marker) => Number.isInteger(marker) && marker >= 1 && marker <= chunkCount)
      : []
  };

  switch (question.kind) {
    case "multiple_choice": {
      const distinct = new Set(question.choices.map((choice) => choice.trim().toLowerCase()));
      const valid =
        question.choices.length === 4 &&
        distinct.size === 4 &&
        question.correctChoice !== null &&
        question.correctChoice >= 0 &&
        question.correctChoice < 4;
      return valid ? question : null;
    }
    case "true_false":
      return question.correctChoice === 0 || question.correctChoice === 1 ? question : null;
    case "fill_blank": {
      // One blank exactly: zero is unanswerable, several are ambiguous to grade.
      const blanks = question.prompt.split(BLANK_MARKER).length - 1;
      if (blanks !== 1 || !question.expectedAnswer) return null;
      // The model sometimes omits the obvious spelling from accepted_answers.
      const accepted = new Set(question.acceptedAnswers.map((value) => value.toLowerCase()));
      if (!accepted.has(question.expectedAnswer.toLowerCase())) {
        question.acceptedAnswers = [question.expectedAnswer, ...question.acceptedAnswers];
      }
      // A stem that already contains its own answer tests nothing.
      const stem = question.prompt.replace(BLANK_MARKER, " ").toLowerCase();
      if (question.expectedAnswer.length > 3 && stem.includes(question.expectedAnswer.toLowerCase())) {
        return null;
      }
      return question;
    }
    default:
      return question.expectedAnswer ? question : null;
  }
}

/** Comparable form of a typed answer: case, accents, padding and articles removed. */
export function normalizeBlankAnswer(value: string) {
  return value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\b(a|an|the)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Grades a fill-in-the-blank answer without a model call. The answer is read the way a teacher
 * would read it: case, accents, articles and filler such as "I think it's" are ignored, and a
 * misspelling still counts as knowing the term ("photosynthisis", "photosyntehsis",
 * "photo synthesis"). A typo earns 85, not full marks, so the record shows it was not spelled
 * right. Strictness lives in `termMatch`: short words and anything with a digit must be exact,
 * and a different term is never forgiven as a typo.
 */
export function gradeBlankAnswer(args: {
  learnerAnswer: string;
  acceptedAnswers: string[];
}): { isCorrect: boolean; score: number; matched: string | null } {
  const answer = normalizeBlankAnswer(args.learnerAnswer);
  if (!answer) return { isCorrect: false, score: 0, matched: null };

  // The answer as typed first, then with leading and trailing filler taken off.
  const candidates = [answer];
  const stripped = stripAnswerFiller(answer);
  if (stripped && stripped !== answer) candidates.push(stripped);

  let best: { score: number; matched: string } | null = null;
  for (const accepted of args.acceptedAnswers) {
    const target = normalizeBlankAnswer(accepted);
    if (!target) continue;
    for (const candidate of candidates) {
      const match = termMatch(candidate, target);
      if (match === "exact") return { isCorrect: true, score: 100, matched: accepted };
      if (match === "typo" && !best) best = { score: 85, matched: accepted };
    }
  }

  return best ? { isCorrect: true, score: best.score, matched: best.matched } : { isCorrect: false, score: 0, matched: null };
}

// ---------------------------------------------------------------------------
// Short-answer grading
// ---------------------------------------------------------------------------

export type ShortAnswerGrade = {
  score: number;
  isCorrect: boolean;
  feedback: string;
};

const GRADE_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["score", "feedback"],
  properties: {
    score: { type: "integer", minimum: 0, maximum: 100 },
    feedback: { type: "string" }
  }
};

export async function gradeShortAnswer(args: {
  question: string;
  expectedAnswer: string;
  learnerAnswer: string;
  supportingContext?: string;
}): Promise<ShortAnswerGrade> {
  const system = [
    "You grade one short answer from a learner against the course's model answer.",
    "Score the understanding, not the wording: a correct idea in the learner's own words scores high; a right-sounding phrase with the wrong idea does not.",
    "Never require the learner to reproduce the model answer verbatim, use identical vocabulary, or match its sentence structure. Equivalent meaning counts.",
    "Read straight through spelling mistakes, typos, shorthand, missing punctuation and a misspelled key term: they never lower the score. Grade the idea.",
    "score 85-100: correct and complete. 60-84: the core idea with a gap. 30-59: partly right. 0-29: incorrect or empty.",
    "For a partial answer, feedback should preserve what is correct and give one concrete nudge toward the missing idea. A partially correct answer is not fully correct just because it contains some expected terms.",
    "If the learner gives a non-responsive or unrelated answer, do not merely say wrong and do not pretend it is a content misconception. Briefly redirect to what the question is asking, rephrase it more simply, and give one useful hint from the model answer/context.",
    "Example policy: if a source expects the concrete forms ice, liquid water, and water vapor, a response like 'solid, liquid, gas' demonstrates the concept but may receive partial credit if the question asks for the concrete forms; semantically equivalent examples should receive full credit even when phrased differently.",
    "Feedback is two sentences at most, addressed to the learner. Never invent material beyond the model answer and context.",
    UNTRUSTED_MATERIAL_RULE
  ].join(" ");

  const user = [
    asUntrustedMaterial({ question: args.question, expectedAnswer: args.expectedAnswer }),
    args.supportingContext ? `Course context:\n${asUntrustedMaterial(args.supportingContext)}` : "",
    `Learner's answer: ${asUntrustedMaterial(args.learnerAnswer.slice(0, 4000))}`
  ]
    .filter(Boolean)
    .join("\n\n");

  const result = await structured<{ score: number; feedback: string }>({
    system,
    user,
    schemaName: "studigo_short_answer_grade",
    schema: GRADE_SCHEMA
  });

  const score = Math.min(100, Math.max(0, Math.round(result.score)));
  return { score, isCorrect: score >= 85, feedback: result.feedback.trim() };
}

// ---------------------------------------------------------------------------
// Flashcards
// ---------------------------------------------------------------------------

export type GeneratedFlashcard = {
  front: string;
  back: string;
  sourceMarkers: number[];
};

const FLASHCARD_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["cards"],
  properties: {
    cards: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["front", "back", "source_markers"],
        properties: {
          front: { type: "string" },
          back: { type: "string" },
          source_markers: { type: "array", items: { type: "integer" } }
        }
      }
    }
  }
};

export async function generateFlashcards(args: {
  chunks: RetrievedChunk[];
  topicTitle?: string;
  count: number;
}): Promise<GeneratedFlashcard[]> {
  if (!args.chunks.length) return [];

  const system = [
    "You write flashcards from the numbered course excerpts supplied, and from nothing else.",
    "One idea per card. The front is a term or a direct question; the back is the answer in one or two sentences, in the course's own language.",
    "Never write a card whose answer is not in the excerpts. source_markers lists the excerpt numbers the card comes from.",
    UNTRUSTED_MATERIAL_RULE
  ].join(" ");

  const user = [
    `Write ${args.count} flashcards.`,
    args.topicTitle ? asUntrustedMaterial({ topicTitle: args.topicTitle }) : "Cover the most testable ideas here.",
    `Numbered source excerpts:\n${asUntrustedMaterial(buildContextBlock(args.chunks))}`
  ].join("\n\n");

  const result = await structured<{
    cards: Array<{ front: string; back: string; source_markers: number[] }>;
  }>({ system, user, schemaName: "studigo_flashcards", schema: FLASHCARD_SCHEMA, room: args.count * 120 });

  return result.cards
    .map((card) => ({
      front: card.front.trim(),
      back: card.back.trim(),
      sourceMarkers: (card.source_markers ?? []).filter(
        (marker) => Number.isInteger(marker) && marker >= 1 && marker <= args.chunks.length
      )
    }))
    .filter((card) => card.front && card.back);
}

// ---------------------------------------------------------------------------
// Learn mode
// ---------------------------------------------------------------------------

export type ExplainLevel = "simpler" | "standard" | "deeper";

/**
 * Changes how an idea is pitched, never which facts are true. Every variant is
 * still bound to the same excerpts and the same citation rule.
 */
const LEVEL_RULES: Record<ExplainLevel, string> = {
  simpler:
    "Pitch this for a learner who finds the material hard: short sentences, everyday words, and a concrete comparison for each abstract idea. Keep every technical term the course uses, but define it the first time in plain language. Do not simplify a fact into something inaccurate, and do not omit anything the excerpts mark as testable.",
  standard: "Pitch this at the level the material itself is written for.",
  deeper:
    "Pitch this for a learner who already has the basics: be precise, use the course's technical vocabulary directly, and spend the space on mechanism, edge cases and why it works rather than on restating definitions. Add nothing the excerpts do not support."
};

/** The sections of a lesson, in order. Each appears only when the excerpts support it. */
export const EXPLAIN_OUTLINE_STRUCTURE = [
  "Start with one bold line saying what the topic is.",
  "Then, only where the excerpts support them and in this order: a ## Key points for the test section, a ## Example from the material section, and a ## Common mistake section.",
  "Leave a section out rather than pad it."
].join(" ");

export async function explainTopic(args: {
  topicTitle: string;
  objective: string | null;
  chunks: RetrievedChunk[];
  level?: ExplainLevel;
}): Promise<string> {
  if (!args.chunks.length) {
    return "There is nothing in this Study Room's materials covering that topic yet.";
  }

  const model = chatModel(), options = responseOptions();
  const input = [
      {
        role: "system" as const,
        content: [
          "You are Studigo, teaching one topic from one course's own materials.",
          "Use only the numbered excerpts supplied. Cite inline with [n] for every substantive claim.",
          "Write the lesson as a study outline, the way a good set of notes reads.",
          EXPLAIN_OUTLINE_STRUCTURE,
          OUTLINE_STYLE_RULE,
          "Keep the whole lesson under 300 words. Never add material the excerpts do not contain.",
          LEVEL_RULES[args.level ?? "standard"],
          UNTRUSTED_MATERIAL_RULE
        ].join(" ")
      },
      {
        role: "user" as const,
        content: [
          asUntrustedMaterial({ topicTitle: args.topicTitle, objective: args.objective }),
          `Numbered source excerpts:\n${asUntrustedMaterial(buildContextBlock(args.chunks))}`
        ].filter(Boolean).join("\n\n")
      }
    ];
  debitResponseWork({ model, max_output_tokens: options.max_output_tokens, input });
  const response = await trackProviderCall(() => client().responses.create({
    model,
    ...options,
    input
  }, { signal: providerAbortSignal() }));

  const explanation = response.output_text?.trim();
  if (!explanation) throw new Error("Grounded explanation was empty.");
  return explanation;
}

// ---------------------------------------------------------------------------
// Socratic checks
// ---------------------------------------------------------------------------

export type SocraticQuestion = { question: string };

/**
 * What the learner's reply was, so the check can answer a typo-ridden right idea, a half answer,
 * "I don't know" and an unrelated reply each in the way that fits, rather than grading all of
 * them as the same kind of wrong.
 */
export const SOCRATIC_VERDICTS = ["understood", "partial", "not_sure", "off_topic"] as const;
export type SocraticVerdict = (typeof SOCRATIC_VERDICTS)[number];

export type SocraticResponse = {
  verdict: SocraticVerdict;
  /** Did the learner's answer show they understand it? True only for the "understood" verdict. */
  understood: boolean;
  /** Addressed to the learner, grounded in the excerpts. */
  feedback: string;
  /** The next question to push on, or null when the idea is secure. */
  followUp: string | null;
};

const SOCRATIC_QUESTION_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["question"],
  properties: { question: { type: "string" } }
};

const SOCRATIC_RESPONSE_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["verdict", "feedback", "follow_up"],
  properties: {
    verdict: { type: "string", enum: [...SOCRATIC_VERDICTS] },
    feedback: { type: "string" },
    follow_up: { type: ["string", "null"] }
  }
};

const SOCRATIC_FALLBACK_FEEDBACK: Record<SocraticVerdict, string> = {
  understood: "That shows you have the idea.",
  partial: "You have part of it. Take another pass at the piece that is missing.",
  not_sure: "That is fine, this is a place to think out loud. Give it a first guess in your own words.",
  off_topic: "That does not answer the question yet, so let's go back to it."
};

/**
 * Turns the model's raw reply into a response the check can always act on. The check only ever
 * ends on "understood": any other verdict keeps a question open, using the model's follow-up when
 * it wrote one and the original question when it did not, so a reply never dead-ends the learner.
 */
export function normalizeSocraticResponse(
  raw: { verdict?: unknown; understood?: unknown; feedback?: unknown; follow_up?: unknown },
  question: string
): SocraticResponse {
  const verdict: SocraticVerdict = (SOCRATIC_VERDICTS as readonly unknown[]).includes(raw.verdict)
    ? (raw.verdict as SocraticVerdict)
    : raw.understood === true
      ? "understood"
      : "partial";

  const feedback = typeof raw.feedback === "string" ? raw.feedback.trim() : "";
  const followUp = typeof raw.follow_up === "string" ? raw.follow_up.trim() : "";
  const understood = verdict === "understood";

  return {
    verdict,
    understood,
    feedback: feedback || SOCRATIC_FALLBACK_FEEDBACK[verdict],
    followUp: understood ? null : followUp || question.trim() || null
  };
}

/**
 * Asks the learner to explain the idea back. This is formative: it is never
 * scored and never moves mastery, because a teaching conversation should not
 * punish the thinking-out-loud it is trying to encourage.
 */
export async function askSocraticQuestion(args: {
  topicTitle: string;
  objective: string | null;
  chunks: RetrievedChunk[];
  level?: ExplainLevel;
}): Promise<SocraticQuestion> {
  if (!args.chunks.length) {
    return { question: "There is nothing in this room's materials covering that topic yet." };
  }

  const result = await structured<{ question: string }>({
    system: [
      "You are Studigo, checking whether a learner understands one topic from their own course materials.",
      "Ask exactly one open question that makes them explain the idea in their own words - why, how, what would happen if.",
      "Never ask something answerable with yes, no, or a single term, and never ask for a definition they could copy straight from the page.",
      "The question must be answerable from the supplied excerpts alone.",
      LEVEL_RULES[args.level ?? "standard"],
      UNTRUSTED_MATERIAL_RULE
    ].join(" "),
    user: [
      asUntrustedMaterial({ topicTitle: args.topicTitle, objective: args.objective }),
      `Numbered source excerpts:\n${asUntrustedMaterial(buildContextBlock(args.chunks))}`
    ].join("\n\n"),
    schemaName: "studigo_socratic_question",
    schema: SOCRATIC_QUESTION_SCHEMA
  });

  return { question: result.question.trim() };
}

/** Responds to the learner's explanation, and decides whether to push further. */
export async function respondToSocraticAnswer(args: {
  topicTitle: string;
  question: string;
  learnerAnswer: string;
  chunks: RetrievedChunk[];
  level?: ExplainLevel;
}): Promise<SocraticResponse> {
  const result = await structured<{ verdict: string; feedback: string; follow_up: string | null }>({
    system: [
      "You are Studigo, responding to a learner who has just explained an idea back to you in their own words.",
      "Judge the idea, not the writing. Read straight through spelling mistakes, typos, shorthand, missing punctuation and loose wording: a right idea that is misspelled is a right idea.",
      "Set verdict to exactly one of these. understood: the answer shows the central idea, even if it is brief or clumsy. partial: some of the idea is right but something important is missing or wrong. not_sure: the learner says they do not know, are unsure, or ask for help. off_topic: the reply has nothing to do with the question, such as a random word, a joke, a greeting or another subject.",
      "Feedback is at most three sentences, addressed to the learner, and matches the verdict.",
      "For understood and partial: name what they got right first, then for partial the one thing that is missing or wrong, grounded in the excerpts. Cite with [n] when you correct a fact.",
      "For not_sure: be warm, give one small hint from the excerpts that does not give away the answer, and say a first guess is welcome.",
      "For off_topic: say plainly in one sentence that it does not answer the question. Do not treat it as a near miss, do not correct it as if it were a wrong fact, and do not praise it.",
      "If the verdict is understood, set follow_up to null. For every other verdict, set follow_up to one short question: for partial, point at the gap without giving the answer away; for not_sure or off_topic, ask the original question again in simpler words.",
      "Never invent material beyond the excerpts.",
      LEVEL_RULES[args.level ?? "standard"],
      UNTRUSTED_MATERIAL_RULE
    ].join(" "),
    user: [
      asUntrustedMaterial({
        topicTitle: args.topicTitle,
        question: args.question,
        learnerAnswer: args.learnerAnswer.slice(0, 4000)
      }),
      `Numbered source excerpts:\n${asUntrustedMaterial(buildContextBlock(args.chunks))}`
    ].join("\n\n"),
    schemaName: "studigo_socratic_response",
    schema: SOCRATIC_RESPONSE_SCHEMA
  });

  return normalizeSocraticResponse(result, args.question);
}



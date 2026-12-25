import type { CompanionEvent } from "./companion-logic";
import { comboForDisplay, type MathCombo } from "./math-combo";
import { mathModelFromPrompt, type MathModel } from "./math-model";
import { parseMathMessage, spokenMath, type MathView } from "./math-view";
import { NOT_IN_THE_PAGES } from "./own-question";
import { splitOffer } from "./practice-offer";
import type { RestoredCitation } from "./thread-restore";

/** Talking with Coach as a game conversation: one exchange on the screen at a time. The chat itself is the same one the rest of the app uses. */

export type Said = { id: string; role: "user" | "assistant"; content: string; citations: RestoredCitation[]; /** Fixed words of ours, not from a model. */ local?: true };
export type Exchange = { id: string; said: string; reply: Said | null };
export type Went = "correct" | "partial" | "incorrect";

/** The student's words with what came back. Words that never got an answer are only kept while they are the last thing said. */
export function exchanges(messages: readonly Said[]): Exchange[] {
  const all: Exchange[] = [];
  for (const message of messages) {
    const last = all.at(-1);
    if (message.role === "user") all.push({ id: message.id, said: message.content, reply: null });
    else if (last && !last.reply) last.reply = message;
    else all.push({ id: message.id, said: "", reply: message });
  }
  return all.filter((exchange, index) => exchange.reply || index === all.length - 1);
}

/** Page numbers in brackets mean nothing to a child. The key that opens the page says it better. */
const plain = (text: string) => text.replace(/\s*\[\d+\]/g, "").trim();
const BACK_TO_IT = /(?:Now, back to the question|Your turn(?: is still)?):\s*$/i;

export type Table = {
  words: string;
  /** What he is waiting for an answer to. It stays in view through hints and tries. */
  question: string | null;
  /** The question's own lettered answers, to tap. */
  choices: string[];
  offer: string | null;
  /** He looked and the pages do not say. */
  missing: boolean;
  math: { view: MathView; words: string } | null;
  combo: MathCombo | null;
  model: MathModel | null;
};

/** "Which is a gas? A) ice B) vapor Pick A or B." as the question and two answers. */
export function splitChoices(question: string): { ask: string; choices: string[] } {
  const at = question.search(/(?:^|\s)\(?A[).]\s/);
  if (at < 0) return { ask: question, choices: [] };
  const list = question.slice(at).replace(/\s*(?:Pick|Choose) A(?:, B)*,? or [B-D]\.?\s*$/i, "");
  const choices = [...list.matchAll(/(?:^|\s)\(?([A-D])[).]\s+([\s\S]*?)(?=\s\(?[A-D][).]\s|$)/g)].map((match) => `${match[1]}) ${match[2]!.trim()}`);
  const inOrder = choices.length > 1 && choices.every((choice, index) => choice[0] === "ABCD"[index] && choice.length > 3 && !/\?/.test(choice));
  return inOrder ? { ask: question.slice(0, at).trim() || "Which one?", choices } : { ask: question, choices: [] };
}

/** What goes on the tablet: his words, and under them the question that is still open. */
export function tableOf(reply: string, open: string | null): Table {
  const math = parseMathMessage(reply), nothing = { question: null, choices: [], offer: null, missing: false, combo: null, model: null };
  if (math) return { ...nothing, words: math.words, math };
  const combo = comboForDisplay(reply);
  const split = splitOffer(plain(combo ? combo.prompt : reply));
  const table = { ...nothing, words: split.words, offer: split.offer, missing: split.words === NOT_IN_THE_PAGES, math: null, combo: combo?.combo ?? null };
  if (!open) return { ...table, model: combo ? null : mathModelFromPrompt(split.words) };
  const { ask, choices } = splitChoices(plain(open)), asked = plain(open);
  const at = split.words.lastIndexOf(asked), closes = at >= 0 && at + asked.length === split.words.length;
  return {
    ...table, question: ask, choices, model: combo ? null : mathModelFromPrompt(asked),
    words: closes ? split.words.slice(0, at).replace(BACK_TO_IT, "").trim() : split.words
  };
}

export type Move = { label: string; send: string; sound?: "hint" };
export const HINT: Move = { label: "Hint", send: "Give me a hint" };
const SIMPLER: Move = { label: "Make it simpler", send: "Make it simpler" };

/** The keys under the tablet: at most one that matters and a few quiet ones. Anything else can be typed. */
export function movesFor(table: Table): { go: Move | null; quiet: Move[] } {
  if (table.math) return { go: null, quiet: table.math.view.stage === "work" ? [...table.math.view.chips, SIMPLER] : [] };
  if (table.question) return { go: null, quiet: [HINT, SIMPLER, { label: "Skip it", send: "next" }] };
  if (!table.offer) return { go: null, quiet: [] };
  const answered = table.offer !== "Another one" && !table.missing;
  return { go: { label: table.offer, send: "yes" }, quiet: answered ? [SIMPLER, { label: "Show me an example", send: "Show me an example" }] : [] };
}

/** What to tap when there is nothing on the table. Each one names the topic, so nothing has to be picked first. */
export const starters = (topic: string | null): Move[] => topic
  ? [{ label: `Tell me about ${topic}`, send: `Tell me about ${topic}` }, { label: "Ask me one", send: `Quiz me on ${topic}` }]
  : [];

/** How he takes it. A math step says so itself. */
export function newsFor(went: Went | null, table: Table | null): CompanionEvent | null {
  const moment = table?.math?.view.moment;
  if (moment) return moment === "solved" ? "correct" : moment === "step" ? "cardGood" : "cardMiss";
  return went === "correct" ? "correct" : went === "partial" ? "cardGood" : went === "incorrect" ? "wrong" : null;
}

/** Read aloud: no marks, no brackets, math in words. */
export function spokenTable({ words, question, choices, math }: Table): string {
  const said = math ? [math.view.problem && `\`${math.view.problem}\``, math.words].filter(Boolean).join(". ") : [words, question, ...choices].filter(Boolean).join("\n");
  return plain(said).replace(/`([^`]+)`/g, (_, written: string) => spokenMath(written)).replace(/[*_#`]+/g, "").trim();
}

export type TalkEvent = { type: string; text?: string; citations?: RestoredCitation[]; conversationId?: string; question?: string | null; went?: Went | null; error?: string };

/** The whole events in what has arrived so far, and the start of the next one. */
export function readFrames(buffer: string): { events: TalkEvent[]; rest: string } {
  const parts = buffer.split("\n\n"), rest = parts.pop() ?? "";
  return { events: parts.flatMap((part) => part.trim().startsWith("data:") ? [JSON.parse(part.trim().slice(5)) as TalkEvent] : []), rest };
}

export type Failure = { line: string; again: boolean };
/** In his words, and always true. `said` is what the server gave as the reason. */
export function talkFailure(status: number | null, said = ""): Failure {
  if (status === 429 && /limit is reached/i.test(said)) return { line: "That's all my thinking for today. I'll be back tomorrow.", again: false };
  if (status === 401) return { line: "You got signed out. Sign in again and we'll pick this up.", again: false };
  if (status === 400 && /too long/i.test(said)) return { line: "That's a lot of words. Try a shorter one?", again: false };
  return { line: "I lost my place for a second. Your words are safe.", again: true };
}
export const NEVER_ANSWERED: Failure = { line: "I never got to answer that one.", again: true };

/** How long his words take to appear. About as fast as a quick reader, and never a wait. */
export const wipeMs = (text: string) => Math.min(1800, Math.max(320, text.split(/\s+/).length * 48));

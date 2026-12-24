// The pure parts of play mode for questions: what the band shows, what the end says,
// the bodies sent to the server, and the plain words for a failure. No React and no
// fetch in here, so each part is tested on its own.

import type { ComebackNote } from "./practice-comeback";

export type RunKind = "multiple_choice" | "short_answer" | "true_false" | "fill_blank";

export type RunCitation = {
  marker?: number;
  chunkId?: string;
  documentId: string;
  documentName: string;
  pageNumber: number | null;
  pageLabel?: string | null;
  sourceType?: string | null;
};

export type RunQuestion = {
  id: string;
  kind: RunKind;
  prompt: string;
  choices: string[];
  difficulty: string;
  topic_id: string | null;
  comeback?: ComebackNote | null;
};

export type RunResult = {
  isCorrect: boolean;
  score: number;
  feedback: string;
  confidence: number | null;
  correctChoice: number | null;
  expectedAnswer: string | null;
  explanation: string;
  citations: RunCitation[];
};

export type RunAnswer = { score: number; confidence: number | null; isCorrect: boolean; comeback: boolean };

export type RunPhase = "building" | "answering" | "checking" | "result" | "finished" | "failed";

export type Mark = "done" | "missed" | "left";

export type QuizRun = {
  phase: RunPhase;
  question: RunQuestion | null;
  index: number;
  total: number;
  answers: RunAnswer[];
  choice: number | null;
  setChoice: (choice: number) => void;
  written: string;
  setWritten: (text: string) => void;
  result: RunResult | null;
  error: string | null;
  /** 1 is "Just a guess", 3 is "I'm sure". Nothing else is sent from play mode. */
  send: (confidence: 1 | 3) => void;
  next: () => void;
  /** "Another five": the same topics and count again. */
  again: () => void;
  /** Sends the same answer again, or builds again after a failed build. */
  retry: () => void;
};

const WORDS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];

export function countWord(n: number): string {
  return WORDS[n] ?? String(n);
}

/** "Four of five", said in words, never as a percentage. */
export function ofWords(right: number, total: number): string {
  const said = `${countWord(right)} of ${countWord(total)}`;
  return said.charAt(0).toUpperCase() + said.slice(1);
}

export function usesChoices(kind: RunKind): boolean {
  return kind === "multiple_choice" || kind === "true_false";
}

/** Whether there is something to send: a choice picked, or text typed. */
export function isAnswered(question: Pick<RunQuestion, "kind">, choice: number | null, written: string): boolean {
  return usesChoices(question.kind) ? choice !== null : written.trim().length > 0;
}

export function bandMarks(answers: ReadonlyArray<Pick<RunAnswer, "isCorrect">>, total: number): Mark[] {
  return Array.from({ length: total }, (_, index) => {
    const answer = answers[index];
    if (!answer) return "left";
    return answer.isCorrect ? "done" : "missed";
  });
}

export type Summary = { right: number; total: number; beaten: number; sureWrong: number; lucky: number };

export function summarize(answers: ReadonlyArray<RunAnswer>): Summary {
  return {
    right: answers.filter((answer) => answer.isCorrect).length,
    total: answers.length,
    beaten: answers.filter((answer) => answer.comeback && answer.isCorrect).length,
    sureWrong: answers.filter((answer) => answer.confidence === 3 && !answer.isCorrect).length,
    lucky: answers.filter((answer) => answer.confidence === 1 && answer.isCorrect).length
  };
}

export const SURE_WRONG_LINE = "You were sure about that one. Good. Now it'll stick.";

/** At most two true lines, in this order: a comeback beaten, a sure miss, a lucky guess. */
export function endLines(summary: Summary): string[] {
  const lines: string[] = [];
  if (summary.beaten > 0) {
    lines.push(summary.beaten === 1
      ? "You beat a question that got you last time."
      : `You beat ${countWord(summary.beaten)} questions that got you last time.`);
  }
  if (summary.sureWrong > 0) {
    lines.push(summary.sureWrong === 1
      ? "A sure answer that missed is worth a second look."
      : `${countWord(summary.sureWrong)} sure answers that missed are worth a second look.`);
  }
  if (summary.lucky > 0) {
    lines.push(summary.lucky === 1
      ? "A guess that landed is worth one more look before it counts as known."
      : `${countWord(summary.lucky)} guesses that landed are worth one more look before they count as known.`);
  }
  if (!lines.length) {
    lines.push(summary.right === summary.total && summary.total > 0
      ? "Every one right. Your files are paying off."
      : "Every answer is saved.");
  }
  return lines.slice(0, 2);
}

export function resultHeading(isCorrect: boolean): string {
  return isCorrect ? "Got it." : "Not yet.";
}

/** One line of why: whole sentences, kept short enough to read on a phone. */
export function oneLine(text: string, max = 100): string {
  const flat = text.replace(/\s+/g, " ").trim();
  let line = "";
  for (const sentence of flat.split(/(?<=[.!?])\s+/)) {
    const next = line ? `${line} ${sentence}` : sentence;
    if (line && next.length > max) break;
    line = next;
  }
  return line;
}

/** Worked math always reaches its answer: just the answer after a right one, every step after a miss. Anything else is one line. */
export function whyLines(text: string, right: boolean): string[] {
  const sentences = text.replace(/\s+/g, " ").trim().split(/(?<=[.!?])\s+/);
  const end = sentences.findIndex((sentence) => sentence.startsWith("So "));
  if (end < 0 || !/^(?:Start with|First) .*\d/.test(sentences[0]!)) return [oneLine(text)];
  return right ? [sentences[end]!] : sentences.slice(0, end + 1);
}

export function attemptBody(question: Pick<RunQuestion, "id" | "kind">, choice: number | null, written: string, confidence: 1 | 3): string {
  const choosing = usesChoices(question.kind);
  return JSON.stringify({
    questionId: question.id,
    selectedChoice: choosing ? choice : null,
    response: choosing ? null : written,
    confidence
  });
}

export function buildBody(roomId: string, topicIds: string[], count: number, kinds: readonly string[]): string {
  return JSON.stringify({ roomId, topicIds, count, kinds: [...kinds] });
}

/** What the child reads when a step fails. The answer is kept; nothing is blamed on them. */
export function plainFailure(at: "build" | "grade", status: number | null): string {
  if (status === null) {
    return at === "build"
      ? "The connection dropped before the questions arrived. Nothing was lost."
      : "The connection dropped before Studigo heard your answer. It is still here.";
  }
  if (status === 202 || status === 409) {
    return at === "build"
      ? "Your questions are still being written. Give it a moment, then try again."
      : "That answer is still being checked. Give it a moment, then try again.";
  }
  return at === "build"
    ? "Studigo could not write this set just now. Your files are fine."
    : "Studigo could not check that answer just now. Your answer is still here.";
}

/** Number keys or letters pick a choice. True or false takes T, F, 1 or 2. Null for any other key. */
export function choiceForKey(key: string, count: number, binary: boolean): number | null {
  const k = key.toLowerCase();
  if (binary) {
    if (k === "t" || k === "1") return count > 0 ? 0 : null;
    if (k === "f" || k === "2") return count > 1 ? 1 : null;
    return null;
  }
  const digit = /^[1-9]$/.test(k) ? Number(k) - 1 : -1;
  const letter = /^[a-z]$/.test(k) ? k.charCodeAt(0) - 97 : -1;
  const at = digit >= 0 ? digit : letter;
  return at >= 0 && at < count ? at : null;
}

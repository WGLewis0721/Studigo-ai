import { isHeading, missionBeats, supplementalMissionBeats, tapCheck, type MissionBeat } from "./learn-tap";
import type { LearnPhase } from "./learning-mission-stages";

/** A lesson as one row of steps. The database holds the place: a phase, and a question inside it. */

export type LessonPhase = Exclude<LearnPhase, "done">;
export type QuestionBeat = Exclude<MissionBeat, { kind: "read" }>;
export type LessonStep = { phase: LessonPhase; question: number; last: boolean; beat: MissionBeat };
export type LessonMission = { topic_id: string; document_id: string; phase: LearnPhase; reflection: "ready" | "review" | null; paused: boolean; revision: number };
export type LessonSnapshot = {
  mission: LessonMission | null;
  sourceCurrent?: boolean;
  source?: { documentName: string; pageNumber: number | null; excerpt: string } | null;
  journey?: { done: string[]; question: number };
};

const PHASES: LessonPhase[] = ["brief", "show", "try", "check"];

export type PageBlock = { kind: "heading" | "fact" | "text"; label?: string; text: string };
const LABEL = /^([A-Z][A-Za-z0-9 '’()-]{1,44}):\s+(\S.*)$/;

/** The page with its headings, lists and labels kept, and its wrapped lines made whole. Not a word is added or changed. */
export function lessonPage(excerpt: string, topic = ""): PageBlock[] {
  const lines = excerpt.replace(/\r\n?/g, "\n").replace(/[ \t]*([•●▪◦])[ \t]*/g, "\n$1 ").split("\n").map((line) => line.replace(/\s+/g, " ").trim())
    .filter((line) => line && !/^page \d+(?: of \d+)?$/i.test(line));
  const blocks: PageBlock[] = [];
  let before = "";
  for (const line of lines) {
    const last = blocks.at(-1), bullet = line.match(/^[•●▪◦]\s*(.*)$/), body = bullet ? bullet[1]! : line, label = body.match(LABEL);
    if (!body) continue;
    const wrapped = !bullet && last && last.kind !== "heading" && !/[.!?:]$/.test(before) && (/^[a-z(,]/.test(line) || (before.length >= 45 && !label));
    if (wrapped) last.text += ` ${line}`;
    else if (!bullet && line.length <= 90 && isHeading(line)) { if (line.toLowerCase() !== topic.trim().toLowerCase()) blocks.push({ kind: "heading", text: line }); }
    else blocks.push({ kind: bullet ? "fact" : "text", ...(label ? { label: label[1]!, text: label[2]! } : { text: body }) });
    before = line;
  }
  return blocks;
}

const whole = ({ label, text }: PageBlock) => label ? `${label}: ${text}` : text;
/** Everything but the headings, one whole thought to a line. */
export const pageText = (blocks: readonly PageBlock[]) => blocks.filter(({ kind }) => kind !== "heading").map(whole).join("\n");

const TERM = /^[A-Za-z][A-Za-z\s-]{2,55}?\s*[—–:]\s+(?=.{12,}$)/;

/** The same question in a child's words. "What does X mean?" loses the "X:" on every answer, which would give it away. */
function plainly(beat: MissionBeat): MissionBeat {
  if (beat.kind !== "choice" && beat.kind !== "boxes") return beat;
  const asksTerm = /^What (?:does "|is the goal)/.test(beat.prompt);
  return {
    // Boxes with one right answer are a choice: letting two be ticked would only trip the child up.
    ...(beat.kind === "boxes" && beat.answers.length === 1 ? { kind: "choice" as const, answer: beat.answers[0]! } : beat),
    prompt: beat.prompt.replace(" according to your guide", "").replace("your guide", "your page"),
    options: !asksTerm ? beat.options : beat.options.map((option) => { const bare = option.replace(TERM, ""); return bare[0]!.toUpperCase() + bare.slice(1); })
  };
}

/** Reading first, then every question the page can carry. Empty when the page says too little to ask about. */
export function lessonSteps(objective: string, excerpt: string): LessonStep[] {
  const page = tapCheck(objective, pageText(lessonPage(excerpt)));
  const beats = page ? missionBeats(objective, page.sentences, page.target) : [];
  if (!page || beats.length !== PHASES.length) return [];
  const extra = supplementalMissionBeats(objective, page.sentences, page.target);
  return beats.flatMap((beat, at) => {
    const here = [beat, ...(at === 0 ? [] : extra.filter((_, index) => index % 3 === at - 1))].filter((item) => at === 0 || item.kind !== "read");
    return here.map((item, question) => ({ phase: PHASES[at]!, question, last: question === here.length - 1, beat: plainly(item) }));
  });
}

/** Where a saved lesson opens. A saved question the page no longer has falls back to the start of its phase. */
export function stepAt(steps: readonly LessonStep[], phase: LearnPhase, question: number): number {
  const exact = steps.findIndex((step) => step.phase === phase && step.question === question);
  return exact >= 0 ? exact : steps.findIndex((step) => step.phase === phase);
}

export function isAnswer(beat: MissionBeat, index: number): boolean {
  if (beat.kind === "choice") return index === beat.answer;
  if (beat.kind === "blank") return beat.options[index] === beat.answer;
  return beat.kind === "boxes" && beat.answers.includes(index);
}

export function beatHit(beat: MissionBeat, picked: readonly number[]): boolean {
  if (beat.kind === "read") return true;
  if (beat.kind === "boxes") return picked.length === beat.answers.length && beat.answers.every((index) => picked.includes(index));
  return isAnswer(beat, picked[0]!);
}

/** What the guide says, as a whole line, so a missing word is shown where it belongs. */
export function guideLine(beat: MissionBeat): string {
  if (beat.kind === "blank") return beat.before + beat.answer + beat.after;
  if (beat.kind === "choice") return beat.options[beat.answer] ?? "";
  return beat.kind === "boxes" ? beat.answers.map((index) => beat.options[index]).filter(Boolean).join(" ") : "";
}

/** The first hint takes one wrong answer away, the child's own if they have one. Null when only two are left. */
export function wrongToCross(beat: MissionBeat, picked: readonly number[], crossed: number | null): number | null {
  if (beat.kind === "read" || crossed !== null) return null;
  const wrong = beat.options.map((_, index) => index).filter((index) => !isAnswer(beat, index));
  return wrong.length > 1 ? wrong.find((index) => picked.includes(index)) ?? wrong[0]! : null;
}

export function lessonFailure(status: number | null): { line: string; fix: "retry" | "bag" } {
  if (status === 422) return { line: "I can't find this one in your files yet. Got a page about it?", fix: "bag" };
  if (status === 409) return { line: "Your pages changed while we were in here. Let's open it again.", fix: "retry" };
  if (status === 401) return { line: "You got signed out. Sign in again and we'll pick this up.", fix: "retry" };
  return { line: "I couldn't open your page just now. Your files are fine.", fix: "retry" };
}

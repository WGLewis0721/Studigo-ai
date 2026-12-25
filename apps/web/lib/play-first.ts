import type { SourceType } from "@studigo/documents";
import { SAMPLE, SAMPLE_LABEL } from "./first-run";
import type { StudyDocument } from "./rooms";

/** The first minute: one answer names a class. Pure, so the screens stay simple. */

export const IDEAS = ["Math", "Science", "History", "Reading", "Spanish", "Geography", "Health", "Something else"] as const;
export type Idea = (typeof IDEAS)[number];

export const NAME_LIMIT = 80;
export const FALLBACK_NAME = "My class";

export type SampleFacts = typeof SAMPLE;
export type FirstStep = "meet" | "ask";
export type BagStatus = "reading" | "ready" | "partial" | "stuck";
export type BagDocument = { id: string; name: string; status: BagStatus };

export const STATUS_WORD: Record<BagStatus, string> = {
  reading: "Reading",
  ready: "Ready",
  partial: "Partly read",
  stuck: "Stuck"
};

/** "chapter-3_study-guide.pdf" as a child would say it: "Chapter 3 study guide". */
export function fileTitle(name: string): string {
  const plain = name.replace(/\.[a-z0-9]{1,5}$/i, "").replace(/[-_]+/g, " ").replace(/\s+/g, " ").trim();
  return plain ? plain[0]!.toUpperCase() + plain.slice(1) : name;
}

export const LINES = {
  meet: "Hi, I'm Studigo. Every class becomes an island, and I know my way around them.",
  ask: "Tap one, or type your own. Either works.",
  askAgain: "A new class. Tap one, or type your own.",
  making: "Lifting your island out of the clouds.",
  failed: "The island did not come up. Your answer is still here, so try again.",
  bagEmpty: "Add a page, a photo or a file. I read every bit before I ask you anything.",
  bagReading: "Reading your notes. Don't let me skip a page.",
  bagReady: "Got it all. Your island has new places on it.",
  bagPartial: "Most of it is in. One part I could not read, so I will be careful with that bit.",
  bagLost: "That file didn't make it up here. Try adding it again.",
  bagKept: "That file didn't come out. Try once more.",
  bagStuck: "I got stuck on one file. Try it again, or add a clearer photo of the page."
} as const;

/** Characters, not code units: an emoji or a letter with a mark is never cut in half. */
function firstCharacters(text: string, count: number): string {
  if (typeof Intl.Segmenter !== "function") return Array.from(text).slice(0, count).join("");
  let out = "";
  let seen = 0;
  for (const { segment } of new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(text)) {
    if (seen === count) break;
    out += segment;
    seen += 1;
  }
  return out;
}

/** Trimmed, single spaces, at most 80 characters. May be empty. */
export function cleanName(text: string): string {
  const flat = text.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim();
  return firstCharacters(flat, NAME_LIMIT).trim();
}

export type ClassFields = { title: string; subject: string; topic: string; objective: string };

/** One answer names the class. Nothing else is asked, so no topic or objective is invented. */
export function classFields(answer: string): ClassFields {
  const name = cleanName(answer) || FALLBACK_NAME;
  return { title: name, subject: name, topic: "", objective: "" };
}

/** The sample is named as one, as the setup already labels it. Its facts come from SAMPLE only. */
export function sampleFields(sample: SampleFacts = SAMPLE): ClassFields {
  return {
    title: `${SAMPLE_LABEL}: ${sample.subject}`,
    subject: sample.subject,
    topic: sample.topic,
    objective: `Understand ${sample.topic}.`
  };
}

/** "Something else" clears the field so the child types their own. */
export function ideaAnswer(idea: Idea): string {
  return idea === "Something else" ? "" : idea;
}

/** Which idea the answer matches. Typed words that match none of them count as "Something else". */
export function pickedIdea(answer: string): Idea | null {
  const said = cleanName(answer);
  if (!said) return null;
  const match = IDEAS.find((idea) => idea !== "Something else" && idea === said);
  return match ?? "Something else";
}

export function startStepFor(firstTime: boolean): "meet" | "ask" {
  return firstTime ? "meet" : "ask";
}

/** The server's words when it says why, plain ones when it does not. */
export function plainProblem(error?: string): string {
  const said = error?.trim();
  return said ? said : LINES.failed;
}

/** A file on its way in. It has a document once it is stored. */
export type BagUpload = { key: string; name: string; documentId?: string; stuck?: boolean };

/** The kind comes from the file's own name. Only a name that says "study guide" is called the teacher's guide. */
export function fileKind(name: string): SourceType {
  if (/study[\s_-]*guide/i.test(name)) return "study_guide";
  if (/work[\s_-]*sheet|home[\s_-]*work/i.test(name)) return "worksheet";
  return /\.pptx$/i.test(name) ? "presentation" : "student_notes";
}

const STATUS: Record<StudyDocument["status"], BagStatus> = { ready: "ready", partial: "partial", failed: "stuck", processing: "reading", queued: "reading", uploaded: "reading" };

/** One row for each file: what the server says about it, or the upload until the server knows it. */
export function bagFiles(documents: ReadonlyArray<Pick<StudyDocument, "id" | "name" | "status">>, uploads: readonly BagUpload[]): BagDocument[] {
  const stuck = new Set(uploads.filter((upload) => upload.stuck).map((upload) => upload.documentId));
  const known = new Set(documents.map((file) => file.id));
  return [
    ...documents.map(({ id, name, status }) => ({ id, name, status: STATUS[status] === "reading" && stuck.has(id) ? "stuck" as const : STATUS[status] })),
    ...uploads.filter((upload) => !upload.documentId || !known.has(upload.documentId)).map(({ key, name, stuck: failed }) => ({ id: key, name, status: failed ? "stuck" as const : "reading" as const }))
  ];
}

/** What he says over the bag: the most important thing about the files right now. */
export function bagLine(documents: ReadonlyArray<Pick<BagDocument, "status">>): string {
  if (documents.length === 0) return LINES.bagEmpty;
  if (documents.some((file) => file.status === "reading")) return LINES.bagReading;
  if (documents.some((file) => file.status === "stuck")) return LINES.bagStuck;
  if (documents.some((file) => file.status === "partial")) return LINES.bagPartial;
  return LINES.bagReady;
}

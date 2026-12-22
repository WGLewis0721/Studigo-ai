import type { SupabaseClient } from "@supabase/supabase-js";
import type { RetrievedChunk } from "@studigo/ai";
import { checkWork, readProblem, type Problem, type ProblemResult } from "@studigo/math";
import type { fetchChunksByIds } from "@/lib/retrieval";
import type { Topic } from "@/lib/rooms";
import { looksLikeProblem, mathSegment } from "./math-segment";

// ---------------------------------------------------------------------------
// Finds the numbered math problems in a student's own pages. It reads the
// stored text under the student's own access rules. No embedding and no model
// call, so "problem 3" always means problem 3.
// ---------------------------------------------------------------------------

export type NumberedLine = { number: number; text: string };
/** How the page was read. A picture was read by OCR, and `doubts` are the characters OCR was not sure of. */
export type PageReading = { picture: boolean; doubts: string[] };
export type MaterialProblem = NumberedLine & PageReading & { read: ProblemResult; chunk: RetrievedChunk };

const NUMBERED = /^\s*(?:(?:problem|question|exercise|no\.?|#)\s*)?(\d{1,3})\s*[.):]\s+(\S.*)$/i;
const NUMBER_ALONE = /^\s*\d{1,3}\s*[.)]\s*$/;
const NEXT_ON_LINE = /\s+(?=(\d{1,3})[.)]\s+\S)/g;

/** Where the next problem starts on the same line. The "3)" in "2(x − 3) + 4" closes a parenthesis, so it is not one. */
function nextStart(body: string, number: number): number | undefined {
  const starts = [...body.matchAll(NEXT_ON_LINE)].filter((candidate) => {
    const before = body.slice(0, candidate.index);
    return Number(candidate[1]) > number && Number(candidate[1]) <= number + 10 && before.split("(").length <= before.split(")").length;
  });
  return (starts.find((candidate) => Number(candidate[1]) === number + 1) ?? starts[0])?.index;
}

/** The numbered items on a page, including several printed on one line. */
export function numberedLines(content: string): NumberedLine[] {
  const found: NumberedLine[] = [];
  const lines = content.split(/\r?\n/);
  for (const [at, raw] of lines.entries()) {
    const under = lines[at + 1]?.trim();
    let rest = NUMBER_ALONE.test(raw) && under && !NUMBERED.test(under) && !NUMBER_ALONE.test(under) ? `${raw.trim()} ${under}` : raw;
    while (rest) {
      const match = rest.match(NUMBERED);
      if (!match) break;
      const number = Number(match[1]);
      const body = match[2]!;
      const cut = nextStart(body, number);
      found.push({ number, text: body.slice(0, cut).trim() });
      rest = cut === undefined ? "" : body.slice(cut).trim();
    }
  }
  return found;
}

const DOUBT = /(\d|\p{L}|[^\s\w])?\s*\[\?\]/gu;

/** OCR puts [?] after a character it is not sure of. This takes the marks out and says which characters they were on. */
export function takeDoubts(text: string): { text: string; doubts: string[] } {
  const doubts = [...text.matchAll(DOUBT)].map((match) => match[1]).filter((mark): mark is string => mark !== undefined);
  return { text: text.replace(DOUBT, "$1"), doubts: [...new Set(doubts)] };
}

/** Reads printed text as a problem. Text from a page gets the engine's stricter checks. */
export function readPrinted(text: string): ProblemResult {
  return readProblem(mathSegment(text) ?? text, { source: "recognized" });
}

/** "3. x = 2" in an answer key is an answer, not a problem to solve. */
const isAnswer = (read: ProblemResult): boolean => read.status === "ok" && checkWork(read.problem, [read.problem.text]).solved;

/** Does this topic teach this type of problem? Work is only credited to a topic that does. */
export function topicForProblem(topics: Topic[], problem: Problem): Topic | undefined {
  const pattern =
    problem.kind === "equation"
      ? /\b(equations?|unknowns?|solv(?:e|ing) for|linear)\b/i
      : problem.kind === "simplify"
        ? /\b(expressions?|like terms|distribut\w+)\b/i
        : /\d\s*\/\s*\d/.test(problem.text)
          ? /\b(fractions?|mixed numbers?|denominators?)\b/i
          : /\d\.\d/.test(problem.text)
            ? /\bdecimals?\b/i
            : /\b(order of operations|pemdas|arithmetic|integers?|whole numbers?|addition|subtraction|multiplication|division)\b/i;
  return topics.find((topic) => pattern.test([topic.title, topic.objective ?? "", ...topic.key_terms].join(" ")));
}

export type MaterialReader = {
  /** Printed copies of problem `number`, one per different problem. */
  byNumber(number: number): Promise<MaterialProblem[]>;
  /** The next problem to work on: after `after` on the same document, or the first one in the room. */
  next(args: { after?: { documentId: string; chunkId: string; number: number }; accept: (read: ProblemResult) => boolean }): Promise<MaterialProblem | null>;
  /** Every numbered problem in the room that the engine can read, in reading order. */
  all(): Promise<Array<MaterialProblem & { read: Extract<ProblemResult, { status: "ok" }> }>>;
  /** A sentence from the student's own pages, with its page. */
  sentence(wanted: { keyword: string; find: RegExp }): Promise<{ text: string; chunk: RetrievedChunk } | null>;
};

const PAGE = 60;
const ANY_PROBLEM = "(^|[\\n\\s])\\d{1,3}\\s*[.):]\\s.*[=+×÷*]";
type PageChunk = { chunk: RetrievedChunk; picture: boolean };

export function materialReader(args: { supabase: SupabaseClient; roomId: string; fetchChunks: typeof fetchChunksByIds }): MaterialReader {
  const { supabase, roomId } = args;

  /** Chunks of the published copy of each document that match a Postgres pattern, in reading order. */
  const matching = async (pattern: string): Promise<PageChunk[]> => {
    const { data, error } = await supabase
      .from("document_chunks")
      .select("id, document_id, revision, chunk_index, ocr:metadata->ocr")
      .eq("room_id", roomId)
      .filter("content", "imatch", pattern)
      .order("document_id")
      .order("chunk_index")
      .limit(PAGE);
    if (error) throw new Error(`Could not search the room's pages: ${error.message}`);
    const rows = (data ?? []) as unknown as Array<{ id: string; document_id: string; revision: number | null; ocr?: unknown }>;
    if (!rows.length) return [];
    const { data: documents, error: documentError } = await supabase
      .from("documents")
      .select("id, active_revision")
      .in("id", [...new Set(rows.map((row) => row.document_id))])
      .eq("room_id", roomId);
    if (documentError) throw new Error(`Could not check the room's documents: ${documentError.message}`);
    const active = new Map(((documents ?? []) as Array<{ id: string; active_revision: number | null }>).map((row) => [row.id, row.active_revision]));
    const published = rows.filter((row) => active.has(row.document_id) && (row.revision ?? 1) === (active.get(row.document_id) ?? 1));
    const pictures = new Set(published.filter((row) => row.ocr === true).map((row) => row.id));
    const chunks = await args.fetchChunks(supabase, roomId, published.map((row) => row.id));
    return chunks.map((chunk) => ({ chunk, picture: pictures.has(chunk.id) }));
  };

  const problemsIn = (chunks: PageChunk[]): MaterialProblem[] =>
    chunks.flatMap(({ chunk, picture }) => {
      const lines = numberedLines(chunk.content).map((line) => ({ ...line, doubts: [], ...(picture ? takeDoubts(line.text) : {}) }));
      const mathPage = lines.some((line) => looksLikeProblem(line.text));
      return lines
        // On a page of math, a numbered line nobody could read is a problem too. The student can type it.
        .filter((line) => looksLikeProblem(line.text) || (picture && mathPage && /^\[illegible\]$/i.test(line.text)))
        .map((line) => ({ ...line, picture, read: readPrinted(line.text), chunk }))
        .filter((problem) => !isAnswer(problem.read));
    });

  return {
    async byNumber(number) {
      const seen = new Set<string>();
      return problemsIn(await matching(`(^|[\\n\\s#])${number}\\s*[.):]\\s`)).filter((problem) => {
        const key = problem.read.status === "ok" ? problem.read.problem.text : problem.text;
        if (problem.number !== number || seen.has(key)) return false;
        seen.add(key);
        return true;
      });
    },
    async next({ after, accept }) {
      const all = problemsIn(await matching(ANY_PROBLEM));
      if (!after) return all.find((problem) => accept(problem.read)) ?? null;
      const here = all.filter((problem) => problem.chunk.documentId === after.documentId);
      const at = here.findIndex((problem) => problem.chunk.id === after.chunkId && problem.number === after.number);
      return here.slice(at + 1).find((problem) => accept(problem.read)) ?? null;
    },
    async all() {
      return problemsIn(await matching(ANY_PROBLEM)).filter((problem): problem is MaterialProblem & { read: Extract<ProblemResult, { status: "ok" }> } => problem.read.status === "ok");
    },
    async sentence({ keyword, find }) {
      for (const { chunk } of await matching(`\\m${keyword}`)) {
        const text = chunk.content.split(/\r?\n/).map((line) => line.trim()).find((line) => line.length <= 160 && find.test(line));
        if (text) return { text, chunk };
      }
      return null;
    }
  };
}

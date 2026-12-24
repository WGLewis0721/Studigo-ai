import { readFileSync } from "node:fs";
import { PDFDocument, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";
import {
  answerLetter,
  cleanText,
  formatPackDate,
  kindLabel,
  sessionKindLabel,
  type PackQuestion,
  type PackTopic,
  type StudyPack
} from "./study-pack";

export type PackPageFormat = "letter" | "a4";
export type Tone = "ink" | "accent" | "muted" | "line";

export type DrawOp =
  | { type: "text"; x: number; baseline: number; size: number; text: string; tone: Tone }
  | { type: "rule"; x: number; y: number; length: number; tone: Tone }
  | { type: "box"; x: number; y: number; size: number };

export type DrawPage = { number: number; ops: DrawOp[] };

export type TextMetrics = {
  width(text: string, size: number): number;
  supports(char: string): boolean;
};

const MARGIN = 54;
const HEADER_BASELINE = 40;
const CONTENT_TOP = 76;
const BOTTOM = 64;
const FOOTER_BASELINE = 28;
const INDENT = 22;
const BULLET_INDENT = 16;
const LABEL_SIZE = 9;

const PAGE_BOXES = {
  letter: { width: 612, height: 792 },
  a4: { width: 595.28, height: 841.89 }
} as const;

const COLORS = {
  ink: rgb(0.1, 0.13, 0.14),
  accent: rgb(0.04, 0.42, 0.44),
  muted: rgb(0.31, 0.35, 0.36),
  line: rgb(0.72, 0.76, 0.77)
};

const CONTROL = /[\p{Cc}\p{Cf}\p{Co}\p{Cn}\p{Cs}]/u;

/** Keeps only characters the font can draw. Others become "?", so an odd symbol never breaks the file. */
export function drawable(text: string, supports: (char: string) => boolean): string {
  let out = "";
  for (const char of cleanText(text)) {
    if (char === " ") out += char;
    else if (CONTROL.test(char)) continue;
    else out += supports(char) ? char : "?";
  }
  return out;
}

function fitLine(text: string, size: number, maxWidth: number, metrics: TextMetrics): string {
  const chars = Array.from(text);
  while (chars.length && metrics.width(chars.join(""), size) > maxWidth) chars.pop();
  return chars.join("");
}

/** Word wrap. A word wider than the line is broken by character, so nothing runs past the margin. */
export function wrapText(text: string, size: number, maxWidth: number, metrics: TextMetrics): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(" ").filter(Boolean)) {
    const candidate = line ? `${line} ${word}` : word;
    if (metrics.width(candidate, size) <= maxWidth) {
      line = candidate;
      continue;
    }
    if (line) lines.push(line);
    line = "";
    let piece = "";
    for (const char of Array.from(word)) {
      if (!piece || metrics.width(piece + char, size) <= maxWidth) {
        piece += char;
      } else {
        lines.push(piece);
        piece = char;
      }
    }
    line = piece;
  }
  if (line) lines.push(line);
  return lines.length ? lines : [""];
}

type ParagraphOptions = {
  x?: number;
  size: number;
  leading: number;
  tone: Tone;
  bullet?: boolean;
  label?: string | null;
};

class Flow {
  readonly pages: DrawPage[] = [];
  private page: DrawPage = { number: 0, ops: [] };
  private cursor = 0;

  constructor(
    private readonly width: number,
    private readonly height: number,
    private readonly metrics: TextMetrics,
    private readonly runningTitle: string
  ) {}

  get contentWidth(): number {
    return this.width - MARGIN * 2;
  }

  get bodyRight(): number {
    return this.width - MARGIN;
  }

  get y(): number {
    return this.cursor;
  }

  newPage(withHeader: boolean): void {
    this.page = { number: this.pages.length + 1, ops: [] };
    this.pages.push(this.page);
    this.cursor = this.height - CONTENT_TOP;
    if (!withHeader) return;
    const title = fitLine(this.runningTitle, LABEL_SIZE, this.contentWidth * 0.8, this.metrics);
    this.page.ops.push({ type: "text", x: MARGIN, baseline: this.height - HEADER_BASELINE, size: LABEL_SIZE, text: title, tone: "muted" });
    this.page.ops.push({ type: "rule", x: MARGIN, y: this.height - HEADER_BASELINE - 8, length: this.contentWidth, tone: "accent" });
  }

  /** Starts a new page when `needed` points of height will not fit above the bottom band. */
  ensure(needed: number): void {
    if (this.cursor - needed < BOTTOM) this.newPage(true);
  }

  /** Wrapped lines from one x. A label, when given, sits right-aligned on the first line's baseline. */
  paragraph(raw: string, options: ParagraphOptions): void {
    const text = drawable(raw, (char) => this.metrics.supports(char));
    const x = options.x ?? (options.bullet ? MARGIN + BULLET_INDENT : MARGIN);
    const label = options.label ? drawable(options.label, (char) => this.metrics.supports(char)) : null;
    const reserve = label ? this.metrics.width(label, LABEL_SIZE) + 12 : 0;
    const available = this.bodyRight - x - reserve;
    const lines = wrapText(text, options.size, available, this.metrics);
    lines.forEach((line, index) => {
      this.ensure(options.leading);
      const baseline = this.cursor - options.size;
      if (index === 0 && options.bullet) {
        this.page.ops.push({ type: "text", x: MARGIN, baseline, size: options.size, text: "•", tone: "accent" });
      }
      if (index === 0 && label) {
        this.page.ops.push({ type: "text", x: this.bodyRight - this.metrics.width(label, LABEL_SIZE), baseline, size: LABEL_SIZE, text: label, tone: "muted" });
      }
      this.page.ops.push({ type: "text", x, baseline, size: options.size, text: line, tone: options.tone });
      this.cursor -= options.leading;
    });
  }

  gap(points: number): void {
    this.cursor -= points;
  }

  checkbox(baseline: number): void {
    this.page.ops.push({ type: "box", x: MARGIN, y: baseline - 1, size: 11 });
  }

  writeLines(count: number, indent: number): void {
    for (let index = 0; index < count; index += 1) {
      this.ensure(30);
      this.page.ops.push({ type: "rule", x: MARGIN + indent, y: this.cursor - 22, length: this.bodyRight - MARGIN - indent, tone: "line" });
      this.cursor -= 30;
    }
  }

  finish(): DrawPage[] {
    const total = this.pages.length;
    for (const page of this.pages) {
      const label = `Page ${page.number} of ${total}`;
      const width = this.metrics.width(label, 10);
      page.ops.push({ type: "text", x: (this.width - width) / 2, baseline: FOOTER_BASELINE, size: 10, text: label, tone: "muted" });
    }
    return this.pages;
  }
}

function drawCover(flow: Flow, pack: StudyPack): void {
  flow.newPage(false);
  flow.paragraph(pack.classTitle, { size: 28, leading: 34, tone: "ink" });
  flow.gap(4);
  if (pack.subject) flow.paragraph(pack.subject, { size: 13, leading: 20, tone: "muted" });
  flow.gap(6);
  const test = formatPackDate(pack.testDate, true);
  flow.paragraph(test ? `Test: ${test}` : "No test date yet, so there is no plan.", { size: 15, leading: 22, tone: test ? "accent" : "muted" });
  const made = /^\d{4}-\d{2}-\d{2}/.test(pack.createdAt) ? formatPackDate(pack.createdAt.slice(0, 10)) : null;
  flow.paragraph(made ? `Made from your own class files on ${made}.` : "Made from your own class files.", { size: 11, leading: 16, tone: "muted" });
  flow.gap(16);

  flow.ensure(60);
  flow.paragraph("Sessions", { size: 18, leading: 26, tone: "ink" });
  if (!pack.sessions.length) {
    flow.paragraph("No sessions yet. Add a test date to the class to build a plan.", { size: 12, leading: 17, tone: "muted" });
  }
  for (const session of pack.sessions) {
    flow.ensure(56);
    const date = formatPackDate(session.date, true) ?? session.date;
    flow.checkbox(flow.y - 14);
    flow.paragraph(`${date}, ${session.minutes} minutes`, { x: MARGIN + INDENT, size: 14, leading: 20, tone: "ink" });
    for (const step of session.steps) {
      flow.paragraph(`${sessionKindLabel(step.kind)}: ${step.title} (${step.minutes} min)`, {
        x: MARGIN + INDENT, size: 12, leading: 17, tone: "muted"
      });
    }
    flow.gap(8);
  }

  if (pack.misses.length) {
    flow.ensure(60);
    flow.gap(6);
    flow.paragraph("Not in these days", { size: 16, leading: 24, tone: "ink" });
    const titles = pack.misses.map((miss) => miss.title).join(", ");
    flow.paragraph(`These topics did not fit into the days you chose: ${titles}.`, { size: 12, leading: 17, tone: "muted" });
  }
}

function pageLabel(page: number | null): string | null {
  return page === null ? null : `Page ${page}`;
}

function drawFacts(flow: Flow, topic: PackTopic): void {
  if (topic.facts.length) {
    flow.ensure(60);
    flow.paragraph("Facts from your files", { size: 12, leading: 20, tone: "accent" });
    for (const fact of topic.facts) {
      flow.paragraph(fact.text, { size: 12, leading: 16, tone: "ink", bullet: true, label: pageLabel(fact.page) });
    }
  }
  if (topic.terms.length) {
    flow.ensure(60);
    flow.gap(4);
    flow.paragraph("Key terms", { size: 12, leading: 20, tone: "accent" });
    for (const term of topic.terms) {
      flow.ensure(36);
      flow.paragraph(term.term, { size: 12, leading: 17, tone: "accent", label: pageLabel(term.page) });
      flow.paragraph(term.definition, { x: MARGIN + INDENT, size: 12, leading: 16, tone: "ink" });
      flow.gap(4);
    }
  }
}

function drawQuestion(flow: Flow, question: PackQuestion, number: number): void {
  flow.ensure(70);
  flow.paragraph(kindLabel(question.kind), { size: 9, leading: 14, tone: "muted" });
  flow.paragraph(`${number}.  ${question.prompt}`, { size: 12, leading: 17, tone: "ink" });
  if (question.correctIndex !== null) {
    question.choices.forEach((choice, index) => {
      flow.paragraph(`${answerLetter(index)}.  ${choice}`, { x: MARGIN + INDENT, size: 12, leading: 17, tone: "ink" });
    });
    flow.paragraph("Circle the letter, or write it here:", { x: MARGIN + INDENT, size: 10, leading: 14, tone: "muted" });
    flow.writeLines(1, INDENT);
  } else {
    flow.paragraph("Write your answer here:", { x: MARGIN + INDENT, size: 10, leading: 14, tone: "muted" });
    flow.writeLines(3, INDENT);
  }
  if (question.pages.length) {
    flow.paragraph(`From page ${question.pages.join(", ")} of your files`, { x: MARGIN + INDENT, size: 9, leading: 14, tone: "muted" });
  }
  flow.gap(10);
}

function drawTopic(flow: Flow, topic: PackTopic, number: number): void {
  flow.ensure(80);
  flow.paragraph(`Topic ${number}`, { size: 10, leading: 14, tone: "muted" });
  flow.paragraph(topic.title, { size: 22, leading: 28, tone: "ink" });
  if (topic.objective) flow.paragraph(topic.objective, { size: 12, leading: 17, tone: "muted" });
  if (topic.status === "not_ready") {
    flow.ensure(60);
    flow.gap(4);
    flow.paragraph("Not ready yet", { size: 14, leading: 22, tone: "accent" });
    flow.paragraph("Studigo has no ready facts, terms or questions for this topic yet.", { size: 12, leading: 17, tone: "muted" });
  } else {
    drawFacts(flow, topic);
    if (topic.questions.length) {
      flow.ensure(60);
      flow.gap(6);
      flow.paragraph("Practice questions", { size: 12, leading: 20, tone: "accent" });
      topic.questions.forEach((question, index) => drawQuestion(flow, question, index + 1));
    }
  }
  flow.gap(16);
}

function drawAnswers(flow: Flow, topics: PackTopic[]): void {
  const withQuestions = topics.filter((topic) => topic.questions.length > 0);
  if (!withQuestions.length) return;
  flow.newPage(true);
  flow.paragraph("Answer key", { size: 24, leading: 32, tone: "ink" });
  flow.paragraph("Keep these pages back until the practice is done. Each answer names the page of your file it came from.", {
    size: 12, leading: 17, tone: "muted"
  });
  flow.gap(10);
  for (const topic of withQuestions) {
    flow.ensure(60);
    flow.paragraph(topic.title, { size: 16, leading: 24, tone: "accent" });
    topic.questions.forEach((question, index) => {
      const answer = question.correctIndex === null
        ? question.answer
        : `${answerLetter(question.correctIndex)}. ${question.answer}`;
      flow.paragraph(`${index + 1}.  ${question.prompt}`, { size: 12, leading: 17, tone: "ink" });
      flow.paragraph(`Answer: ${answer}`, { x: MARGIN + INDENT, size: 12, leading: 17, tone: "ink" });
      if (question.explanation) {
        flow.paragraph(`Why: ${question.explanation}`, { x: MARGIN + INDENT, size: 12, leading: 17, tone: "muted" });
      }
      if (question.pages.length) {
        flow.paragraph(`From page ${question.pages.join(", ")} of your files`, { x: MARGIN + INDENT, size: 9, leading: 14, tone: "muted" });
      }
      flow.gap(8);
    });
    flow.gap(8);
  }
}

/** Pure layout. Every text, rule and box is placed inside the margins, and each topic heading starts where its text does. */
export function layoutStudyPack(
  pack: StudyPack,
  options: { width: number; height: number; metrics: TextMetrics }
): DrawPage[] {
  const flow = new Flow(options.width, options.height, options.metrics, pack.classTitle);
  drawCover(flow, pack);
  pack.topics.forEach((topic, index) => drawTopic(flow, topic, index + 1));
  drawAnswers(flow, pack.topics);
  return flow.finish();
}

const FONT_FILE = new URL("./fonts/DejaVuSans.ttf", import.meta.url);

export async function buildStudyPackPdf(pack: StudyPack, options: { page?: PackPageFormat } = {}): Promise<Uint8Array> {
  const bytes = readFileSync(FONT_FILE);
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  const font: PDFFont = await doc.embedFont(bytes, { subset: true });
  const glyphs = fontkit.create(bytes) as unknown as { glyphForCodePoint(code: number): { id: number } };
  const metrics: TextMetrics = {
    width: (text, size) => font.widthOfTextAtSize(text, size),
    supports: (char) => glyphs.glyphForCodePoint(char.codePointAt(0) ?? 0).id !== 0
  };
  const box = PAGE_BOXES[options.page ?? "letter"];
  const pages = layoutStudyPack(pack, { width: box.width, height: box.height, metrics });
  for (const page of pages) {
    const sheet = doc.addPage([box.width, box.height]);
    for (const op of page.ops) drawOp(sheet, op, font);
  }
  doc.setTitle(pack.classTitle);
  return doc.save();
}

function drawOp(sheet: PDFPage, op: DrawOp, font: PDFFont): void {
  if (op.type === "text") {
    sheet.drawText(op.text, { x: op.x, y: op.baseline, size: op.size, font, color: COLORS[op.tone] });
  } else if (op.type === "rule") {
    sheet.drawLine({ start: { x: op.x, y: op.y }, end: { x: op.x + op.length, y: op.y }, thickness: 0.8, color: COLORS[op.tone] });
  } else {
    sheet.drawRectangle({ x: op.x, y: op.y, width: op.size, height: op.size, borderColor: COLORS.ink, borderWidth: 1 });
  }
}

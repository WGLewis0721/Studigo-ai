import JSZip from "jszip";
import mammoth from "mammoth";
import { PDFDocument } from "pdf-lib";
import { mayStack, rebuildMath, type Rule, type TextItem } from "./math-layout";
import { isMathLine } from "./math-lines";
import { writePower, writeWordNumbers } from "./office-lists";
import { replaceElements, writeOfficeMath } from "./office-math";
import { writeRow } from "./table-rows";
import type { ExtractedPage, ExtractionResult, ReadingOptions } from "./types";

/**
 * Below this many characters a PDF page is treated as image-only, which means
 * the text layer is missing and the page needs OCR to be studiable.
 */
export const OCR_TEXT_THRESHOLD = 90;

export function normalizeText(input: string) {
  return input
    .replace(/\r\n?/g, "\n")
    .replace(/ /g, " ")
    // Words split across a line break by hyphenation.
    .replace(/([A-Za-z])-\n([a-z])/g, "$1$2")
    .replace(/[ \t]+/g, " ")
    .replace(/ ?\n ?/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** Equation fonts use their own letters and digits: "𝑥" is an x. */
const plainLetters = (text: string) => text.replace(/[\u{1D400}-\u{1D7FF}]/gu, (letter) => letter.normalize("NFKC"));

export async function extractPdf(buffer: ArrayBuffer, options: ReadingOptions = {}): Promise<ExtractionResult> {
  const { extractText, getDocumentProxy, getResolvedPDFJS } = await import("unpdf");
  // unpdf/PDF.js may transfer its input to a worker, detaching that ArrayBuffer.
  // OCR must retain the original bytes to isolate scanned pages afterward.
  const pdf = await getDocumentProxy(new Uint8Array(buffer.slice(0)));
  const { totalPages, text } = await extractText(pdf, { mergePages: false });
  const { OPS } = await getResolvedPDFJS();
  const pages: ExtractedPage[] = [];
  for (const [index, raw] of (text as string[]).entries()) {
    if (!options.math) {
      pages.push({ pageNumber: index + 1, text: normalizeText(raw ?? ""), rawText: raw ?? "" });
      continue;
    }
    const page = await pdf.getPage(index + 1);
    const layout = await readLayout(page, raw ?? "", OPS).catch(() => null);
    page.cleanup();
    pages.push({
      pageNumber: index + 1,
      text: normalizeText(plainLetters(layout?.text ?? raw ?? "")),
      rawText: raw ?? "",
      ...(layout?.text ? { rebuiltMath: true } : {}),
      ...(layout?.hasPictures === undefined ? {} : { hasPictures: layout.hasPictures })
    });
  }

  return {
    pages,
    pageCount: totalPages ?? pages.length,
    pageLabel: "page",
    ocrPageCount: 0
  };
}

type PdfPage = {
  getTextContent(): Promise<{ items: unknown[] }>;
  getOperatorList(): Promise<{ fnArray: number[]; argsArray: unknown[] }>;
  cleanup(): unknown;
};

/**
 * The page's text with its fractions and exponents put back together, or null
 * when it has none. Reading a page's drawing decodes its pictures, so that only
 * happens when the page could hold a fraction or has little text of its own.
 */
async function readLayout(page: PdfPage, raw: string, OPS: Record<string, number>): Promise<{ text: string | null; hasPictures?: boolean }> {
  if (!/\d/.test(raw)) return { text: null };
  const items = ((await page.getTextContent()).items as Array<{ str?: string; transform: number[]; width: number; height: number; hasEOL: boolean }>)
    .filter((item) => typeof item.str === "string")
    .map((item): TextItem => ({ str: item.str!, x: item.transform[4]!, y: item.transform[5]!, width: item.width, height: item.height, hasEOL: item.hasEOL }));
  if (compactLength(raw) >= OCR_TEXT_THRESHOLD && !mayStack(items)) return { text: rebuildMath(items, []) };
  const drawing = await page.getOperatorList();
  return { text: rebuildMath(items, thinRules(drawing, OPS)), hasPictures: hasPictures(drawing, OPS) };
}

/** Images, or enough filled shapes that they could be letters drawn as outlines. */
function hasPictures(list: { fnArray: number[]; argsArray: unknown[] }, OPS: Record<string, number>): boolean {
  const images = new Set([OPS.paintImageXObject, OPS.paintInlineImageXObject, OPS.paintImageMaskXObject, OPS.paintImageXObjectRepeat, OPS.paintImageMaskXObjectGroup, OPS.paintInlineImageXObjectGroup]);
  let filled = 0;
  return list.fnArray.some((operation, index) => {
    if (images.has(operation)) return true;
    const paint = operation === OPS.constructPath ? (list.argsArray[index] as unknown[] | null)?.[0] : null;
    return (paint === OPS.fill || paint === OPS.eoFill) && (filled += 1) >= 40;
  });
}

/** The thin straight strokes on a page: fraction bars, underlines and table lines. */
function thinRules(list: { fnArray: number[]; argsArray: unknown[] }, OPS: Record<string, number>): Rule[] {
  const rules: Rule[] = [];
  const stack: number[][] = [];
  let matrix = [1, 0, 0, 1, 0, 0];
  list.fnArray.forEach((operation, index) => {
    const args = list.argsArray[index] as unknown[] | null;
    if (operation === OPS.save) stack.push(matrix);
    else if (operation === OPS.restore) matrix = stack.pop() ?? [1, 0, 0, 1, 0, 0];
    else if (operation === OPS.transform && args) {
      const [a, b, c, d, e, f] = matrix as [number, number, number, number, number, number];
      const [g, h, i, j, k, l] = args as [number, number, number, number, number, number];
      matrix = [a * g + c * h, b * g + d * h, a * i + c * j, b * i + d * j, a * k + c * l + e, b * k + d * l + f];
    } else if (operation === OPS.constructPath && args?.[2]) {
      const [a, b, c, d, e, f] = matrix as [number, number, number, number, number, number];
      const [left, bottom, right, top] = Array.from(args[2] as ArrayLike<number>) as [number, number, number, number];
      const xs = [a * left + c * bottom + e, a * right + c * top + e];
      const ys = [b * left + d * bottom + f, b * right + d * top + f];
      const rule = { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
      if (rule.y1 - rule.y0 < 2.5 || rule.x1 - rule.x0 < 2.5) rules.push(rule);
    }
  });
  return rules;
}

export type PdfPageQualityIssue = "missing_text" | "replacement_glyphs" | "low_character_density" | "fused_words" | "spaced_letters";

/**
 * Deterministic suspicion only: OCR must still return readable page text.
 * The word checks are made for prose, so lines of math are left out of them.
 */
export function pdfPageQualityIssues(page: ExtractedPage, options: ReadingOptions = {}): PdfPageQualityIssue[] {
  const lines = page.text.split("\n");
  const hasMath = options.math === true && lines.some(isMathLine);
  const prose = hasMath ? lines.filter((line) => !isMathLine(line)).join("\n") : page.text;
  const issues: PdfPageQualityIssue[] = [];
  if (options.math && page.ocr) {
    // OCR has already looked at the picture. Short is fine. Blank or mostly unreadable is not.
    const readable = (page.text.replace(/\[illegible\]/gi, " ").match(/[\p{L}\p{N}]+/gu) ?? []).length;
    if (!readable || (page.text.match(/\[illegible\]/gi) ?? []).length > readable) return ["missing_text"];
  } else if (compactLength(page.text) < OCR_TEXT_THRESHOLD && !(hasMath && page.hasPictures === false)) {
    return ["missing_text"];
  }
  if ((page.text.match(/[\uFFFD\u25A0\u25A1]/g) ?? []).length >= 2) issues.push("replacement_glyphs");
  if (compactLength(prose) < OCR_TEXT_THRESHOLD) return issues;
  const readableCount = (prose.match(/[\p{L}\p{N}]/gu) ?? []).length;
  if (readableCount / compactLength(prose) < 0.45) issues.push("low_character_density");
  const words = prose.match(/[\p{L}]{2,}/gu) ?? [];
  if (readableCount >= 120 && (words.some((word) => word.length >= 32) || words.length < 8)) issues.push("fused_words");
  if (/(?:\b[\p{L}]\s+){8,}[\p{L}]\b/gu.test(prose)) issues.push("spaced_letters");
  return issues;
}

const compactLength = (text: string) => text.replace(/\s/g, "").length;

/** Quality-only OCR stays opt-in until its provider-spend admission is accepted. */
export function pagesNeedingOcr(result: ExtractionResult, options: { includeQuality?: boolean } & ReadingOptions = {}) {
  return result.pages
    .filter((page) => {
      const issues = pdfPageQualityIssues(page, options);
      return options.includeQuality === true ? issues.length > 0 : issues.includes("missing_text");
    })
    .map((page) => page.pageNumber);
}

/** OCR replaces a suspect layer; it is never concatenated with corrupt words. */
export function pageWithOcrTranscription(page: ExtractedPage, transcription: string): ExtractedPage {
  const text = normalizeText(transcription);
  if (!text) throw new Error("OCR returned no readable text");
  return { ...page, text, ocr: true };
}

/** Isolates one page as its own small PDF so it can be sent to an OCR model. */
export async function extractSinglePagePdf(
  buffer: ArrayBuffer,
  pageNumber: number
): Promise<Uint8Array> {
  const source = await PDFDocument.load(buffer, { ignoreEncryption: true });
  const target = await PDFDocument.create();
  const [copied] = await target.copyPages(source, [pageNumber - 1]);
  target.addPage(copied);
  return target.save();
}

export async function extractDocx(buffer: ArrayBuffer, options: ReadingOptions = {}): Promise<ExtractionResult> {
  const { value } = await mammoth.convertToHtml({ buffer: options.math ? await docxWithWrittenMath(buffer) : Buffer.from(buffer) });
  const text = normalizeText(options.math ? plainLetters(mathHtmlToStudyText(value)) : htmlToStudyText(value));
  const pages = splitIntoSections(text).map((section, index) => ({
    pageNumber: index + 1,
    text: section
  }));

  return {
    pages: pages.length ? pages : [{ pageNumber: 1, text }],
    pageCount: Math.max(1, pages.length),
    pageLabel: "section",
    ocrPageCount: 0
  };
}

/** The document with its equations and problem numbers written as text, which is all the reader keeps. */
async function docxWithWrittenMath(buffer: ArrayBuffer): Promise<Buffer> {
  const zip = await JSZip.loadAsync(buffer);
  const part = async (name: string) => (await zip.file(`word/${name}.xml`)?.async("string")) ?? "";
  const xml = await part("document");
  const numbering = await part("numbering");
  const written = writeOfficeMath(numbering ? writeWordNumbers(xml, numbering, await part("styles")) : xml, (text) => `<w:r><w:t xml:space="preserve">${text}</w:t></w:r>`);
  if (written === xml) return Buffer.from(buffer);
  zip.file("word/document.xml", written);
  return zip.generateAsync({ type: "nodebuffer" });
}

export async function extractPptx(buffer: ArrayBuffer, options: ReadingOptions = {}): Promise<ExtractionResult> {
  const read = options.math ? (xml: string) => plainLetters(mathXmlToText(xml)) : xmlToText;
  const zip = await JSZip.loadAsync(buffer);
  const slideFiles = Object.keys(zip.files)
    .filter((name) => /^ppt\/slides\/slide\d+\.xml$/.test(name))
    .sort((a, b) => slideNumber(a) - slideNumber(b));

  const pages: ExtractedPage[] = [];
  for (const name of slideFiles) {
    const xml = await zip.files[name].async("string");
    const notesName = name.replace("ppt/slides/", "ppt/notesSlides/").replace("slide", "notesSlide");
    const notesXml = zip.files[notesName] ? await zip.files[notesName].async("string") : "";
    const body = [read(xml), notesXml ? `Speaker notes: ${read(notesXml)}` : ""]
      .filter(Boolean)
      .join("\n\n");

    pages.push({ pageNumber: slideNumber(name), text: normalizeText(body) });
  }

  return { pages, pageCount: pages.length, pageLabel: "slide", ocrPageCount: 0 };
}

export function extractPlainText(text: string, options: ReadingOptions = {}): ExtractionResult {
  const normalized = normalizeText(options.math ? plainLetters(text) : text);
  const pages = splitIntoSections(normalized).map((section, index) => ({
    pageNumber: index + 1,
    text: section
  }));

  return {
    pages: pages.length ? pages : [{ pageNumber: 1, text: normalized }],
    pageCount: Math.max(1, pages.length),
    pageLabel: "section",
    ocrPageCount: 0
  };
}

function slideNumber(name: string) {
  return Number(name.match(/(\d+)\.xml$/)?.[1] ?? 0);
}

/** Pulls the run text out of an OOXML part without a full XML parser. */
function xmlToText(xml: string) {
  return xml.split(/<a:p[ >]/).slice(1)
    .map((paragraph) => [...paragraph.matchAll(/<a:t[^>]*>([\s\S]*?)<\/a:t>/g)].map((match) => decodeXmlEntities(match[1]!)).join("").trim())
    .filter(Boolean)
    .join("\n");
}

/** The same text with equations, powers, automatic numbers and tables written out. */
function mathXmlToText(xml: string) {
  // Slides keep a second copy of each equation for older versions of PowerPoint.
  const once = replaceElements(xml, "mc:AlternateContent", (block) => {
    const [choice, fallback] = block.split("<mc:Fallback");
    return fallback !== undefined && /<[am]:t[\s>]/.test(choice!) ? choice! : block;
  });
  const written = writeOfficeMath(once, (text) => `<a:r><a:t>${text}</a:t></a:r>`);
  const rows = replaceElements(written, "a:tr", (row) => {
    const cells: string[][] = [];
    replaceElements(row, "a:tc", (cell) => (cells.push(textBoxLines(cell)), cell));
    return writeRow(cells).split("\n").map((line) => `<p:txBody><a:p><a:r><a:t>${escapeXml(line)}</a:t></a:r></a:p>`).join("");
  });
  return rows.split(/<p:txBody[ >]/).flatMap(textBoxLines).join("\n");
}

/** The paragraphs of one text box. Numbers start over in each box. */
function textBoxLines(box: string): string[] {
  let number = 0;
  return box.split(/<a:p[ >]/).slice(1).map((paragraph) => {
    const text = [...paragraph.matchAll(/(?:<a:rPr\b([^>]*)>(?:(?!<a:t[ >])[\s\S])*?)?<a:t[^>]*>([\s\S]*?)<\/a:t>/g)].reduce((line, [, look, words]) => {
      const run = decodeXmlEntities(words!);
      return line + (/\bbaseline="[1-9]/.test(look ?? "") ? writePower(line, run) : run);
    }, "").trim();
    const auto = paragraph.match(/<a:buAutoNum\b[^>]*type="arabic(?:Period|ParenR|ParenBoth|Plain)"[^>]*>/)?.[0];
    if (!text) return "";
    number = auto ? (number ? number + 1 : Number(auto.match(/startAt="(\d+)"/)?.[1] ?? 1)) : 0;
    return auto ? `${number}. ${text}` : text;
  }).filter(Boolean);
}

const escapeXml = (value: string) => value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

function decodeXmlEntities(value: string) {
  return value
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&");
}

/** Keeps DOCX structure that matters for studying: headings, lists, tables. */
function htmlToStudyText(html: string): string {
  return html
    .replace(/<h([1-6])[^>]*>/g, (_match, level: string) => `\n\n${"#".repeat(Number(level))} `)
    .replace(/<\/h[1-6]>/g, "\n")
    .replace(/<li[^>]*>/g, "\n- ")
    .replace(/<\/li>/g, "")
    .replace(/<\/p>/g, "\n")
    .replace(/<br\s*\/?>/g, "\n")
    .replace(/<\/tr>/g, "\n")
    .replace(/<\/t[dh]>/g, " | ")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");
}

/** The same structure, with powers written out and one line for each problem in a worksheet table. */
function mathHtmlToStudyText(html: string): string {
  const linesIn = (cell: string) => mathHtmlToStudyText(cell.replace(/^<t[dh][^>]*>|<\/t[dh]>$/g, "")).split("\n").map((line) => line.trim()).filter(Boolean);
  const written = replaceElements(html.replace(/<(\/?)th(?=[\s>])/g, "<$1td"), "tr", (row) => {
    const cells: string[][] = [];
    replaceElements(row, "td", (cell) => (cells.push(linesIn(cell)), cell));
    return `\n${escapeXml(writeRow(cells))}\n`;
  })
    .replace(/<\/[uo]l>/g, "\n")
    .replace(/([^<>]?)((?:<\/[a-z]+>)*)<sup>([^<]*)<\/sup>/g, (_match, before: string, tags: string, raised: string, at: number, whole: string) =>
      before + tags + writePower(whole.slice(Math.max(0, at - 1), at).replace(/[<>]/g, "") + before, raised));
  // A bullet that only holds another list has no words of its own.
  return htmlToStudyText(written).replace(/\n-[ \t]*(?=\n)/g, "");
}

/**
 * Flow formats have no pages, so citations point at headed sections instead —
 * a location a learner can actually find by scrolling to a heading.
 */
function splitIntoSections(text: string): string[] {
  const lines = text.split("\n");
  const sections: string[] = [];
  let current: string[] = [];

  for (const line of lines) {
    if (/^#{1,6}\s/.test(line) && current.join("\n").trim().length > 400) {
      sections.push(current.join("\n").trim());
      current = [];
    }
    current.push(line);
  }
  if (current.join("\n").trim()) sections.push(current.join("\n").trim());

  // Nothing useful to split on: fall back to fixed-size sections.
  if (sections.length <= 1 && text.length > 6000) {
    const chunked: string[] = [];
    for (let index = 0; index < text.length; index += 6000) {
      chunked.push(text.slice(index, index + 6000).trim());
    }
    return chunked.filter(Boolean);
  }

  return sections.filter(Boolean);
}

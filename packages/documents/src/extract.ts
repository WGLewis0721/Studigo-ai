import JSZip from "jszip";
import mammoth from "mammoth";
import { PDFDocument } from "pdf-lib";
import { rebuildMath, type Rule, type TextItem } from "./math-layout";
import { replaceElements, writeOfficeMath } from "./office-math";
import type { ExtractedPage, ExtractionResult } from "./types";

/**
 * Below this many characters a PDF page is treated as image-only, which means
 * the text layer is missing and the page needs OCR to be studiable.
 */
export const OCR_TEXT_THRESHOLD = 90;

export function normalizeText(input: string) {
  return input
    .replace(/\r\n?/g, "\n")
    // Equation fonts use their own letters and digits: "𝑥" is an x.
    .replace(/[\u{1D400}-\u{1D7FF}]/gu, (letter) => letter.normalize("NFKC"))
    .replace(/ /g, " ")
    // Words split across a line break by hyphenation.
    .replace(/([A-Za-z])-\n([a-z])/g, "$1$2")
    .replace(/[ \t]+/g, " ")
    .replace(/ ?\n ?/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export async function extractPdf(buffer: ArrayBuffer): Promise<ExtractionResult> {
  const { extractText, getDocumentProxy, getResolvedPDFJS } = await import("unpdf");
  // unpdf/PDF.js may transfer its input to a worker, detaching that ArrayBuffer.
  // OCR must retain the original bytes to isolate scanned pages afterward.
  const pdf = await getDocumentProxy(new Uint8Array(buffer.slice(0)));
  const { totalPages, text } = await extractText(pdf, { mergePages: false });
  const { OPS } = await getResolvedPDFJS();
  const pages: ExtractedPage[] = [];
  for (const [index, raw] of (text as string[]).entries()) {
    const rebuilt = await pageWithMath(await pdf.getPage(index + 1), OPS).catch(() => null);
    pages.push({
      pageNumber: index + 1,
      text: normalizeText(rebuilt ?? raw ?? ""),
      rawText: raw ?? "",
      ...(rebuilt ? { rebuiltMath: true } : {})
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
};

/** The page's text with its fractions and exponents put back together. Null when it has none. */
async function pageWithMath(page: PdfPage, OPS: Record<string, number>): Promise<string | null> {
  const items = ((await page.getTextContent()).items as Array<{ str?: string; transform: number[]; width: number; height: number; hasEOL: boolean }>)
    .filter((item) => typeof item.str === "string")
    .map((item): TextItem => ({ str: item.str!, x: item.transform[4]!, y: item.transform[5]!, width: item.width, height: item.height, hasEOL: item.hasEOL }));
  if (!/\d/.test(items.map((item) => item.str).join(""))) return null;
  return rebuildMath(items, thinRules(await page.getOperatorList(), OPS));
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

/** Deterministic suspicion only: OCR must still return readable page text. */
export function pdfPageQualityIssues(page: ExtractedPage): PdfPageQualityIssue[] {
  const text = page.text;
  const compact = text.replace(/\s/g, "");
  const issues: PdfPageQualityIssue[] = [];
  if (compact.length < OCR_TEXT_THRESHOLD) issues.push("missing_text");
  if (compact.length >= OCR_TEXT_THRESHOLD) {
    const replacementCount = (text.match(/[\uFFFD\u25A0\u25A1]/g) ?? []).length;
    if (replacementCount >= 2) issues.push("replacement_glyphs");
    const readableCount = (text.match(/[\p{L}\p{N}]/gu) ?? []).length;
    if (readableCount / compact.length < 0.45) issues.push("low_character_density");
    const words = text.match(/[\p{L}]{2,}/gu) ?? [];
    if (readableCount >= 120 && (words.some((word) => word.length >= 32) || words.length < 8)) issues.push("fused_words");
    if (/(?:\b[\p{L}]\s+){8,}[\p{L}]\b/gu.test(text)) issues.push("spaced_letters");
  }
  return issues;
}

/** Quality-only OCR stays opt-in until its provider-spend admission is accepted. */
export function pagesNeedingOcr(result: ExtractionResult, options: { includeQuality?: boolean } = {}) {
  return result.pages
    .filter((page) => {
      const issues = pdfPageQualityIssues(page);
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

export async function extractDocx(buffer: ArrayBuffer): Promise<ExtractionResult> {
  const { value } = await mammoth.convertToHtml({ buffer: await docxWithWrittenMath(buffer) });
  const text = normalizeText(htmlToStudyText(value));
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

async function docxWithWrittenMath(buffer: ArrayBuffer): Promise<Buffer> {
  const original = Buffer.from(buffer);
  const zip = await JSZip.loadAsync(buffer);
  const xml = await zip.file("word/document.xml")?.async("string");
  if (!xml?.includes("<m:oMath")) return original;
  zip.file("word/document.xml", writeOfficeMath(xml, (text) => `<w:r><w:t xml:space="preserve">${text}</w:t></w:r>`));
  return zip.generateAsync({ type: "nodebuffer" });
}

export async function extractPptx(buffer: ArrayBuffer): Promise<ExtractionResult> {
  const zip = await JSZip.loadAsync(buffer);
  const slideFiles = Object.keys(zip.files)
    .filter((name) => /^ppt\/slides\/slide\d+\.xml$/.test(name))
    .sort((a, b) => slideNumber(a) - slideNumber(b));

  const pages: ExtractedPage[] = [];
  for (const name of slideFiles) {
    const xml = await zip.files[name].async("string");
    const notesName = name.replace("ppt/slides/", "ppt/notesSlides/").replace("slide", "notesSlide");
    const notesXml = zip.files[notesName] ? await zip.files[notesName].async("string") : "";
    const body = [xmlToText(xml), notesXml ? `Speaker notes: ${xmlToText(notesXml)}` : ""]
      .filter(Boolean)
      .join("\n\n");

    pages.push({ pageNumber: slideNumber(name), text: normalizeText(body) });
  }

  return { pages, pageCount: pages.length, pageLabel: "slide", ocrPageCount: 0 };
}

export function extractPlainText(text: string): ExtractionResult {
  const normalized = normalizeText(text);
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
  // Slides keep a second copy of each equation for older versions of PowerPoint.
  const once = replaceElements(xml, "mc:AlternateContent", (block) => {
    const [choice, fallback] = block.split("<mc:Fallback");
    return fallback !== undefined && /<[am]:t[\s>]/.test(choice!) ? choice! : block;
  });
  const written = writeOfficeMath(once, (text) => `<a:r><a:t>${text}</a:t></a:r>`);
  const paragraphs = written.split(/<a:p[ >]/).slice(1);
  return paragraphs
    .map((paragraph) =>
      [...paragraph.matchAll(/<a:t[^>]*>([\s\S]*?)<\/a:t>/g)]
        .map((match) => decodeXmlEntities(match[1]))
        .join("")
        .trim()
    )
    .filter(Boolean)
    .join("\n");
}

function decodeXmlEntities(value: string) {
  return value
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&");
}

/** Keeps DOCX structure that matters for studying: headings, lists, tables. */
function htmlToStudyText(html: string) {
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

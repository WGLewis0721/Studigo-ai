import assert from "node:assert/strict";
import test from "node:test";
import { PDFDocument, StandardFonts } from "pdf-lib";
import { chunkPages } from "./chunk";
import { extractPdf, pagesNeedingOcr, pdfPageQualityIssues } from "./extract";
import { assessPageCoverage } from "./page-coverage";

const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
const sheet = Array.from({ length: 24 }, (_, at) => `${at + 1}. ${at + 2}(x − 3) + ${at + 4} = 3x/2 − ${at + 1}`).join("\n");

async function pdf(lines: string[], picture = false) {
  const document = await PDFDocument.create();
  const font = await document.embedFont(StandardFonts.Helvetica);
  const page = document.addPage([600, 800]);
  lines.forEach((line, at) => page.drawText(line, { x: 40, y: 740 - at * 24, size: 12, font }));
  if (picture) page.drawImage(await document.embedPng(PNG), { x: 40, y: 100, width: 500, height: 400 });
  const bytes = await document.save();
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}

test("a page of equations is good text, not a damaged page", () => {
  const page = { pageNumber: 1, text: sheet };
  assert.deepEqual(pdfPageQualityIssues(page, { math: true }), []);
  assert.equal(assessPageCoverage([page], [], { pdfQuality: true, math: true }).status, "ready");
});

test("equations do not hide damaged words on the same page", () => {
  const damaged = `${sheet}\n${"UnitedStatesConstitutionEstablishesThreeBranchesExecutiveLegislativeJudicial".repeat(3)}`;
  assert.deepEqual(pdfPageQualityIssues({ pageNumber: 1, text: damaged }, { math: true }), ["fused_words"]);
  assert.ok(pdfPageQualityIssues({ pageNumber: 1, text: `${sheet}\n\uFFFD\uFFFD\uFFFD` }, { math: true }).includes("replacement_glyphs"));
});

test("a photo of one short problem is kept once it has been read", () => {
  const page = { pageNumber: 1, text: "3x + 5 = 20", ocr: true };
  assert.equal(assessPageCoverage([page], [], { pdfQuality: true, math: true }).status, "ready");
  assert.equal(chunkPages([page], { documentName: "photo.jpg", sourceType: "worksheet", pageLabel: "page", math: true })[0]?.content, "3x + 5 = 20");
});

test("a photo nobody could read is still turned away", () => {
  for (const text of ["", "[illegible]", "[illegible] [illegible] the [illegible]"]) {
    assert.equal(assessPageCoverage([{ pageNumber: 1, text, ocr: true }], [], { pdfQuality: true, math: true }).status, "failed", text);
  }
});

test("a short typed math page skips OCR, unless a picture on it could hold more", async () => {
  const lines = ["1. 3x + 5 = 20", "2. 5x - 3 = 2x + 9"];
  const typed = await extractPdf(await pdf(lines), { math: true });
  assert.deepEqual(pagesNeedingOcr(typed, { math: true }), []);
  assert.equal(assessPageCoverage(typed.pages, [], { pdfQuality: true, math: true }).status, "ready");
  assert.deepEqual(pagesNeedingOcr(await extractPdf(await pdf(lines, true), { math: true }), { math: true }), [1]);
  assert.deepEqual(pagesNeedingOcr(await extractPdf(await pdf([], true), { math: true }), { math: true }), [1]);
});

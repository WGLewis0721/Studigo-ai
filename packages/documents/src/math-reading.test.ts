import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import JSZip from "jszip";
import { extractDocx, extractPdf, extractPptx } from "./extract";
import { rebuildMath, type Rule, type TextItem } from "./math-layout";
import { writeOfficeMath } from "./office-math";

const at = (str: string, x: number, y: number, height = 12): TextItem => ({ str, x, y, width: str.length * height * 0.5, height, hasEOL: false });
const bar = (x0: number, x1: number, y: number): Rule => ({ x0, x1, y0: y, y1: y });
const upright = (x: number, y0: number, y1: number): Rule => ({ x0: x, x1: x, y0, y1 });
const lines = (text: string | null) => text?.trim().split(/\n+/) ?? null;

// --- PDF layout ---------------------------------------------------------------

test("a printed fraction is put back on its own line of math", () => {
  const items = [at("1. 2(x − 3) + 4 =", 0, 100), at("3x", 110, 108), at("2", 113, 92), at("− 1", 128, 100)];
  assert.deepEqual(lines(rebuildMath(items, [bar(109, 123, 103.6)])), ["1. 2(x − 3) + 4 = 3x/2 − 1"]);
});

test("longer tops and bottoms get parentheses, and so does a fraction that multiplies", () => {
  assert.deepEqual(lines(rebuildMath([at("x + 1", 0, 108), at("2x", 9, 92), at("= 3", 38, 100)], [bar(0, 30, 103.6)])), ["(x + 1)/(2x) = 3"]);
  assert.deepEqual(lines(rebuildMath([at("2", 0, 108), at("3", 0, 92), at("x = 8", 8, 100)], [bar(-1, 7, 103.6)])), ["(2/3)x = 8"]);
});

test("a whole number before a fraction stays a mixed number", () => {
  assert.deepEqual(lines(rebuildMath([at("2", 0, 100), at("1", 9, 106, 8), at("3", 9, 95, 8), at("+ 1", 17, 100)], [bar(8, 14, 103.6)])), ["2 1/3 + 1"]);
});

test("a small raised number is an exponent, but not after a word", () => {
  assert.deepEqual(lines(rebuildMath([at("x", 0, 100), at("2", 6, 105, 8), at("= 9", 14, 100)], [])), ["x^2 = 9"]);
  assert.equal(rebuildMath([at("the note", 0, 100), at("1", 48, 105, 8)], []), null);
  // The same footnote stays with its word when something else on the line is rebuilt.
  assert.equal(rebuildMath([at("5 m", 0, 100), at("2", 18, 105, 8), at("the note", 30, 100), at("1", 78, 105, 8), at(".", 82, 100)], [])?.trim(), "5 m^2 the note1.");
  // A raised number after a number is never glued on.
  assert.doesNotMatch(rebuildMath([at("x", 0, 100), at("2", 6, 105, 8), at("= 12", 20, 100), at("1", 45, 111, 8), at("3", 45, 95, 8)], []) ?? "", /121/);
});

test("table lines, underlines and plain pages are left alone", () => {
  const cells = [at("12", 4, 108), at("15", 4, 92)];
  assert.equal(rebuildMath(cells, [bar(0, 20, 104), upright(0, 80, 120), upright(20, 80, 120)]), null);
  assert.equal(rebuildMath([at("Algebra Practice", 0, 110, 16), at("Unit 3", 40, 92)], [bar(0, 128, 107)]), null);
  assert.equal(rebuildMath([at("Total: 12", 0, 100), at("Next line 15", 0, 84)], [bar(36, 54, 98)]), null);
  assert.equal(rebuildMath([at("3x + 5 = 20", 0, 100)], []), null);
});

test("a second column keeps its own problem number on its own line", () => {
  const items = [at("1. x + ", 0, 100), at("1", 40, 108), at("2", 40, 92), at("= 3", 50, 100), at("2. x = 4", 200, 100)];
  assert.deepEqual(lines(rebuildMath(items, [bar(39, 47, 103.6)])), ["1. x + 1/2 = 3", "2. x = 4"]);
});

test("a PDF typeset by a browser reads as it looks", async () => {
  const file = readFileSync(new URL("../../../fixtures/math/synthetic-typeset-practice.pdf", import.meta.url));
  const { pages } = await extractPdf(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength) as ArrayBuffer, { math: true });
  const text = lines(pages[0]!.text)!;
  for (const line of ["1. 2(x − 3) + 4 = 3x/2 − 1", "2. (2/3)x = 8", "3. x^2 = 9", "4. 2 1/3 + 1 1/2 =", "5. (x + 1)/4 = (x − 2)/3", "(1/2)/3 =", "Algebra Practice", "12 15", "14 20"]) {
    assert.ok(text.includes(line), `${line} is missing from:\n${text.join("\n")}`);
  }
  assert.equal(pages[0]!.rebuiltMath, true);
  assert.notEqual(pages[0]!.rawText, pages[0]!.text);
});

// --- Word and PowerPoint --------------------------------------------------------

const mr = (text: string) => `<m:r><m:rPr><m:sty m:val="p"/></m:rPr><w:rPr><w:rFonts w:ascii="Cambria Math"/></w:rPr><m:t>${text}</m:t></m:r>`;
const mf = (top: string, bottom: string) => `<m:f><m:fPr><m:ctrlPr/></m:fPr><m:num>${top}</m:num><m:den>${bottom}</m:den></m:f>`;
const equation = (inside: string) => `<m:oMath>${inside}</m:oMath>`;
const written = (inside: string) => writeOfficeMath(equation(inside), (text) => text);

test("equation objects are written the way a student types them", () => {
  assert.equal(written(mr("2(x-3)+4=") + mf(mr("3x"), mr("2")) + mr("-1")), "2(x-3)+4=3x/2-1");
  assert.equal(written(mf(mr("2"), mr("3")) + mr("x=8")), "(2/3)x=8");
  assert.equal(written(mr("2") + mf(mr("1"), mr("3")) + mr("+1")), "2 1/3+1");
  assert.equal(written(mf(mr("x+1"), mr("2x"))), "(x+1)/(2x)");
  assert.equal(written(`<m:sSup><m:e>${mr("x")}</m:e><m:sup>${mr("2")}</m:sup></m:sSup>${mr("=9")}`), "x^2=9");
  assert.equal(written(`<m:rad><m:radPr><m:degHide m:val="1"/></m:radPr><m:deg/><m:e>${mr("16")}</m:e></m:rad>`), "√(16)");
  assert.equal(written(`${mr("3")}<m:d><m:dPr><m:ctrlPr/></m:dPr><m:e>${mr("x+2")}</m:e></m:d>${mr("=12")}`), "3(x+2)=12");
});

test("text in an equation stays escaped, and a broken equation does not eat the page", () => {
  assert.equal(written(mr("x &lt; 5")), "x &lt; 5");
  assert.equal(writeOfficeMath("<w:p>before</w:p><m:oMath><m:r>", () => "!"), "<w:p>before</w:p><m:oMath><m:r>");
  const flood = "<m:oMath>".repeat(200_000);
  assert.equal(writeOfficeMath(flood, () => "!"), flood);
});

async function docx(body: string) {
  const zip = new JSZip();
  zip.file("[Content_Types].xml", '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>');
  zip.file("_rels/.rels", '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="r1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>');
  zip.file("word/document.xml", `<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math"><w:body>${body}</w:body></w:document>`);
  return zip.generateAsync({ type: "arraybuffer" });
}

test("a Word worksheet keeps its equations", async () => {
  const paragraph = (inside: string) => `<w:p>${inside}</w:p>`;
  const text = (value: string) => `<w:r><w:t xml:space="preserve">${value}</w:t></w:r>`;
  const file = await docx(
    paragraph(text("1. ") + equation(mr("x+") + mf(mr("1"), mr("2")) + mr("=3"))) +
      paragraph(`<m:oMathPara><m:oMathParaPr><m:jc m:val="left"/></m:oMathParaPr>${equation(mr("5x=20"))}</m:oMathPara>`)
  );
  assert.deepEqual(lines((await extractDocx(file, { math: true })).pages[0]!.text), ["1. x+1/2=3", "5x=20"]);
});

test("a slide keeps its equations, once", async () => {
  const zip = new JSZip();
  zip.file("ppt/slides/slide1.xml", `<p:sld><mc:AlternateContent><mc:Choice Requires="a14"><p:sp><a:p><a:r><a:t>Solve </a:t></a:r><a14:m>${equation(mr("3x=15"))}</a14:m></a:p></p:sp></mc:Choice><mc:Fallback><p:sp><a:p><a:r><a:t>Solve </a:t></a:r></a:p></p:sp></mc:Fallback></mc:AlternateContent></p:sld>`);
  assert.equal((await extractPptx(await zip.generateAsync({ type: "arraybuffer" }), { math: true })).pages[0]!.text, "Solve 3x=15");
});

import assert from "node:assert/strict";
import test from "node:test";
import JSZip from "jszip";
import { extractDocx, extractPptx } from "./extract";

const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
const TYPES = ["document.main", "numbering", "styles"].map((part) => `<Override PartName="/word/${part.split(".")[0]}.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.${part}+xml"/>`).join("");
const REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const level = (at: number, format: string, text: string, start = 1) => `<w:lvl w:ilvl="${at}"><w:start w:val="${start}"/><w:numFmt w:val="${format}"/><w:lvlText w:val="${text}"/></w:lvl>`;
const NUMBERING = [
  `<w:abstractNum w:abstractNumId="0">${level(0, "decimal", "%1.")}${level(1, "lowerLetter", "%2)")}</w:abstractNum>`,
  `<w:abstractNum w:abstractNumId="1">${level(0, "bullet", "•")}</w:abstractNum>`,
  `<w:abstractNum w:abstractNumId="2">${level(0, "decimal", "%1)", 5)}</w:abstractNum>`,
  '<w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num><w:num w:numId="2"><w:abstractNumId w:val="1"/></w:num><w:num w:numId="3"><w:abstractNumId w:val="2"/></w:num>',
  '<w:num w:numId="4"><w:abstractNumId w:val="0"/><w:lvlOverride w:ilvl="0"><w:startOverride w:val="1"/></w:lvlOverride></w:num>'
].join("");
const STYLES = '<w:style w:type="paragraph" w:styleId="ListNumber"><w:name w:val="List Number"/><w:pPr><w:numPr><w:numId w:val="3"/></w:numPr></w:pPr></w:style>';

const run = (text: string, raised = false) => `<w:r>${raised ? '<w:rPr><w:vertAlign w:val="superscript"/></w:rPr>' : ""}<w:t xml:space="preserve">${text}</w:t></w:r>`;
const plain = (...runs: string[]) => `<w:p>${runs.join("")}</w:p>`;
const item = (numId: number, text: string, at = 0) => `<w:p><w:pPr><w:numPr><w:ilvl w:val="${at}"/><w:numId w:val="${numId}"/></w:numPr></w:pPr>${run(text)}</w:p>`;

async function read(body: string, math = true) {
  const zip = new JSZip();
  const xml = '<?xml version="1.0"?>';
  zip.file("[Content_Types].xml", `${xml}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>${TYPES}</Types>`);
  zip.file("_rels/.rels", `${xml}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="r1" Type="${REL}/officeDocument" Target="word/document.xml"/></Relationships>`);
  zip.file("word/_rels/document.xml.rels", `${xml}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="r1" Type="${REL}/numbering" Target="numbering.xml"/><Relationship Id="r2" Type="${REL}/styles" Target="styles.xml"/></Relationships>`);
  zip.file("word/document.xml", `${xml}<w:document ${W}><w:body>${body}</w:body></w:document>`);
  zip.file("word/numbering.xml", `${xml}<w:numbering ${W}>${NUMBERING}</w:numbering>`);
  zip.file("word/styles.xml", `${xml}<w:styles ${W}>${STYLES}</w:styles>`);
  return (await extractDocx(await zip.generateAsync({ type: "arraybuffer" }), { math })).pages[0]!.text.split(/\n+/);
}

test("Word's own numbering keeps each problem's number, even across a heading", async () => {
  assert.deepEqual(await read(item(1, "3x + 5 = 20") + item(1, "5x − 3 = 2x + 9") + plain(run("Now try this one.")) + item(1, "x/4 = 3")), [
    "1. 3x + 5 = 20", "2. 5x − 3 = 2x + 9", "Now try this one.", "3. x/4 = 3"
  ]);
});

test("a list that starts over, starts elsewhere, or gets its numbers from a style is followed", async () => {
  assert.deepEqual(await read(item(1, "a") + item(1, "b") + item(4, "c") + item(4, "d")), ["1. a", "2. b", "1. c", "2. d"]);
  assert.deepEqual(await read(item(3, "x = 1") + `<w:p><w:pPr><w:pStyle w:val="ListNumber"/></w:pPr>${run("x = 2")}</w:p>`), ["5. x = 1", "6. x = 2"]);
});

test("bullets and lettered parts stay as they were", async () => {
  assert.deepEqual(await read(item(2, "a point") + item(1, "Solve both.") + item(1, "x + 1 = 2", 1) + item(1, "Next")), ["- a point", "1. Solve both.", "- x + 1 = 2", "2. Next"]);
});

test("a raised number is a power after a letter, number or parenthesis, and nothing else", async () => {
  assert.deepEqual(await read(plain(run("x"), run("2", true), run(" = 9")) + plain(run("(x + 1)"), run("2", true)) + plain(run("the 1"), run("st", true), run(" note"), run("2", true))), ["x^2 = 9", "(x + 1)^2", "the 1st note2"]);
});

test("slides keep their numbers and powers too", async () => {
  const zip = new JSZip();
  const numbered = (text: string, extra = "") => `<a:p><a:pPr><a:buAutoNum type="arabicPeriod"${extra}/></a:pPr>${text}</a:p>`;
  const words = (text: string, baseline = "") => `<a:r><a:rPr lang="en-US"${baseline}/><a:t>${text}</a:t></a:r>`;
  zip.file("ppt/slides/slide1.xml", `<p:sld><p:sp><p:txBody>${numbered(words("3x = 15"))}${numbered(words("x") + words("2", ' baseline="30000"') + words(" = 9"))}</p:txBody></p:sp><p:sp><p:txBody><a:p>${words("Homework")}</a:p>${numbered(words("x = 1"), ' startAt="4"')}</p:txBody></p:sp></p:sld>`);
  assert.equal((await extractPptx(await zip.generateAsync({ type: "arraybuffer" }), { math: true })).pages[0]!.text, "1. 3x = 15\n2. x^2 = 9\nHomework\n4. x = 1");
});

const cell = (...paragraphs: string[]) => `<w:tc>${paragraphs.join("")}</w:tc>`;
const table = (...rows: string[][]) => `<w:tbl>${rows.map((cells) => `<w:tr>${cells.join("")}</w:tr>`).join("")}</w:tbl>`;
const say = (text: string) => plain(run(text));

test("a worksheet laid out in a table gives each problem its own line", async () => {
  assert.deepEqual(await read(table([cell(say("1. 3x = 6")), cell(say("2. x/2 = 4"))], [cell(say("3. x + 1 &lt; 5"), say("4. 2x = 8")), cell(plain())])), [
    "1. 3x = 6", "2. x/2 = 4", "3. x + 1 < 5", "4. 2x = 8"
  ]);
  assert.deepEqual(await read(table([cell(say("1.")), cell(say("3x = 6")), cell(say("2.")), cell(say("x/2 = 4"))])), ["1. 3x = 6", "2. x/2 = 4"]);
  assert.deepEqual(await read(table([cell(item(1, "3x = 6")), cell(item(1, "x/2 = 4"))])), ["1. 3x = 6", "2. x/2 = 4"]);
});

test("a table of facts keeps each row together", async () => {
  assert.deepEqual(await read(say("Moons") + table([cell(say("Planet")), cell(say("Moons"))], [cell(say("Mars")), cell(say("2"), say("(small)"))], [cell(say("Venus")), cell(plain())]) + say("After")), [
    "Moons", "Planet | Moons", "Mars | 2 (small)", "Venus", "After"
  ]);
});

test("slide tables follow the same rules", async () => {
  const zip = new JSZip();
  const slideCell = (text: string) => `<a:tc><a:txBody><a:p><a:r><a:t>${text}</a:t></a:r></a:p></a:txBody></a:tc>`;
  const row = (...cells: string[]) => `<a:tr h="1">${cells.map(slideCell).join("")}</a:tr>`;
  zip.file("ppt/slides/slide1.xml", `<p:sld><p:graphicFrame><a:tbl>${row("Planet", "Moons")}${row("Mars &amp; Co", "2")}</a:tbl></p:graphicFrame><p:graphicFrame><a:tbl>${row("1.", "3x = 6")}${row("2. x &lt; 4", "3. x = 1")}</a:tbl></p:graphicFrame></p:sld>`);
  assert.equal((await extractPptx(await zip.generateAsync({ type: "arraybuffer" }), { math: true })).pages[0]!.text, "Planet | Moons\nMars & Co | 2\n1. 3x = 6\n2. x < 4\n3. x = 1");
});

test("with math reading off, files read the way they did before it", async () => {
  const zip = new JSZip();
  zip.file("ppt/slides/slide1.xml", `<p:sld><p:txBody><a:p><a:pPr><a:buAutoNum type="arabicPeriod"/></a:pPr><a:r><a:t>x</a:t></a:r><a:r><a:rPr baseline="30000"/><a:t>2</a:t></a:r></a:p></p:txBody></p:sld>`);
  assert.equal((await extractPptx(await zip.generateAsync({ type: "arraybuffer" }))).pages[0]!.text, "x2");
  const body = item(1, "3x = 6") + plain(run("x"), run("2", true)) + table([cell(say("Mars")), cell(say("2"))]);
  assert.deepEqual(await read(body, false), ["- 3x = 6x2", "Mars", " | 2", " |"].map((line) => line.trim()));
});

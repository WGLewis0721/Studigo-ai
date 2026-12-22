// Builds the synthetic math materials used to test Coach. Nothing here is real class material.
//   node fixtures/math/build-fixtures.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
const load = createRequire(root + 'apps/web/package.json');
const { PDFDocument, rgb } = load('pdf-lib');
const fontkit = load('@pdf-lib/fontkit');

const LABEL = 'SYNTHETIC TEST MATERIAL. Made for testing Studigo. Not from a real class.';
const FIXED_DATE = new Date('2026-01-01T00:00:00Z');

async function build(file, title, lines) {
  const pdf = await PDFDocument.create();
  pdf.registerFontkit(fontkit);
  pdf.setTitle(title);
  pdf.setCreationDate(FIXED_DATE);
  pdf.setModificationDate(FIXED_DATE);
  const font = await pdf.embedFont(readFileSync(root + 'apps/web/lib/fonts/DejaVuSans.ttf'), { subset: true });
  const page = pdf.addPage([612, 792]);
  page.drawText(LABEL, { x: 54, y: 748, size: 9, font, color: rgb(0.45, 0.45, 0.45) });
  page.drawText(title, { x: 54, y: 712, size: 20, font });
  let y = 676;
  for (const [text, size = 13, gap = 34] of lines) {
    if (text) page.drawText(text, { x: 54, y, size, font });
    y -= gap;
  }
  writeFileSync(root + 'fixtures/math/' + file, await pdf.save({ useObjectStreams: false }));
  console.log('Wrote fixtures/math/' + file);
}

await build('synthetic-linear-equations-worksheet.pdf', 'Linear Equations Practice', [
  ['Name ______________________     Date ______________', 11, 40],
  ['Solve for x. Show each step.', 12, 34],
  ['1.  3x + 5 = 20'],
  ['2.  5x − 3 = 2x + 9'],
  ['3.  2(x − 3) + 4 = 3x/2 − 1'],
  ['4.  x/4 = 3'],
  ['5.  −3x = 12'],
  ['6.  x² = 9', 13, 44],
  ['Work out each answer. Show each step.', 12, 34],
  ['7.  1/2 + 1/3 ='],
  ['8.  3 + 4 × 2 ='],
  ['9.  2 1/3 + 1 1/2 =']
]);

await build('synthetic-linear-equations-study-guide.pdf', 'Study Guide: Solving Linear Equations', [
  ['Topic 1: Solving multi-step linear equations', 14, 28],
  ['Goal: get x alone on one side of the equals sign.', 12, 24],
  ['Do the same thing to both sides, so the equation stays balanced.', 12, 24],
  ['Distributive property: multiply every term inside the parentheses.', 12, 24],
  ['Example: 3(x + 2) = 3x + 6', 12, 24],
  ['Like terms have the same variable part. Combine them before you move terms.', 12, 40],
  ['Topic 2: Adding fractions', 14, 28],
  ['Fractions need the same denominator before you add them.', 12, 24]
]);

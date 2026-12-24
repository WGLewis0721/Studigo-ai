// Builds the synthetic government study guide used to test Guided Learn. Nothing here is real class material.
//   node fixtures/learn/build-fixtures.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
const load = createRequire(root + 'apps/web/package.json');
const { PDFDocument, rgb } = load('pdf-lib');
const fontkit = load('@pdf-lib/fontkit');

const LABEL = 'SYNTHETIC TEST MATERIAL. Made for testing Studigo. Not from a real class.';
const FIXED_DATE = new Date('2026-01-01T00:00:00Z');

// Page 1 names every topic, as real guides do, so a lesson must not teach from it.
// The last topic has one sentence on purpose: it cannot carry questions.
const PAGES = [
  ['Our Government: Study Guide', [
    'In this unit you will learn about five big ideas.',
    'Topic 1. Explain what the three branches of government do.',
    'Topic 2. Tell why the Constitution matters to our country.',
    'Topic 3. List freedoms that the Bill of Rights protects.',
    'Topic 4. Describe how citizens vote in an election.',
    'Topic 5. Name a national symbol of the United States.'
  ]],
  ['The Three Branches of Government', [
    'The legislative branch makes the laws for our country.',
    'Congress is the legislative branch and has two parts.',
    'The Senate has two members from every state.',
    'The House of Representatives has more members from bigger states.',
    'The executive branch carries out the laws.',
    'The president leads the executive branch.',
    'The judicial branch decides what the laws mean.',
    'The Supreme Court is the highest court in the judicial branch.',
    'Each branch can check the other two branches.',
    'Checks and balances keep one branch from having too much power.',
    'A president can veto a bill that Congress has passed.',
    'Congress can still pass that bill if enough members vote for it.'
  ]],
  ['The Constitution', [
    'The Constitution is the plan for our national government.',
    'Leaders wrote the Constitution in Philadelphia in 1787.',
    'The opening words of the Constitution are "We the People".',
    'Those words mean that the power comes from the citizens.',
    'An amendment is a change or an addition to the Constitution.',
    'The Constitution has been changed twenty-seven times.'
  ]],
  ['The Bill of Rights', [
    'The Bill of Rights is the first ten amendments.',
    'Freedom of speech lets people share their ideas.',
    'Freedom of religion lets people choose what to believe.',
    'Freedom of the press lets reporters write about the news.',
    'People also have the right to a fair trial by a jury.'
  ]],
  ['Voting in an Election', [
    'Citizens vote to choose their leaders.',
    'A voter must be at least eighteen years old.',
    'People register before they vote in most states.',
    'A ballot lists the choices in an election.',
    'Each vote is secret, so nobody can see how you voted.'
  ]],
  ['National Symbols', [
    'The bald eagle is a national symbol of the United States.'
  ]]
];

const pdf = await PDFDocument.create();
pdf.registerFontkit(fontkit);
pdf.setTitle('Our Government: Study Guide');
pdf.setCreationDate(FIXED_DATE);
pdf.setModificationDate(FIXED_DATE);
const font = await pdf.embedFont(readFileSync(root + 'apps/web/lib/fonts/DejaVuSans.ttf'), { subset: true });
for (const [title, lines] of PAGES) {
  const page = pdf.addPage([612, 792]);
  page.drawText(LABEL, { x: 54, y: 748, size: 9, font, color: rgb(0.45, 0.45, 0.45) });
  page.drawText(title, { x: 54, y: 706, size: 20, font });
  lines.forEach((line, index) => page.drawText(line, { x: 54, y: 660 - index * 36, size: 13, font }));
}
writeFileSync(root + 'fixtures/learn/synthetic-government-study-guide.pdf', await pdf.save({ useObjectStreams: false }));
console.log('Wrote fixtures/learn/synthetic-government-study-guide.pdf');

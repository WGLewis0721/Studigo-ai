// Runs the slice B scenario in the real app: a student uploads a typeset PDF, a Word worksheet and
// phone photos, then asks Coach about problems on them. Saves what happened.
//
// Needs: local Supabase with migrations and seeded students (local-stack.mjs), the model stand-in with
// STANDIN_SCRIPT=fixtures/math/scripted-answers.json, and two servers with the math Coach on:
// BEFORE_URL with STUDIGO_DOCUMENT_MATH=0 and AFTER_URL with it on.
//
//   node scripts/program/slice-b-evidence.mjs
import assert from 'node:assert/strict';
import { studentRun } from './student-run.mjs';

const beforeUrl = process.env.BEFORE_URL ?? 'http://127.0.0.1:3000';
const afterUrl = process.env.AFTER_URL ?? 'http://127.0.0.1:3001';
const PDF = 'synthetic-typeset-practice.pdf';
const WORD = 'synthetic-word-homework.docx';
const PHOTO = 'synthetic-photo-warm-up.jpg';
const BLURRY = 'synthetic-photo-too-blurry.jpg';
const PHONE = [[390, 844]];
const PROBLEM_1 = '2 open parenthesis x minus 3 close parenthesis plus 4 equals 3 x over 2 minus 1';

await studentRun({
  folder: 'slice-b',
  provenance: 'Real app, local Supabase, synthetic files, seeded test student. No language model: the PDF and the Word file are read by Studigo\'s own code. The two photos get readings written by hand (fixtures/math/scripted-answers.json), so this shows what Studigo does with a reading, not how well a model reads a photo.'
}, async ({ page, report, check, service, shots, say, tap, freshChat, upload, signIn, newRoom, modelCalls, pageErrors }) => {
  const ask = async (url, room, number, scene) => {
    await freshChat(url, room);
    return say(`Can you help me with problem ${number}?`, scene);
  };
  const reads = (name, reply, problem) => check(name, () => {
    assert.equal(reply.stage, 'confirm');
    assert.equal(reply.problem, problem);
    assert.match(reply.words, /Did I read it right\?/);
  });

  const storedText = async (room) =>
    (await service(`document_chunks?room_id=eq.${room}&select=content&order=chunk_index`)).map((chunk) => chunk.content).join('\n');

  // --- Before: the same files read the old way -------------------------------------
  const oldRoom = await signIn(beforeUrl, { title: 'Before' });
  await upload(PDF, 'worksheet');
  const oldPdf = await ask(beforeUrl, oldRoom, 1, 'before');
  await shots('before-pdf', PHONE);
  check('Before: the PDF\'s problem 1 is not read correctly', () => assert.notEqual(oldPdf.problem, PROBLEM_1));
  // Coach would need a model to answer about a problem it cannot find, so the Word file is compared by its stored text.
  const oldWordRoom = await newRoom(beforeUrl, 'Before, Word');
  await upload(WORD, 'worksheet');
  const oldText = await storedText(oldWordRoom);
  check('Before: the Word file loses its problem numbers and its equation', () => {
    assert.doesNotMatch(oldText, /^1\. /m);
    assert.doesNotMatch(oldText, /x\+1/);
  });

  // --- A typeset PDF with stacked fractions and powers -------------------------------
  const pdfRoom = await newRoom(afterUrl, 'Algebra practice');
  const pdfState = await upload(PDF, 'worksheet');
  check('The PDF is ready', () => assert.equal(pdfState, 'ready'));
  const first = await ask(afterUrl, pdfRoom, 1, 'pdf');
  reads('PDF problem 1 keeps both sides and its fraction', first, PROBLEM_1);
  await shots('pdf-1-confirm');
  await tap('Yes', 'pdf');
  const solved = await say('2x - 6 + 4 = 3x/2 - 1\n2x - 2 = 3x/2 - 1\nx/2 = 1\nx = 2', 'pdf');
  check('The student can solve it line by line', () => assert.equal(solved.stage, 'solved'));
  reads('PDF problem 2 is a fraction times x', await ask(afterUrl, pdfRoom, 2, 'pdf'), '2 over 3 times x equals 8');
  const power = await ask(afterUrl, pdfRoom, 3, 'pdf');
  check('PDF problem 3 is read as x squared and gets a plain no', () => {
    assert.equal(power.stage, 'unsupported');
    assert.match(power.words, /can't check powers like squares yet, so I won't guess/);
  });
  const mixed = await ask(afterUrl, pdfRoom, 4, 'pdf');
  check('PDF problem 4 asks about its mixed numbers instead of guessing', () => assert.equal(mixed.stage, 'choose'));
  reads('PDF problem 5 has a fraction on each side', await ask(afterUrl, pdfRoom, 5, 'pdf'), 'x plus 1 over 4 equals x minus 2 over 3');

  // --- A Word worksheet with automatic numbers, an equation box and a table -----------
  const homework = await newRoom(afterUrl, 'Homework');
  const wordState = await upload(WORD, 'worksheet');
  check('The Word file is ready', () => assert.equal(wordState, 'ready'));
  report.wordText = { before: oldText, after: await storedText(homework) };
  reads('Word problem 1 keeps its automatic number', await ask(afterUrl, homework, 1, 'word'), '5 x minus 3 equals 2 x plus 9');
  reads('Word problem 2 comes from an equation box', await ask(afterUrl, homework, 2, 'word'), 'x plus 1 over 4 equals x minus 2 over 3');
  await shots('word-2-confirm', PHONE);
  const square = await ask(afterUrl, homework, 3, 'word');
  check('Word problem 3 is read as x squared, not x2', () => assert.equal(square.stage, 'unsupported'));
  reads('Word problem 5 is found inside a table', await ask(afterUrl, homework, 5, 'word'), 'x over 2 equals 7');

  // --- A phone photo in the same room --------------------------------------------------
  await page.goto(`${afterUrl}/app/rooms/${homework}?mode=materials`, { waitUntil: 'networkidle' });
  const photoState = await upload(PHOTO, 'worksheet');
  check('The photo is ready', () => assert.equal(photoState, 'ready'));
  const both = await ask(afterUrl, homework, 1, 'photo');
  check('Problem 1 is on two pages, so Coach asks which and names the files', () => {
    assert.equal(both.stage, 'choose');
    assert.equal(both.buttons.length, 2);
    for (const file of [WORD, PHOTO]) assert.ok(both.buttons.some((button) => button.includes(file)), `${file} is not on a button: ${both.buttons.join(' | ')}`);
  });
  await shots('photo-1-which-file');
  const picked = await tap(PHOTO, 'photo');
  check('A photo is always checked with the student, and handwriting is not taken for the problem', () => {
    assert.equal(picked.stage, 'confirm');
    assert.equal(picked.problem, '4 x plus 7 equals 31');
    assert.match(picked.words, /I read it from a picture, so check each number and sign/);
  });
  await shots('photo-2-check', PHONE);

  const photoRoom = await newRoom(afterUrl, 'Warm up');
  await upload(PHOTO, 'worksheet');
  const smudged = await ask(afterUrl, photoRoom, 2, 'photo');
  check('A smudged number is named', () => {
    assert.equal(smudged.stage, 'confirm');
    assert.match(smudged.words, /The 5 was hard to see|The `5` was hard to see/);
  });
  await shots('photo-3-smudge');
  const wrong = await tap('No', 'photo');
  check('Saying no lets the student type it', () => assert.equal(wrong.stage, 'fix'));
  const typed = await say('3x - 6 = 16', 'photo');
  check('Coach uses what the student typed', () => {
    assert.equal(typed.stage, 'work');
    assert.equal(typed.problem, '3 x minus 6 equals 16');
  });
  const hidden = await ask(afterUrl, photoRoom, 3, 'photo');
  check('A hidden problem is never filled in', () => {
    assert.equal(hidden.stage, 'fix');
    assert.match(hidden.words, /I can't read it clearly/);
  });
  await shots('photo-4-hidden', PHONE);

  // --- A photo nobody could read -----------------------------------------------------------
  await page.goto(`${afterUrl}/app/rooms/${photoRoom}?mode=materials`, { waitUntil: 'networkidle' });
  const blurryState = await upload(BLURRY, 'worksheet');
  const advice = await page.locator('.documentRow').filter({ hasText: BLURRY }).locator('.documentStatusDetail').innerText();
  report.blurry = { state: blurryState, advice };
  check('A photo that is too blurry fails and says what to do', () => {
    assert.equal(blurryState, 'failed');
    assert.match(advice, /clearer copy/);
  });
  await shots('photo-5-too-blurry');

  report.documents = await service('documents?select=name,status,error_message,page_count,chunk_count,ocr_page_count&order=created_at');
  report.modelCalls = await modelCalls();
  const after = report.turns.filter((turn) => turn.scene !== 'before');
  check('No verdict used a language model', () => assert.deepEqual(after.filter((turn) => turn.modelCalls > 0).map((turn) => turn.sent), []));
  check('No turn ended in an error', () => assert.deepEqual(after.filter((turn) => turn.error).map((turn) => `${turn.sent}: ${turn.error}`), []));
  check('No page errors', () => assert.deepEqual(pageErrors, []));
});

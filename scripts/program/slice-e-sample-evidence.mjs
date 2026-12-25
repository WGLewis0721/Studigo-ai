// A family's very first tap: "Show me" makes the sample class, and its lesson opens and can be finished.
// Then their own page, with a name that says nothing about a teacher's guide: the island still gets its places.
// Runs with the second test student, who has no class yet, against the same servers as slice-e-play-evidence.mjs.
//
//   node scripts/program/slice-e-sample-evidence.mjs
import assert from 'node:assert/strict';
import { studentRun } from './student-run.mjs';

const url = process.env.AFTER_URL ?? 'http://127.0.0.1:3001';
const standin = process.env.STANDIN_URL ?? 'http://127.0.0.1:4010';
const wrote = async () => (await (await fetch(`${standin}/calls`)).json()).filter((call) => call.kind !== 'embedding').length;

await studentRun({
  folder: 'slice-e-sample',
  student: 1,
  provenance: 'Real app, local Supabase, the sample class built into the app, seeded test student. The sample needs no language model. A stand-in gives the topics for the page they add themselves.'
}, async ({ page, logIn, report, check, service, shots, pageErrors }) => {
  await logIn(url);
  await page.waitForURL(/\/app\/new/, { timeout: 60_000 });
  const before = await wrote(), started = Date.now();
  await page.locator('.pFirstShow').click();
  await page.waitForURL(/\/app\/rooms\/[0-9a-f-]{36}$/, { timeout: 60_000 });
  report.secondsToTheIsland = Math.round((Date.now() - started) / 100) / 10;
  const room = page.url().slice(-36);
  const files = await service(`documents?room_id=eq.${room}&select=name,status`);
  check('The sample class has its page, and it is ready', () => assert.deepEqual(files, [{ name: 'Sample page.txt', status: 'ready' }]));
  const topics = await service(`topics?room_id=eq.${room}&active=eq.true&select=title`);
  check('One place on the island, not two for the same topic', () => assert.deepEqual(topics.map((topic) => topic.title), ['Three branches']));

  await page.locator('.pMapGo').click();
  await page.locator('.pLessonScroll').waitFor({ timeout: 30_000 });
  report.page = await page.locator('.pLessonScroll').innerText();
  check('The first lesson opens on the sample page', () => assert.match(report.page, /executive branch enforces laws/));
  await shots('sample-lesson', [[390, 844]], { here: true });
  await page.locator('.pLessonGo').click();
  await page.locator('.pQuizPrompt').waitFor();
  report.question = await page.locator('.pQuizPrompt').innerText();
  check('He asks about it', () => assert.ok(report.question.length > 8));
  await shots('sample-question', [[390, 844]], { here: true });
  const asked = await wrote() - before;
  check('None of it asked a language model', () => assert.equal(asked, 0));

  await page.goto(`${url}/app/new`, { waitUntil: 'networkidle' });
  await page.getByRole('button', { name: 'I have my own stuff' }).click();
  await page.locator('.pFirstField').fill('Math');
  await page.locator('.pFirstCard .pKey[data-size="big"]').click();
  await page.waitForURL(/mode=materials/, { timeout: 60_000 });
  const own = page.url().match(/rooms\/([0-9a-f-]{36})/)[1];
  await page.locator('.pBagAdd input').setInputFiles({ name: 'IMG_2041.txt', mimeType: 'text/plain', buffer: Buffer.from('Synthetic test page. A linear equation has a variable with no exponent. To solve it, do the same thing to both sides until the variable is alone.') });
  await page.getByRole('button', { name: 'Go to my island' }).waitFor({ timeout: 120_000 });
  const places = await service(`topics?room_id=eq.${own}&active=eq.true&select=title,origin&order=order_index`), kind = await service(`documents?room_id=eq.${own}&select=source_type,status`);
  report.ownPlaces = places;
  check('His own page is notes, not a guide', () => assert.deepEqual(kind, [{ source_type: 'student_notes', status: 'ready' }]));
  check('It still gives the island its places, and none claims to be from the teacher', () => { assert.ok(places.length > 0); assert.ok(places.every((topic) => topic.origin === 'materials')); });
  await page.getByRole('button', { name: 'Go to my island' }).click();
  await page.locator('button.pMapPad').first().waitFor();
  const pads = await page.locator('button.pMapPad').count();
  check('Every place is on the trail', () => assert.equal(pads, places.length));
  await shots('own-page-island', [[390, 844]], { here: true });
  check('No page errors', () => assert.deepEqual(pageErrors, []));
});

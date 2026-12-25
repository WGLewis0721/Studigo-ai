// A family's very first tap: "Show me" makes the sample class, and its lesson opens and can be finished.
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
  provenance: 'Real app, local Supabase, the sample class built into the app, seeded test student. No language model: the sample needs none.'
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
  check('No page errors', () => assert.deepEqual(pageErrors, []));
});

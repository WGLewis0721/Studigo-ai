// Runs the grown-up scenario in the real app: a child practices, then a parent opens the grown-up area,
// reads the report, changes the plan, prints a study pack, and saves one that opens with no internet.
//
// Needs: local Supabase with migrations and seeded students (local-stack.mjs), the model stand-in with
// STANDIN_SCRIPT=fixtures/math/scripted-practice.json, and two servers on the same database: BEFORE_URL
// with STUDIGO_GROWN_UPS=0 and AFTER_URL with it on.
//
//   node scripts/program/slice-e-grown-ups-evidence.mjs
import assert from 'node:assert/strict';
import { quizzes } from './quiz-run.mjs';
import { studentRun } from './student-run.mjs';

const beforeUrl = process.env.BEFORE_URL ?? 'http://127.0.0.1:3000';
const afterUrl = process.env.AFTER_URL ?? 'http://127.0.0.1:3001';
const EVERY = [[320, 700], [820, 1180], [1440, 900], [390, 844]];
const EQUATIONS = 'Solving linear equations';
const FRACTIONS = 'Adding fractions';
const NUMBERS = { three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19 };

await studentRun({
  folder: 'slice-e-grown-ups',
  provenance: 'Real app, local Supabase, a synthetic worksheet and study guide, seeded test student. No language model: the topic list and the questions about ideas were written by hand (fixtures/math/scripted-practice.json).'
}, async ({ page, report, check, service, change, someone, shots, upload, signIn, pageErrors }) => {
  const { startQuiz, wrongFor, rightFor, reply, next, attempts } = quizzes({ page, service, change });
  const words = (selector) => page.locator(selector).allInnerTexts();
  const small = () => page.evaluate(() => [...document.querySelectorAll('.guPage a, .guPage button, .guDoor button, .guDoor input, .pack button, .pack a')]
    .filter((node) => { const at = node.getBoundingClientRect(); return at.width && (at.height < 43.5 || at.width < 43.5); }).map((node) => node.innerText || node.id));

  // --- A child practices ------------------------------------------------------------------------
  const room = await signIn(afterUrl, { title: 'Algebra' });
  await upload('synthetic-linear-equations-worksheet.pdf', 'worksheet');
  await upload('synthetic-linear-equations-study-guide.pdf', 'study_guide');
  const topics = await service(`topics?room_id=eq.${room}&active=eq.true&select=id,title`);
  const titleOf = (row) => topics.find((topic) => topic.id === row.topic_id).title;
  const { rows } = await startQuiz(afterUrl, room);
  for (const row of rows) {
    await reply(titleOf(row) === EQUATIONS ? rightFor(row) : wrongFor(row), 2);
    await next();
  }
  await page.locator('.quizScoreCard').waitFor();

  // --- The way in ---------------------------------------------------------------------------------
  await page.goto(`${afterUrl}/app`, { waitUntil: 'networkidle' });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.getByRole('link', { name: 'Grown-ups', exact: true }).click();
  const answer = page.locator('#grown-ups-answer');
  await page.locator('.guDoorLabel').filter({ hasText: 'times' }).waitFor();
  const ask = async () => {
    const [, left, right] = (await page.locator('.guDoorLabel').innerText()).match(/: (\w+) times (\w+)/);
    return NUMBERS[left] * NUMBERS[right];
  };
  await shots('door', EVERY, { here: true });
  report.smallAtDoor = await small();
  check('Every control at the door is big enough to tap', () => assert.deepEqual(report.smallAtDoor, []));
  await answer.fill(String(await ask() + 1));
  await answer.press('Enter');
  await page.getByText('Not quite. Here is a new one.').waitFor();
  check('A wrong answer stays outside', () => assert.ok(true));
  await answer.fill(String(await ask()));
  await answer.press('Enter');
  await page.locator('.guPage').waitFor();

  // --- The report ---------------------------------------------------------------------------------
  report.page = await page.locator('.guPage').innerText();
  const groups = Object.fromEntries(await page.locator('.guGroup').evaluateAll((nodes) => nodes.map((node) => [node.querySelector('h4').innerText, [...node.querySelectorAll('li')].map((item) => item.innerText)])));
  report.groups = groups;
  check('The report says what was done alone', () => assert.deepEqual(groups['Done on their own'], [EQUATIONS]));
  check('A topic with only wrong answers is not called done', () => {
    assert.deepEqual(groups['Started, not there yet'], [FRACTIONS], JSON.stringify(groups));
  });
  check('Tonight has one suggestion', () => assert.match(report.page, /Tonight/i));
  await shots('grown-ups', EVERY, { here: true });
  report.broken = {};
  for (const [width, height] of EVERY) {
    await page.setViewportSize({ width, height });
    report.broken[width] = await page.evaluate(() => [...document.querySelectorAll('.guDays button, .guMinutes button')]
      .filter((node) => node.getBoundingClientRect().height > 50 || node.scrollWidth > node.clientWidth).map((node) => node.innerText));
  }
  check('No day or number of minutes is broken over two lines', () => assert.ok(Object.values(report.broken).every((list) => !list.length), JSON.stringify(report.broken)));
  report.small = await small();
  check('Every control in the grown-up area is big enough to tap', () => assert.deepEqual(report.small, []));

  // --- The plan ------------------------------------------------------------------------------------
  const before = await words('.guSessionTitle');
  for (const day of ['Sunday', 'Tuesday', 'Thursday', 'Saturday']) await page.getByRole('button', { name: day, exact: true }).click();
  const after = await words('.guSessionTitle');
  report.sessions = { before, after };
  check('Every day chosen puts a session today', () => assert.equal(after[0], 'Today'));
  await page.reload({ waitUntil: 'networkidle' });
  await page.locator('.guPage').waitFor();
  await page.waitForFunction(() => document.querySelector('.guSessionTitle')?.innerText === 'Today');
  check('The chosen days are remembered', () => assert.ok(true));

  // --- On paper ------------------------------------------------------------------------------------
  const link = await page.getByRole('link', { name: 'Print the study pack' }).getAttribute('href');
  const paper = await page.evaluate(async (path) => { const file = await fetch(path); return { status: file.status, type: file.headers.get('content-type'), keep: file.headers.get('cache-control'), start: String.fromCharCode(...new Uint8Array(await file.arrayBuffer()).slice(0, 5)) }; }, link);
  report.paper = paper;
  check('The printed pack is a private PDF', () => assert.deepEqual(paper, { status: 200, type: 'application/pdf', keep: 'private, no-store', start: '%PDF-' }));

  // --- With no internet ----------------------------------------------------------------------------
  await page.getByRole('button', { name: 'Save for offline' }).click();
  await page.locator('.guSave .guNote').filter({ hasText: /Saved|could not|cannot/i }).waitFor({ timeout: 60_000 });
  report.saved = await page.locator('.guSave .guNote').innerText();
  check('The pack is saved and says it opens with no internet', () => assert.match(report.saved, /^Saved\. It opens with no internet\./));
  await page.context().setOffline(true);
  await page.goto(`${afterUrl}/pack`);
  await page.locator('.pack-library-item').waitFor({ timeout: 30_000 });
  check('With the internet off, the saved pack is listed', () => assert.ok(true));
  await shots('pack-offline', EVERY, { here: true });
  await page.getByRole('button', { name: /^Open/ }).click();
  await page.locator('.pack-topic').first().waitFor();
  report.pack = await page.locator('.pack').innerText();
  await shots('pack-open-offline', [[390, 844]], { here: true });
  await page.locator('button.pack-topic').first().click();
  await page.getByRole('button', { name: 'Check yourself' }).click();
  await page.locator('.pack-question').waitFor();
  if (await page.locator('.pack-choice').count()) await page.locator('.pack-choice').first().click();
  await page.getByRole('button', { name: /Check my answer|Show the answer/ }).click();
  await page.locator('.pack-answer').waitFor();
  report.offlineAnswer = await page.locator('.pack-answer').innerText();
  check('A question can be answered and checked with no internet', () => assert.match(report.offlineAnswer, /Answer:/));
  await shots('pack-question-offline', EVERY, { here: true });
  report.smallInPack = await small();
  check('Every control in the pack is big enough to tap', () => assert.deepEqual(report.smallInPack, []));
  await page.context().setOffline(false);
  const answered = await attempts(room);
  check('Practice in a pack changes nothing about progress', () => assert.equal(answered.length, rows.length));

  // --- Turned off --------------------------------------------------------------------------------
  const off = await page.context().newPage();
  const status = async (path) => (await off.goto(`${beforeUrl}${path}`)).status();
  report.off = { pack: await status('/pack'), route: await status(link) };
  // This page streams behind a loading screen, so its own status is always 200.
  await off.goto(`${beforeUrl}/app/grown-ups`, { waitUntil: 'networkidle' });
  report.off.area = await off.locator('body').innerText();
  report.off.doors = await off.locator('.guDoor, .guPage').count();
  check('With the flag off, none of it can be found', () => {
    assert.deepEqual([report.off.pack, report.off.route, report.off.doors], [404, 404, 0]);
    assert.match(report.off.area, /not be found|404/i);
  });
  await off.goto(`${beforeUrl}/app`, { waitUntil: 'networkidle' });
  const ways = await off.getByRole('link', { name: 'Grown-ups', exact: true }).count();
  check('With the flag off, there is no way in on the menu', () => assert.equal(ways, 0));
  await off.close();

  // --- Signing out -------------------------------------------------------------------------------
  await page.goto(`${afterUrl}/app/grown-ups`, { waitUntil: 'networkidle' });
  await page.locator('.guAccount').getByRole('button', { name: 'Sign out' }).click();
  await page.waitForURL(/\/login/, { timeout: 60_000 });
  await page.goto(`${afterUrl}/pack`, { waitUntil: 'networkidle' });
  await page.getByText('No packs are saved on this device yet.').waitFor({ timeout: 30_000 });
  check('Signing out removes saved packs from the device', () => assert.ok(true));
  const refused = await page.evaluate(async (path) => (await fetch(path)).status, link);
  check('A signed-out visitor cannot get a pack', () => assert.equal(refused, 401));

  // --- Deleting an account ------------------------------------------------------------------------
  const them = await someone(`gone.${Date.now()}@studigo.test`), others = (await service('study_rooms?select=id')).length;
  const enter = async () => {
    await page.goto(`${afterUrl}/login`, { waitUntil: 'networkidle' });
    await page.locator('input[name="email"]').fill(them.email);
    await page.locator('input[name="password"]').fill(them.password);
    await page.locator('.authSubmit').click();
  };
  await enter();
  await page.waitForURL(/\/app/, { timeout: 60_000 });
  await page.goto(`${afterUrl}/app/grown-ups`, { waitUntil: 'networkidle' });
  if (await answer.isVisible()) { await answer.fill(String(await ask())); await answer.press('Enter'); }
  await page.getByRole('button', { name: 'Delete this account' }).click();
  const dialog = page.getByRole('dialog', { name: 'Delete this account?' });
  await dialog.waitFor();
  await shots('delete-account', EVERY, { here: true });
  await dialog.getByLabel("The account's password").fill('not the password');
  await dialog.getByRole('button', { name: 'Delete everything' }).click();
  await dialog.getByRole('alert').waitFor();
  report.wrongPassword = await dialog.getByRole('alert').innerText();
  const still = await them.known();
  check('A wrong password deletes nothing', () => { assert.match(report.wrongPassword, /Nothing was deleted/); assert.ok(still); });
  await dialog.getByLabel("The account's password").fill(them.password);
  await dialog.getByRole('button', { name: 'Delete everything' }).click();
  await page.waitForURL(/\/login/, { timeout: 60_000 });
  const left = { account: await them.known(), rooms: (await service(`study_rooms?owner_id=eq.${them.id}&select=id`)).length, documents: (await service(`documents?owner_id=eq.${them.id}&select=id`)).length, others: (await service('study_rooms?select=id')).length };
  check("The account and every row of it are gone, and nobody else's", () => assert.deepEqual(left, { account: false, rooms: 0, documents: 0, others: others - 1 }));
  await enter();
  await page.getByText("That email and password don't match an account.").waitFor({ timeout: 30_000 });
  check('It cannot be signed in to again', () => assert.ok(true));
  // the nightly clean-up leaves a file alone for its first ten minutes, so those are moved along
  await change(`storage_cleanup_jobs?owner_id=eq.${them.id}`, { created_at: new Date(Date.now() - 3_600_000).toISOString() });
  const waiting = await them.stored(), cleaned = await fetch(`${afterUrl}/api/internal/storage-cleanup`, { headers: { authorization: `Bearer ${process.env.CRON_SECRET}` } });
  const files = { waiting, cleaned: cleaned.status, stored: await them.stored(), jobs: (await service(`storage_cleanup_jobs?owner_id=eq.${them.id}&select=id`)).length };
  check('The nightly clean-up removes the uploaded files', () => assert.deepEqual(files, { waiting: true, cleaned: 200, stored: false, jobs: 0 }));
  const nobody = await fetch(`${afterUrl}/api/v1/account`, { method: 'DELETE' }), hidden = await fetch(`${beforeUrl}/api/v1/account`, { method: 'DELETE' });
  check('Nobody signed in deletes nothing, and with the flag off there is nothing there', () => assert.deepEqual([nobody.status, hidden.status], [401, 404]));
  check('No page errors', () => assert.deepEqual(pageErrors, []));
});

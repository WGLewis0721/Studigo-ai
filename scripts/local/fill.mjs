// Goes through the app on this computer as a child and a parent, and leaves the first test family with two classes,
// some won topics and the family plan. Run scripts/local/studigo.mjs first.
//
//   node scripts/local/fill.mjs
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

process.env.EVIDENCE_DIR ??= '.program-local/look';
const { quizzes } = await import('../program/quiz-run.mjs');
const { studentRun } = await import('../program/student-run.mjs');
const url = 'http://localhost:3000';
const file = (name) => fileURLToPath(new URL(`../../fixtures/${name}`, import.meta.url));
const NUMBERS = { three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19 };

// The first test family starts from nothing each time. Everyone else on this computer is left alone.
const root = fileURLToPath(new URL('../../', import.meta.url));
const env = await readFile(`${root}apps/web/.env.local`, 'utf8'), of = (name) => env.match(new RegExp(`^${name}=(.+)$`, 'm'))[1].trim();
const api = of('NEXT_PUBLIC_SUPABASE_URL'), secret = of('SUPABASE_SERVICE_ROLE_KEY');
assert.match(api, /^http:\/\/(127\.0\.0\.1|localhost):/, 'This script only runs against local Supabase.');
const [[email, password]] = Object.entries(JSON.parse(await readFile(`${root}.program-local/test-accounts.json`, 'utf8')));
const admin = async (path, method = 'GET', body) => {
  const response = await fetch(`${api}/auth/v1/admin/users${path}`, { method, headers: { apikey: secret, Authorization: `Bearer ${secret}`, 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) });
  assert.ok(response.ok, `${method} ${path}: ${response.status}`);
  return response.json();
};
const old = (await admin('?per_page=200')).users.find((user) => user.email === email);
if (old) await admin(`/${old.id}`, 'DELETE');
await admin('', 'POST', { email, password, email_confirm: true });

await studentRun({ folder: 'local', provenance: 'This computer. Practice answers written by hand, pretend payments.' }, async ({ page, logIn, report, check, service, change, pageErrors }) => {
  const { rightFor, daysPass } = quizzes({ page, service, change });
  let shot = 0;
  const started = Date.now();
  const look = async (name) => {
    await page.waitForTimeout(700);
    const file = `${String(++shot).padStart(2, '0')}-${name}.png`;
    await page.screenshot({ path: `${root}${process.env.EVIDENCE_DIR}/${file}` });
    console.log(`${Math.round((Date.now() - started) / 1000)}s ${file}`);
  };
  const map = () => page.locator('button.pMapPad').first().waitFor({ timeout: 60_000 });
  const newClass = async (name, files) => {
    if (!page.url().includes('/app/new')) await page.goto(`${url}/app/new`, { waitUntil: 'networkidle' });
    const mine = page.getByRole('button', { name: 'I have my own stuff' });
    await page.locator('.pFirstShow, .pFirstField').first().waitFor();
    if (await mine.count()) { await look('meet'); await mine.click(); }
    await page.locator('.pFirstField').fill(name);
    await look('name-a-class');
    await page.locator('.pFirstCard .pKey[data-size="big"]').click();
    await page.waitForURL(/\/app\/rooms\/[0-9a-f-]{36}/, { timeout: 60_000 });
    const room = page.url().match(/rooms\/([0-9a-f-]{36})/)[1];
    await page.locator('.pBagAdd input').setInputFiles(files.map(file));
    await look('bag-reading');
    await page.getByRole('button', { name: 'Go to my island' }).waitFor({ timeout: 240_000 });
    await look('bag-ready');
    await page.getByRole('button', { name: 'Go to my island' }).click();
    await map();
    await look('map');
    return room;
  };
  const quiz = async (room, title, wrong = []) => {
    if (!new URL(page.url()).pathname.endsWith(room) || new URL(page.url()).search) { await page.goto(`${url}/app/rooms/${room}`, { waitUntil: 'networkidle' }); await map(); }
    await page.locator(`button.pMapPad[title="${title}"]`).click();
    await page.locator('.pMapSheet[open]').waitFor();
    await look('topic');
    const built = page.waitForResponse((response) => response.url().endsWith('/api/quiz') && response.request().method() === 'POST', { timeout: 120_000 });
    await page.getByRole('button', { name: 'Try it myself' }).click();
    const response = await built;
    assert.ok(response.ok(), await response.text());
    const { questions } = await response.json();
    const rows = await service(`quiz_questions?id=in.(${questions.map((question) => question.id).join(',')})&select=id,kind,prompt,choices,correct_choice,expected_answer`);
    for (const [index, question] of questions.entries()) {
      const row = rows.find((item) => item.id === question.id), right = !wrong.includes(index);
      await page.locator('.pQuizPrompt').waitFor({ timeout: 60_000 });
      const reply = right ? rightFor(row) : row.kind === 'fill_blank' ? 'nothing' : (row.correct_choice + 1) % row.choices.length;
      if (typeof reply === 'string') await page.locator('.pQuizField').fill(reply); else await page.locator('.pQuizChoice').nth(reply).click();
      if (index === 0) await look('question');
      await page.getByRole('button', { name: right ? /^I'm sure/ : /^Just a guess/ }).click();
      await page.locator('.pQuizVerdictTitle').waitFor({ timeout: 60_000 });
      if (index < 2) await look(right ? 'got-it' : 'not-yet');
      await page.getByRole('button', { name: 'Next', exact: true }).click();
    }
    await page.locator('.pResult[data-done]').waitFor({ timeout: 30_000 });
    await look('results');
    report[`${title} ${shot}`] = await page.locator('.pResult').innerText();
    await page.getByRole('button', { name: 'Keep going' }).click();
    await map();
    await look('map-after');
  };
  const door = async () => {
    await page.locator('.guDoorLabel').filter({ hasText: 'times' }).waitFor();
    const [, left, right] = (await page.locator('.guDoorLabel').innerText()).match(/: (\w+) times (\w+)/);
    await look('grown-up-door');
    await page.locator('#grown-ups-answer').fill(String(NUMBERS[left] * NUMBERS[right]));
    await page.locator('#grown-ups-answer').press('Enter');
    await page.locator('.guPage').waitFor();
  };

  await logIn(url);
  await page.waitForURL(/\/app\/new/, { timeout: 60_000 });
  const civics = await newClass('Our Government', ['learn/synthetic-government-study-guide.pdf']);
  await quiz(civics, 'Three branches of government');
  await daysPass(civics, 3);
  await quiz(civics, 'Three branches of government');

  await page.goto(`${url}/app/new`, { waitUntil: 'networkidle' });
  await page.locator('.pFullTitle').waitFor();
  await look('second-class-asks-a-grown-up');
  const seen = await page.locator('main').innerText();
  check('The child sees no price and nothing to buy', () => assert.doesNotMatch(seen, /\$|price|buy|pay|subscri|upgrade/i));
  await page.goto(`${url}/app/grown-ups#membership`, { waitUntil: 'networkidle' });
  await door();
  await page.locator('.guMember').waitFor();
  await look('plan-free');
  await page.getByRole('button', { name: 'Get the family plan' }).click();
  await page.waitForURL(/\/pay\//);
  await look('pretend-payment');
  await page.getByRole('button', { name: 'Pay the stand-in' }).click();
  await page.waitForURL(/grown-ups\?plan=cs_/);
  await page.locator('.guMember .guNote').waitFor();
  await look('plan-on');

  const math = await newClass('Math', ['math/synthetic-linear-equations-study-guide.pdf', 'math/synthetic-linear-equations-worksheet.pdf']);
  await quiz(math, 'Solving linear equations', [1]);
  report.rooms = { civics, math };
  await page.goto(`${url}/app`, { waitUntil: 'networkidle' });
  await page.locator('.pHome .pGo .pKey').first().waitFor();
  await look('home');
  check('No page errors', () => assert.deepEqual(pageErrors, []));
});

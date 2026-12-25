// Plays the iPhone and iPad app the way a child would, drawn as a web page in Chromium: a grown-up signs in, a class
// is named, its files go in, a lesson is taken, a round is played, and its gem is on the map. Then the website opens the same account and
// shows the same gem. The last round is written down, so the real app can be played on an iPhone and an iPad simulator.
//
// Needs: local Supabase with seeded students, the model stand-in with STANDIN_SCRIPT=fixtures/math/scripted-practice.json,
// the website on AFTER_URL with STUDIGO_PLAY_FIRST=1, and apps/mobile exported and served by its scripts/stand.mjs on APP_URL.
//
//   node scripts/program/native-app-evidence.mjs
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { quizzes } from './quiz-run.mjs';
import { studentRun } from './student-run.mjs';

const app = process.env.APP_URL ?? 'http://127.0.0.1:8099', site = process.env.AFTER_URL ?? 'http://127.0.0.1:3001', root = fileURLToPath(new URL('../../', import.meta.url));
const SIZES = [['phone', 390, 844], ['small-phone', 375, 667], ['ipad', 820, 1180], ['ipad-side', 1180, 820]];
const files = ['synthetic-linear-equations-study-guide.pdf', 'synthetic-linear-equations-worksheet.pdf'].map((name) => `${root}fixtures/math/${name}`);
const [email, password] = Object.entries(JSON.parse(await readFile(`${root}.program-local/test-accounts.json`, 'utf8')))[0];

await studentRun({
  folder: 'native-app',
  provenance: 'The phone app exported as a web page, the real server, local Supabase, synthetic files and a seeded test student. No language model: the questions about ideas were written by hand.'
}, async ({ page, report, check, service, change, logIn, pageErrors }) => {
  const { rightFor, attempts } = quizzes({ page, service, change }), output = `${root}${process.env.EVIDENCE_DIR ?? 'artifacts/native-app'}/`, flow = [];
  const key = (name) => page.getByRole('button', { name, exact: typeof name === 'string' }).filter({ visible: true }).last();
  report.looks = {};

  /** Every size: nothing spills over the side, nothing to tap is too small, and none of it is under something else. */
  async function look(name) {
    for (const [size, width, height] of SIZES) {
      await page.setViewportSize({ width, height });
      await page.waitForTimeout(900);
      const seen = await page.evaluate(() => {
        const things = [...document.querySelectorAll('[role=button], [role=radio], input, textarea')].map((node) => ({ node, box: node.getBoundingClientRect(), name: node.getAttribute('aria-label') ?? node.innerText }))
          // a key further down a list is a scroll away, which is fine
          .filter(({ node, box }) => { for (let around = node.parentElement; around; around = around.parentElement) if (/auto|scroll/.test(getComputedStyle(around).overflowY)) { const seen = around.getBoundingClientRect(), y = box.top + box.height / 2; if (y < seen.top || y > seen.bottom) return false; } return true; })
          .filter(({ node, box, name }) => name !== 'Close' && box.width && box.bottom > 0 && box.top < innerHeight && box.right > 0 && box.left < innerWidth && !node.closest('[aria-hidden=true]') && node.type !== 'file');
        const over = document.querySelector('[aria-modal=true], [role=dialog]');
        return {
          wide: document.documentElement.scrollWidth - innerWidth,
          small: things.filter(({ box }) => box.height < 43.5 || box.width < 43.5).map(({ name }) => name),
          under: things.filter(({ node, box }) => { const x = box.left + box.width / 2, y = box.top + box.height / 2; return (!over || over.contains(node)) && x > 0 && y > 0 && x < innerWidth && y < innerHeight && !node.contains(document.elementFromPoint(x, y)); }).map(({ name }) => name)
        };
      });
      report.looks[`${name}-${size}`] = seen;
      check(`${name}, ${size}: it fits`, () => assert.ok(seen.wide <= 0, `${seen.wide}px too wide`));
      check(`${name}, ${size}: every key is big enough and can be reached`, () => assert.deepEqual([seen.small, seen.under], [[], []]));
      const file = `${name}-${size}.png`;
      await page.screenshot({ path: output + file });
      report.screenshots.push(file);
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(400);
  }
  async function signIn(secret = password) {
    await page.getByLabel('Email').fill(email);
    await page.getByLabel('Password').fill(secret);
    await key('Sign in').click();
  }
  /** One round, every answer right, from the key that starts it. `note` writes the taps down for the simulators. */
  async function round(from, note = false) {
    const built = page.waitForResponse((response) => response.url().endsWith('/api/quiz') && response.request().method() === 'POST', { timeout: 120_000 });
    await key(from).click();
    const { questions } = await (await built).json(), rows = await service(`quiz_questions?id=in.(${questions.map(({ id }) => id).join(',')})&select=id,kind,prompt,choices,correct_choice,expected_answer`);
    for (const [i, question] of questions.entries()) {
      const answer = rightFor(rows.find((row) => row.id === question.id)), typed = typeof answer === 'string';
      if (typed) await page.getByLabel('Your answer').fill(answer);
      else await page.getByRole('radio').nth(answer).click();
      if (i === 0 && !note) await look('question');
      if (note) flow.push(typed ? { type: answer } : { choice: answer, name: await page.getByRole('radio').nth(answer).getAttribute('aria-label') });
      await key(/^I'm sure/).click();
      await key('Next').waitFor({ timeout: 60_000 });
      if (i === 0 && !note) await look('answer');
      await key('Next').click();
    }
    await key('Keep going').waitFor({ timeout: 30_000 });
    return questions.length;
  }

  // --- Signing in -----------------------------------------------------------------------------------------------
  await page.goto(app, { waitUntil: 'networkidle' });
  await page.getByLabel('Email').waitFor({ timeout: 60_000 });
  await look('sign-in');
  await signIn('not-the-password');
  await page.getByText("That email and password don't match an account.").waitFor({ timeout: 30_000 });
  check('A wrong password is said in plain words', () => assert.ok(true));
  await signIn();

  // --- The first class ------------------------------------------------------------------------------------------
  await key('I have my own stuff').waitFor({ timeout: 60_000 });
  await look('meet');
  await key('I have my own stuff').click();
  await page.getByLabel('What are you learning?').last().fill('Algebra');
  await look('name-a-class');
  await key('Make my island').click();
  await key(/^Take a picture/).waitFor({ timeout: 60_000 });
  await look('files-empty');
  const chooser = page.waitForEvent('filechooser');
  await key('Pick a file').click();
  await (await chooser).setFiles(files);
  await key('Go to my island').waitFor({ timeout: 240_000 });
  const [room] = await service('study_rooms?title=eq.Algebra&select=id,title&order=created_at.desc'), saved = await service(`documents?room_id=eq.${room.id}&select=name,source_type,status&order=name`);
  report.documents = saved;
  check('Both files went in from the phone and were read', () => assert.deepEqual(saved.map((file) => [file.source_type, file.status]), [['study_guide', 'ready'], ['worksheet', 'ready']]));
  await look('files-ready');

  // --- The map and a round --------------------------------------------------------------------------------------
  await key('Go to my island').click();
  const pad = key(/^Solving linear equations\. /);
  await pad.waitFor({ timeout: 60_000 });
  await look('map');
  await pad.click();
  await key('Try it myself').waitFor();
  await look('topic');

  // --- A lesson first: the page, one worked together, then a few questions about it ------------------------------
  const worked = page.waitForResponse((response) => response.url().includes('/api/learn/math'), { timeout: 120_000 });
  await key('Show me how').click();
  const { math } = await (await worked).json();
  await key('Show me one').waitFor({ timeout: 60_000 });
  await look('lesson-page');
  await key('Show me one').click();
  await key('Go').click();
  await look('lesson-watch');
  for (let move = 1; move < math.watch.moves.length; move += 1) await key('Next').click();
  await key('My turn').click();
  for (const [at, move] of math.together.moves.entries()) {
    if (!move.choices.length) { await key('Next').click(); continue; }
    const lines = page.getByLabel('Which line comes next?').getByRole('button');
    if (at === 0) { await lines.nth(move.choices.findIndex((choice) => choice.why !== null)).click(); await look('lesson-together'); }
    await lines.nth(move.choices.findIndex((choice) => choice.why === null)).click();
  }
  await key('Next').click();
  let questions = 0;
  for (; questions < 20 && !await key('Win the gem').isVisible(); questions += 1) {
    if (questions === 0) { await page.getByRole('radio').first().click(); await look('lesson-question'); await key('Check it').click(); await key('Next').waitFor(); await look('lesson-answer'); }
    else { await key(/^(Hint|Show me)$/).click(); if (!await key('Next').isVisible()) await key('Show me').click(); }
    await key('Next').click();
    await Promise.race([key(/^(Hint|Show me)$/).waitFor({ timeout: 30_000 }), key('Win the gem').waitFor({ timeout: 30_000 })]);
  }
  await look('lesson-done');
  const before = await attempts(room.id);
  check('A lesson is help, so it is never counted as an answer', () => assert.deepEqual([questions > 2, before.length], [true, 0]));
  const asked = await round('Win the gem'), kept = await attempts(room.id);
  check('Every answer is saved by the server', () => assert.equal(kept.filter((attempt) => attempt.is_correct).length, asked));
  await look('results');
  report.won = await page.getByLabel('What you won').innerText();
  check('The round won a gem', () => assert.match(report.won, /New gem/));
  await key('Keep going').click();
  await key(/^Solving linear equations, with its gem\. /).waitFor({ timeout: 30_000 });
  await look('map-with-gem');
  await key('Back to your islands').click();
  await key('Algebra').waitFor({ timeout: 30_000 });
  await look('home');

  // --- Whose it is ---------------------------------------------------------------------------------------------
  const token = await page.evaluate(() => { const name = Object.keys(localStorage).find((item) => /auth-token/.test(item)); return JSON.parse(localStorage.getItem(name)).access_token; });
  const ask = async (path, authorization, cookie) => (await fetch(site + path, { headers: { ...(authorization ? { authorization } : {}), ...(cookie ? { cookie } : {}) }, redirect: 'manual' })).status;
  const web = await page.context().browser().newContext({ viewport: { width: 390, height: 844 } }), screen = await web.newPage();
  await logIn(site, screen);
  const cookie = (await web.cookies()).map(({ name, value }) => `${name}=${value}`).join('; ');
  report.access = {
    token: await ask('/api/v1/home', `Bearer ${token}`), nobody: await ask('/api/v1/home'), cookie: await ask('/api/v1/home', null, cookie),
    forged: await ask('/api/v1/home', `Bearer ${token.slice(0, -6)}AAAAAA`, cookie), malformed: await ask('/api/v1/home', 'Basic abc', cookie), elsewhere: await ask(`/api/v1/rooms/${crypto.randomUUID()}`, `Bearer ${token}`)
  };
  check('Only a real sign-in gets an answer, and a bad token never borrows a cookie', () => assert.deepEqual(report.access, { token: 200, nobody: 401, cookie: 200, forged: 401, malformed: 401, elsewhere: 404 }));

  // --- The same account on the website -------------------------------------------------------------------------
  await screen.goto(`${site}/app/rooms/${room.id}`, { waitUntil: 'networkidle' });
  report.website = await screen.locator('button.pMapPad[title]').evaluateAll((nodes) => nodes.map((node) => ({ title: node.title, gem: Boolean(node.querySelector('.pMapGem')) })));
  await screen.screenshot({ path: `${output}website-same-gem.png` });
  check('The gem won on the phone is on the website', () => assert.ok(report.website.find((topic) => topic.title === 'Solving linear equations')?.gem, JSON.stringify(report.website)));
  await web.close();

  // --- Signing out ---------------------------------------------------------------------------------------------
  await key('For grown-ups').click();
  await key('Sign out').waitFor();
  await look('grown-ups');
  await key('Sign out').click();
  await page.getByLabel('Email').waitFor({ timeout: 30_000 });
  await page.waitForTimeout(500);
  const left = await page.evaluate(() => Object.keys(localStorage).filter((name) => /facts:|auth-token/.test(name)));
  check('Nothing of theirs stays on the phone after signing out', () => assert.deepEqual(left, []));

  // --- Once more, written down for the simulators --------------------------------------------------------------
  await fetch(`${app}/__reset`, { method: 'POST' });
  await signIn();
  await key('Algebra').click();
  await key(/^Adding fractions/).click();
  await key('Show me how').click();
  await page.getByRole('heading', { name: /^From / }).waitFor({ timeout: 60_000 });
  await key('Back to the map').click();
  await key(/^Adding fractions/).click();
  await round('Try it myself', true);
  await key('Keep going').click();
  await key(/^Adding fractions/).waitFor();
  await key('Back to your islands').click();
  await key('Algebra').waitFor();
  await page.waitForTimeout(1500);
  await writeFile(`${output}flow.json`, JSON.stringify(flow, null, 2));
  report.pageErrors = pageErrors;
  check('Nothing broke along the way', () => assert.deepEqual(pageErrors, []));
});

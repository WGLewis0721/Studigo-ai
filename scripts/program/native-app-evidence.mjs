// Plays the iPhone and iPad app the way a child would, drawn as a web page in Chromium: a grown-up signs in, a class
// is named, its files go in, a lesson is taken, a round is played, and its gem is on the map. Then the website opens the
// same account and shows the same gem. native-app-more-evidence.mjs goes on from there.
//
// Needs: local Supabase with seeded students, the model stand-in with STANDIN_SCRIPT=fixtures/math/scripted-practice.json,
// the website on AFTER_URL with STUDIGO_PLAY_FIRST=1, and apps/mobile exported and served by its scripts/stand.mjs on APP_URL.
//
//   node scripts/program/native-app-evidence.mjs
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { appHands } from './native-app-hands.mjs';
import { studentRun } from './student-run.mjs';

const app = process.env.APP_URL ?? 'http://127.0.0.1:8099', site = process.env.AFTER_URL ?? 'http://127.0.0.1:3001', root = fileURLToPath(new URL('../../', import.meta.url));
const files = ['synthetic-linear-equations-study-guide.pdf', 'synthetic-linear-equations-worksheet.pdf'].map((name) => `${root}fixtures/math/${name}`);
const [email, password] = Object.entries(JSON.parse(await readFile(`${root}.program-local/test-accounts.json`, 'utf8')))[0];

await studentRun({
  folder: 'native-app',
  provenance: 'The phone app exported as a web page, the real server, local Supabase, synthetic files and a seeded test student. No language model: the questions about ideas were written by hand.'
}, async ({ page, report, check, service, change, logIn, pageErrors }) => {
  const output = `${root}${process.env.EVIDENCE_DIR ?? 'artifacts/native-app'}/`;
  const { key, look, signIn, round, attempts } = appHands({ page, report, check, service, change }, { output, email, password });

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

  report.pageErrors = pageErrors;
  check('Nothing broke along the way', () => assert.deepEqual(pageErrors, []));
});

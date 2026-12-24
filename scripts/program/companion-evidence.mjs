// Runs the 3D companion through the real app with a signed-in student: first setup, a lesson with a hint,
// a quiz, touch, his menu and calm mode, at four widths. Then compares page loading with him off and on.
//
// Needs: local Supabase with migrations and seeded students (local-stack.mjs), the model stand-in with
// STANDIN_SCRIPT=fixtures/learn/scripted-answers.json, and two servers built with
// NEXT_PUBLIC_STUDIGO_COMPANION_PATIENT=1: BEFORE_URL with STUDIGO_COMPANION_3D=0 and AFTER_URL with it on.
//
//   node scripts/program/companion-evidence.mjs
import assert from 'node:assert/strict';
import { studentRun } from './student-run.mjs';

const beforeUrl = process.env.BEFORE_URL ?? 'http://127.0.0.1:3000';
const afterUrl = process.env.AFTER_URL ?? 'http://127.0.0.1:3001';
const GUIDE = 'synthetic-government-study-guide.pdf';
const ALL = [[320, 700], [820, 1180], [1440, 900], [390, 844]];

await studentRun({
  folder: 'companion',
  files: 'fixtures/learn/',
  // There is no graphics card here, so he is drawn in software and slowly. Speed is measured on a real computer.
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  provenance: 'Real app, local Supabase, a synthetic study guide, seeded test student, no language model. Studigo is drawn by the renderer that ships, in software because the test computer has no graphics card.'
}, async ({ page, seen, report, check, shots, upload, signIn, pageErrors }) => {
  report.companion = {};
  /** Where he is, and every control or question he covers. */
  const look = (on = page) => on.evaluate(() => {
    const shown = (node) => node && node.getClientRects().length > 0;
    const his = document.querySelector('.cmpHost');
    const window_ = document.querySelector('.cmp:not([hidden])'), band = [...document.querySelectorAll('.cmpSpot')].find((spot) => shown(spot) && spot.querySelector('.cmpStage'));
    const live = document.querySelector('[data-live] > .cmpLive');
    const box = (band ?? window_)?.getBoundingClientRect();
    const under = [...document.querySelectorAll('.modeSurface :is(button, a, input, textarea, .quizPrompt, .learnAsk)')].filter((node) => {
      if (!shown(node) || node.closest('.cmpSpot') || his?.contains(node)) return false;
      const at = node.getBoundingClientRect(), x = at.left + at.width / 2, y = at.top + at.height / 2;
      return x > 0 && y > 0 && x < innerWidth && y < innerHeight && his?.contains(document.elementFromPoint(x, y));
    });
    return {
      place: band ? 'band' : window_?.dataset.look ?? (shown(document.querySelector('.cmpTab')) ? 'tab' : null), live: Boolean(live?.width),
      box: box && [box.x, box.y, box.width, box.height].map(Math.round), covers: under.map((node) => node.innerText?.trim().slice(0, 40) || node.className),
      hint: [...document.querySelectorAll('.cmpHint:not([hidden])')].map((node) => node.innerText.replace(/\s+/g, ' ').trim())[0] ?? null
    };
  });
  const awake = (on = page) => on.waitForFunction(() => document.querySelector('[data-live] > .cmpLive')?.width, null, { timeout: 60_000 });
  async function everywhere(name, wide = 'card', narrow = 'band') {
    for (const [width, height] of ALL) {
      await page.setViewportSize({ width, height });
      // a student who has just been told how they did is reading that
      await page.evaluate(() => document.querySelector('.quizFeedback')?.scrollIntoView({ block: 'center' }));
      await page.waitForTimeout(1500);
      const now = await look();
      report.companion[`${name}-${width}`] = now;
      // the smallest phones have no room for a band, so he waits in his small window or behind his tab
      if (width < 360 && narrow === 'band') check(`${name}: he keeps out of the way at ${width}px`, () => assert.ok(['small', 'tab'].includes(now.place), String(now.place)));
      else check(`${name}: he is alive in his ${width >= 1240 ? wide : narrow} at ${width}px`, () => { assert.equal(now.place, width >= 1240 ? wide : narrow); assert.ok(now.live, 'still a drawing'); });
      check(`${name}: he covers no control and no question at ${width}px`, () => assert.deepEqual(now.covers, []));
    }
    await shots(name, ALL, { here: true });
  }
  const moved = () => page.waitForResponse((response) => response.url().endsWith('/api/learn/mission') && response.request().method() === 'POST');

  // --- Home, before there is a room ------------------------------------------------------------
  let onStage = false;
  const watching = page.waitForFunction(() => document.querySelector('.stgBody[data-live] > .cmpLive')?.width, null, { timeout: 60_000 }).then(async () => { onStage = true; await page.screenshot({ path: `${process.env.EVIDENCE_DIR ?? 'artifacts/companion'}/first-room-390.png` }); }).catch(() => {});
  const room = await signIn(afterUrl, { title: 'Our government', subject: 'Government', pause: () => watching });
  check('First setup: he is alive on his stage', () => assert.ok(onStage));

  // --- A lesson, a hint and an answer ------------------------------------------------------------
  await upload(GUIDE, 'study_guide');
  await page.goto(`${afterUrl}/app/rooms/${room}?mode=learn`, { waitUntil: 'networkidle' });
  await awake();
  await everywhere('journal');
  let answer = moved();
  await seen(page.getByRole('button', { name: 'Start quest →' })).click();
  await answer;
  await page.locator('.learnGo').waitFor();
  answer = moved();
  await page.locator('.learnGo').click();
  await answer;
  await page.locator('.learnChoice, .learnWord').first().waitFor();
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.waitForTimeout(1500);
  const offered = await look();
  check('Lesson: his card offers the hint the page has', () => assert.equal(offered.hint, '? Need a hint?'));
  await everywhere('question');
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.waitForTimeout(800);
  await page.locator('.cmpHint').click();
  await page.waitForTimeout(800);
  const crossed = await page.locator('.learnChoice, .learnWord').evaluateAll((nodes) => nodes.filter((node) => node.disabled).length);
  check('Lesson: his hint is the page\'s own hint', () => assert.equal(crossed, 1));
  await page.locator(':is(.learnChoice, .learnWord):not([disabled])').first().click();
  await page.locator('.learnGo').click();
  await page.locator('.learnAnswerFeedback').waitFor();
  await everywhere('answered');

  // --- A quiz question, answered on a phone ----------------------------------------------------------
  await page.goto(`${afterUrl}/app/rooms/${room}?mode=quiz`, { waitUntil: 'networkidle' });
  await awake();
  await page.getByRole('button', { name: 'Start quiz' }).click();
  await page.locator('.quizPrompt').waitFor({ timeout: 60_000 });
  await everywhere('quiz');
  await page.locator('.choiceItem').first().click();
  await page.locator('.confidenceButton').last().click();
  const submit = page.getByRole('button', { name: 'Submit answer' });
  if (await submit.count()) await submit.click();
  await page.locator('.quizFeedback').waitFor({ timeout: 60_000 });
  await page.waitForTimeout(1200);
  const reacting = await page.evaluate(() => { const at = document.querySelector('.cmpSpot:has(.cmpStage)').getBoundingClientRect(); return [at.top, at.bottom, innerHeight]; });
  check('Quiz: he is on screen beside the feedback on a phone', () => assert.ok(reacting[0] >= 0 && reacting[1] <= reacting[2], JSON.stringify(reacting)));
  await everywhere('quiz-answered');

  // --- Touch, his menu, small, seat, calm -------------------------------------------------------------
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.waitForTimeout(1200);
  const hit = await page.locator('.cmp .cmpHit').boundingBox();
  await page.mouse.click(hit.x + hit.width / 2, hit.y + hit.height * 0.45);
  await page.waitForTimeout(900);
  await page.screenshot({ path: `${process.env.EVIDENCE_DIR ?? 'artifacts/companion'}/poked-1440.png` });
  await page.locator('.cmpSill').click();
  const sheet = page.locator('.cmpSheet');
  await sheet.waitFor();
  for (const name of ['Speech', 'Voice', 'Calm']) await sheet.locator('label').filter({ hasText: name }).locator('input').check();
  await page.screenshot({ path: `${process.env.EVIDENCE_DIR ?? 'artifacts/companion'}/menu-1440.png` });
  await sheet.getByRole('button', { name: 'Done' }).click();
  await page.locator('.cmpMin').click();
  await page.waitForTimeout(900);
  const small = await look();
  check('He can be made small, and covers nothing then either', () => { assert.equal(small.place, 'small'); assert.deepEqual(small.covers, []); });
  await page.reload({ waitUntil: 'networkidle' });
  await awake();
  const kept = await page.evaluate((id) => JSON.parse(localStorage.getItem(`studigo.companion.${id}`)), room);
  check('His settings are still there after a reload', () => assert.deepEqual([kept.speech, kept.sound, kept.calm, kept.small], [true, true, true, true]));

  // --- What he costs a page that is loading ----------------------------------------------------------------
  report.loading = {};
  for (const [name, url] of [['off', beforeUrl], ['on', afterUrl]]) {
    await page.goto(`${url}/app/rooms/${room}?mode=quiz`, { waitUntil: 'load' });
    await page.waitForTimeout(6000);
    report.loading[name] = await page.evaluate(() => {
      const done = performance.getEntriesByType('navigation')[0].loadEventEnd;
      const files = performance.getEntriesByType('resource');
      return {
        scripts: files.filter((file) => file.initiatorType === 'script').map((file) => ({ name: new URL(file.name).pathname, size: file.encodedBodySize, early: file.startTime < done })),
        character: files.filter((file) => /mascot\/character\/studigo/.test(file.name)).map((file) => ({ name: file.name.split('/').pop(), afterLoad: Math.round(file.startTime - done) }))
      };
    });
  }
  const { off, on } = report.loading;
  // By name, not by total: which of the app's own late scripts beat the load event changes from run to run.
  const extra = on.scripts.filter((script) => script.early && !off.scripts.some((same) => same.name === script.name));
  check('Off: nothing of the 3D character is fetched', () => assert.deepEqual(off.character, []));
  check('On: he is only fetched after the page has loaded', () => { assert.equal(on.character.length, 2); assert.ok(on.character.every((file) => file.afterLoad >= 0), JSON.stringify(on.character)); });
  check('On: the page itself loads no more than 3 KB of extra code', () => assert.ok(extra.reduce((sum, script) => sum + script.size, 0) < 3072, JSON.stringify(extra)));
  check('No page errors', () => assert.deepEqual(pageErrors, []));
});

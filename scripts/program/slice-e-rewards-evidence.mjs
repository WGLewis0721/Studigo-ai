// Runs the rewards scenario in the real app: a student wins something by getting a topic right alone,
// puts it on Studigo, finds it there on another device, and keeps it when the topic later slips.
// Wrong answers, repeats and made-up claims win nothing.
//
// Needs: local Supabase with migrations and seeded students (local-stack.mjs), the model stand-in with
// STANDIN_SCRIPT=fixtures/math/scripted-practice.json, and two servers on the same database: BEFORE_URL
// with STUDIGO_REWARDS=0 and AFTER_URL with it on.
//
//   node scripts/program/slice-e-rewards-evidence.mjs
import assert from 'node:assert/strict';
import { quizzes } from './quiz-run.mjs';
import { studentRun } from './student-run.mjs';

const beforeUrl = process.env.BEFORE_URL ?? 'http://127.0.0.1:3000';
const afterUrl = process.env.AFTER_URL ?? 'http://127.0.0.1:3001';
const PHONE = [[390, 844]];
const EVERY = [[320, 700], [820, 1180], [1440, 900], [390, 844]];
const EQUATIONS = 'Solving linear equations';

await studentRun({
  folder: 'slice-e-rewards',
  provenance: 'Real app, local Supabase, a synthetic worksheet and study guide, seeded test student. No language model: the topic list and the questions about ideas were written by hand (fixtures/math/scripted-practice.json). Days pass by moving saved answers back in time.'
}, async ({ browser, page, logIn, report, check, service, change, shots, upload, signIn, pageErrors }) => {
  const { start, startQuiz, wrongFor, rightFor, reply, next, daysPass } = quizzes({ page, service, change });
  const dialog = page.locator('dialog.reveal[open]');
  const ledger = async () => (await service('reward_ledger?select=kind,key,source,evidence&order=kind,key'));
  const items = async () => (await ledger()).filter((row) => row.kind === 'item').map((row) => row.key).sort();
  const wearing = async () => (await service('companion_appearance?select=wearing'))[0]?.wearing ?? {};
  const read = (on = page) => on.evaluate(() => ({
    says: document.querySelector('.closetHead .pageLede').innerText,
    mirror: document.querySelector('.closetLine').innerText,
    drawn: document.querySelector('.closetMirror .stgPose.on')?.getAttribute('src') ?? null,
    yours: [...document.querySelectorAll('label.closetItem')].map((node) => `${node.querySelector('b').innerText}: ${node.querySelector('small').innerText}`),
    toWin: [...document.querySelectorAll('.closetLocked')].map((node) => [node.querySelector('b').innerText, node.querySelector('small').innerText, node.querySelector('.closetCount')?.innerText.trim()].filter(Boolean).join(' | '))
  }));
  report.closet = {};
  async function closet(name, widths = PHONE) {
    await page.goto(`${afterUrl}/app/closet`, { waitUntil: 'networkidle' });
    await page.locator('.closet').waitFor();
    await page.waitForTimeout(1000);
    const seen = await read();
    report.closet[name] = seen;
    console.log(`\n[${name}] ${JSON.stringify(seen)}`);
    await shots(name, widths, { here: true });
    return seen;
  }
  async function take({ rows }, how, during) {
    for (const [at, row] of rows.entries()) {
      const { right, sure } = how(row);
      await reply(right ? rightFor(row) : wrongFor(row), sure);
      if (during) await during(at);
      await next();
    }
    await page.locator('.quizScoreCard').waitFor();
  }
  /** Waits for the surprise, and checks it can be read and answered at every size. */
  async function surprise(name) {
    await dialog.waitFor({ timeout: 30_000 });
    const said = await dialog.innerText();
    (report.surprises ??= []).push(said);
    console.log(`\n[${name}] ${JSON.stringify(said)}`);
    await shots(name, EVERY, { here: true });
    for (const [width, height] of EVERY) {
      await page.setViewportSize({ width, height });
      const inReach = await dialog.evaluate((node) => [...node.querySelectorAll('button')].map((button) => {
        const at = button.getBoundingClientRect();
        return button.contains(document.elementFromPoint(at.left + at.width / 2, at.top + at.height / 2)) && at.height >= 44;
      }));
      check(`${name}: both choices are on screen at ${width}px`, () => assert.deepEqual(inReach, [true, true]));
    }
    return said;
  }
  const stays = async (ms = 3500) => { await page.waitForTimeout(ms); return dialog.count(); };

  // --- Nothing yet ----------------------------------------------------------------------------------
  const room = await signIn(afterUrl, { title: 'Algebra' });
  await upload('synthetic-linear-equations-worksheet.pdf', 'worksheet');
  await upload('synthetic-linear-equations-study-guide.pdf', 'study_guide');
  const topics = await service(`topics?room_id=eq.${room}&active=eq.true&select=id,title`);
  const titleOf = (row) => topics.find((topic) => topic.id === row.topic_id).title;
  const empty = await closet('closet-1-empty', EVERY);
  check('An empty closet says how to win each thing, and gives nothing away', () => {
    assert.deepEqual(empty.yours, []);
    assert.equal(empty.toWin.length, 7);
    assert.equal(empty.toWin[0], 'Flight goggles | Get a topic right on your own.');
  });

  // --- Wrong answers, and a claim that is not true ----------------------------------------------------
  await take(await startQuiz(afterUrl, room), () => ({ right: false, sure: 2 }));
  const afterWrong = await stays();
  const nothing = await ledger();
  check('A whole quiz of wrong answers wins nothing', () => assert.deepEqual([afterWrong, nothing], [0, []]));
  const call = (method, body) => page.evaluate(async ([verb, sent]) => {
    const response = await fetch('/api/rewards', { method: verb, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(sent) });
    return { status: response.status, body: await response.json() };
  }, [method, body]);
  const claims = [
    await call('POST', { roomId: room, kind: 'item', key: 'sash', items: ['sash'], achievements: [`learn:still:${topics[0].id}`] }),
    await call('PATCH', { wearing: 'sash' }), await call('PATCH', { wearing: { head: 'goggles' } }), await call('PATCH', { revealed: ['goggles'] }),
    await call('POST', { roomId: '00000000-0000-4000-8000-0000000000ff' })
  ];
  report.claims = claims.map(({ status, body }) => ({ status, error: body.error ?? null }));
  const stillNothing = [await ledger(), await wearing()];
  check('Asking for a prize does not win it', () => {
    assert.deepEqual(claims.map((claim) => claim.status), [200, 409, 400, 200, 404]);
    assert.deepEqual(stillNothing, [[], {}]);
  });

  // --- The first win ----------------------------------------------------------------------------------
  let interrupted = 0;
  await take(await startQuiz(afterUrl, room), (row) => ({ right: titleOf(row) === EQUATIONS, sure: 3 }), async () => { interrupted += await stays(2500); });
  check('A win waits for the end of the quiz', () => assert.equal(interrupted, 0));
  const first = await surprise('win-1-goggles');
  check('It says what the student did, then what he won', () => {
    assert.match(first, /You got a topic right, all on your own\./);
    assert.match(first, /Flight goggles, unlocked!/);
  });
  await dialog.getByRole('button', { name: 'Put it on him' }).click();
  await page.waitForFunction(() => document.querySelector('.cmp')?.dataset.outfit === 'goggles');
  await page.waitForTimeout(1500);
  await shots('win-2-wearing', PHONE);
  const drawn = await page.locator('.cmpPose.on').getAttribute('src');
  check('His window shows them right away', () => assert.match(drawn, /dressed\/goggles/));
  const saved = [await items(), await wearing(), (await ledger()).filter((row) => row.kind === 'achievement')];
  check('The ledger holds one stamp and one prize, with ids and no student text', () => {
    assert.deepEqual(saved[0], ['goggles']);
    assert.deepEqual(saved[1], { head: 'goggles' });
    assert.equal(saved[2].length, 1);
    assert.deepEqual(Object.keys(saved[2][0].evidence).sort(), ['roomId', 'topicId']);
  });

  // --- More of the same, and the same request many times ------------------------------------------------
  await take(await startQuiz(afterUrl, room), (row) => ({ right: titleOf(row) === EQUATIONS, sure: 3 }));
  const repeats = await stays();
  await page.evaluate((id) => Promise.all(Array.from({ length: 8 }, () => fetch('/api/rewards', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ roomId: id }) }))), room);
  const same = await ledger();
  check('More right answers on the same topic win nothing more', () => assert.deepEqual([repeats, same.length], [0, 2]));

  // --- Coming back another day --------------------------------------------------------------------------
  await daysPass(room, 1);
  await take(await startQuiz(afterUrl, room), (row) => ({ right: titleOf(row) === EQUATIONS, sure: 3 }));
  const second = await surprise('win-3-glasses');
  check('Still knowing it a day later wins the next one', () => {
    assert.match(second, /You came back another day and still knew it\./);
    assert.match(second, /Reading glasses, unlocked!/);
  });
  await dialog.getByRole('button', { name: 'Save it for later' }).click();
  await page.reload({ waitUntil: 'networkidle' });
  const announcedAgain = await stays();
  const kept = await wearing();
  check('Saved for later: he keeps what he had on, and it is not announced twice', () => assert.deepEqual([kept, announcedAgain], [{ head: 'goggles' }, 0]));

  // --- The closet -----------------------------------------------------------------------------------------
  await page.goto(`${afterUrl}/app`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(1500);
  await shots('home-goggles', EVERY, { here: true });
  const two = await closet('closet-2-two', EVERY);
  check('The closet shows what is won and what is left', () => {
    assert.deepEqual(two.yours, ['Just me: Put it on', 'Flight goggles: Wearing it', 'Reading glasses: Put it on']);
    assert.equal(two.toWin.length, 5);
    assert.ok(two.toWin.includes('Explorer hat | Get 3 topics right on your own. | 1 of 3'));
  });
  await page.locator('input[name="outfit"][value="goggles"]').focus();
  await page.keyboard.press('ArrowDown');
  await page.waitForFunction(() => document.querySelector('.closetMirror .stgPose.on')?.getAttribute('src').includes('reader'), null, { timeout: 15_000 });
  await page.waitForTimeout(1500);
  const mirror = await read();
  check('Arrow keys change his outfit, and he has something to say about it', () => assert.deepEqual([mirror.mirror, mirror.yours[2]], ['I can see it clearly. You remembered.', 'Reading glasses: Wearing it']));
  await shots('closet-3-glasses', PHONE);

  const elsewhere = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
  const other = await elsewhere.newPage();
  await logIn(afterUrl, other);
  await other.goto(`${afterUrl}/app/rooms/${room}?mode=mastery`, { waitUntil: 'networkidle' });
  await other.waitForFunction(() => document.querySelector('.cmp')?.dataset.outfit === 'reader', null, { timeout: 30_000 });
  await other.waitForTimeout(1500);
  await other.screenshot({ path: new URL(`../../${process.env.EVIDENCE_DIR ?? 'artifacts/slice-e-rewards'}/another-device-1440.png`, import.meta.url) });
  report.screenshots.push('another-device-1440.png');
  const there = await other.locator('dialog.reveal[open]').count();
  check('On another device he has the same thing on, and nothing is announced again', () => assert.equal(there, 0));
  await elsewhere.close();

  // --- It slips ---------------------------------------------------------------------------------------------
  await daysPass(room, 4);
  await take(await startQuiz(afterUrl, room), () => ({ right: false, sure: 2 }));
  await page.goto(`${afterUrl}/app/rooms/${room}?mode=mastery`, { waitUntil: 'networkidle' });
  const stamps = await page.locator('.stampCard').filter({ hasText: EQUATIONS }).locator('.stamp[data-earned]').count();
  const afterSlip = [await items(), await wearing()];
  check('Forgetting it takes the stamp off Progress and leaves the prize alone', () => assert.deepEqual([stamps, ...afterSlip], [1, ['goggles', 'reader'], { eyes: 'reader' }]));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${afterUrl}/app/closet`, { waitUntil: 'networkidle' });
  await page.locator('input[name="outfit"][value="none"]').check({ force: true });
  await page.waitForTimeout(1500);
  const bare = await wearing();
  check('He can take it off', () => assert.deepEqual(bare, {}));

  // --- Switched off -------------------------------------------------------------------------------------------
  await page.goto(`${beforeUrl}/app/closet`, { waitUntil: 'networkidle' });
  const offPage = await page.locator('.closet').count();
  await page.goto(`${beforeUrl}/app`, { waitUntil: 'networkidle' });
  const offLinks = await page.locator('a[href^="/app/closet"]').count();
  const offCall = await call('POST', { roomId: room });
  check('With the switch off there is no closet, no link and no route', () => assert.deepEqual([offPage, offLinks, offCall.status], [0, 0, 404]));
  await shots('before-home', [[1440, 900], [390, 844]], { here: true });
  check('No page errors', () => assert.deepEqual(pageErrors, []));
});

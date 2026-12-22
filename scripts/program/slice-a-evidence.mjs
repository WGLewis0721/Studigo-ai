// Runs the slice A acceptance scenario in the real app, as a student would, and saves what happened.
//
// Needs: local Supabase with migrations and seeded students (local-stack.mjs), the model stand-in,
// and two servers built from the same code: BEFORE_URL with STUDIGO_MATH_COACH=0, AFTER_URL with it on.
//
//   node scripts/program/slice-a-evidence.mjs
import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const root = fileURLToPath(new URL('../../', import.meta.url));
const beforeUrl = process.env.BEFORE_URL ?? '';
const afterUrl = process.env.AFTER_URL ?? 'http://127.0.0.1:3001';
const standin = process.env.STANDIN_URL ?? 'http://127.0.0.1:4010';
const output = root + (process.env.EVIDENCE_DIR ?? 'artifacts/slice-a') + '/';
const fixtures = root + 'fixtures/math/';
const WIDTHS = [[320, 700], [390, 844], [820, 1180], [1440, 900]];
const PROBLEM_3 = '2(x - 3) + 4 = 3x/2 - 1';

await mkdir(output, { recursive: true });
const env = Object.fromEntries(
  (await readFile(root + 'apps/web/.env.local', 'utf8')).split(/\r?\n/).filter((line) => /^[A-Z]/.test(line)).map((line) => [line.slice(0, line.indexOf('=')), line.slice(line.indexOf('=') + 1)])
);
assert.match(env.NEXT_PUBLIC_SUPABASE_URL, /^http:\/\/(127\.0\.0\.1|localhost):/, 'This script only runs against local Supabase.');
const [email, password] = Object.entries(JSON.parse(await readFile(root + '.program-local/test-accounts.json', 'utf8')))[0];

const report = {
  provenance: 'Real app, local Supabase, synthetic worksheet, seeded test student. The language model is a small open model standing in for the production one, so its wording is not production wording.',
  model: process.env.STANDIN_OLLAMA_MODEL || 'none',
  atomicCoach: process.env.STUDIGO_ATOMIC_COACH === '1',
  turns: [], screenshots: [], checks: []
};
const check = (name, run) => {
  try {
    run();
    report.checks.push({ name, ok: true });
    console.log(`ok      ${name}`);
  } catch (error) {
    report.checks.push({ name, ok: false, message: error.message });
    console.log(`NOT OK  ${name}\n        ${error.message.replaceAll('\n', '\n        ')}`);
  }
};

async function service(path) {
  const response = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/${path}`, {
    headers: { apikey: env.SUPABASE_SERVICE_ROLE_KEY, Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}` }
  });
  assert.ok(response.ok, `${path}: ${response.status} ${await response.clone().text()}`);
  return response.json();
}
const wordCalls = async () => (await (await fetch(`${standin}/calls`)).json()).filter((call) => call.kind === 'response').length;

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, reducedMotion: 'reduce' });
const page = await context.newPage();
const pageErrors = [];
page.on('pageerror', (error) => pageErrors.push(error.message));
// Clearing a chat asks first. The student says yes.
page.on('dialog', (dialog) => dialog.accept());

// The room draws some controls twice, once for phones and once for wide screens.
const seen = (locator) => locator.filter({ visible: true }).first();
const field = () => seen(page.locator('.chatComposer').locator('input, textarea'));
const lastReply = () => page.locator('.answerBubble').last();

async function shots(name, widths = WIDTHS) {
  for (const [width, height] of widths) {
    // The student works at 390. Every other width opens the same saved chat fresh, scrolled by the app itself.
    const view = width === 390 ? page : await context.newPage();
    if (view !== page) {
      await view.setViewportSize({ width, height });
      await view.goto(page.url(), { waitUntil: 'networkidle' });
      if (await page.locator('.answerBubble').count()) await view.locator('.answerBubble').last().waitFor({ timeout: 60_000 }).catch(async (error) => {
        await view.screenshot({ path: output + `${name}-${width}-no-chat.png` });
        throw error;
      });
    }
    await view.evaluate(() => document.fonts.ready);
    await view.waitForTimeout(1200);
    const seenNow = await view.evaluate(() => {
      const box = (node) => node?.getBoundingClientRect();
      const reply = [...document.querySelectorAll('.answerBubble')].at(-1);
      const math = reply?.querySelector('.mathReply') ? box(reply) : null;
      const thread = box(document.querySelector('.chatThread'));
      const studigo = box(document.querySelector('.cmp[data-state="window"]:not([hidden]) .cmpWin'));
      const wrong = box(reply?.querySelector('.mathLines [data-mark="wrong"]'));
      return {
        wide: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        covered: math && studigo ? Math.max(0, Math.min(studigo.right, math.right) - Math.max(studigo.left, math.left)) * Math.max(0, Math.min(studigo.bottom, math.bottom, thread.bottom) - Math.max(studigo.top, math.top, thread.top)) : 0,
        chat: (({ scrollTop, clientHeight, scrollHeight }, room) => ({ scrollTop, clientHeight, scrollHeight, fromEnd: scrollHeight - clientHeight - scrollTop, room }))(document.querySelector('.chatThread') ?? {}, document.querySelector('.roomWorkspace')?.style.getPropertyValue('--dock-thread')),
        wrongShown: wrong ? wrong.top >= thread.top - 1 && wrong.bottom <= thread.bottom + 1 : null
      };
    });
    check(`${name}: nothing spills sideways at ${width}px`, () => assert.ok(seenNow.wide <= 0, `${seenNow.wide}px too wide`));
    check(`${name}: Studigo does not cover the math at ${width}px`, () => assert.equal(Math.round(seenNow.covered), 0, `${Math.round(seenNow.covered)} square px covered. Chat: ${JSON.stringify(seenNow.chat)}`));
    if (seenNow.wrongShown !== null) check(`${name}: the line to fix is on screen at ${width}px`, () => assert.ok(seenNow.wrongShown));
    const file = `${name}-${width}.png`;
    await view.screenshot({ path: output + file });
    report.screenshots.push(file);
    if (view !== page) await view.close();
  }
}

async function say(text, scene) {
  const replies = await page.locator('.answerBubble').count();
  const calls = await wordCalls();
  await field().fill(text);
  await field().press('Enter');
  return settled({ sent: text, scene, replies, calls });
}

async function tap(label, scene) {
  const replies = await page.locator('.answerBubble').count();
  const calls = await wordCalls();
  await seen(page.locator('.mathChoices button, .chatChips button').filter({ hasText: label })).click();
  return settled({ sent: `[tapped] ${label}`, scene, replies, calls });
}

async function settled({ sent, scene, replies, calls }) {
  await page.waitForFunction(
    (count) => {
      const input = document.querySelector('.chatComposer :is(input, textarea)');
      return (document.querySelectorAll('.answerBubble').length > count && input && !input.disabled) || document.querySelector('.chatError');
    },
    replies, { timeout: 170_000 }
  );
  const error = await page.locator('.chatError').first().textContent().catch(() => null, { timeout: 200 });
  const reply = await lastReply().evaluate((bubble) => ({
    stage: bubble.querySelector('.mathReply')?.getAttribute('data-stage') ?? null,
    problem: bubble.querySelector('.mathProblem .mathText')?.getAttribute('aria-label') ?? null,
    words: (bubble.querySelector('.mathWords') ?? bubble.querySelector('.answerText'))?.innerText.trim() ?? '',
    lines: [...bubble.querySelectorAll('.mathLines li')].map((line) => ({ mark: line.dataset.mark, says: [...line.querySelectorAll('.srOnly')].map((node) => node.textContent).join(' ') })),
    buttons: [...bubble.querySelectorAll('.mathChoices button')].map((button) => button.innerText.replace(/\s+/g, ' ').trim()),
    sources: [...bubble.querySelectorAll('.sourceChipName')].map((node) => node.textContent)
  })).catch(() => null);
  const turn = { scene, sent, reply, modelCalls: (await wordCalls()) - calls, ...(error ? { error } : {}) };
  report.turns.push(turn);
  console.log(`\n[${scene}] student: ${JSON.stringify(sent)}\n[${scene}] coach (${reply?.stage ?? 'words'}): ${reply?.words}${error ? `\n[${scene}] ERROR ${error}` : ''}`);
  return { ...reply, modelCalls: turn.modelCalls, error };
}

async function setMode(name) {
  await seen(page.getByRole('button', { name: /^Coaching: / })).click();
  const sheet = page.locator('#coach-personalization');
  const option = seen(sheet.getByRole('button', { name: new RegExp(`^${name}`) }));
  if ((await option.getAttribute('aria-pressed')) !== 'true') {
    await option.click();
    await sheet.getByRole('button', { name: 'Apply Coach' }).click();
    await page.waitForFunction((label) => document.querySelector('.coachActiveStyle')?.getAttribute('aria-label')?.includes(label) || !document.querySelector('#coach-personalization.mobileOpen'), name, { timeout: 30_000 });
  }
  if (await page.locator('#coach-personalization.mobileOpen').count()) await sheet.getByRole('button', { name: 'Done' }).click();
}

async function freshChat(url, room) {
  await page.goto(`${url}/app/rooms/${room}?mode=coach`, { waitUntil: 'networkidle' });
  const clear = seen(page.getByRole('button', { name: 'Clear Coach chat' }));
  await clear.waitFor();
  if (await page.locator('.answerBubble').count()) {
    await clear.click();
    await page.waitForFunction(() => !document.querySelector('.answerBubble'), null, { timeout: 30_000 });
  }
}

async function upload(file, type) {
  await seen(page.getByLabel('What kind of file is this?')).selectOption(type);
  await page.locator('input[type="file"]').setInputFiles(fixtures + file);
  const row = page.locator('.documentRow').filter({ hasText: file });
  await row.waitFor({ timeout: 60_000 });
  await page.waitForFunction((name) => {
    const found = [...document.querySelectorAll('.documentRow')].find((node) => node.textContent.includes(name));
    return found && ['ready', 'partial', 'failed'].includes(found.dataset.readiness);
  }, file, { timeout: 240_000 });
  return row.getAttribute('data-readiness');
}

const eventsSince = async (room, since) =>
  (await service(`learning_events?room_id=eq.${room}&created_at=gt.${encodeURIComponent(since)}&order=created_at,id&select=result,scaffold_used,encounter_id,evidence,challenge_kind,created_at`));
const facts = (events) => events.map((event) => `${event.result}:${event.scaffold_used}`);

try {
  // --- A student signs in, makes a room and uploads the worksheet ----------------
  await page.goto(`${afterUrl}/login`, { waitUntil: 'networkidle' });
  await page.locator('input[name="email"]').fill(email);
  await page.locator('input[name="password"]').fill(password);
  await page.locator('.authSubmit').click();
  await page.waitForURL(/\/app/, { timeout: 60_000 });
  await page.getByRole('button', { name: "I'll add my own file" }).click();
  await page.locator('input[name="subject"]').fill('Math');
  const next = page.getByRole('button', { name: 'Next' });
  await next.click();
  await page.getByRole('heading', { name: 'What do you want from this room?' }).waitFor();
  await next.click();
  await page.getByRole('heading', { name: 'Your first lesson starts with your file.' }).waitFor();
  await next.click();
  await page.locator('input[name="title"]').fill('Linear equations test');
  await page.getByRole('button', { name: 'Open Materials' }).click();
  await page.waitForURL(/\/app\/rooms\/[0-9a-f-]{36}/, { timeout: 60_000 });
  const room = page.url().match(/rooms\/([0-9a-f-]{36})/)[1];
  await page.goto(`${afterUrl}/app/rooms/${room}?mode=materials`, { waitUntil: 'networkidle' });
  for (const [file, type] of [['synthetic-linear-equations-study-guide.pdf', 'study_guide'], ['synthetic-linear-equations-worksheet.pdf', 'worksheet']]) {
    const state = await upload(file, type);
    check(`${file} is read and ready`, () => assert.equal(state, 'ready'));
  }
  report.documents = await service(`documents?room_id=eq.${room}&select=name,status,error_message,page_count,chunk_count,ocr_page_count&order=created_at`);
  console.log('Documents:', JSON.stringify(report.documents));
  report.modelCalls = await (await fetch(`${standin}/calls`)).json();
  assert.ok(report.documents.every((document) => document.status === 'ready'), `Coach needs both files: ${JSON.stringify(report.documents)}`);
  report.topics = (await service(`topics?room_id=eq.${room}&select=title,objective,key_terms&order=order_index`));
  console.log('Topics:', report.topics.map((topic) => topic.title).join(' | '));

  // --- Before: the same words with the math Coach switched off --------------------
  if (beforeUrl) {
    await freshChat(beforeUrl, room);
    const asked = await say('Can you help me with problem 3?', 'before');
    const stepped = await say('2x − 3 + 4 = 3x/2 − 1', 'before');
    check('Before: the old Coach answers, so there is something to compare with', () => assert.deepEqual([asked, stepped].map((turn) => turn.error ?? Boolean(turn.words)), [true, true]));
    await shots('before-coach', [[390, 844], [1440, 900]]);
  }

  // --- Coach me: confirm, slip, retry, solve, one like it --------------------------
  await freshChat(afterUrl, room);
  await setMode('Coach me');
  let since = new Date().toISOString();
  // The browser's own save of this chat is held back, so only the server's save can bring it back.
  let letSavesGo;
  const held = new Promise((resolve) => { letSavesGo = resolve; });
  await page.route('**/api/chat/thread', async (route) => {
    if (route.request().method() === 'POST') await held;
    await route.continue();
  });
  const opened = await say('Can you help me with problem 3?', 'coach');
  check('Coach finds problem 3 and asks if it read it right', () => {
    assert.equal(opened.stage, 'confirm');
    assert.match(opened.words, /Did I read it right\?/);
    assert.deepEqual(opened.sources, ['synthetic-linear-equations-worksheet.pdf']);
  });
  const reloaded = await context.newPage();
  await reloaded.goto(page.url(), { waitUntil: 'networkidle' });
  const shown = await reloaded.locator('.answerBubble').last().innerText({ timeout: 30_000 }).catch(() => '');
  check('Reloading right after the first reply still shows the chat', () => assert.match(shown, /Did I read it right\?/));
  await reloaded.close();
  letSavesGo();
  await page.unroute('**/api/chat/thread', { behavior: 'wait' });
  await shots('coach-1-confirm');
  const ready = await tap('Yes', 'coach');
  await shots('coach-2-ready', [[390, 844]]);
  const slip = await say('2x − 3 + 4 = 3x/2 − 1', 'coach');
  check('Coach names the first wrong line, the kind of slip and one next action', () => {
    assert.match(slip.words, /Line 1 has a distributing slip/);
    assert.match(slip.words, /Go back to/);
    assert.equal(slip.lines.at(-1)?.mark, 'wrong');
  });
  check('Coach shows the rule from the student\'s own study guide', () => {
    assert.match(slip.words, /Distributive property: multiply every term inside the parentheses/);
    assert.deepEqual(slip.sources, ['synthetic-linear-equations-study-guide.pdf']);
  });
  await shots('coach-3-slip');
  const keys = await page.locator('.mathKeys button').evaluateAll((buttons) => buttons.map((button) => button.getBoundingClientRect()).map(({ width, height }) => [Math.round(width), Math.round(height)]));
  check('Math keys are big enough to tap on a phone', () => assert.ok(keys.length >= 7 && keys.every(([width, height]) => width >= 36 && height >= 44), JSON.stringify(keys)));
  const retry = await say('2x - 6 + 4 = 3x/2 - 1', 'coach');
  check('The retry is checked and accepted', () => assert.deepEqual(retry.lines.map((line) => line.mark), ['ok']));
  await page.reload({ waitUntil: 'networkidle' });
  await field().waitFor();
  const solved = await say('2x - 2 = 3x/2 - 1\nx/2 = 1\nx = 2', 'coach');
  check('After a page reload the same problem carries on to its proven answer', () => {
    assert.equal(solved.stage, 'solved');
    assert.match(solved.words, /both sides make 2/);
  });
  await shots('coach-4-solved');
  const coachEvents = await eventsSince(room, since);
  report.coachEvents = coachEvents;
  // The student already missed this with the old Coach, so this one opens with a hint. A hint is help, and it is saved as help.
  if (beforeUrl) check('Saved evidence after an earlier miss: an opening hint, a miss, more help, then right with help', () => {
    assert.match(ready.words, /Start with the parentheses/);
    assert.deepEqual(facts(coachEvents), ['help:1', 'incorrect:1', 'help:2', 'correct:2']);
  });
  else check('Saved evidence: a miss, some help, then right with help', () => assert.deepEqual(facts(coachEvents), ['incorrect:0', 'help:2', 'correct:2']));
  const related = await tap('One more like it', 'coach');
  check('Coach offers a related problem and says it is not from the pages', () => {
    assert.equal(related.stage, 'work');
    assert.match(related.words, /isn't from your pages/);
    assert.notEqual(related.problem, opened.problem);
  });
  await shots('coach-5-related', [[390, 844]]);

  // --- A nudge at the start is help, and is saved as help --------------------------
  await freshChat(afterUrl, room);
  since = new Date().toISOString();
  await say('problem 1', 'nudged');
  const nudge = await tap('Yes', 'nudged');
  check('After a hard problem, Coach opens the next one with a nudge', () => assert.match(nudge.words, /What could you take away from both sides/));
  await say('3x = 15\nx = 5', 'nudged');
  report.nudgedEvents = await eventsSince(room, since);
  check('Saved evidence: the nudge counts as help', () => assert.deepEqual(facts(report.nudgedEvents), ['help:1', 'correct:1']));

  // --- On their own: no help, so it counts as independent -------------------------
  await freshChat(afterUrl, room);
  await setMode('Challenge me');
  await freshChat(afterUrl, room);
  since = new Date().toISOString();
  await say('problem 2', 'alone');
  await tap('Yes', 'alone');
  const alone = await say('3x - 3 = 9\n3x = 12\nx = 4', 'alone');
  check('A problem solved alone is solved', () => assert.equal(alone.stage, 'solved'));
  report.aloneEvents = await eventsSince(room, since);
  check('Saved evidence: right with no help', () => assert.deepEqual(facts(report.aloneEvents), ['correct:0']));

  // --- What it cannot check ---------------------------------------------------------
  const unsupported = await say('What about problem 6?', 'unsupported');
  check('x² = 9 gets a plain no, not a guess', () => {
    assert.equal(unsupported.stage, 'unsupported');
    assert.match(unsupported.words, /can't check powers like squares yet, so I won't guess/);
  });
  await shots('unsupported');
  const mixed = await say('Help with number 9', 'choices');
  check('A reading that could go two ways is offered as choices', () => {
    assert.equal(mixed.stage, 'choose');
    assert.ok(mixed.buttons.length >= 2);
  });
  await shots('choices', [[390, 844]]);

  // --- Show me: Studigo goes first, and a shown answer never counts as independent ---
  await freshChat(afterUrl, room);
  await setMode('Show me');
  await freshChat(afterUrl, room);
  since = new Date().toISOString();
  await say('Can you help me with problem 3?', 'show');
  const first = await tap('Yes', 'show');
  check('Show me starts with a worked first step', () => assert.deepEqual(first.lines.map((line) => line.mark), ['shown']));
  const showSlip = await say('2x - 2 = 3x/2 + 1', 'show');
  check('Show me marks the slip and shows the corrected line', () => assert.deepEqual(showSlip.lines.map((line) => line.mark), ['shown', 'wrong', 'shown']));
  await shots('show-1-slip');
  await say('Show me the next step', 'show');
  const revealed = await tap('Show the answer', 'show');
  check('The whole solution is shown when asked', () => assert.equal(revealed.stage, 'solved'));
  await shots('show-2-answer', [[390, 844]]);
  report.showEvents = await eventsSince(room, since);
  check('Saved evidence: the answer was revealed, and nothing counts as independent', () => {
    assert.ok(report.showEvents.some((event) => event.result === 'revealed'));
    assert.ok(!report.showEvents.some((event) => event.result === 'correct' && event.scaffold_used === 0));
  });

  // --- Challenge me: no first step, and the slip is located but not explained -------
  await freshChat(afterUrl, room);
  await setMode('Challenge me');
  await freshChat(afterUrl, room);
  since = new Date().toISOString();
  await say('Can you help me with problem 3?', 'challenge');
  const bare = await tap('Yes', 'challenge');
  check('Challenge me gives no first step', () => assert.deepEqual(bare.lines, []));
  const hard = await say('2x − 3 + 4 = 3x/2 − 1', 'challenge');
  check('Challenge me says where the slip is and leaves the fixing to the student', () => {
    assert.match(hard.words, /Line 1/);
    assert.match(hard.words, /Can you find it and fix that line\?/);
    assert.doesNotMatch(hard.words, /multiplies every term/);
  });
  await shots('challenge-1-slip');
  await say('2x - 2 = 3x/2 - 1\nx/2 = 1\nx = 2', 'challenge');
  report.challengeEvents = await eventsSince(room, since);

  const mathTurns = report.turns.filter((turn) => turn.scene !== 'before');
  check('No verdict used a language model', () => assert.deepEqual(mathTurns.filter((turn) => turn.modelCalls > 0).map((turn) => turn.sent), []));
  check('No turn ended in an error', () => assert.deepEqual(mathTurns.filter((turn) => turn.error).map((turn) => `${turn.sent}: ${turn.error}`), []));
  check('No page errors', () => assert.deepEqual(pageErrors, []));
} catch (error) {
  report.stopped = error.stack;
  report.checks.push({ name: 'The run finished', ok: false, message: error.message });
  console.error(error);
  await page.screenshot({ path: output + 'stopped.png', fullPage: true }).catch(() => {});
} finally {
  await writeFile(output + 'report.json', JSON.stringify(report, null, 2) + '\n');
  await browser.close();
}
const failed = report.checks.filter((item) => !item.ok);
console.log(`\n${report.checks.length - failed.length} of ${report.checks.length} checks passed.`);
process.exitCode = failed.length ? 1 : 0;

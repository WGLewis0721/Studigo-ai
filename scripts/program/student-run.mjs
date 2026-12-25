// Drives the real app as a student would, for the evidence runs, and saves what happened.
// Needs local Supabase with seeded students (local-stack.mjs) and the model stand-in.
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const root = fileURLToPath(new URL('../../', import.meta.url));
const standin = process.env.STANDIN_URL ?? 'http://127.0.0.1:4010';
const WIDTHS = [[320, 700], [390, 844], [820, 1180], [1440, 900]];

/** Runs `scenario` with a browser, a signed-out student and a report that is saved even when a step fails. */
export async function studentRun({ folder, provenance, facts: details = {}, student = 0, files = 'fixtures/math/', args = [] }, scenario) {
  const output = root + (process.env.EVIDENCE_DIR ?? `artifacts/${folder}`) + '/';
  await mkdir(output, { recursive: true });
  const env = Object.fromEntries(
    (await readFile(root + 'apps/web/.env.local', 'utf8')).split(/\r?\n/).filter((line) => /^[A-Z]/.test(line)).map((line) => [line.slice(0, line.indexOf('=')), line.slice(line.indexOf('=') + 1)])
  );
  assert.match(env.NEXT_PUBLIC_SUPABASE_URL, /^http:\/\/(127\.0\.0\.1|localhost):/, 'This script only runs against local Supabase.');
  const [email, password] = Object.entries(JSON.parse(await readFile(root + '.program-local/test-accounts.json', 'utf8')))[student];

  const report = { provenance, ...details, turns: [], screenshots: [], checks: [] };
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
  /** Edits rows in the local database, for things a test cannot wait for, such as a day going by. */
  async function change(path, values) {
    const response = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/${path}`, {
      method: 'PATCH', body: JSON.stringify(values),
      headers: { apikey: env.SUPABASE_SERVICE_ROLE_KEY, Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`, 'Content-Type': 'application/json' }
    });
    assert.ok(response.ok, `${path}: ${response.status} ${await response.text()}`);
  }
  /** A made-up account with one class and one stored file, for steps that end an account for good. */
  async function someone(email) {
    const secret = randomBytes(18).toString('base64url'), auth = { apikey: env.SUPABASE_SERVICE_ROLE_KEY, Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}` };
    const send = async (path, body, type = 'application/json') => {
      const response = await fetch(env.NEXT_PUBLIC_SUPABASE_URL + path, { method: 'POST', headers: { ...auth, 'Content-Type': type, Prefer: 'return=representation' }, body: type === 'application/json' ? JSON.stringify(body) : body });
      assert.ok(response.ok, `${path}: ${response.status} ${await response.clone().text()}`);
      return response.json();
    };
    const { id } = await send('/auth/v1/admin/users', { email, password: secret, email_confirm: true });
    const [room] = await send('/rest/v1/study_rooms', { owner_id: id, title: 'Biology' });
    const path = `${id}/${room.id}/notes.txt`;
    await send(`/storage/v1/object/study-materials/${path}`, 'Cells are small.', 'text/plain');
    await send('/rest/v1/documents', { room_id: room.id, owner_id: id, name: 'notes.txt', mime_type: 'text/plain', size_bytes: 16, storage_path: path, status: 'ready' });
    const stored = async () => (await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/study-materials/${path}`, { headers: auth })).ok;
    const known = async () => (await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1/admin/users/${id}`, { headers: auth })).ok;
    return { id, email, password: secret, path, stored, known };
  }
  const wordCalls = async () => (await (await fetch(`${standin}/calls`)).json()).filter((call) => call.kind === 'response').length;

  const browser = await chromium.launch({ args, channel: process.env.BROWSER_CHANNEL || undefined });
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, reducedMotion: 'reduce' });
  const page = await context.newPage();
  const pageErrors = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));
  // Clearing a chat asks first. The student says yes.
  page.on('dialog', (dialog) => dialog.accept());

  // The room draws some controls twice, once for phones and once for wide screens.
  const seen = (locator) => locator.filter({ visible: true }).first();
  const field = () => seen(page.locator('.chatComposer').locator('input, textarea'));
  const composerReady = () => field().waitFor();
  const lastReply = () => page.locator('.answerBubble').last();

  /** `here` resizes the student's own page, for a screen that a fresh tab would not show, such as a quiz under way. */
  async function shots(name, widths = WIDTHS, { here = false } = {}) {
    for (const [width, height] of widths) {
      // The student works at 390. Every other width opens the same saved chat fresh, scrolled by the app itself.
      const view = width === 390 || here ? page : await context.newPage();
      if (here) {
        await page.setViewportSize({ width, height });
        // turning the page sends it back to the top, and a student who has just answered is reading the feedback
        await page.evaluate(() => document.querySelector('.quizFeedback')?.scrollIntoView({ block: 'center' }));
      }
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
        // his window or card, or the band he sits in on a narrow screen
        const studigo = box(document.querySelector('.cmp[data-state="window"]:not([hidden]) .cmpWin') ?? document.querySelector('.cmpSpot:has(.cmpStage)'));
        const main = document.querySelector('.learnReading .learnGo');
        const go = box(main);
        const card = document.querySelector('.learnReading > .learnInvitation');
        const first = card?.querySelector('.buttonPrimary');
        const spot = box(first);
        // A button cut off by a box that cannot scroll is a button nobody can press.
        const cutOff = (node) => {
          for (let around = node.parentElement; around; around = around.parentElement) {
            const flow = getComputedStyle(around).overflowY;
            if (['auto', 'scroll'].includes(flow) && around.scrollHeight > around.clientHeight) return false;
            if (['hidden', 'clip'].includes(flow) && box(node).bottom > box(around).bottom + 1) return true;
          }
          return false;
        };
        const wrong = box(reply?.querySelector('.mathLines [data-mark="wrong"]'));
        return {
          wide: document.documentElement.scrollWidth - document.documentElement.clientWidth,
          math: Boolean(math),
          covered: math && studigo ? Math.max(0, Math.min(studigo.right, math.right) - Math.max(studigo.left, math.left)) * Math.max(0, Math.min(studigo.bottom, math.bottom, thread.bottom) - Math.max(studigo.top, math.top, thread.top)) : 0,
          reach: main ? main.contains(document.elementFromPoint((go.left + go.right) / 2, (go.top + go.bottom) / 2)) : null,
          cardReach: first ? first.contains(document.elementFromPoint((spot.left + spot.right) / 2, (spot.top + spot.bottom) / 2)) : null,
          cardCut: card ? [...card.querySelectorAll('button')].filter(cutOff).map((button) => button.innerText) : [],
          chat: (({ scrollTop, clientHeight, scrollHeight }, room) => ({ scrollTop, clientHeight, scrollHeight, fromEnd: scrollHeight - clientHeight - scrollTop, room }))(document.querySelector('.chatThread') ?? {}, document.querySelector('.roomWorkspace')?.style.getPropertyValue('--dock-thread')),
          quiz: ((question) => {
            if (!question) return null;
            const parts = [question, ...document.querySelectorAll('.choiceItem, .blankInput, .confidenceButton, .quizActions button, .comebackNote, .testChoice')];
            const hit = (node) => { const at = box(node); return node.contains(document.elementFromPoint((at.left + at.right) / 2, (at.top + at.bottom) / 2)); };
            const onScreen = (node) => { const at = box(node); const middle = (at.top + at.bottom) / 2; return at.width > 0 && middle > 0 && middle < innerHeight; };
            const winBox = studigo ?? { left: 0, right: 0, top: 0, bottom: 0 };
            const under = (node) => { const at = box(node); return Math.min(at.right, winBox.right) - Math.max(at.left, winBox.left) > 1 && Math.min(at.bottom, winBox.bottom) - Math.max(at.top, winBox.top) > 1; };
            return { shown: hit(question), answered: Boolean(document.querySelector('.quizFeedback')), reacts: [document.querySelector('.cmp[data-state="window"]:not([hidden]) .cmpWin'), document.querySelector('.cmpSpot:has(.cmpStage)'), document.querySelector('.quizFeedback .studigoFigure')].some((node) => node && onScreen(node)), hidden: parts.filter((node) => onScreen(node) && under(node)).map((node) => node.innerText?.trim().slice(0, 40) || node.className) };
          })(document.querySelector('.quizPrompt, .testQuestion .testQuestionPrompt')),
          wrongShown: wrong ? wrong.top >= thread.top - 1 && wrong.bottom <= thread.bottom + 1 : null
        };
      });
      check(`${name}: nothing spills sideways at ${width}px`, () => assert.ok(seenNow.wide <= 0, `${seenNow.wide}px too wide`));
      if (seenNow.math) check(`${name}: Studigo does not cover the math at ${width}px`, () => assert.equal(Math.round(seenNow.covered), 0, `${Math.round(seenNow.covered)} square px covered. Chat: ${JSON.stringify(seenNow.chat)}`));
      if (seenNow.reach !== null) check(`${name}: the main button can be tapped at ${width}px`, () => assert.ok(seenNow.reach));
      if (seenNow.cardReach !== null) check(`${name}: the next step is on screen at ${width}px`, () => assert.ok(seenNow.cardReach));
      if (seenNow.cardReach !== null) check(`${name}: every button can be reached at ${width}px`, () => assert.deepEqual(seenNow.cardCut, []));
      if (seenNow.quiz && !seenNow.quiz.answered) check(`${name}: the question is on screen at ${width}px`, () => assert.ok(seenNow.quiz.shown));
      if (seenNow.quiz) check(`${name}: Studigo does not cover the question or its answers at ${width}px`, () => assert.deepEqual(seenNow.quiz.hidden, []));
      if (seenNow.quiz?.answered) check(`${name}: Studigo is there to react at ${width}px`, () => assert.ok(seenNow.quiz.reacts));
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
    await page.locator('input[type="file"]').setInputFiles(root + files + file);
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

  async function logIn(url, on = page) {
    await on.goto(`${url}/login`, { waitUntil: 'networkidle' });
    await on.locator('input[name="email"]').fill(email);
    await on.locator('input[name="password"]').fill(password);
    await on.locator('.authSubmit').click();
    await on.waitForURL(/\/app/, { timeout: 60_000 });
  }

  /** Signs in for the first time and makes the first room. Returns its id. */
  async function signIn(url, { title, subject = 'Math', pause = async () => {} }) {
    await logIn(url);
    await pause();
    await page.getByRole('button', { name: "I'll add my own file" }).click();
    await page.locator('input[name="subject"]').fill(subject);
    const next = page.getByRole('button', { name: 'Next' });
    await next.click();
    await page.getByRole('heading', { name: 'What do you want from this room?' }).waitFor();
    await next.click();
    await page.getByRole('heading', { name: 'Your first lesson starts with your file.' }).waitFor();
    await next.click();
    await page.locator('input[name="title"]').fill(title);
    await page.getByRole('button', { name: 'Open Materials' }).click();
    await page.waitForURL(/\/app\/rooms\/[0-9a-f-]{36}/, { timeout: 60_000 });
    const room = page.url().match(/rooms\/([0-9a-f-]{36})/)[1];
    await openMaterials(url, room);
    return room;
  }

  async function newRoom(url, title) {
    await page.goto(`${url}/app`, { waitUntil: 'networkidle' });
    const form = page.locator('.createRoomPanel');
    await form.locator('input[name="title"]').fill(title);
    await form.getByRole('button', { name: 'Create room' }).click();
    await page.waitForURL(/\/app\/rooms\/[0-9a-f-]{36}/, { timeout: 60_000 });
    const room = page.url().match(/rooms\/([0-9a-f-]{36})/)[1];
    await openMaterials(url, room);
    return room;
  }

  const openMaterials = (url, room) => page.goto(`${url}/app/rooms/${room}?mode=materials`, { waitUntil: 'networkidle' });
  const modelCalls = async () => (await fetch(`${standin}/calls`)).json();

  try {
    await scenario({ browser, page, seen, logIn, openMaterials, composerReady, report, check, service, change, someone, shots, say, tap, setMode, freshChat, upload, signIn, newRoom, eventsSince, facts, modelCalls, pageErrors });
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
}

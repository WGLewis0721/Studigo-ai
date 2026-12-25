// Runs the slice A acceptance scenario in the real app, as a student would, and saves what happened.
//
// Needs: local Supabase with migrations and seeded students (local-stack.mjs), the model stand-in,
// and two servers built from the same code: BEFORE_URL with STUDIGO_MATH_COACH=0
// and STUDIGO_OWN_QUESTIONS=0 (the old Coach), AFTER_URL with both on.
//
//   node scripts/program/slice-a-evidence.mjs
import assert from 'node:assert/strict';
import { studentRun } from './student-run.mjs';

const beforeUrl = process.env.BEFORE_URL ?? '';
const afterUrl = process.env.AFTER_URL ?? 'http://127.0.0.1:3001';

await studentRun({
  folder: 'slice-a',
  provenance: 'Real app, local Supabase, synthetic worksheet, seeded test student. The language model is a small open model standing in for the production one, so its wording is not production wording.',
  facts: { model: process.env.STANDIN_OLLAMA_MODEL || 'none', atomicCoach: process.env.STUDIGO_ATOMIC_COACH === '1' }
}, async ({ page, composerReady, report, check, service, shots, say, tap, setMode, freshChat, upload, signIn, eventsSince, facts, modelCalls, pageErrors }) => {
  const room = await signIn(afterUrl, { title: 'Linear equations test' });
  for (const [file, type] of [['synthetic-linear-equations-study-guide.pdf', 'study_guide'], ['synthetic-linear-equations-worksheet.pdf', 'worksheet']]) {
    const state = await upload(file, type);
    check(`${file} is read and ready`, () => assert.equal(state, 'ready'));
  }
  report.documents = await service(`documents?room_id=eq.${room}&select=name,status,error_message,page_count,chunk_count,ocr_page_count&order=created_at`);
  console.log('Documents:', JSON.stringify(report.documents));
  report.modelCalls = await modelCalls();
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
  const reloaded = await page.context().newPage();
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
  await composerReady();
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
});

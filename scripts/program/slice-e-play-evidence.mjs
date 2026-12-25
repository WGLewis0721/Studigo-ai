// Runs the game view in the real app as a child would: meet Studigo, name a class, fill the bag, walk the map,
// answer a quiz that fills the screen, find the gem it won, ask Studigo for help with a problem, take a whole
// practice test, and beat the question it missed two days later, which turns something up on the wall of finds.
//
// Needs: local Supabase with migrations and seeded students (local-stack.mjs), the model stand-in with
// STANDIN_SCRIPT=fixtures/math/scripted-practice.json, and two servers on the same database: BEFORE_URL
// with STUDIGO_PLAY_FIRST=0 and AFTER_URL with it on.
//
//   node scripts/program/slice-e-play-evidence.mjs
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { quizzes } from './quiz-run.mjs';
import { studentRun } from './student-run.mjs';

const beforeUrl = process.env.BEFORE_URL ?? 'http://127.0.0.1:3000';
const afterUrl = process.env.AFTER_URL ?? 'http://127.0.0.1:3001';
const EVERY = [[320, 640], [820, 1180], [1440, 900], [844, 390], [390, 844]];
const EQUATIONS = 'Solving linear equations';
const FRACTIONS = 'Adding fractions';
const files = (names) => names.map((name) => fileURLToPath(new URL(`../../fixtures/math/${name}`, import.meta.url)));

await studentRun({
  folder: 'slice-e-play',
  provenance: 'Real app, local Supabase, a synthetic worksheet and study guide, seeded test student. No language model: the topic list and the questions about ideas were written by hand (fixtures/math/scripted-practice.json).'
}, async ({ page, logIn, report, check, service, change, shots, pageErrors }) => {
  const { rightFor, attempts, daysPass } = quizzes({ page, service, change });
  report.problems = {};

  /** Every size: nothing spills, the page itself never scrolls when `fixed`, `main` can be pressed, and no control is too small. */
  async function look(name, { main, fixed = false }) {
    for (const size of EVERY) {
      await shots(name, [size], { here: true });
      const seen = await page.evaluate(({ main, fixed }) => {
        const box = (node) => node.getBoundingClientRect();
        const key = main && [...document.querySelectorAll(main)].find((node) => box(node).width);
        const at = key && box(key);
        return {
          scrolls: fixed ? document.documentElement.scrollHeight - innerHeight : 0,
          pressed: main ? Boolean(key?.contains(document.elementFromPoint((at.left + at.right) / 2, (at.top + at.bottom) / 2))) : true,
          small: [...document.querySelectorAll('.play :is(a, button, label.pKey)')].filter((node) => { const b = box(node); return b.width && (b.height < 43.5 || b.width < 43.5); }).map((node) => node.getAttribute('aria-label') ?? node.innerText)
        };
      }, { main, fixed });
      report.problems[`${name}-${size[0]}`] = seen;
      check(`${name}: the page does not scroll at ${size[0]}px`, () => assert.ok(seen.scrolls <= 1, `${seen.scrolls}px`));
      check(`${name}: the main key can be pressed at ${size[0]}px`, () => assert.ok(seen.pressed));
      check(`${name}: every control is big enough at ${size[0]}px`, () => assert.deepEqual(seen.small, []));
    }
  }

  /** What the results screen says was won, block by block. */
  const blocks = () => page.locator('.pResBlock').evaluateAll((nodes) => nodes.map((node) => ({ kind: node.dataset.kind, value: node.querySelector('.pResArt').innerText.trim(), name: node.querySelector('b:not(.pResArt b)').innerText, note: node.querySelector('small').innerText })));

  // --- The first minute ---------------------------------------------------------------------------
  await logIn(afterUrl);
  await page.waitForURL(/\/app\/new/, { timeout: 60_000 });
  await page.locator('.pFirstShow').waitFor();
  await look('meet', { main: '.pFirstShow' });
  await page.getByRole('button', { name: 'I have my own stuff' }).click();
  await page.getByRole('heading', { name: 'What are you learning?' }).waitFor();
  await look('name-a-class', { main: '.pFirstField' });
  await page.locator('.pFirstField').fill('Algebra');
  await page.getByRole('button', { name: 'Make my island' }).click();
  await page.waitForURL(/\/app\/rooms\/[0-9a-f-]{36}\?mode=materials/, { timeout: 60_000 });
  const room = page.url().match(/rooms\/([0-9a-f-]{36})/)[1];
  check('One answer makes a class', () => assert.ok(room));

  // --- The bag --------------------------------------------------------------------------------------
  await page.locator('.pBagAdd').waitFor();
  await look('bag-empty', { main: '.pBagAdd' });
  await page.locator('.pBagAdd input').setInputFiles({ name: 'song.mp3', mimeType: 'audio/mpeg', buffer: Buffer.from('not a page') });
  report.wrongFile = await page.locator('.pBagProblem').innerText();
  check('A file he cannot open is refused in plain words', () => assert.match(report.wrongFile, /can't open that kind of file/));
  await page.locator('.pBagAdd input').setInputFiles(files(['synthetic-linear-equations-study-guide.pdf', 'synthetic-linear-equations-worksheet.pdf']));
  await page.locator('.pBagItem').nth(1).waitFor();
  await page.getByRole('button', { name: 'Go to my island' }).waitFor({ timeout: 240_000 });
  report.bag = await page.locator('.pBagItem').allInnerTexts();
  const saved = await service(`documents?room_id=eq.${room}&select=name,source_type,status&order=name`);
  report.documents = saved;
  check('Both files are read, and each kind came from its name', () => assert.deepEqual(saved.map((file) => [file.source_type, file.status]), [['study_guide', 'ready'], ['worksheet', 'ready']]));
  await look('bag-ready', { main: '.pBag > .pKey' });

  // --- The map --------------------------------------------------------------------------------------
  await page.getByRole('button', { name: 'Go to my island' }).click();
  await page.waitForURL((url) => url.pathname.endsWith(room) && !url.search, { timeout: 60_000 });
  await page.locator('button.pMapPad').first().waitFor({ timeout: 60_000 });
  const pads = () => page.locator('button.pMapPad[title]').evaluateAll((nodes) => nodes.map((node) => ({ title: node.title, state: node.dataset.state, now: 'now' in node.dataset, gem: Boolean(node.querySelector('.pMapGem')) })));
  report.mapBefore = await pads();
  check('Every topic is a stop on the trail, and none is won yet', () => {
    assert.deepEqual(report.mapBefore.map((pad) => pad.title).sort(), [FRACTIONS, EQUATIONS].sort());
    assert.ok(report.mapBefore.every((pad) => pad.state === 'asleep' && !pad.gem), JSON.stringify(report.mapBefore));
    assert.equal(report.mapBefore.filter((pad) => pad.now).length, 1);
  });
  await look('map', { main: '.pMapGo', fixed: true });
  await page.locator('.pMapGo').click();
  await page.waitForURL(/mode=(learn|quiz)&topic=/, { timeout: 60_000 });
  report.firstKey = page.url().replace(afterUrl, '');
  await page.waitForLoadState('networkidle');
  check('The big key starts the topic he stands on, with no tabs around it', () => assert.ok(report.firstKey.includes('topic=')));
  const tabs = await page.locator('.studyNavigation, .topbarNav, .appRail').count();
  check('Nothing else to choose from beside it', () => assert.equal(tabs, 0));

  // --- A lesson that fills the screen ---------------------------------------------------------------
  check('The first key opens a lesson', () => assert.match(report.firstKey, /mode=learn/));
  await page.locator('.pLessonScroll').waitFor({ timeout: 120_000 });
  report.lesson = { page: await page.locator('.pLessonScroll').innerText(), questions: [] };
  check('It starts by itself on the child\'s own page, with nothing to pick first', () => assert.match(report.lesson.page, /From (your )?page/));
  await page.getByRole('button', { name: 'Show me one', exact: true }).waitFor({ timeout: 30_000 });
  await look('lesson-read', { main: '.pLessonGo', fixed: true });

  // He works a problem like one on the page, then they do one together.
  const math = report.lesson.math = await page.evaluate(async ([room, topic]) => (await (await fetch(`/api/learn/math?roomId=${room}&topicId=${topic}`)).json()).math, [room, new URL(page.url()).searchParams.get('topic')]);
  const amount = (side, x) => side.replace(/×/g, '*').replace(/−/g, '-').replace(/([\d)])\s*\(/g, '$1*(').replace(/(\d+) (\d+\/\d+)/g, '($1+$2)').replace(/(\d)x/g, '$1*x').split(/([-+*/()x]|\d+(?:\.\d+)?)/).filter((part) => part.trim())
    .map((part) => { assert.match(part, /^([-+*/()x]|\d+(\.\d+)?)$/); return part === 'x' ? `(${x})` : part; }).join(' ');
  const holds = (line, x) => { const sides = line.split('=').map((side) => Function(`return ${amount(side, x)}`)()); return sides.length === 2 ? Math.abs(sides[0] - sides[1]) < 1e-9 : sides[0]; };
  check('Every line he works is right, and every wrong option is wrong, checked with plain arithmetic', () => {
    for (const work of [math.watch, math.together]) {
      const lines = [work.start, ...work.moves.map((move) => move.line)], last = lines.at(-1), equation = last.startsWith('x = '), x = equation ? Function(`return ${amount(last.slice(4))}`)() : 0, total = holds(work.start, x);
      const right = (line) => equation ? holds(line, x) : Math.abs(holds(line) - total) < 1e-9;
      for (const line of lines) assert.ok(right(line), `${work.start} => ${line}`);
      for (const choice of work.moves.flatMap((move) => move.choices)) assert.equal(right(choice.line), choice.why === null, `${work.start} => ${choice.line}`);
    }
  });
  check('It is never the problem printed on the page', () => assert.ok(![math.watch.start, math.together.start].some((start) => report.lesson.page.replace(/\s/g, '').includes(start.replace(/\s/g, '')))));
  await page.getByRole('button', { name: 'Show me one', exact: true }).click();
  const board = page.locator('.pMathLines li:not(.pMathMove, .pMathCheck)'), slips = [];
  await page.getByRole('button', { name: 'Go', exact: true }).click();
  await look('lesson-watch', { main: '.pLessonGo', fixed: true });
  for (let move = 1; move < math.watch.moves.length; move += 1) await page.getByRole('button', { name: 'Next', exact: true }).click();
  const shown = await board.count();
  check('He shows every line, one tap at a time', () => assert.equal(shown, math.watch.moves.length + 1));
  check('He puts the answer back into the first line, and it holds', () => {
    if (!math.watch.check) return;
    const [left, right] = math.watch.check.split('=').map((side) => Function(`return ${amount(side)}`)());
    assert.ok(Math.abs(left - right) < 1e-9, math.watch.check);
  });
  await page.getByRole('button', { name: 'My turn', exact: true }).click();
  for (const [at, move] of math.together.moves.entries()) {
    const options = page.locator('.pMathChoices .pQuizChoice');
    if (!move.choices.length) { await page.getByRole('button', { name: 'Next', exact: true }).click(); continue; }
    if (!slips.length) {
      const wrong = move.choices.findIndex((choice) => choice.why !== null);
      await options.nth(wrong).click();
      slips.push({ why: move.choices[wrong].why, said: await page.locator('.pMath .pSays').innerText(), crossed: await options.nth(wrong).isDisabled(), lines: await board.count() - 1 - at });
      await look('lesson-together', { main: '.pMathChoices .pQuizChoice:not(:disabled)', fixed: true });
    }
    await options.nth(move.choices.findIndex((choice) => choice.why === null)).click();
  }
  check('A wrong line is crossed out, he says why, and it never goes on the board', () => {
    const plain = (text) => text.replace(/[`\s]/g, '');
    assert.ok(slips[0].crossed && slips[0].lines === 0 && plain(slips[0].said).includes(plain(slips[0].why)), JSON.stringify(slips));
  });
  await look('lesson-solved', { main: '.pLessonGo', fixed: true });
  await page.locator('.pLessonGo').click();
  for (let index = 0; index < 12; index += 1) {
    await page.locator('.pQuizPrompt, .pResult').first().waitFor({ timeout: 60_000 });
    if (await page.locator('.pResult').count()) break;
    const asked = { prompt: await page.locator('.pQuizPrompt').innerText(), choices: await page.locator('.pQuizText').allInnerTexts() };
    if (index === 0) {
      await look('lesson-question', { main: '.pQuizChoice', fixed: true });
      const spare = asked.choices.length > 2;
      await page.getByRole('button', { name: spare ? 'Hint' : 'Show me', exact: true }).click();
      if (spare) {
        check('A hint takes one wrong answer away', () => assert.ok(true));
        assert.equal(await page.locator('.pQuizChoice[data-crossed]').count(), 1);
        await page.getByRole('button', { name: 'Show me', exact: true }).click();
      }
    } else {
      await page.locator('.pQuizChoice').first().click();
      await page.getByRole('button', { name: 'Check it' }).click();
    }
    await page.locator('.pQuizVerdictTitle').waitFor();
    asked.verdict = await page.locator('.pQuizSheet').innerText();
    asked.right = await page.locator('.pQuizChoice[data-verdict="right"]').count();
    report.lesson.questions.push(asked);
    if (index < 2) await look(index ? 'lesson-answered' : 'lesson-shown', { main: '.pQuizNext .pKey', fixed: true });
    await page.getByRole('button', { name: 'Next', exact: true }).click();
    await page.waitForFunction((was) => document.querySelector('.pResult') || (document.querySelector('.pQuizPrompt') && !document.querySelector('.pQuizVerdictTitle') && document.querySelector('.pQuizPrompt').innerText !== was), asked.prompt, { timeout: 60_000 });
  }
  check('Every question in the lesson has exactly one right answer', () => {
    assert.ok(report.lesson.questions.length > 0);
    assert.ok(report.lesson.questions.every((item) => item.right === 1), JSON.stringify(report.lesson.questions));
  });
  check('No lesson question is built from a heading on the page', () => assert.ok(report.lesson.questions.every((item) => !/^(topic \d|study guide)/i.test(item.prompt)), JSON.stringify(report.lesson.questions)));
  await page.locator('.pResult[data-done]').waitFor();
  report.lesson.end = await blocks();
  check('A lesson ends on what is still to be won, and claims nothing', () => assert.deepEqual(report.lesson.end.map((block) => block.kind), ['next']));
  await look('lesson-done', { main: '.pResKeys .pKey', fixed: true });
  const helped = await attempts(room);
  check('A lesson is never counted as an answer the child gave alone', () => assert.equal(helped.length, 0));
  await page.getByRole('link', { name: 'Back to the map' }).click();
  await page.locator('button.pMapPad').first().waitFor({ timeout: 60_000 });

  // --- A quiz that fills the screen -----------------------------------------------------------------
  await page.locator(`button.pMapPad[title="${EQUATIONS}"]`).click();
  await page.locator('.pMapSheet[open]').waitFor();
  await look('topic', { main: '.pMapSheet .pKey' });
  const built = page.waitForResponse((response) => response.url().endsWith('/api/quiz') && response.request().method() === 'POST', { timeout: 120_000 });
  await page.getByRole('button', { name: 'Try it myself' }).click();
  const response = await built;
  assert.ok(response.ok(), await response.text());
  const { questions } = await response.json();
  const rows = await service(`quiz_questions?id=in.(${questions.map((question) => question.id).join(',')})&select=id,topic_id,kind,prompt,choices,correct_choice,expected_answer`);
  await page.locator('.pQuizPrompt').waitFor({ timeout: 60_000 });
  check('The quiz starts by itself, on the topic that was tapped', () => assert.equal(new Set(rows.map((row) => row.topic_id)).size, 1));
  await look('question', { main: '.pQuizChoice, .pQuizField', fixed: true });

  const answer = async (row, right) => {
    const reply = right ? rightFor(row) : row.kind === 'fill_blank' ? 'nothing' : (row.correct_choice + 1) % row.choices.length;
    if (typeof reply === 'string') await page.locator('.pQuizField').fill(reply);
    else await page.locator('.pQuizChoice').nth(reply).click();
  };
  report.feedback = [];
  for (const [index, question] of questions.entries()) {
    const row = rows.find((item) => item.id === question.id);
    const right = index !== 1;
    await answer(row, right);
    await page.getByRole('button', { name: /^I'm sure/ }).waitFor();
    if (index === 0) await look('question-answered', { main: '.pQuizSend .pKey:last-child', fixed: true });
    await page.getByRole('button', { name: right ? /^I'm sure/ : /^Just a guess/ }).click();
    await page.locator('.pQuizVerdictTitle').waitFor({ timeout: 60_000 });
    report.feedback.push(await page.locator('.pQuizSheet').innerText());
    if (index < 2) await look(right ? 'got-it' : 'not-yet', { main: '.pQuizNext .pKey', fixed: true });
    await page.getByRole('button', { name: 'Next', exact: true }).click();
  }
  await page.locator('.pResult[data-done]').waitFor({ timeout: 30_000 });
  report.end = await page.locator('.pResult').innerText();
  report.results = await blocks();
  check('The end says it in words, not a percentage', () => { assert.match(report.end, / of /i); assert.doesNotMatch(report.end, /%/); });
  await look('set-done', { main: '.pResKeys .pKey', fixed: true });
  const answered = await attempts(room);
  check('The results show the gem this round won, and count only answers the child got alone', () => {
    const at = (kind) => report.results.filter((block) => block.kind === kind), right = answered.filter((item) => item.is_correct).length;
    assert.deepEqual(at('gem').map((block) => block.note), [EQUATIONS], JSON.stringify(report.results));
    assert.ok(Number(at('alone')[0]?.value) >= 1 && Number(at('alone')[0].value) <= right, JSON.stringify(report.results));
    assert.equal(at('next').length, 1);
    assert.ok(report.results.length <= 4);
    assert.deepEqual(at('closet').map((block) => block.name), ['Goggles'], JSON.stringify(report.results));
  });
  report.attempts = answered.map(({ is_correct, confidence }) => ({ is_correct, confidence }));
  check('Every answer is saved as the same kind of evidence, with how sure they were', () => {
    assert.equal(answered.length, questions.length);
    assert.deepEqual(answered.map((item) => item.is_correct), questions.map((_, index) => index !== 1));
    assert.deepEqual(answered.map((item) => item.confidence), questions.map((_, index) => index === 1 ? 1 : 3));
  });

  // --- What it won ----------------------------------------------------------------------------------
  await page.getByRole('button', { name: 'Keep going' }).click();
  await page.locator('button.pMapPad').first().waitFor({ timeout: 60_000 });
  await page.locator('.pMapGem').first().waitFor({ timeout: 30_000 });
  report.mapAfter = await pads();
  check('The topic done alone is won and wears its gem, and the other one does not', () => {
    const at = (title) => report.mapAfter.find((pad) => pad.title === title);
    assert.deepEqual([at(EQUATIONS).gem, at(FRACTIONS).gem], [true, false]);
    assert.ok(['won', 'slipped'].includes(at(EQUATIONS).state), at(EQUATIONS).state);
  });
  await look('map-won', { main: '.pMapGo', fixed: true });

  // --- His closet -----------------------------------------------------------------------------------
  await page.goto(`${afterUrl}/app`, { waitUntil: 'networkidle' });
  await page.getByRole('link', { name: 'Closet' }).click();
  await page.locator('.pClosetThing').waitFor({ timeout: 60_000 });
  const shelf = async () => ({ on: await page.locator('.pClosetThing').getAttribute('aria-pressed'), name: await page.locator('.pClosetThing').getAttribute('aria-label'), picks: await page.locator('.pClosetPick:not([data-next])').count(), next: await page.locator('.pClosetPick[data-next]').count() });
  report.closet = { first: await shelf() };
  check('The first gem opens one pair of goggles, and one more color is up ahead', () => { assert.equal(report.closet.first.on, 'false'); assert.equal(report.closet.first.picks, 1); assert.equal(report.closet.first.next, 1); });
  const saving = page.waitForResponse((response) => response.url().endsWith('/api/closet') && response.request().method() === 'PUT');
  await page.locator('.pClosetThing').click();
  assert.equal((await saving).status(), 200);
  await page.locator('.pClosetPick[data-next]').click();
  report.closet.how = await page.locator('.pClosetSays .pSays').innerText();
  check('Tapping the next one says how it is won', () => assert.match(report.closet.how, /next gem/));
  await look('closet', { main: '.pClosetThing', fixed: true });
  await page.reload({ waitUntil: 'networkidle' });
  await page.locator('.pClosetThing').waitFor({ timeout: 60_000 });
  report.closet.after = await shelf();
  check('What he has on is still on him after coming back', () => assert.equal(report.closet.after.on, 'true'));
  report.closet.refused = await page.evaluate(async () => (await fetch('/api/closet', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ worn: 'goggles:galaxy:stars:prism' }) })).status);
  check('The server refuses a look that is not open yet', () => assert.equal(report.closet.refused, 403));
  await page.goto(`${afterUrl}/app/rooms/${room}`, { waitUntil: 'networkidle' });
  await page.locator('button.pMapPad').first().waitFor({ timeout: 60_000 });

  // --- Asking him -----------------------------------------------------------------------------------
  await page.getByRole('button', { name: /Ask Studigo/ }).first().click();
  await page.waitForURL(/mode=coach/, { timeout: 60_000 });
  await page.locator('.pCoach[data-phase="start"]').waitFor({ timeout: 60_000 });
  await look('ask', { main: '.pCoachKeys .pKey', fixed: true });
  const said = () => page.evaluate(() => ({ child: document.querySelector('.pCoachSaid')?.innerText, exchanges: document.querySelectorAll('.pCoachTablet .pCoachReply').length, lines: [...document.querySelectorAll('.pCoachTablet .mathLines li')].map((line) => line.dataset.mark ?? line.className), workspace: document.querySelectorAll('.roomWorkspace, .chatBubble').length }));
  const type = async (words) => {
    const before = await page.locator('.pCoachSaid').count() ? await page.locator('.pCoachSaid').innerText() : '';
    await page.locator('.pCoachAsk input, .pCoach .mathEntry textarea').fill(words);
    await page.keyboard.press('Enter');
    await page.waitForFunction((was) => { const now = document.querySelector('.pCoachSaid'); return now && now.innerText !== was && document.querySelector('.pCoachReply:not([data-telling])'); }, before, { timeout: 60_000 });
  };
  report.coach = {};
  await type('Help me solve 3x + 4 = 19');
  report.coach.asked = await said();
  check('Asking opens a talk with him, with no app around it', () => { assert.equal(report.coach.asked.workspace, 0); assert.match(report.coach.asked.child, /3x \+ 4 = 19/); });
  await look('ask-typing', { main: '.pCoach .mathEntry textarea', fixed: true });
  await page.evaluate(() => document.activeElement.blur());
  await look('ask-problem', { main: '.pCoachQuiet .pKey', fixed: true });
  await type('3x = 15');
  report.coach.line = await said();
  check('Only the newest thing said is on the screen', () => assert.equal(report.coach.line.exchanges, 1));
  check('A right line of work is marked on the page', () => assert.equal(report.coach.line.lines.length, 1, JSON.stringify(report.coach.line)));
  await page.reload({ waitUntil: 'networkidle' });
  await page.locator('.pCoachReply').waitFor({ timeout: 60_000 });
  report.coach.back = await said();
  check('Coming back finds the same talk where it stopped', () => assert.deepEqual(report.coach.back, report.coach.line));
  await page.getByRole('button', { name: 'Earlier' }).click();
  report.coach.earlier = await page.locator('.pCoachSheet[open] li').count();
  check('What was said before is one tap away', () => assert.equal(report.coach.earlier, 1));
  await page.getByRole('button', { name: 'Back', exact: true }).click();

  // --- A whole practice test ------------------------------------------------------------------------
  report.test = {};
  await page.goto(`${afterUrl}/app/rooms/${room}`, { waitUntil: 'networkidle' });
  await page.getByRole('button', { name: /^Test day/ }).click();
  await page.waitForURL(/mode=test/, { timeout: 60_000 });
  await page.locator('.pTestGate .pKey').waitFor({ timeout: 60_000 });
  report.test.gate = await page.locator('.pTestGate').innerText();
  await look('test-gate', { main: '.pTestGate .pKey', fixed: true });
  const written = page.waitForResponse((response) => response.url().endsWith('/api/practice-tests') && response.request().method() === 'POST', { timeout: 180_000 });
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  assert.ok((await written).ok(), await (await written).text());
  await page.locator('.pQuizPrompt').waitFor({ timeout: 60_000 });
  const [paperId] = await service(`practice_tests?room_id=eq.${room}&select=id&order=created_at.desc&limit=1`);
  const paper = await service(`quiz_questions?practice_test_id=eq.${paperId.id}&select=id,topic_id,kind,prompt,choices,correct_choice,expected_answer&order=test_position`);
  report.test.paper = paper.map(({ kind, prompt }) => ({ kind, prompt }));
  const MISSED = 1, SKIPPED = 2, marks = () => page.locator('.pQuizChoice[data-verdict], .pQuizSheet, .pQuizVerdictTitle').count();
  const place = () => page.locator('.pHowFar').innerText();
  const forward = async (name) => { const was = await place(); await page.getByRole('button', { name, exact: true }).click(); await page.waitForFunction((before) => document.querySelector('.pHowFar')?.innerText !== before, was); };
  const kept = () => page.waitForResponse((response) => response.url().endsWith('/api/practice-tests') && response.request().method() === 'PATCH', { timeout: 60_000 });
  report.test.told = 0;
  await look('test-question', { main: '.pTestKeys .pKey', fixed: true });
  for (const at of [0, MISSED]) {
    const save = kept();
    await answer(paper[at], at !== MISSED);
    assert.ok((await save).ok());
    report.test.told += await marks();
    if (at === 0) await look('test-answered', { main: '.pTestKeys .pKey', fixed: true });
    await forward('Next');
  }
  await forward('Skip for now');
  await page.reload({ waitUntil: 'networkidle' });
  await page.locator('.pTestGate .pKey').waitFor({ timeout: 60_000 });
  report.test.back = await page.locator('.pTestGate').innerText();
  check('Leaving halfway keeps every answer, and he says where it stopped', () => assert.match(report.test.back, new RegExp(`done 2 of ${paper.length}`)));
  await look('test-going', { main: '.pTestGate .pKey', fixed: true });
  await page.getByRole('button', { name: 'Keep going' }).click();
  await page.locator('.pQuizPrompt').waitFor();
  report.test.resumed = await page.locator('.pQuizPrompt').innerText();
  report.test.resumedAt = await place();
  check('It picks up at the first one still open', () => assert.match(report.test.resumedAt, new RegExp(`\\b${SKIPPED + 1} of ${paper.length}`)));
  await forward('Skip for now');
  for (let at = SKIPPED + 1; at < paper.length; at += 1) {
    const save = kept();
    await answer(paper[at], true);
    assert.ok((await save).ok());
    report.test.told += await marks();
    if (at === paper.length - 1) await page.getByRole('button', { name: 'Next', exact: true }).click();
    else await forward('Next');
  }
  check('He never says right or wrong before it is handed in', () => assert.equal(report.test.told, 0));
  await page.getByRole('button', { name: 'Go back' }).waitFor();
  report.test.open = await page.locator('.pQuizCenter').innerText();
  check('Before it is handed in, he says how many are open', () => assert.match(report.test.open, /^One still open/));
  await look('test-open', { main: '.pQuizCenter .pKey', fixed: true });
  await page.getByRole('button', { name: 'Go back' }).click();
  await page.locator('.pQuizPrompt').waitFor();
  const last = kept();
  await answer(paper[SKIPPED], true);
  assert.ok((await last).ok());
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  report.test.ready = await page.locator('.pQuizCenter').innerText();
  check('Going back goes straight to the open one, and then to the end', () => assert.match(report.test.ready, /Ready to hand it in/));
  await look('test-ready', { main: '.pQuizCenter .pKey', fixed: true });
  await page.getByRole('button', { name: 'Hand it in' }).click();
  await page.locator('.pResult[data-done]').waitFor({ timeout: 120_000 });
  report.test.end = await page.locator('.pResult').innerText();
  report.test.won = await blocks();
  const [{ result: marked }] = await service(`practice_tests?id=eq.${paperId.id}&select=result`);
  const missed = marked.reviews.filter((review) => !review.is_correct);
  report.test.marks = marked.reviews.map(({ kind, is_correct }) => ({ kind, is_correct }));
  check('It is marked on the server, question by question', () => assert.deepEqual(missed.map((review) => review.id), [paper[MISSED].id]));
  check('The end says it in words, and says what to do next', () => { assert.match(report.test.end, /got away/); assert.doesNotMatch(report.test.end, /%/); });
  await look('test-done', { main: '.pResKeys .pKey', fixed: true });
  await page.getByRole('button', { name: 'See what got away' }).click();
  await page.locator('.pQuizSheet').waitFor();
  report.test.looked = await page.locator('.pQuizStage').innerText();
  report.test.away = await place();
  check('Only what was missed is gone over', () => assert.match(report.test.away, /of 1\b/));
  report.test.steps = await page.locator('.pQuizSheet .workedSteps li').count();
  check('Missed math is worked out step by step', () => assert.ok(paper[MISSED].kind !== 'multiple_choice' || !/^(Solve|Work out)/.test(paper[MISSED].prompt) || report.test.steps >= 2, `${report.test.steps} steps`));
  await look('test-look', { main: '.pQuizNext .pKey', fixed: true });
  report.test.after = await page.locator('.pQuizNext a.pKey').getAttribute('href');
  check('It ends on a lesson about the topic that got away', () => assert.match(report.test.after, new RegExp(`mode=learn&topic=${paper[MISSED].topic_id}`)));

  // --- Two days later, the question it missed ---------------------------------------------------------
  const wall = async () => {
    await page.goto(`${afterUrl}/app/finds`, { waitUntil: 'networkidle' });
    await page.locator('.pAlcove').first().waitFor({ timeout: 60_000 });
    return page.locator('.pAlcove').evaluateAll((nodes) => nodes.map((node) => ({ has: 'has' in node.dataset, name: node.getAttribute('aria-label') })));
  };
  const standing = (alcoves) => alcoves.filter((alcove) => alcove.has).map((alcove) => alcove.name).sort();
  report.finds = { first: await wall() };
  check('The wall has eight alcoves, and a miss alone fills none with a boomerang', () => { assert.equal(report.finds.first.length, 8); assert.ok(!standing(report.finds.first).includes('Boomerang')); });
  await page.locator('.pAlcove:not([data-has])').first().click();
  report.finds.clue = await page.locator('.pFinds .pSays').innerText();
  check('A dark alcove gives a clue when it is tapped', () => assert.match(report.finds.clue, /comes back/));
  await look('finds-dark', { main: '.pAlcove', fixed: true });

  await daysPass(room, 2);
  const rematch = page.waitForResponse((response) => response.url().endsWith('/api/quiz') && response.request().method() === 'POST', { timeout: 120_000 });
  await page.goto(`${afterUrl}/app/rooms/${room}?mode=quiz&topic=${rows[0].topic_id}`, { waitUntil: 'networkidle' });
  const again = (await (await rematch).json()).questions;
  const againRows = await service(`quiz_questions?id=in.(${again.map((question) => question.id).join(',')})&select=id,topic_id,kind,prompt,choices,correct_choice,expected_answer`);
  await page.locator('.pQuizPrompt').waitFor({ timeout: 60_000 });
  for (const question of again) {
    await answer(againRows.find((item) => item.id === question.id), true);
    await page.getByRole('button', { name: /^I'm sure/ }).click();
    await page.locator('.pQuizVerdictTitle').waitFor({ timeout: 60_000 });
    await page.getByRole('button', { name: 'Next', exact: true }).click();
  }
  await page.locator('.pResult[data-done]').waitFor({ timeout: 30_000 });
  report.finds.won = await blocks();
  check('Beating it turns up the boomerang, and the results say so once', () => assert.deepEqual(report.finds.won.filter((block) => block.name === 'Boomerang').map((block) => block.kind), ['find'], JSON.stringify(report.finds.won)));
  await look('find-won', { main: '.pResKeys .pKey', fixed: true });
  report.finds.after = await wall();
  check('It stands on the wall, and nothing that was there has gone', () => {
    const now = standing(report.finds.after);
    assert.ok(now.includes('Boomerang'));
    for (const name of [...standing(report.finds.first), ...report.finds.won.filter((block) => block.kind === 'find').map((block) => block.name)]) assert.ok(now.includes(name), name);
  });
  await page.getByRole('button', { name: 'Boomerang' }).click();
  report.finds.says = await page.locator('.pFinds .pSays').innerText();
  check('Tapping it tells its story', () => assert.match(report.finds.says, /you beat it/));
  await look('finds', { main: '.pAlcove', fixed: true });

  // --- Home -----------------------------------------------------------------------------------------
  await page.goto(`${afterUrl}/app`, { waitUntil: 'networkidle' });
  await page.locator('.pHome .pGo .pKey').first().waitFor();
  report.home = await page.locator('.pHome').innerText();
  report.homeKey = await page.locator('.pHome .pGo .pKey').first().getAttribute('href');
  report.finds.onHome = await page.locator('.pHomeWall img').count();
  check('The same finds stand in the wall on his island', () => assert.equal(report.finds.onHome, standing(report.finds.after).length));
  check('Home has one thing to do, and it leads somewhere', () => assert.match(report.homeKey, new RegExp(`/app/rooms/${room}`)));
  check('No price, streak or percentage on the child\'s side', () => assert.doesNotMatch([report.home, report.end, ...report.feedback, report.test.gate, report.test.end, report.test.looked].join('\n'), /\$|streak|%|upgrade|subscribe/i));
  await look('home', { main: '.pHome .pGo .pKey', fixed: true });
  await page.getByRole('link', { name: 'For grown-ups' }).click();
  await page.locator('.guDoor').waitFor({ timeout: 60_000 });
  check('The grown-ups area is one tap away, behind its check', () => assert.ok(true));

  // --- Turned off -----------------------------------------------------------------------------------
  const off = await page.context().newPage();
  await off.goto(`${beforeUrl}/app`, { waitUntil: 'networkidle' });
  const old = { rooms: await off.locator('.roomsGrid').count(), game: await off.locator('.play').count() };
  await off.goto(`${beforeUrl}/app/rooms/${room}`, { waitUntil: 'networkidle' });
  old.workspace = await off.locator('.roomWorkspace').count();
  old.inRoom = await off.locator('.play').count();
  report.off = old;
  check('With the flag off, the app looks as it did', () => assert.deepEqual(old, { rooms: 1, game: 0, workspace: 1, inRoom: 0 }));
  await off.close();
  check('No page errors', () => assert.deepEqual(pageErrors, []));
});

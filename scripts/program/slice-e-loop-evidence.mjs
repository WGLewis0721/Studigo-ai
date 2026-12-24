// Runs the learning loop in the real app: a student keeps missing one topic, and the app finds the earlier
// topic it is built on, sends the student there, and asks easier or harder questions as the answers change.
//
// Needs: local Supabase with migrations and seeded students (local-stack.mjs), the model stand-in with
// STANDIN_SCRIPT=fixtures/math/scripted-practice.json, and two servers on the same database: BEFORE_URL
// with STUDIGO_LEARNING_LOOP=0 and AFTER_URL with it on. PLAY_URL has it on in the game view.
//
//   node scripts/program/slice-e-loop-evidence.mjs
import assert from 'node:assert/strict';
import { quizzes } from './quiz-run.mjs';
import { studentRun } from './student-run.mjs';

const beforeUrl = process.env.BEFORE_URL ?? 'http://127.0.0.1:3000';
const afterUrl = process.env.AFTER_URL ?? 'http://127.0.0.1:3001';
const playUrl = process.env.PLAY_URL ?? 'http://127.0.0.1:3002';
const EVERY = [[320, 640], [820, 1180], [1440, 900], [390, 844]];
const EQUATIONS = 'Solving linear equations';
const FRACTIONS = 'Adding fractions';

await studentRun({
  folder: 'slice-e-loop',
  provenance: 'Real app, local Supabase, a synthetic worksheet and study guide, seeded test student. No language model: the topic list and the questions about ideas were written by hand (fixtures/math/scripted-practice.json). The run rewrites two topic rows so that the equations topic mentions fractions and comes after them, as a real guide would. Days pass by moving saved answers back in time.'
}, async ({ page, seen, report, check, service, change, shots, upload, signIn, pageErrors }) => {
  const { startQuiz, wrongFor, rightFor, reply, next, daysPass } = quizzes({ page, service, change });
  report.says = {};
  async function progress(name, url, room, widths = []) {
    await page.goto(`${url}/app/rooms/${room}?mode=mastery`, { waitUntil: 'networkidle' });
    await page.locator('.stampCard').first().waitFor({ timeout: 60_000 });
    report.says[name] = await page.evaluate(() => ({
      title: document.querySelector('.progressTop h2').innerText, line: document.querySelector('.progressTop p').innerText,
      action: document.querySelector('.progressTop .buttonPrimary')?.innerText.replace(/\s*→\s*$/, '') ?? null
    }));
    console.log(`\n[${name}] ${JSON.stringify(report.says[name])}`);
    if (widths.length) await shots(name, widths, { here: true });
    return report.says[name];
  }
  async function take({ rows }, right) {
    for (const row of rows) {
      await reply(right ? rightFor(row) : wrongFor(row), 2);
      await next();
    }
    await page.locator('.quizScoreCard').waitFor();
  }

  const room = await signIn(afterUrl, { title: 'Algebra' });
  await upload('synthetic-linear-equations-worksheet.pdf', 'worksheet');
  await upload('synthetic-linear-equations-study-guide.pdf', 'study_guide');
  const topics = await service(`topics?room_id=eq.${room}&active=eq.true&select=id,title`);
  const id = (title) => topics.find((topic) => topic.title === title).id;
  await change(`topics?id=eq.${id(FRACTIONS)}`, { order_index: 0 });
  await change(`topics?id=eq.${id(EQUATIONS)}`, { order_index: 1, objective: 'Solve an equation for x, with fractions in it, and show each step.' });

  // --- One topic keeps going wrong --------------------------------------------------------------
  const quizOn = async (title) => {
    const answer = page.waitForResponse((response) => response.url().endsWith('/api/quiz') && response.request().method() === 'POST', { timeout: 120_000 });
    await page.goto(`${afterUrl}/app/rooms/${room}?mode=quiz`, { waitUntil: 'networkidle' });
    for (const topic of topics) await seen(page.getByRole('checkbox', { name: `Select ${topic.title}` })).setChecked(topic.title === title);
    await page.getByRole('button', { name: 'Start quiz' }).click();
    const response = await answer;
    assert.ok(response.ok(), await response.text());
    const { questions } = await response.json();
    const rows = await service(`quiz_questions?id=in.(${questions.map((question) => question.id).join(',')})&select=id,topic_id,kind,prompt,choices,correct_choice,expected_answer,difficulty`);
    await page.locator('.quizPrompt').waitFor();
    return { questions, rows: questions.map((question) => rows.find((row) => row.id === question.id)) };
  };
  const opening = await startQuiz(afterUrl, room);
  report.opening = opening.rows.map((row) => topics.find((topic) => topic.id === row.topic_id).title);
  report.answers = [];
  for (const row of opening.rows) {
    const onEquations = row.topic_id === id(EQUATIONS);
    await reply(onEquations ? wrongFor(row) : rightFor(row), onEquations ? 2 : 1);
    report.answers.push({ topic: onEquations ? EQUATIONS : FRACTIONS, right: !onEquations });
    await next();
  }
  await page.locator('.quizScoreCard').waitFor();
  const missed = async () => (await service(`quiz_attempts?room_id=eq.${room}&topic_id=eq.${id(EQUATIONS)}&is_correct=eq.false&select=id`)).length;
  if (await missed() < 3) await take(await quizOn(EQUATIONS), false);
  await daysPass(room, 1);

  const before = await progress('before', beforeUrl, room, [[390, 844]]);
  const after = await progress('stuck', afterUrl, room, EVERY);
  check('Before: the app offers a topic and gives no reason to do with the one that is stuck', () => assert.doesNotMatch(before.line, new RegExp(`makes ${EQUATIONS} work`)));
  check('After: it names the earlier topic the stuck one is built on, and says why', () => {
    assert.equal(after.line, `${FRACTIONS} is what makes ${EQUATIONS} work. Let's get it solid first.`);
    assert.equal(after.action, 'Start with this one');
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${afterUrl}/app`, { waitUntil: 'networkidle' });
  report.home = await page.locator('.homeHero').innerText();
  check('Home gives the same next step as Progress', () => assert.match(report.home, new RegExp(`helps with ${EQUATIONS}`)));

  // The same step in the game view: his own words on the island, and the key goes straight there.
  await page.goto(`${playUrl}/app`, { waitUntil: 'networkidle' });
  report.island = { says: await page.locator('.pSays').first().innerText(), key: await page.locator('.pGo .pKey').first().innerText(), href: await page.locator('.pGo .pKey').first().getAttribute('href') };
  console.log(`\n[island] ${JSON.stringify(report.island)}`);
  check('In the game view he says what the topic is for, and the key opens that topic', () => {
    assert.ok(report.island.says.includes(FRACTIONS) && report.island.says.includes(EQUATIONS), report.island.says);
    assert.match(report.island.href, new RegExp(`topic=${id(FRACTIONS)}`));
  });
  await shots('island', [[390, 844], [1024, 768]], { here: true });

  // --- The earlier topic gets solid ---------------------------------------------------------------
  await take(await quizOn(FRACTIONS), true);
  await daysPass(room, 2);
  await take(await quizOn(FRACTIONS), true);
  const mended = await progress('mended', afterUrl, room, [[390, 844]]);
  check('Once that topic is solid, the app goes back to the one that was stuck', () => assert.match(mended.line, new RegExp(EQUATIONS)));

  const everything = await service(`topics?room_id=eq.${room}&select=*`);
  report.saved = everything;
  check('The estimate is never saved on a topic', () => assert.ok(everything.every((topic) => !Object.keys(topic).some((name) => /chance|loop|recall/i.test(name)))));
  check('The page never shows a chance or a percentage', () => assert.doesNotMatch(report.says.stuck.line + report.says.mended.line, /%|chance|likely/i));
  check('No page errors', () => assert.deepEqual(pageErrors, []));
});

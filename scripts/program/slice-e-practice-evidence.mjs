// Runs the practice scenario in the real app: a student takes a quiz, misses one question and guesses
// another, comes back the next day, and takes a full practice test. Saves what happened.
//
// Needs: local Supabase with migrations and seeded students (local-stack.mjs), the model stand-in with
// STANDIN_SCRIPT=fixtures/math/scripted-practice.json, and two servers: BEFORE_URL with
// STUDIGO_SMART_PRACTICE=0 and AFTER_URL with it on.
//
//   node scripts/program/slice-e-practice-evidence.mjs
import assert from 'node:assert/strict';
import { studentRun } from './student-run.mjs';

const beforeUrl = process.env.BEFORE_URL ?? 'http://127.0.0.1:3000';
const afterUrl = process.env.AFTER_URL ?? 'http://127.0.0.1:3001';
const WORKSHEET = 'synthetic-linear-equations-worksheet.pdf';
const GUIDE = 'synthetic-linear-equations-study-guide.pdf';
const PHONE = [[390, 844]];
const EVERY = [[320, 700], [820, 1180], [1440, 900], [390, 844]];
const WRONG_KEY = 'What is 1/2 + 1/3?';
const HOUR = 3_600_000;

/** Works out a printed side with plain JavaScript, so Studigo's own engine is not marking its own work. */
function value(text, x = 0) {
  const code = text.replace(/[−–]/g, '-').replace(/×/g, '*').replace(/÷/g, '/')
    .replace(/(\d+) (\d+)\/(\d+)/g, '($1+$2/$3)').replace(/(\d|\))\s*(?=[a-z(])/g, '$1*').replace(/[a-z]/g, `(${x})`);
  assert.match(code, /^[\d\s+\-*/().]+$/, `Not plain arithmetic: ${text}`);
  return Function(`return ${code}`)();
}
const close = (a, b) => Math.abs(a - b) < 1e-9;
const number = (text) => value(text.replace(/^[a-z]\s*=\s*/, ''));
/** Is `answer` right for this problem? */
const solves = (problem, answer) => {
  const [left, right] = problem.split('=');
  return right?.trim() ? close(value(left, number(answer)), value(right, number(answer))) : close(value(left), number(answer));
};
const MATH = /^(?:Solve for [a-z]|Work out): (.+?)(?:\. [a-z] = ____| = ____)?$/;
const CLAIM = /^True or false\? (?:([a-z] = \S+(?: \S+)?) solves (.+)\.|(.+) = (\S+(?: \S+)?)\.?)$/;
const isMath = (row) => MATH.test(row.prompt) || CLAIM.test(row.prompt);
/** Does the saved answer key hold up? */
function keyIsRight(row) {
  const claim = row.prompt.match(CLAIM);
  if (claim) return solves(claim[2] ?? claim[3], claim[1] ?? claim[4]) === (row.correct_choice === 0);
  const [, problem] = row.prompt.match(MATH);
  if (row.kind === 'multiple_choice') return row.choices.every((choice, at) => solves(problem, choice) === (at === row.correct_choice));
  return solves(problem, row.expected_answer);
}

await studentRun({
  folder: 'slice-e-practice',
  provenance: 'Real app, local Supabase, a synthetic worksheet and study guide, seeded test student. No language model: the topic list and the questions about ideas were written by hand (fixtures/math/scripted-practice.json), one of them with a wrong answer key on purpose. Every calculation question, its answer and its worked steps come from Studigo\'s own math engine, and this script checks each answer again with plain arithmetic. "The next day" is made by moving the saved answers back a day in the local database.'
}, async ({ page, seen, report, check, service, change, shots, upload, signIn, newRoom, modelCalls, pageErrors }) => {
  const rowsFor = async (questions) => {
    const rows = await service(`quiz_questions?id=in.(${questions.map((question) => question.id).join(',')})&select=id,topic_id,kind,prompt,choices,correct_choice,expected_answer,explanation,citations`);
    return questions.map((question) => rows.find((row) => row.id === question.id));
  };
  async function startQuiz(url, room) {
    await page.goto(`${url}/app/rooms/${room}?mode=quiz`, { waitUntil: 'networkidle' });
    return start();
  }
  async function start() {
    const answer = page.waitForResponse((response) => response.url().endsWith('/api/quiz') && response.request().method() === 'POST', { timeout: 120_000 });
    await page.getByRole('button', { name: 'Start quiz' }).click();
    const response = await answer;
    assert.ok(response.ok(), await response.text());
    const { questions } = await response.json();
    await page.locator('.quizPrompt').waitFor();
    return { questions, rows: await rowsFor(questions) };
  }
  const wrongFor = (row) => row.kind === 'fill_blank' ? (isMath(row) ? '99' : 'nothing') : (row.correct_choice + 1) % row.choices.length;
  const rightFor = (row) => row.kind === 'fill_blank' ? row.expected_answer.replace(/^[a-z]\s*=\s*/, '') : row.correct_choice;
  async function rate(confidence) {
    await page.locator('.confidenceButton').nth(confidence - 1).click();
    const submit = page.getByRole('button', { name: 'Submit answer' });
    if (await submit.count()) await submit.click();
  }
  async function fill(answer) {
    if (typeof answer === 'string') await page.locator('.blankInput').fill(answer);
    else await page.locator('.choiceItem').nth(answer).click();
  }
  async function reply(answer, confidence) {
    await fill(answer);
    await rate(confidence);
    await page.locator('.quizFeedback').waitFor({ timeout: 60_000 });
    return page.locator('.quizFeedback').innerText();
  }
  const next = () => page.getByRole('button', { name: /^(Next question|See results)/ }).click();
  const attempts = (room) => service(`quiz_attempts?room_id=eq.${room}&select=id,question_id,is_correct,confidence,created_at&order=created_at`);
  const waiting = (url, room) => page.evaluate(async (path) => Object.values((await (await fetch(path)).json()).comebacks).reduce((sum, count) => sum + count, 0), `${url}/api/quiz?roomId=${room}`);
  /** Moves everything the student answered back in time, as if it happened on an earlier day. */
  async function daysPass(room, days) {
    for (const attempt of await attempts(room)) {
      await change(`quiz_attempts?id=eq.${attempt.id}`, { created_at: new Date(Date.parse(attempt.created_at) - days * 24 * HOUR).toISOString() });
    }
  }
  const keep = (name, { questions, rows }) => { report[name] = rows.map((row, at) => ({ prompt: row.prompt, kind: row.kind, choices: row.choices, key: row.kind === 'fill_blank' ? row.expected_answer : row.choices[row.correct_choice], source: row.citations?.[0] && `${row.citations[0].documentName}, page ${row.citations[0].pageNumber}`, comeback: questions[at].comeback ?? null })); };

  // --- Before: whatever the model wrote is what the student gets ------------------------------
  const oldRoom = await signIn(beforeUrl, { title: 'Before' });
  await upload(WORKSHEET, 'worksheet');
  await upload(GUIDE, 'study_guide');
  const old = await startQuiz(beforeUrl, oldRoom);
  keep('before', old);
  check('Before: a wrong answer key reaches the student', () => assert.ok(old.rows.some((row) => row.prompt === WRONG_KEY)));
  for (const row of old.rows) {
    if (row.prompt !== WRONG_KEY) { await reply(rightFor(row), 2); await next(); continue; }
    const marked = await reply(row.choices.indexOf('5/6'), 3);
    check('Before: the right answer to 1/2 + 1/3 is marked wrong', () => assert.match(marked, /not quite/i));
    await shots('before-wrong-key', PHONE);
    await next();
  }

  // --- The first quiz ---------------------------------------------------------------------------
  const room = await newRoom(afterUrl, 'Algebra practice');
  await upload(WORKSHEET, 'worksheet');
  await upload(GUIDE, 'study_guide');
  const first = await startQuiz(afterUrl, room);
  keep('firstQuiz', first);
  const math = first.rows.filter(isMath);
  check('Most questions are calculations like the ones on the worksheet', () => assert.ok(math.length >= 3, `${math.length} of ${first.rows.length}`));
  check('Every calculation has the right answer key, checked with plain arithmetic', () => assert.deepEqual(math.filter((row) => !keyIsRight(row)).map((row) => row.prompt), []));
  check('Every calculation names the page it is based on', () => assert.ok(math.every((row) => row.citations?.[0]?.documentName === WORKSHEET && row.citations[0].pageNumber)));
  check('The question with the wrong key never gets in', () => assert.ok(first.rows.every((row) => row.prompt !== WRONG_KEY)));
  check('Both topics are covered', () => assert.equal(new Set(first.rows.map((row) => row.topic_id)).size, 2));
  check('A first quiz has no comebacks', () => assert.ok(first.questions.every((question) => !question.comeback)));

  const equation = first.rows.find((row) => /^Solve for .*____$/.test(row.prompt));
  const guess = first.rows.find((row) => row !== equation && isMath(row));
  assert.ok(equation && guess, 'The quiz has an equation to miss and another calculation to guess.');
  for (const [at, row] of first.rows.entries()) {
    if (row === equation) {
      await shots('question', EVERY, { here: true });
      const before = (await attempts(room)).length;
      await fill('5/');
      await rate(2);
      const notice = page.locator('.formError');
      await notice.waitFor();
      report.unreadable = await notice.innerText();
      const after = (await attempts(room)).length;
      check('A half-typed answer is handed back, not marked wrong', () => { assert.match(report.unreadable, /couldn't read that/); assert.equal(after, before); });
      await shots('unreadable', PHONE);
      const missed = await reply(wrongFor(row), 2);
      report.missed = missed;
      const steps = await page.locator('.workedSteps li').count();
      check('A miss shows the answer and every step', () => { assert.match(missed, /not quite/i); assert.ok(steps >= 2, `${steps} steps`); });
      await shots('missed', EVERY, { here: true });
    } else {
      if (at === 0 || row === guess) await shots(row === guess ? 'choices' : 'opening', PHONE);
      const marked = await reply(rightFor(row), row === guess ? 1 : 3);
      check(`A right answer is marked right: ${row.prompt}`, () => assert.match(marked, /correct/i));
    }
    await next();
  }
  await page.locator('.quizScoreCard').waitFor();
  report.firstScore = await page.locator('.quizScoreCard').innerText();
  await shots('first-score', PHONE);
  const sameDay = await waiting(afterUrl, room);
  check('Nothing comes back the same day', () => assert.equal(sameDay, 0));

  // --- The next day -------------------------------------------------------------------------------
  await daysPass(room, 1);
  await page.goto(`${afterUrl}/app/rooms/${room}?mode=quiz`, { waitUntil: 'networkidle' });
  await page.locator('.comebackWaiting').waitFor({ timeout: 30_000 });
  report.waiting = await page.locator('.comebackWaiting').innerText();
  check('The next day, the miss and the guess are waiting', () => assert.equal(report.waiting, '2 questions you missed are ready for another try.'));
  await shots('waiting', EVERY, { here: true });
  const second = await start();
  keep('secondQuiz', second);
  const back = second.questions.flatMap((question, at) => question.comeback ? [{ ...question, at, row: second.rows[at] }] : []);
  check('Both come back, mixed in with new questions', () => assert.deepEqual(back.map((question) => question.at), [1, 3]));
  check('They have new numbers', () => assert.ok(back.every((question) => question.comeback.similar && !first.rows.some((row) => row.prompt === question.prompt))));
  check('Their answer keys are right too', () => assert.ok(second.rows.filter(isMath).every(keyIsRight)));
  check('No calculation is asked twice', () => {
    const asked = [...first.rows, ...second.rows].filter(isMath).map((row) => row.prompt);
    assert.equal(new Set(asked).size, asked.length);
  });
  report.comebacks = [];
  for (const [at, row] of second.rows.entries()) {
    const comeback = second.questions[at].comeback;
    const intro = comeback && await page.locator('.comebackNote').innerText();
    if (comeback && !comeback.guessed) await shots('comeback', EVERY, { here: true });
    await reply(rightFor(row), 3);
    if (comeback) {
      report.comebacks.push({ intro, result: await page.locator('.comebackWon').innerText() });
      if (!comeback.guessed) await shots('comeback-won', PHONE);
    }
    await next();
  }
  check('Studigo says why each one is back, and notices the win', () => {
    const said = report.comebacks.map(({ intro, result }) => `${intro} ${result}`).sort();
    assert.deepEqual(said, [
      "You guessed one like this yesterday. Let's see if you know it now. No guessing this time. You know it.",
      'You missed one like this yesterday. New numbers, same idea. You missed it yesterday. Not today!'
    ]);
  });
  await page.locator('.quizScoreCard').waitFor();
  report.secondScore = await page.locator('.quizScoreCard').innerText();
  check('The score card counts the comebacks', () => assert.match(report.secondScore, /You beat 2 questions that got you last time!/));
  await shots('second-score', PHONE);
  const beaten = await waiting(afterUrl, room);
  await daysPass(room, 3);
  const later = await waiting(afterUrl, room);
  check('Beaten questions rest, then get one last check days later', () => assert.deepEqual([beaten, later], [0, 2]));

  // --- A full practice test -------------------------------------------------------------------------
  await page.goto(`${afterUrl}/app/rooms/${room}?mode=test`, { waitUntil: 'networkidle' });
  const built = page.waitForResponse((response) => response.url().endsWith('/api/practice-tests') && response.request().method() === 'POST', { timeout: 180_000 });
  await page.getByRole('button', { name: /^Build practice test/ }).click();
  assert.ok((await built).ok(), await (await built).text());
  await page.locator('.testQuestion').waitFor();
  const [saved] = await service(`practice_tests?room_id=eq.${room}&select=id&order=created_at.desc&limit=1`);
  const paper = await service(`quiz_questions?practice_test_id=eq.${saved.id}&select=id,topic_id,kind,prompt,choices,correct_choice,expected_answer,explanation,citations,test_position&order=test_position`);
  keep('practiceTest', { questions: paper, rows: paper });
  check('The practice test has calculations with right answer keys, and not the wrong one', () => {
    assert.ok(paper.some(isMath));
    assert.ok(paper.filter(isMath).every(keyIsRight));
    assert.ok(paper.every((row) => row.prompt !== WRONG_KEY));
  });
  const slip = paper.findIndex(isMath);
  for (const [at, row] of paper.entries()) {
    if (at === slip) await shots('test-question', EVERY, { here: true });
    const last = at === paper.length - 1;
    // The last one is left empty, as happens in a real test.
    if (!last) await fill(at === slip ? wrongFor(row) : rightFor(row));
    if (!last) await page.getByRole('button', { name: /^Next question/ }).click();
  }
  await page.getByRole('button', { name: 'Review and submit entire test' }).click();
  await page.getByRole('button', { name: 'Submit all answers' }).click();
  await page.locator('.testReview').first().waitFor({ timeout: 120_000 });
  const [{ result }] = await service(`practice_tests?id=eq.${saved.id}&select=result`);
  report.testScore = result.score;
  check('The test is graded question by question', () => assert.equal(result.reviews.filter((review) => review.is_correct).length, paper.length - 2));
  const worked = await page.locator('.testReview[open] .workedSteps').count();
  check('The missed calculation shows its steps', () => assert.ok(worked >= 1));
  await shots('test-results', PHONE);

  report.modelCalls = (await modelCalls()).map((call) => call.kind);
  check('No page errors', () => assert.deepEqual(pageErrors, []));
});

// Runs the slice C scenario in the real app: a student works through every topic in a teacher's guide,
// stops in the middle, comes back three different ways, and goes on to Practice. Saves what happened.
//
// Needs: local Supabase with migrations and seeded students (local-stack.mjs), the model stand-in with
// STANDIN_SCRIPT=fixtures/learn/scripted-answers.json, and two servers: BEFORE_URL with
// STUDIGO_GUIDED_JOURNEY=0 and AFTER_URL with it on.
//
//   node scripts/program/slice-c-evidence.mjs
import assert from 'node:assert/strict';
import { studentRun } from './student-run.mjs';

const beforeUrl = process.env.BEFORE_URL ?? 'http://127.0.0.1:3000';
const afterUrl = process.env.AFTER_URL ?? 'http://127.0.0.1:3001';
const GUIDE = 'synthetic-government-study-guide.pdf';
const PHONE = [[390, 844]];
const TOPICS = ['Three branches of government', 'The Constitution', 'The Bill of Rights', 'Voting in an election', 'National symbols'];

await studentRun({
  folder: 'slice-c',
  files: 'fixtures/learn/',
  provenance: 'Real app, local Supabase, a synthetic study guide, seeded test student. No language model: the topic list, the "Explain it to me" text and the practice questions were written by hand (fixtures/learn/scripted-answers.json). Passages, lesson questions, order, saved place and results come from Studigo\'s own code.'
}, async ({ browser, page, seen, logIn, report, check, service, shots, upload, signIn, newRoom, openMaterials, modelCalls, pageErrors }) => {
  const learn = (on, url, room) => on.goto(`${url}/app/rooms/${room}?mode=learn`, { waitUntil: 'networkidle' });
  const go = (on = page) => on.locator('.learnGo');
  const prompt = (on = page) => on.locator('.learnAsk').innerText();
  const options = (on = page) => on.locator('.learnChoice, .learnWord');
  const topicsIn = (room) => service(`topics?room_id=eq.${room}&active=is.true&order=order_index&select=id,title`);
  const saved = (url, room) => page.evaluate(async (path) => (await fetch(path)).json(), `${url}/api/learn/mission?roomId=${room}`);
  const moved = (on = page) => on.waitForResponse((response) => response.url().endsWith('/api/learn/mission') && response.request().method() === 'POST');
  const graded = async (room) => {
    const [attempts, events, topics] = await Promise.all([
      service(`quiz_attempts?room_id=eq.${room}&select=id`),
      service(`learning_events?room_id=eq.${room}&select=id`), service(`topics?room_id=eq.${room}&select=mastery_score&order=id`)
    ]);
    return { attempts: attempts.length, events: events.length, mastery: topics.map((topic) => topic.mastery_score) };
  };
  /** The right option for the question on screen, worked out from the guide's own page. */
  async function rightOption(url, room) {
    const guide = (await saved(url, room)).source.excerpt.replace(/\s+/g, ' ');
    if (await page.locator('.learnWord').count()) {
      const words = await options().allInnerTexts();
      const [before, after] = await page.locator('.learnGap').evaluate((gap) => [gap.previousSibling?.textContent ?? '', gap.nextSibling?.textContent ?? '']);
      return words.findIndex((word) => guide.includes(`${before}${word}${after}`));
    }
    const subject = (await prompt()).toLowerCase().replace(/^(how does your guide describe|what does your guide say( about)?|what can|what will) /, '').replace(/( (does|do|did))?( according to your guide)?\?$/, '');
    return (await options().allInnerTexts()).findIndex((line) => line.replace(/^[✓×]\s*/, '').toLowerCase().startsWith(subject));
  }
  /** Goes from wherever the lesson is to its end, answering every question correctly. */
  async function finishTopic(url, room) {
    const asked = [];
    for (let step = 0; step < 30; step += 1) {
      if (await page.locator('.learnHandoff').count()) return asked;
      const thin = page.getByRole('button', { name: 'I read it →' });
      if (await thin.count()) { await thin.click(); await page.locator('.learnHandoff').waitFor(); return asked; }
      if (await options().count()) {
        const question = await prompt();
        const right = await rightOption(url, room);
        assert.ok(right >= 0, `No option on the page answers "${question}"`);
        await options().nth(right).click();
        await go().click();
        await page.locator('.learnAnswerFeedback').waitFor();
        asked.push({ question, outcome: await page.locator('.learnAnswerFeedback').getAttribute('data-outcome') });
      }
      const answer = moved();
      await go().click();
      assert.ok((await answer).ok());
      await page.waitForFunction(() => !document.querySelector('.learnAnswerFeedback'), null, { timeout: 20_000 });
      await page.waitForTimeout(150);
    }
    throw new Error('The lesson did not end.');
  }

  // --- Before: the journey is off ------------------------------------------------------
  const oldRoom = await signIn(beforeUrl, { title: 'Before', subject: 'Government' });
  await upload(GUIDE, 'study_guide');
  await learn(page, beforeUrl, oldRoom);
  await seen(page.getByRole('button', { name: 'Start quest →' })).click();
  await go().waitFor();
  let answer = moved();
  await go().click();
  await answer;
  await options().first().click();
  await go().click();
  await go().click();
  await page.waitForFunction(() => !document.querySelector('.learnAnswerFeedback'));
  const oldQuestion = await prompt();
  await page.reload({ waitUntil: 'networkidle' });
  await seen(page.getByRole('button', { name: 'Continue quest →' })).click();
  await go().waitFor();
  const oldAgain = await prompt();
  report.before = { left: oldQuestion, cameBackTo: oldAgain };
  check('Before: a reload loses the question the student was on', () => assert.notEqual(oldAgain, oldQuestion));

  // --- The journal, and the first lesson --------------------------------------------------
  const room = await newRoom(afterUrl, 'Our government');
  const guideState = await upload(GUIDE, 'study_guide');
  check('The guide is ready', () => assert.equal(guideState, 'ready'));
  const topics = await topicsIn(room);
  check('Every topic in the guide is there, in the guide\'s order', () => assert.deepEqual(topics.map((topic) => topic.title), TOPICS));
  const clean = await graded(room);
  await learn(page, afterUrl, room);
  await page.locator('.learnTrail').waitFor();
  await shots('journal-start');
  answer = moved();
  await seen(page.getByRole('button', { name: 'Start quest →' })).click();
  await answer;
  await go().waitFor();
  const callsBefore = (await modelCalls()).length;
  const first = await saved(afterUrl, room);
  check('The first lesson teaches from the page about its topic, not from the list of topics', () => assert.equal(first.source.pageNumber, 2));
  await shots('lesson-reading');
  await page.getByRole('button', { name: 'Explain it to me' }).click();
  await page.locator('.learnExplained h3').waitFor({ timeout: 60_000 });
  report.explained = await page.locator('.learnExplained').innerText();
  check('Studigo explains it and names the same page', () => assert.match(report.explained, /p(?:age|\.)\s*2\b/i));
  await page.locator('.learnExplained').scrollIntoViewIfNeeded();
  await shots('lesson-explained', PHONE);

  // --- A hint, a miss, and stopping in the middle of a step ----------------------------------
  await go().click();
  await options().first().waitFor();
  await shots('question');
  await page.getByRole('button', { name: 'Give me a hint' }).click();
  const crossed = await options().evaluateAll((nodes) => nodes.map((node) => node.disabled));
  const right = await rightOption(afterUrl, room);
  check('A hint takes away one answer, and never the right one', () => { assert.equal(crossed.filter(Boolean).length, 1); assert.equal(crossed[right], false); });
  const wrong = crossed.findIndex((out, index) => !out && index !== right);
  await options().nth(wrong).click();
  await go().click();
  const miss = await page.locator('.learnAnswerFeedback').innerText();
  report.miss = miss;
  check('A miss shows the line from the guide', () => { assert.match(miss, /Not quite/); assert.match(miss, /decides what the laws mean/); });
  await shots('question-miss', PHONE);
  answer = moved();
  await go().click();
  await answer;
  await page.waitForFunction(() => !document.querySelector('.learnAnswerFeedback'));
  const left = await prompt();
  report.resume = { left };

  await page.reload({ waitUntil: 'networkidle' });
  await go().waitFor();
  report.resume.afterReload = await prompt();
  check('A reload comes back to the same question', () => assert.equal(report.resume.afterReload, left));

  answer = moved();
  await page.getByRole('button', { name: 'Pause lesson' }).click();
  await answer;
  await page.getByRole('button', { name: 'Continue lesson →' }).waitFor();
  report.resume.paused = await page.locator('.learnInvitation p').last().innerText();
  check('The pause screen says where the student is', () => assert.match(report.resume.paused, /You're on step 3 of \d\. I saved your spot\./));
  await shots('paused');

  // Sign out is in the side rail, which a phone keeps in its menu.
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.getByRole('button', { name: 'Sign out' }).click();
  await page.waitForURL((url) => !url.pathname.startsWith('/app'), { timeout: 60_000 });
  await page.setViewportSize({ width: 390, height: 844 });
  await logIn(afterUrl);
  await learn(page, afterUrl, room);
  answer = moved();
  await page.getByRole('button', { name: 'Continue lesson →' }).click();
  await answer;
  await go().waitFor();
  report.resume.afterSignIn = await prompt();
  check('Signing out and back in comes back to the same question', () => assert.equal(report.resume.afterSignIn, left));

  const tablet = await browser.newContext({ viewport: { width: 820, height: 1180 }, reducedMotion: 'reduce' });
  const other = await tablet.newPage();
  await logIn(afterUrl, other);
  await learn(other, afterUrl, room);
  await go(other).waitFor();
  report.resume.otherDevice = await prompt(other);
  check('Another device opens the same question', () => assert.equal(report.resume.otherDevice, left));
  await tablet.close();

  // --- Every topic, first to last -----------------------------------------------------------
  report.journey = [];
  for (const [index, topic] of topics.entries()) {
    const lesson = await saved(afterUrl, room);
    assert.equal(lesson.mission.topic_id, topic.id, `The lesson open is not ${topic.title}`);
    if (index === topics.length - 1) await shots('thin-topic');
    const asked = await finishTopic(afterUrl, room);
    report.journey.push({ topic: topic.title, page: lesson.source.pageNumber, questions: asked });
    const next = topics[index + 1];
    if (index === 0) await shots('topic-done');
    if (next) {
      answer = moved();
      await page.getByRole('button', { name: `Next: ${next.title} →` }).click();
      await answer;
      await page.waitForFunction(() => !document.querySelector('.learnHandoff'));
    }
  }
  check('Each lesson teaches from its own page', () => assert.deepEqual(report.journey.map((lesson) => lesson.page), [2, 3, 4, 5, 6]));
  check('Answers that match the guide are marked right', () => assert.ok(report.journey.flatMap((lesson) => lesson.questions).every((item) => item.outcome === 'correct')));
  check('No question comes up twice in one lesson', () => { for (const { topic, questions } of report.journey) { const words = questions.map((item) => item.question).filter((item) => item !== 'Which word is missing?'); assert.equal(new Set(words).size, words.length, topic); } });
  const end = await saved(afterUrl, room);
  check('All five topics are done', () => assert.deepEqual([...end.journey.done].sort(), topics.map((topic) => topic.id).sort()));
  await shots('guide-done');
  const lessonCalls = (await modelCalls()).slice(callsBefore).map((call) => call.kind);
  report.lessonModelCalls = lessonCalls;
  check('The only model answer in five lessons is the explanation the student asked for', () => assert.deepEqual(lessonCalls.filter((kind) => kind !== 'embedding'), ['scripted explanation']));
  const after = await graded(room);
  report.graded = { before: clean, afterLessons: after };
  check('Learning did not change any score', () => assert.deepEqual(after, clean));

  // --- On to Practice with the topics that were covered ------------------------------------------
  await page.getByRole('button', { name: 'Practice all 5 topics →' }).click();
  await page.getByRole('button', { name: 'Start quiz' }).waitFor();
  await shots('practice-ready', PHONE);
  const sent = page.waitForRequest((request) => request.url().endsWith('/api/quiz'));
  await page.getByRole('button', { name: 'Start quiz' }).click();
  const quiz = (await sent).postDataJSON();
  check('Practice asks about exactly the topics that were covered', () => assert.deepEqual([...quiz.topicIds].sort(), topics.map((topic) => topic.id).sort()));
  await page.locator('.quizPrompt').waitFor({ timeout: 60_000 });
  report.practice = { topicIds: quiz.topicIds.length, firstQuestion: await page.locator('.quizPrompt').innerText() };
  await shots('practice-question', PHONE);
  await page.locator('.choiceItem').nth(2).click();
  await page.locator('.confidenceButton').last().click();
  const submit = page.getByRole('button', { name: 'Submit answer' });
  if (await submit.count()) await submit.click();
  await page.locator('.quizFeedback').waitFor({ timeout: 60_000 });
  report.graded.afterPractice = await graded(room);
  check('Practice is what counts: the first answer there is recorded', () => assert.equal(report.graded.afterPractice.attempts, 1));

  // --- The guide is replaced in the middle of a lesson ---------------------------------------------
  const swap = await newRoom(afterUrl, 'New guide');
  await upload(GUIDE, 'study_guide');
  await learn(page, afterUrl, swap);
  answer = moved();
  await seen(page.getByRole('button', { name: 'Start quest →' })).click();
  await answer;
  await go().waitFor();
  await openMaterials(afterUrl, swap);
  await page.getByLabel(`More actions for ${GUIDE}`).click();
  await page.getByRole('button', { name: `Remove original file ${GUIDE}` }).click();
  await page.waitForFunction(() => !document.querySelector('.documentRow'), null, { timeout: 60_000 });
  await upload(GUIDE, 'study_guide');
  await learn(page, afterUrl, swap);
  const open = seen(page.getByRole('button', { name: /^(Start again|Start quest|Continue lesson) →$/ }));
  await open.waitFor();
  await shots('guide-replaced', PHONE);
  answer = moved();
  await open.click();
  const restarted = await answer;
  check('After the guide is replaced, the student can start again', () => assert.equal(restarted.status(), 200));
  await go().waitFor();

  check('No page errors', () => assert.deepEqual(pageErrors, []));
});

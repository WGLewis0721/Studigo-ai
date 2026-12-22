// Runs the learner profile scenario in the real app: a student gets help on one topic, does another
// alone, comes back the next day, and later forgets it. Progress has to tell those apart.
//
// Needs: local Supabase with migrations and seeded students (local-stack.mjs), the model stand-in with
// STANDIN_SCRIPT=fixtures/math/scripted-practice.json, and two servers on the same database: BEFORE_URL
// with STUDIGO_LEARNER_PROFILE=0 and AFTER_URL with it on.
//
//   node scripts/program/slice-e-profile-evidence.mjs
import assert from 'node:assert/strict';
import { quizzes } from './quiz-run.mjs';
import { studentRun } from './student-run.mjs';

const beforeUrl = process.env.BEFORE_URL ?? 'http://127.0.0.1:3000';
const afterUrl = process.env.AFTER_URL ?? 'http://127.0.0.1:3001';
const PHONE = [[390, 844]];
const EVERY = [[320, 700], [820, 1180], [1440, 900], [390, 844]];
const EQUATIONS = 'Solving linear equations';
const FRACTIONS = 'Adding fractions';

await studentRun({
  folder: 'slice-e-profile',
  provenance: 'Real app, local Supabase, a synthetic worksheet and study guide, seeded test student. No language model: the topic list and the questions about ideas were written by hand (fixtures/math/scripted-practice.json). Days pass by moving saved answers back in time.'
}, async ({ page, report, check, service, change, shots, say, tap, setMode, freshChat, upload, signIn, newRoom, pageErrors }) => {
  const { start, startQuiz, wrongFor, rightFor, reply, next, daysPass } = quizzes({ page, service, change });
  const files = async () => {
    await upload('synthetic-linear-equations-worksheet.pdf', 'worksheet');
    await upload('synthetic-linear-equations-study-guide.pdf', 'study_guide');
  };
  report.pages = {};
  /** Opens Progress and writes down what it says. */
  async function progress(name, room, widths = PHONE) {
    await page.goto(`${afterUrl}/app/rooms/${room}?mode=mastery`, { waitUntil: 'networkidle' });
    await page.locator('.stampCard').first().waitFor({ timeout: 60_000 });
    const seen = await page.evaluate(() => ({
      title: document.querySelector('.progressTop h2').innerText,
      line: document.querySelector('.progressTop p').innerText,
      action: document.querySelector('.progressTop .buttonPrimary')?.innerText.replace(/\s*→\s*$/, '') ?? null,
      topics: Object.fromEntries([...document.querySelectorAll('.stampCard')].map((card) => [card.querySelector('h4').innerText, {
        stamps: [...card.querySelectorAll('.stamp[data-earned]')].map((stamp) => stamp.dataset.stamp), line: card.querySelector('p').innerText
      }]))
    }));
    report.pages[name] = seen;
    console.log(`\n[${name}] ${JSON.stringify(seen)}`);
    await shots(name, widths, { here: true });
    for (const [width, height] of widths) {
      await page.setViewportSize({ width, height });
      const hidden = await page.evaluate(() => {
        window.scrollTo(0, 0);
        return [...document.querySelectorAll('.progressTop h2, .progressTop .buttonPrimary')].filter((node) => {
          const at = node.getBoundingClientRect();
          return !node.contains(document.elementFromPoint(at.left + Math.min(at.width / 2, 60), at.top + at.height / 2));
        }).map((node) => node.innerText);
      });
      check(`${name}: what Studigo says and the button are in the clear at ${width}px`, () => assert.deepEqual(hidden, []));
      await page.waitForTimeout(600);
      const studigo = await page.evaluate(() => {
        const box = (node) => node?.getBoundingClientRect();
        const win = box(document.querySelector('.cmp:not([hidden]) .cmpWin'));
        const over = (node) => { const at = box(node); return win && Math.min(at.right, win.right) - Math.max(at.left, win.left) > 1 && Math.min(at.bottom, win.bottom) - Math.max(at.top, win.top) > 1; };
        return {
          here: Boolean(win?.width || box(document.querySelector('.progressTop .studigoFigure'))?.width),
          on: [...document.querySelectorAll('.progressTop, .stampCard')].filter(over).map((node) => node.querySelector('h2, h4').innerText)
        };
      });
      check(`${name}: Studigo is there and covers none of the words at ${width}px`, () => assert.deepEqual(studigo, { here: true, on: [] }));
    }
    return seen;
  }
  /** Answers a whole quiz. `how` picks the answer and how sure the student feels. */
  async function take({ rows }, how) {
    for (const row of rows) {
      const { right, sure } = how(row);
      await reply(right ? rightFor(row) : wrongFor(row), sure);
      await next();
    }
    await page.locator('.quizScoreCard').waitFor();
  }
  const go = () => page.locator('.progressTop .buttonPrimary').click();

  // --- Right, but with help ---------------------------------------------------------------------
  const helped = await signIn(afterUrl, { title: 'Help from Coach' });
  await files();
  const fresh = await progress('fresh', helped, EVERY);
  check('A new room has no stamps and one clear first step', () => {
    assert.equal(fresh.title, "Let's earn your first stamp.");
    assert.equal(fresh.action, 'Start the lesson');
    assert.deepEqual(Object.values(fresh.topics).map((topic) => topic.stamps), [[], []]);
  });
  await freshChat(afterUrl, helped);
  await setMode('Coach me');
  await say('Can you help me with problem 3?', 'helped');
  await tap('Yes', 'helped');
  await say('2x − 3 + 4 = 3x/2 − 1', 'helped');
  const solved = await say('2x - 6 + 4 = 3x/2 - 1\n2x - 2 = 3x/2 - 1\nx/2 = 1\nx = 2', 'helped');
  check('Coach helps the student finish the problem', () => assert.equal(solved.stage, 'solved'));
  const withHelp = await progress('with-help', helped, EVERY);
  check('Right with help is said in words and earns no stamp', () => {
    assert.deepEqual(withHelp.topics[EQUATIONS], { stamps: [], line: 'You got this with help. Now try one on your own.' });
  });

  // --- One topic alone, one sure and wrong --------------------------------------------------------
  const room = await newRoom(afterUrl, 'Algebra practice');
  await files();
  const topics = await service(`topics?room_id=eq.${room}&active=eq.true&select=id,title`);
  const titleOf = (row) => topics.find((topic) => topic.id === row.topic_id).title;
  await take(await startQuiz(afterUrl, room), (row) => titleOf(row) === EQUATIONS ? { right: true, sure: 2 } : { right: false, sure: 3 });
  const mixed = await progress('mixed', room, EVERY);
  check('Doing it alone earns the first stamp, and only that one', () => assert.deepEqual(mixed.topics[EQUATIONS].stamps, ['own']));
  check('Being sure and wrong comes first', () => {
    assert.deepEqual(mixed.topics[FRACTIONS].stamps, []);
    assert.match(mixed.line, /You felt sure about Adding fractions/);
    assert.equal(mixed.action, 'Try it again');
  });
  await page.goto(`${beforeUrl}/app/rooms/${room}?mode=mastery`, { waitUntil: 'networkidle' });
  await page.locator('.masteryHero').waitFor();
  report.before = await page.locator('.roomEvidence').innerText();
  await shots('before-progress', [[1440, 900], [390, 844]], { here: true });

  await progress('mixed-again', room);
  await go();
  const again = await start();
  check('The button opens a quiz on that topic', () => assert.deepEqual([...new Set(again.rows.map(titleOf))], [FRACTIONS]));
  await take(again, () => ({ right: true, sure: 3 }));
  const rested = await progress('caught-up', room, EVERY);
  check('With nothing left for today, Studigo says so and says when to come back', () => {
    assert.equal(rested.title, 'All caught up. Look at you!');
    assert.equal(rested.action, null);
    assert.match(rested.line, /Your next memory check is (tomorrow|later today)/);
  });
  check('Many right answers on one day are not memory', () => assert.deepEqual(Object.values(rested.topics).map((topic) => topic.stamps), [['own'], ['own']]));
  await page.goto(`${afterUrl}/app`, { waitUntil: 'networkidle' });
  report.homeRested = await page.locator('body').innerText();
  check('Home agrees', () => assert.match(report.homeRested, /You're all caught up/));
  await shots('home-caught-up', PHONE);

  // --- The next day ---------------------------------------------------------------------------------
  await daysPass(room, 1);
  const due = await progress('check-ready', room, EVERY);
  check('The next day a memory check is ready', () => assert.deepEqual([due.title, due.action], ['Did it stick?', 'Start a memory check']));
  await page.goto(`${afterUrl}/app`, { waitUntil: 'networkidle' });
  report.homeDue = await page.locator('body').innerText();
  check('Home offers it too', () => assert.match(report.homeDue, /Let's see if it stuck/));
  await progress('check-ready-again', room);
  await go();
  const memory = await start();
  const checked = titleOf(memory.rows[0]);
  await take(memory, () => ({ right: true, sure: 3 }));
  const stuck = await progress('stuck', room, EVERY);
  check('Still knowing it after a night earns the second stamp, for that topic only', () => {
    assert.deepEqual(stuck.topics[checked].stamps, ['own', 'still']);
    assert.match(stuck.topics[checked].line, /^It stuck! I'll check again on /);
    assert.deepEqual(stuck.topics[checked === EQUATIONS ? FRACTIONS : EQUATIONS].stamps, ['own']);
  });

  // --- Days later, it has slipped -------------------------------------------------------------------
  await daysPass(room, 4);
  await page.goto(`${afterUrl}/app/rooms/${room}?mode=quiz`, { waitUntil: 'networkidle' });
  await take(await start(), (row) => ({ right: titleOf(row) !== checked, sure: 2 }));
  const slipped = await progress('slipped', room, EVERY);
  check('Forgetting it later takes the memory stamp back and keeps the first one', () => assert.deepEqual(slipped.topics[checked], { stamps: ['own'], line: 'You had this one, then it slipped. It happens. Go get it back.' }));
  check('Studigo asks for that one next', () => assert.deepEqual([slipped.title, slipped.action], ["One slipped. Let's get it back.", 'Get it back']));

  // --- What other clients read ------------------------------------------------------------------------
  const api = await page.evaluate(async (path) => (await fetch(path)).json(), `${afterUrl}/api/v1/learning/progress?roomId=${room}`);
  report.api = api;
  check('The app interface gives the same four facts', () => {
    const profile = JSON.parse(JSON.stringify(api)).concepts?.find((concept) => concept.topicId === topics.find((topic) => topic.title === checked).id)?.profile;
    assert.deepEqual([profile?.independent.earned, profile?.retained.earned, profile?.transfer.earned, profile?.needsCheck], [true, false, false, true]);
  });
  check('No page errors', () => assert.deepEqual(pageErrors, []));
});

// Runs the companion memory scenario in the real app: a student tells Studigo a name and two things they
// like, does some work, comes back the next day and on another device, asks what he remembers, and then
// has him forget it. Everything he says is compared with the saved answers, and every request the app
// makes to a model is searched for the name.
//
// Needs: local Supabase with migrations and seeded students (local-stack.mjs), the model stand-in with
// STANDIN_SCRIPT=fixtures/math/scripted-practice.json, and two servers on the same database: BEFORE_URL
// with STUDIGO_COMPANION_MEMORY=0 and AFTER_URL with it on. PLAY_URL has it on in the game view.
//
//   node scripts/program/slice-e-memory-evidence.mjs
import assert from 'node:assert/strict';
import { quizzes } from './quiz-run.mjs';
import { studentRun } from './student-run.mjs';

const beforeUrl = process.env.BEFORE_URL ?? 'http://127.0.0.1:3000';
const afterUrl = process.env.AFTER_URL ?? 'http://127.0.0.1:3001';
const playUrl = process.env.PLAY_URL ?? 'http://127.0.0.1:3002';
const standin = process.env.STANDIN_URL ?? 'http://127.0.0.1:4010';
const PHONE = [[390, 844]];
const EVERY = [[320, 700], [820, 1180], [1440, 900], [390, 844]];
const API = '/api/companion/memory';

await studentRun({
  folder: 'slice-e-memory',
  provenance: 'Real app, local Supabase, a synthetic worksheet and study guide, seeded test student with a made-up name. No language model: the topic list, the quiz questions about ideas and the Coach question were written by hand (fixtures/math/scripted-practice.json). A day passes by moving saved answers back in time.'
}, async ({ browser, page, logIn, report, check, service, change, shots, say, setMode, freshChat, upload, signIn, newRoom, pageErrors }) => {
  const { startQuiz, rightFor, reply, next, attempts, daysPass } = quizzes({ page, service, change });
  /** Which requests to the model held this word? */
  const told = async (word) => (await (await fetch(`${standin}/calls?find=${encodeURIComponent(word)}`)).json()).filter((call) => call.found).map((call) => call.kind);
  const allCalls = async () => (await (await fetch(`${standin}/calls`)).json()).length;
  const api = (method, body, url = afterUrl) => page.evaluate(async ([path, verb, sent]) => {
    const response = await fetch(path, { method: verb, ...(sent === undefined ? {} : { headers: { 'content-type': 'application/json' }, body: JSON.stringify(sent) }) });
    return { status: response.status, body: await response.json().catch(() => null) };
  }, [url + API, method, body]);
  report.says = {};

  async function home(name, widths = PHONE, on = page) {
    await on.goto(`${afterUrl}/app`, { waitUntil: 'networkidle' });
    await on.locator('.hello').waitFor({ timeout: 60_000 });
    const seen = await on.evaluate(() => ({ hello: document.querySelector('.hello h1').innerText, line: document.querySelector('.hello p').innerText, link: document.querySelector('.hello a').innerText }));
    report.says[name] = seen;
    console.log(`\n[${name}] ${JSON.stringify(seen)}`);
    if (on === page) await shots(name, widths, { here: true });
    return seen;
  }
  async function memory(name, widths = PHONE) {
    await page.goto(`${afterUrl}/app/memory`, { waitUntil: 'networkidle' });
    await page.locator('.memory').waitFor({ timeout: 60_000 });
    const seen = await readMemory();
    report.says[name] = seen;
    console.log(`\n[${name}] ${JSON.stringify(seen)}`);
    await shots(name, widths, { here: true });
    return seen;
  }
  const readMemory = (on = page) => on.evaluate(() => ({
    name: document.querySelector('#memory-name').value,
    likes: [...document.querySelectorAll('.memoryLikes label[data-on]')].map((node) => node.innerText.trim()),
    talk: document.querySelector('.memoryTalk input').checked,
    rooms: [...document.querySelectorAll('.memoryRooms li')].map((node) => `${node.querySelector('h3').innerText}: ${node.querySelector('p').innerText}`),
    canForget: Boolean(document.querySelector('.memoryForget'))
  }));
  const saysNow = (text) => page.locator('.memoryStudigo > p', { hasText: text }).waitFor({ timeout: 15_000 });

  // --- He knows nothing yet ---------------------------------------------------------------------------
  const room = await signIn(afterUrl, { title: 'Algebra' });
  await upload('synthetic-linear-equations-worksheet.pdf', 'worksheet');
  await upload('synthetic-linear-equations-study-guide.pdf', 'study_guide');
  const topics = await service(`topics?room_id=eq.${room}&active=eq.true&select=id,title`);
  const first = await home('home-1-new', EVERY);
  check('With nothing to remember he says so, and asks for a name', () => {
    assert.equal(first.hello, 'Hey! Studigo here.');
    assert.match(first.line, /^Nothing to look back on yet\./);
    assert.equal(first.link, 'Tell me what to call you');
  });
  await page.locator('.hello a').click();
  await page.waitForURL(/\/app\/memory$/);
  const empty = await memory('memory-1-empty', PHONE);
  check('The page starts empty', () => assert.deepEqual([empty.name, empty.likes, empty.talk, empty.canForget], ['', [], false, false]));

  // --- The student tells him things -----------------------------------------------------------------------
  const nameBox = page.locator('#memory-name');
  await nameBox.fill('555 0100');
  await page.getByRole('button', { name: 'Save name' }).click();
  await page.locator('#memory-name-problem').waitFor();
  await shots('memory-2-not-a-name', PHONE, { here: true });
  const refused = await api('GET');
  check('A phone number is not a name, and is not saved', () => assert.equal(refused.body.name, null));
  await nameBox.fill('Maya');
  await nameBox.press('Enter');
  await saysNow('Maya. Got it. Great name.');
  for (const like of ['Space', 'Video games', 'Music']) {
    await page.locator('.memoryLikes label', { hasText: like }).click();
    await saysNow(`${like}? Excellent taste.`);
  }
  const more = await page.locator('.memoryLikes input:disabled').count();
  check('Three likes is the most', () => assert.equal(more, 9));
  await page.locator('.memoryLikes label', { hasText: 'Music' }).click();
  await saysNow('Okay, no more music.');
  await page.locator('.memoryTalk input').click();
  await saysNow('Finally. I have so much to say.');
  const saved = await api('GET');
  check('It is saved', () => assert.deepEqual(saved.body, { name: 'Maya', likes: ['space', 'games'], talk: true }));
  const tricks = [await api('PATCH', { school: 'Oak Street' }), await api('PATCH', { likes: ['my address'] }), await api('PATCH', { name: 'maya@example.com' })];
  const after = await api('GET');
  check('Nothing else can be put in his memory', () => {
    assert.deepEqual(tricks.map((answer) => answer.status), [400, 400, 400]);
    assert.deepEqual(after.body, saved.body);
  });

  // --- They do some work -------------------------------------------------------------------------------------
  const quiz = await startQuiz(afterUrl, room);
  for (const row of quiz.rows) { await reply(rightFor(row), 2); await next(); }
  await page.locator('.quizScoreCard').waitFor();
  const answered = await attempts(room);
  const lastTopic = topics.find((topic) => topic.id === quiz.rows.find((row) => row.id === answered.at(-1).question_id).topic_id).title;
  const sameDay = await home('home-2-same-day');
  check('Home says what the last answer was about, and how it went', () => {
    assert.ok(answered.every((attempt) => attempt.is_correct));
    assert.equal(sameDay.hello, 'Hey, Maya!');
    assert.equal(sameDay.line, `Earlier today you got ${lastTopic} right all on your own. It's resting now. That's how it sticks.`);
    assert.equal(sameDay.link, 'What I remember');
  });

  // --- The next day -------------------------------------------------------------------------------------------
  await daysPass(room, 1);
  const nextDay = await home('home-3-next-day', EVERY);
  const recalled = `Yesterday you got ${lastTopic} right all on your own.`;
  check('The next day he remembers it as yesterday, and offers a memory check', () => assert.equal(nextDay.line, `${recalled} Let's see if it stuck.`));
  for (const [width, height] of [[1440, 900], [390, 844]]) {
    await page.setViewportSize({ width, height });
    await page.goto(`${afterUrl}/app/rooms/${room}?mode=coach`, { waitUntil: 'domcontentloaded' });
    const bubble = page.locator('.cmpBubble');
    await bubble.waitFor({ timeout: 30_000 }).catch(() => {});
    const aloud = await bubble.isVisible() ? await bubble.innerText() : null;
    const file = `room-hello-${width}.png`;
    await page.screenshot({ path: `${process.env.EVIDENCE_DIR ?? 'artifacts/slice-e-memory'}/${file}` });
    report.screenshots.push(file);
    check(`In the room he says it out loud at ${width}px`, () => assert.equal(aloud, `${recalled} Let's see if it stuck.`));
    const fits = await bubble.evaluate((node) => { const at = node.getBoundingClientRect(); return at.left >= 0 && at.right <= innerWidth && at.top >= 0 && at.bottom <= innerHeight; });
    check(`All of what he says is on screen at ${width}px`, () => assert.ok(fits));
  }

  // --- The same hello on his island -------------------------------------------------------------------------------
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${playUrl}/app`, { waitUntil: 'networkidle' });
  await page.locator('.pHome .pSays', { hasText: 'Maya!' }).waitFor({ timeout: 15_000 }).catch(() => {});
  const island = report.says.island = await page.locator('.pHome .pSays').innerText();
  check('On his island he opens the day with their name and what they did', () => assert.equal(island, `Maya! ${recalled}`));
  await shots('island-hello', [[320, 640], [844, 390], [1440, 900], [390, 844]], { here: true });
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForTimeout(600);
  const again = report.says.islandAgain = await page.locator('.pHome .pSays').innerText();
  check('He says it once a day, not every time Home opens', () => assert.doesNotMatch(again, /Maya|Yesterday/));
  await page.getByRole('link', { name: 'About me' }).click();
  await page.locator('.pMe').waitFor();
  const aboutMe = () => page.evaluate(() => ({ name: document.querySelector('#memory-name').value, likes: [...document.querySelectorAll('.pMeLikes [aria-pressed="true"]')].map((node) => node.innerText.trim()), did: document.querySelector('.pMeDid li')?.innerText.replace(/\s+/g, ' ') }));
  const mine = report.says.aboutMe = await aboutMe();
  check('The game has the same list, with nothing left out', () => assert.deepEqual(mine, { name: 'Maya', likes: ['Space', 'Video games'], did: `Algebra ${recalled}` }));
  await shots('about-me', [[320, 640], [844, 390], [1440, 900], [390, 844]], { here: true });
  await page.getByRole('button', { name: 'Music', exact: true }).click();
  await page.locator('.pMe .pSays', { hasText: 'Music? Excellent taste.' }).waitFor({ timeout: 15_000 });
  const four = await page.locator('.pMeLikes button:disabled').count();
  await page.getByRole('button', { name: 'Music', exact: true }).click();
  await page.locator('.pMe .pSays', { hasText: 'Okay, no more music.' }).waitFor({ timeout: 15_000 });
  const kept = await api('GET', undefined, playUrl);
  check('A pick in the game is saved, and three is still the most', () => { assert.equal(four, 9); assert.deepEqual(kept.body, saved.body); });

  // --- What reaches the model -----------------------------------------------------------------------------------
  await freshChat(afterUrl, room);
  // "Coach me through" opens a printed problem, which code checks with no model. An idea needs the model.
  const question = await say(`Quiz me on the idea of ${lastTopic}.`, 'coach');
  check('Coach asks its question', () => assert.match(question.words, /\?/));
  const liked = [await told('video games'), await told('space, video games')];
  check('Coach is told what the student likes', () => assert.ok(liked.every((kinds) => kinds.includes('scripted coach question')), JSON.stringify(liked)));
  const calls = await allCalls(), messages = (await service('messages?select=id')).length;
  const asked = await say('What do you remember about me?', 'memory');
  check('Asked what he remembers, he says exactly what is on the record', () =>
    assert.equal(asked.words, `You're Maya. You're into space and video games. ${recalled} And that's all I've got. To change it or wipe it, open the room settings and tap "What Studigo remembers about you".`));
  await shots('coach-remembers', EVERY, { here: true });
  const [callsAfter, messagesAfter] = [await allCalls(), (await service('messages?select=id')).length];
  check('That answer uses no model and is not saved with the chat', () => assert.deepEqual([callsAfter, messagesAfter], [calls, messages]));

  // --- Somewhere else --------------------------------------------------------------------------------------------
  const elsewhere = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
  const other = await elsewhere.newPage();
  const signedOut = (await other.request.get(afterUrl + API)).status();
  check('Signed out, there is nothing to read', () => assert.equal(signedOut, 401));
  await logIn(afterUrl, other);
  const there = await home('another-device', [], other);
  check('Another device gets the same hello', () => assert.deepEqual(there, nextDay));
  await other.goto(`${afterUrl}/app/memory`, { waitUntil: 'networkidle' });
  const thereToo = await readMemory(other);
  check('And the same list', () => assert.deepEqual([thereToo.name, thereToo.likes, thereToo.talk], ['Maya', ['Space', 'Video games'], true]));
  await other.waitForTimeout(1000);
  await other.screenshot({ path: `${process.env.EVIDENCE_DIR ?? 'artifacts/slice-e-memory'}/another-device-1440.png` });
  report.screenshots.push('another-device-1440.png');
  await elsewhere.close();

  // --- How they like to be taught ----------------------------------------------------------------------------------
  await page.goto(`${afterUrl}/app/rooms/${room}?mode=coach`, { waitUntil: 'networkidle' });
  await setMode('Show me');
  const second = await newRoom(afterUrl, 'Fractions club');
  const [habits] = await service(`study_rooms?id=eq.${second}&select=coach_preferences`);
  check('A new room starts with the way they last chose to be coached', () => assert.equal(habits.coach_preferences.coach_mode, 'show'));
  const full = await memory('memory-3-full', EVERY);
  check('The page lists every room, with what really happened in it', () => {
    assert.deepEqual(full.rooms, ["Fractions club: We haven't practiced in here yet.", `Algebra: ${recalled}`]);
    assert.deepEqual([full.name, full.likes, full.talk], ['Maya', ['Space', 'Video games'], true]);
  });

  // --- Forget it -------------------------------------------------------------------------------------------------------
  await page.getByRole('button', { name: 'Forget what I told you' }).click();
  await page.locator('.memoryWipe').waitFor();
  await shots('memory-4-sure', PHONE, { here: true });
  await page.getByRole('button', { name: 'Yes, forget it' }).click();
  await saysNow("All gone. Hi! I'm Studigo. Who are you?");
  const gone = await api('GET');
  check('Forgetting wipes everything the student told him', () => assert.deepEqual(gone.body, { name: null, likes: [], talk: false }));
  const stranger = await home('home-4-forgotten');
  check('He no longer uses the name', () => assert.equal(stranger.hello, 'Hey! Studigo here.'));
  await page.goto(`${afterUrl}/app/rooms/${room}?mode=coach`, { waitUntil: 'networkidle' });
  await page.getByRole('button', { name: 'Room settings' }).filter({ visible: true }).first().click();
  await page.getByRole('button', { name: 'Delete room' }).click();
  await page.waitForURL(/\/app$/, { timeout: 60_000 });
  const without = await memory('memory-5-room-gone');
  check('Deleting a room makes him forget what they did in it', () => assert.deepEqual(without.rooms, ["Fractions club: We haven't practiced in here yet."]));

  const named = await told('maya');
  check('In the whole run, no request to a model held the name', () => assert.deepEqual(named, []));

  // --- Switched off ------------------------------------------------------------------------------------------------------
  await api('PATCH', { name: 'Maya' });
  await page.goto(`${beforeUrl}/app`, { waitUntil: 'networkidle' });
  const old = await page.locator('body').innerText();
  await shots('before-home', [[1440, 900], [390, 844]], { here: true });
  // The loading screen is already on its way when the page finds out it is off, so the words are checked, not the number.
  await page.goto(`${beforeUrl}/app/memory`, { waitUntil: 'networkidle' });
  const offPage = await page.locator('body').innerText();
  await page.goto(`${beforeUrl}/app`, { waitUntil: 'networkidle' });
  const api404 = (await api('GET', undefined, beforeUrl)).status;
  check('With the switch off there is no hello, no page and no route', () => {
    assert.ok(!old.includes('Maya') && old.includes('is up next.'));
    assert.ok(!/What I remember|What should I call you/.test(offPage) && !offPage.includes('Maya'), offPage.slice(0, 300));
    assert.equal(api404, 404);
  });
  check('No page errors', () => assert.deepEqual(pageErrors, []));
});

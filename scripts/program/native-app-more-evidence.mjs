// Goes on from native-app-evidence.mjs with the same account, drawn as a web page in Chromium: the closet, the wall of
// finds, what Studigo remembers, a talk with him, a whole practice test, the parents' side, the study pack with no
// internet, and signing out. The last visit is written down, so the real app can be played on an iPhone and an iPad
// simulator. Needs what that script needs, right after it.
//
//   node scripts/program/native-app-more-evidence.mjs
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { appHands } from './native-app-hands.mjs';
import { studentRun } from './student-run.mjs';

const app = process.env.APP_URL ?? 'http://127.0.0.1:8099', site = process.env.AFTER_URL ?? 'http://127.0.0.1:3001', root = fileURLToPath(new URL('../../', import.meta.url));
const [email, password] = Object.entries(JSON.parse(await readFile(`${root}.program-local/test-accounts.json`, 'utf8')))[0];
const WORDS = { three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19 };

await studentRun({
  folder: 'native-app-more',
  provenance: 'The phone app exported as a web page, the real server, local Supabase, synthetic files and a seeded test student. No language model: the questions about ideas were written by hand.'
}, async ({ page, report, check, service, change, someone, pageErrors }) => {
  const output = `${root}${process.env.EVIDENCE_DIR ?? 'artifacts/native-app-more'}/`, flow = [];
  const { key, look, signIn, round, rightFor, wrongFor, attempts } = appHands({ page, report, check, service, change }, { output, flow, email, password });
  const shown = (text) => page.getByText(text).filter({ visible: true }).last(), says = (text) => shown(text).waitFor({ timeout: 30_000 });
  const saved = (path, method) => page.waitForResponse((response) => response.url().includes(path) && response.request().method() === method, { timeout: 180_000 });
  const token = () => page.evaluate(() => JSON.parse(localStorage.getItem(Object.keys(localStorage).find((item) => /auth-token/.test(item)))).access_token);
  const ask = async (path) => (await fetch(site + path, { headers: { authorization: `Bearer ${await token()}` } })).json();

  await page.goto(app, { waitUntil: 'networkidle' });
  await page.getByLabel('Email').waitFor({ timeout: 60_000 });
  await signIn();
  await key('Algebra').waitFor({ timeout: 60_000 });
  const [room] = await service('study_rooms?title=eq.Algebra&select=id&order=created_at.desc&limit=1');
  await look('home');

  // --- The closet -----------------------------------------------------------------------------------------------
  await key('Closet').click();
  const goggles = page.getByRole('switch');
  await goggles.waitFor({ timeout: 60_000 });
  const wearing = saved('/api/closet', 'PUT');
  await goggles.click();
  report.worn = (await wearing).status();
  check('What he has on is saved', () => assert.equal(report.worn, 200));
  await key('The next one. How do I get it?').click();
  await says(/next gem/i);
  await look('closet');
  await key('Back to your island').click();
  report.home = (await ask('/api/v1/home')).worn;
  check('The server knows what he has on', () => assert.match(report.home ?? '', /^goggles/));

  // --- The wall ------------------------------------------------------------------------------------------------
  await key('Your finds').click();
  await key(/^Dark alcove/).waitFor({ timeout: 60_000 });
  report.dark = await page.getByRole('button', { name: /^Dark alcove/ }).filter({ visible: true }).count();
  check('The wall has eight places, and what is not found yet stays dark', () => assert.ok(report.dark > 0 && report.dark <= 8, `${report.dark}`));
  await key(/^Dark alcove/).click();
  await look('finds');
  await key('Back to your island').click();

  // --- What he remembers ---------------------------------------------------------------------------------------
  await key('About me').click();
  const called = page.getByLabel('What should I call you?').last();
  await called.waitFor({ timeout: 60_000 });
  await called.fill('Sam7');
  await key('Save').click();
  await says(/Just letters/);
  await called.fill('Sam');
  let told = saved('/api/companion/memory', 'PATCH');
  await key('Save').click();
  assert.ok((await told).ok());
  for (const like of ['Space', 'Animals']) { told = saved('/api/companion/memory', 'PATCH'); await key(like).click(); assert.ok((await told).ok(), like); }
  report.about = (await ask('/api/v1/about-me')).about;
  check('A name and two picks are remembered', () => assert.deepEqual([report.about.name, report.about.likes.length], ['Sam', 2]));
  await look('about-me');
  told = saved('/api/companion/memory', 'DELETE');
  await key('Forget what I told you').click();
  await key('Yes, forget it').click();
  assert.ok((await told).ok());
  report.forgotten = (await ask('/api/v1/about-me')).about;
  check('Asking him to forget wipes all of it', () => assert.deepEqual([report.forgotten.name, report.forgotten.likes], [null, []]));
  await key('Back to your island').click();

  // --- Asking him ----------------------------------------------------------------------------------------------
  await key('Algebra').click();
  await key('Ask Studigo').click();
  await page.getByLabel('Ask Studigo').filter({ visible: true }).last().waitFor({ timeout: 60_000 });
  await says('Stuck on something?');
  await look('talk-start');
  await page.getByPlaceholder('Ask me anything').fill('Help me solve 3x + 4 = 19');
  await key('Send').click();
  const line = page.getByLabel('Your next line of work');
  await line.waitFor({ timeout: 60_000 });
  await look('talk-problem');
  // the symbols a phone's keyboard hides, typed with his keys. A phone shows them above its own keyboard, and a browser has none
  await page.setViewportSize({ width: 820, height: 1180 });
  await line.fill('3');
  await line.click();
  await line.press('End');
  await key('the letter x').click();
  await key('equals').click();
  report.typed = await line.inputValue();
  check('The math keys type where the cursor is', () => assert.equal(report.typed, '3x = '));
  await line.fill(`${report.typed}15`);
  await page.setViewportSize({ width: 390, height: 844 });
  await key('Send').click();
  await page.getByLabel('This line works.').first().waitFor({ timeout: 60_000 });
  check('A right line of work is marked', () => assert.ok(true));
  await look('talk-line');
  await key('Earlier').click();
  await key('Start over').waitFor();
  await look('talk-earlier');
  await key('Back').click();
  await page.reload({ waitUntil: 'networkidle' });
  await page.getByLabel('This line works.').first().waitFor({ timeout: 60_000 });
  check('Coming back finds the same talk where it stopped', () => assert.ok(true));
  const before = (await attempts(room.id)).length;
  await key('Earlier').click();
  const cleared = saved('/api/chat/clear', 'POST');
  await key('Start over').click();
  assert.ok((await cleared).ok());
  await says('Stuck on something?');

  // --- A whole practice test -----------------------------------------------------------------------------------
  await key('Back to the map').click();
  await key(/^Test day/).click();
  await key('Start').waitFor({ timeout: 60_000 });
  await look('test-gate');
  const written = saved('/api/practice-tests', 'POST');
  await key('Start').click();
  assert.ok((await written).ok(), await (await written).text());
  await page.getByLabel(/^Question 1 of/).waitFor({ timeout: 120_000 });
  const [paperId] = await service(`practice_tests?room_id=eq.${room.id}&select=id&order=created_at.desc&limit=1`);
  const paper = await service(`quiz_questions?practice_test_id=eq.${paperId.id}&select=id,topic_id,kind,prompt,choices,correct_choice,expected_answer&order=test_position`);
  const MISSED = 1, SKIPPED = 2, at = (n) => page.getByLabel(new RegExp(`^Question ${n + 1} of ${paper.length}`)).filter({ visible: true }).last().waitFor({ timeout: 30_000 });
  report.test = { paper: paper.map(({ kind, prompt }) => ({ kind, prompt })), told: 0 };
  const answer = async (row, right) => {
    const given = right ? rightFor(row) : wrongFor(row), kept = saved('/api/practice-tests', 'PATCH');
    if (typeof given === 'string') await page.getByLabel('Your answer').last().fill(given); else await page.getByRole('radio').filter({ visible: true }).nth(given).click();
    assert.ok((await kept).ok());
    report.test.told += await page.getByText(/^(Right answer|Your pick|Got it\.|Not yet\.)$/).filter({ visible: true }).count();
  };
  await look('test-question');
  await answer(paper[0], true); await key('Next').click(); await at(MISSED);
  await answer(paper[MISSED], false); await key('Next').click(); await at(SKIPPED);
  await key('Skip for now').click(); await at(SKIPPED + 1);
  await key('Leave. Your answers are kept.').click();
  await key(/^Test day/).click();
  await says(new RegExp(`done 2 of ${paper.length}`));
  check('Leaving halfway keeps every answer', () => assert.ok(true));
  await key('Keep going').click(); await at(SKIPPED);
  await key('Skip for now').click();
  for (let n = SKIPPED + 1; n < paper.length; n += 1) { await at(n); await answer(paper[n], true); await key('Next').click(); }
  await key('Go back').waitFor({ timeout: 30_000 });
  check('He never says right or wrong before it is handed in', () => assert.equal(report.test.told, 0));
  await look('test-open');
  await key('Go back').click(); await at(SKIPPED);
  await answer(paper[SKIPPED], true); await key('Next').click();
  await key('Hand it in').click();
  await key('See what got away').waitFor({ timeout: 120_000 });
  await page.waitForTimeout(1500);
  await look('test-results');
  const [{ result }] = await service(`practice_tests?id=eq.${paperId.id}&select=result`);
  check('It is marked on the server, question by question', () => assert.deepEqual(result.reviews.filter((review) => !review.is_correct).map((review) => review.id), [paper[MISSED].id]));
  await key('See what got away').click();
  await key(/^Show me how/).waitFor({ timeout: 30_000 });
  await look('test-away');
  await key('Leave. Your answers are kept.').click();
  report.attempts = { before, after: (await attempts(room.id)).length };

  // --- The parents' side ---------------------------------------------------------------------------------------
  const pass = async (right = true) => {
    const field = page.getByLabel(/^Type the answer/).filter({ visible: true }).last();
    await field.waitFor({ timeout: 30_000 });
    const [, left, by] = (await field.getAttribute('aria-label')).match(/: (\w+) times (\w+)/);
    await field.fill(String(WORDS[left] * WORDS[by] + (right ? 0 : 1)));
    await key('Open').click();
  };
  const tab = (name) => page.getByRole('tab', { name }).last();
  await key('Back to your islands').click();
  await key('For grown-ups').click();
  await pass(false);
  await says(/Not quite/);
  await look('grown-ups-door');
  await pass();
  await says('Tonight');
  await look('grown-ups');
  await tab('Plan').click();
  await says('The plan until the test');
  await key('Set the test day').click();
  await key('Next month').click();
  await look('grown-ups-test-day');
  const dated = saved(`/api/v1/rooms/${room.id}`, 'PATCH');
  await key(/ 15$/).click();
  assert.ok((await dated).ok());
  const [{ test_date: testDate }] = await service(`study_rooms?id=eq.${room.id}&select=test_date`);
  check('A parent sets the test day from the phone', () => assert.match(testDate, /-15T/));
  await key('Change the test day').waitFor({ timeout: 30_000 });
  await key('Saturday').click();
  await key('20 minutes').click();
  await look('grown-ups-plan');
  await key('Save for offline').click();
  await says('Saved. It opens with no internet.');
  const printed = page.waitForEvent('download', { timeout: 90_000 });
  await key('Print or share').click();
  const pdf = await readFile(await (await printed).path());
  report.pdf = { name: (await printed).suggestedFilename(), bytes: pdf.length };
  check('The study pack comes as a PDF to print or send', () => { assert.equal(pdf.subarray(0, 5).toString(), '%PDF-'); assert.match(report.pdf.name, /Algebra study pack\.pdf/); });

  // --- No internet ---------------------------------------------------------------------------------------------
  const away = (route) => route.abort('internetdisconnected');
  await page.route(/\/(api|sb)\//, away);
  // and the sign-in ran out on the way
  await page.evaluate(() => { const name = Object.keys(localStorage).find((item) => /auth-token/.test(item)); localStorage.setItem(name, JSON.stringify({ ...JSON.parse(localStorage.getItem(name)), expires_at: 1 })); });
  await page.goto(app);
  await key(/^Study pack/).waitFor({ timeout: 60_000 });
  check('With no internet the child is still signed in, and the one big key opens the study pack', () => assert.ok(true));
  await look('home-no-internet');
  await key(/^Study pack/).click();
  await key(/^Solving linear equations/).waitFor({ timeout: 30_000 });
  await look('pack');
  await key(/^Solving linear equations/).click();
  await key('Check yourself').waitFor();
  await look('pack-pages');
  await key('Check yourself').click();
  const total = Number((await page.getByLabel(/^Question 1 of/).last().getAttribute('aria-label')).split(' ').at(-1));
  for (let n = 0; n < total; n += 1) {
    await page.getByLabel(new RegExp(`^Question ${n + 1} of ${total}`)).filter({ visible: true }).last().waitFor();
    if (n === 0) await look('pack-question');
    if (await key('Show the answer').isVisible()) await key('Show the answer').click(); else await key(/^A\. /).click();
    if (n === 0) { await key(/^(Next|Done)$/).waitFor(); await look('pack-answer'); }
    await key(/^(Next|Done)$/).click();
  }
  await says(/That's all of them/);
  report.pack = { questions: total };
  await page.unroute(/\/(api|sb)\//, away);
  report.attempts.pack = (await attempts(room.id)).length;
  check('Practice from the pack adds no answers', () => assert.equal(report.attempts.pack, report.attempts.after));

  // --- Signing out ---------------------------------------------------------------------------------------------
  await page.goto(app, { waitUntil: 'networkidle' });
  await key(/^Play|^Keep|^Win|^Try/).or(key('Algebra')).first().waitFor({ timeout: 60_000 });
  check('Back on the internet, the same sign-in works again', () => assert.ok(true));
  await key('For grown-ups').click();
  await pass();
  await tab('Account').click();
  await key('Sign out').waitFor();
  await look('grown-ups-account');
  await key('Sign out').click();
  await page.getByLabel('Email').waitFor({ timeout: 30_000 });
  await page.waitForTimeout(500);
  const left = await page.evaluate(() => Object.keys(localStorage).filter((name) => /facts:|auth-token/.test(name)));
  check('Nothing of theirs stays on the phone after signing out', () => assert.deepEqual(left, []));

  // --- Once more, written down for the simulators --------------------------------------------------------------
  await fetch(`${app}/__reset`, { method: 'POST' });
  await signIn();
  await key('Algebra').click();
  await key(/^Adding fractions/).click();
  await key('Show me how').click();
  await page.getByRole('heading', { name: /^From / }).waitFor({ timeout: 60_000 });
  await key('Back to the map').click();
  await key(/^Adding fractions/).click();
  await round('Try it myself', true);
  await key('Keep going').click();
  await key('Ask Studigo').click();
  await page.getByPlaceholder('Ask me anything').fill('Help me solve 3x + 4 = 19');
  await key('Send').click();
  await page.getByLabel('Your next line of work').waitFor({ timeout: 60_000 });
  await key('Back to the map').click();
  await key(/^Test day/).click();
  await key(/^(Start|See what got away|New test)$/).waitFor({ timeout: 60_000 });
  await key('Leave. Your answers are kept.').click();
  await key('Back to your islands').click();
  for (const [place, there] of [['Your finds', key(/^Dark alcove/)], ['Closet', goggles], ['About me', called]]) { await key(place).click(); await there.waitFor({ timeout: 60_000 }); await key('Back to your island').click(); }
  await key('For grown-ups').click();
  await pass();
  await tab('Plan').click();
  await key('Save for offline').click();
  await says('Saved. It opens with no internet.');
  await page.waitForTimeout(1500);
  await writeFile(`${output}flow.json`, JSON.stringify(flow, null, 2));

  // --- Deleting an account from the phone -----------------------------------------------------------------------
  const them = await someone(`gone.${Date.now()}@studigo.test`);
  await tab('Account').click();
  await key('Sign out').click();
  await page.getByLabel('Email').fill(them.email);
  await page.getByLabel('Password').fill(them.password);
  await key('Sign in').click();
  await key('Biology').click();
  await key(/^Add a page/).click();
  await key('Take a file out').click();
  await key(/^Take out Notes/).click();
  await look('take-a-file-out');
  await key('Take it out').click();
  await key(/^Take a picture/).waitFor({ timeout: 30_000 });
  await key('Take a file out').waitFor({ state: 'hidden' });
  report.fileOut = { documents: (await service(`documents?owner_id=eq.${them.id}&select=id`)).length, toClean: (await service(`storage_cleanup_jobs?owner_id=eq.${them.id}&select=storage_path`)).map((job) => job.storage_path) };
  check('A file taken out of the bag is gone, and noted for the clean-up', () => assert.deepEqual(report.fileOut, { documents: 0, toClean: [them.path] }));
  await key('Back to your island').click();
  await key('Back to your islands').click();
  await key('For grown-ups').click();
  await pass();
  await tab('Account').click();
  await key('Remove a class').click();
  await look('remove-class');
  await key('Remove it').click();
  await key('Remove a class').waitFor({ state: 'hidden', timeout: 30_000 });
  report.classesLeft = (await service(`study_rooms?owner_id=eq.${them.id}&select=id`)).length;
  check('A parent can remove a class', () => assert.equal(report.classesLeft, 0));
  await key('Delete this account').click();
  const secret = page.getByLabel("The account's password");
  await secret.fill('not the password');
  await key('Delete everything').click();
  await says(/Nothing was deleted/);
  report.keptOnWrongPassword = await them.known();
  await look('delete-account');
  await secret.fill(them.password);
  await key('Delete everything').click();
  await page.getByLabel('Email').waitFor({ timeout: 30_000 });
  report.deleted = { known: await them.known(), rooms: (await service(`study_rooms?owner_id=eq.${them.id}&select=id`)).length };
  check('An account can be deleted from the phone, and only with its password', () => assert.deepEqual([report.keptOnWrongPassword, report.deleted.known, report.deleted.rooms], [true, false, 0]));
  report.pageErrors = pageErrors;
  check('Nothing broke along the way', () => assert.deepEqual(pageErrors.filter((message) => !/internet|fetch/i.test(message)), []));
});

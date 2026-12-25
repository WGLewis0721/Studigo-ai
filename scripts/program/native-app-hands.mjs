// The hands and eyes the app's evidence runs share: tapping a key by its name, looking at a screen in every size, and
// playing one round.
import assert from 'node:assert/strict';
import { quizzes } from './quiz-run.mjs';

const SIZES = [['phone', 390, 844], ['small-phone', 375, 667], ['ipad', 820, 1180], ['ipad-side', 1180, 820]];

export function appHands({ page, report, check, service, change }, { output, flow, email, password }) {
  const { rightFor, wrongFor, attempts } = quizzes({ page, service, change });
  const key = (name) => page.getByRole('button', { name, exact: typeof name === 'string' }).filter({ visible: true }).last();
  report.looks = {};

  /** Every size: nothing spills over the side, nothing to tap is too small, and none of it is under something else. */
  async function look(name) {
    for (const [size, width, height] of SIZES) {
      await page.setViewportSize({ width, height });
      await page.waitForTimeout(900);
      const seen = await page.evaluate(() => {
        const things = [...document.querySelectorAll('[role=button], [role=radio], [role=tab], [role=switch], input, textarea')].map((node) => ({ node, box: node.getBoundingClientRect(), name: node.getAttribute('aria-label') ?? node.innerText }))
          // a key further down a list is a scroll away, which is fine
          .filter(({ node, box }) => { for (let around = node.parentElement; around; around = around.parentElement) if (/auto|scroll/.test(getComputedStyle(around).overflowY)) { const seen = around.getBoundingClientRect(), y = box.top + box.height / 2; if (y < seen.top || y > seen.bottom) return false; } return true; })
          .filter(({ node, box, name }) => name !== 'Close' && box.width && box.bottom > 0 && box.top < innerHeight && box.right > 0 && box.left < innerWidth && !node.closest('[aria-hidden=true]') && node.type !== 'file');
        const over = document.querySelector('[aria-modal=true], [role=dialog]');
        return {
          wide: document.documentElement.scrollWidth - innerWidth,
          small: things.filter(({ box }) => box.height < 43.5 || box.width < 43.5).map(({ name }) => name),
          under: things.filter(({ node, box }) => { const x = box.left + box.width / 2, y = box.top + box.height / 2; return (!over || over.contains(node)) && x > 0 && y > 0 && x < innerWidth && y < innerHeight && !node.contains(document.elementFromPoint(x, y)); }).map(({ name }) => name)
        };
      });
      report.looks[`${name}-${size}`] = seen;
      check(`${name}, ${size}: it fits`, () => assert.ok(seen.wide <= 0, `${seen.wide}px too wide`));
      check(`${name}, ${size}: every key is big enough and can be reached`, () => assert.deepEqual([seen.small, seen.under], [[], []]));
      const file = `${name}-${size}.png`;
      await page.screenshot({ path: output + file });
      report.screenshots.push(file);
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(400);
  }
  async function signIn(secret = password) {
    await page.getByLabel('Email').fill(email);
    await page.getByLabel('Password').fill(secret);
    await key('Sign in').click();
  }
  /** One round, every answer right, from the key that starts it. `note` writes the taps down for the simulators. */
  async function round(from, note = false) {
    const built = page.waitForResponse((response) => response.url().endsWith('/api/quiz') && response.request().method() === 'POST', { timeout: 120_000 });
    await key(from).click();
    const { questions } = await (await built).json(), rows = await service(`quiz_questions?id=in.(${questions.map(({ id }) => id).join(',')})&select=id,kind,prompt,choices,correct_choice,expected_answer`);
    for (const [i, question] of questions.entries()) {
      const answer = rightFor(rows.find((row) => row.id === question.id)), typed = typeof answer === 'string';
      if (typed) await page.getByLabel('Your answer').fill(answer);
      else await page.getByRole('radio').nth(answer).click();
      if (i === 0 && !note) await look('question');
      if (note) flow.push(typed ? { type: answer } : { choice: answer, name: await page.getByRole('radio').nth(answer).getAttribute('aria-label') });
      await key(/^I'm sure/).click();
      await key('Next').waitFor({ timeout: 60_000 });
      if (i === 0 && !note) await look('answer');
      await key('Next').click();
    }
    await key('Keep going').waitFor({ timeout: 30_000 });
    return questions.length;
  }
  return { key, look, signIn, round, rightFor, wrongFor, attempts };
}

// Takes quizzes in the real app the way a student does, for the evidence scripts.
import assert from 'node:assert/strict';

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
export const solves = (problem, answer) => {
  const [left, right] = problem.split('=');
  return right?.trim() ? close(value(left, number(answer)), value(right, number(answer))) : close(value(left), number(answer));
};
export const MATH = /^(?:Solve for [a-z]|Work out): (.+?)(?:\. [a-z] = ____| = ____)?$/;
export const CLAIM = /^True or false\? (?:([a-z] = \S+(?: \S+)?) solves (.+)\.|(.+) = (\S+(?: \S+)?)\.?)$/;
export const isMath = (row) => MATH.test(row.prompt) || CLAIM.test(row.prompt);

export function quizzes({ page, service, change }) {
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
  /** Moves everything the student answered back in time, as if it happened on an earlier day. */
  async function daysPass(room, days) {
    for (const attempt of await attempts(room)) {
      await change(`quiz_attempts?id=eq.${attempt.id}`, { created_at: new Date(Date.parse(attempt.created_at) - days * 24 * HOUR).toISOString() });
    }
  }
  return { startQuiz, start, wrongFor, rightFor, rate, fill, reply, next, attempts, daysPass };
}

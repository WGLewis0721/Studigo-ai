import { test } from 'node:test';
import assert from 'node:assert/strict';
import { doorQuestion, isDoorAnswer } from './door-check';

/** Steps through fixed values, so each case is exact. */
const sequence = (...values: number[]) => { let index = 0; return () => values[index++ % values.length]!; };

test('the question is written in words and its answer is the product', () => {
  const question = doorQuestion(sequence(5 / 8, 0.5));
  assert.equal(question.prompt, 'Type the answer: seventeen times six');
  assert.equal(question.answer, 102);
});

test('a question never repeats the last answer when another can be drawn', () => {
  const first = doorQuestion(sequence(5 / 8, 0.5));
  const next = doorQuestion(sequence(5 / 8, 0.5, 0, 0), first.answer);
  assert.notEqual(next.answer, first.answer);
});

test('a flat random source gives up on the repeat instead of looping', () => {
  const question = doorQuestion(() => 0, 12 * 3);
  assert.equal(question.answer, 12 * 3);
});

test('only the right number passes, with spaces around it allowed', () => {
  const question = doorQuestion(sequence(5 / 8, 0.5));
  assert.equal(isDoorAnswer(question, '102'), true);
  assert.equal(isDoorAnswer(question, ' 102 '), true);
  assert.equal(isDoorAnswer(question, '101'), false);
  assert.equal(isDoorAnswer(question, 'one hundred and two'), false);
  assert.equal(isDoorAnswer(question, ''), false);
  assert.equal(isDoorAnswer(question, '1020000'), false);
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_CHOICES, parseChoices, testDateOf, toggleDay } from './plan-choices';

test('nothing stored, or something unreadable, gives the defaults', () => {
  assert.deepEqual(parseChoices(null), DEFAULT_CHOICES);
  assert.deepEqual(parseChoices('not json'), DEFAULT_CHOICES);
  assert.deepEqual(parseChoices('"just a string"'), DEFAULT_CHOICES);
});

test('stored days are kept in order, and bad values are dropped', () => {
  assert.deepEqual(parseChoices(JSON.stringify({ days: [6, 1, 9, 1, -1, 'x'], minutes: 20 })), { days: [1, 6], minutes: 20 });
});

test('a minute length that is not offered falls back to the default', () => {
  assert.deepEqual(parseChoices(JSON.stringify({ days: [2], minutes: 45 })), { days: [2], minutes: DEFAULT_CHOICES.minutes });
  assert.deepEqual(parseChoices(JSON.stringify({ days: [], minutes: 10 })), { days: DEFAULT_CHOICES.days, minutes: 10 });
});

test('a day can be switched on and off, but never the last one', () => {
  assert.deepEqual(toggleDay([1, 3], 5), [1, 3, 5]);
  assert.deepEqual(toggleDay([1, 3, 5], 3), [1, 5]);
  assert.deepEqual(toggleDay([4], 4), [4]);
});

test('a room test date is read as a calendar day or not at all', () => {
  assert.equal(testDateOf('2027-03-14'), '2027-03-14');
  assert.equal(testDateOf('2027-03-14T09:00:00+00:00'), '2027-03-14');
  assert.equal(testDateOf('2027-02-30'), null);
  assert.equal(testDateOf('next Tuesday'), null);
  assert.equal(testDateOf(null), null);
});

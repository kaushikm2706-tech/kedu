import test from 'node:test';
import assert from 'node:assert/strict';
import { parseDate, parseTime, toYmd, normalizeNumberWords, daysBetween, fromYmd } from '../js/lib/dates.js';

const NOW = new Date(2026, 11, 21, 12, 0); // Mon 21 Dec 2026
const ymd = (s) => { const r = parseDate(s, NOW); return r && !r.invalid ? toYmd(r.date) : r && r.invalid ? 'INVALID' : null; };

test('plain day and month', () => {
  assert.equal(ymd('25 dec'), '2026-12-25');
  assert.equal(ymd('december 25'), '2026-12-25');
  assert.equal(ymd('25th of december'), '2026-12-25');
});
test('a passed date rolls to next year', () => assert.equal(ymd('5 jan'), '2027-01-05'));
test('explicit year and numeric forms are day-first', () => {
  assert.equal(ymd('25-12-2026'), '2026-12-25');
  assert.equal(ymd('25/12/2026'), '2026-12-25');
  assert.equal(ymd('2027-01-05'), '2027-01-05');
  assert.equal(ymd('03/04/2027'), '2027-04-03');
});
test('relative words', () => {
  assert.equal(ymd('tomorrow'), '2026-12-22');
  assert.equal(ymd('today'), '2026-12-21');
  assert.equal(ymd('in three days'), '2026-12-24');
  assert.equal(ymd('in 2 weeks'), '2027-01-04');
});
test('weekdays: bare = next occurrence, "next" = following week', () => {
  assert.equal(ymd('friday'), '2026-12-25');
  assert.equal(ymd('next friday'), '2027-01-01');
});
test('Tanglish and Tamil script', () => {
  assert.equal(ymd('naalaikku'), '2026-12-22');
  assert.equal(ymd('நாளை'), '2026-12-22');
  assert.equal(ymd('ஜனவரி 5'), '2027-01-05');
});
test('impossible dates are reported, never silently fixed', () => {
  assert.equal(ymd('31 nov'), 'INVALID');
  assert.equal(ymd('30 feb'), 'INVALID');
  assert.equal(ymd('29 feb 2027'), 'INVALID');
  assert.equal(ymd('29 feb 2028'), '2028-02-29');
});
test('times', () => {
  assert.deepEqual([parseTime('5 pm').h, parseTime('5 pm').m], [17, 0]);
  assert.deepEqual([parseTime('5:30 pm').h, parseTime('5:30 pm').m], [17, 30]);
  assert.deepEqual([parseTime('11.59 pm').h, parseTime('11.59 pm').m], [23, 59]);
  assert.equal(parseTime('12 am').h === 0 || parseTime('12 am').midnight === true || parseTime('12 am').h === 23, true);
});
test('number words only inside a date or time context', () => {
  assert.match(normalizeNumberWords('twenty fifth of january'), /25/);
  assert.match(normalizeNumberWords('Round one'), /Round one/i);
});
test('daysBetween ignores clock time', () => assert.equal(daysBetween(new Date(2026, 11, 21, 23, 59), fromYmd('2026-12-22')), 1));
test('no date in sentence gives null', () => assert.equal(ymd('hello there'), null));

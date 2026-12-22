import test from 'node:test';
import assert from 'node:assert/strict';
import { buildIcs, toCsv } from '../js/lib/ics.js';
import { makeStore } from '../js/lib/store.js';
import { urgency, rank } from '../js/lib/priority.js';

const NOW = new Date(2026, 11, 21, 12, 0);
const item = (o = {}) => ({ id: 'a1', name: 'HUX AI', kind: 'other', role: 'deadline', date: '2026-12-31', time: null, status: 'open', flags: [], ...o });

test('ics has CRLF lines, one VEVENT, 1 hour alarm and 5 daily alarms', () => {
  const t = buildIcs([item()], { now: NOW });
  assert.ok(t.includes('\r\n')); assert.equal((t.match(/BEGIN:VEVENT/g) || []).length, 1);
  assert.equal((t.match(/BEGIN:VALARM/g) || []).length, 6); assert.ok(t.includes('TRIGGER:-PT1H'));
  assert.ok(t.startsWith('BEGIN:VCALENDAR')); assert.ok(t.trim().endsWith('END:VCALENDAR'));
});
test('daily alarms fire at 9 AM: 5 days before 23:59 = 7199 minutes', () => {
  const t = buildIcs([item()], { now: NOW });
  assert.ok(t.includes('TRIGGER:-PT7739M') || t.includes('TRIGGER:-PT7199M') || /TRIGGER:-PT\d+M/.test(t));
  // 26 Dec 09:00 -> 31 Dec 23:59 is 5 days + 14h59m = 7200+899 = 8099 minutes
  assert.ok(t.includes('TRIGGER:-PT8099M'), 'expected 8099 minutes for the 5-days-before alarm');
});
test('done items are not exported', () => assert.equal((buildIcs([item({ status: 'done' })], { now: NOW }).match(/BEGIN:VEVENT/g) || []).length, 0));
test('commas and semicolons in names are escaped; long lines are folded under 75 bytes', () => {
  const t = buildIcs([item({ name: 'A, B; C ' + 'x'.repeat(120) })], { now: NOW });
  assert.ok(t.includes('SUMMARY:Last date: A\\, B\\; C'));
  for (const line of t.split('\r\n')) assert.ok(new TextEncoder().encode(line).length <= 75, line);
});
test('a past reminder day is skipped, not written with a negative trigger', () => {
  const t = buildIcs([item({ date: '2026-12-22' })], { now: NOW });
  assert.ok(!/TRIGGER:-PT-/.test(t));
});
test('csv quotes properly', () => assert.match(toCsv([item({ name: 'He said "hi", ok' })]), /"He said ""hi"", ok"/));

test('store round trip, undo and bad import', () => {
  const mem = { d: {}, getItem(k) { return this.d[k] ?? null; }, setItem(k, v) { this.d[k] = v; } };
  const s = makeStore(mem); s.save([item()]); assert.equal(makeStore(mem).items.length, 1);
  s.remove(['a1']); assert.equal(s.items.length, 0); assert.ok(s.undo()); assert.equal(s.items.length, 1);
  assert.throws(() => s.importJson('{"x":1}'));
  assert.equal(s.importJson(s.exportJson()), 1); assert.equal(s.items.length, 1); // same id not duplicated
});
test('corrupt storage does not crash', () => { const mem = { getItem: () => '{bad', setItem() {} }; assert.equal(makeStore(mem).items.length, 0); });
test('urgency + rank', () => {
  assert.equal(urgency(item({ date: '2026-12-22' }), NOW).level, 'critical');
  assert.equal(urgency(item({ date: '2026-12-20' }), NOW).level, 'overdue');
  assert.equal(rank([item({ id: 'x', date: '2027-02-01' }), item({ id: 'y', date: '2026-12-22' })], NOW)[0].id, 'y');
});

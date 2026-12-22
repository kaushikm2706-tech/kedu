import test from 'node:test';
import assert from 'node:assert/strict';
import { extractItems, classify, yesNo, scanFlags, bestMatch, roleAnswer } from '../js/lib/parser.js';
import { toYmd } from '../js/lib/dates.js';
const NOW = new Date(2026, 11, 21, 12, 0);
const one = (s) => extractItems(s, NOW).items;

test('deadline vs event role', () => {
  assert.equal(one('HUX AI registration closes 25 December')[0].role, 'deadline');
  assert.equal(one('Infosys exam is on 25 January')[0].role, 'event');
});
test('ambiguous role stays null so the agent asks', () => assert.equal(one('Unleash LLM hackathon on 30 december')[0].role, null));
test('several items in one sentence', () => {
  const r = one('HUX deadline 25 Dec, IBM SkillsBuild 31 Dec and Zoho hackathon 3 Jan');
  assert.deepEqual(r.map((i) => toYmd(i.date)), ['2026-12-25', '2026-12-31', '2027-01-03']);
  assert.deepEqual(r.map((i) => i.name), ['HUX', 'IBM SkillsBuild', 'Zoho hackathon']);
});
test('time is separated from the name', () => {
  const [i] = one('IIT Jammu winter school last date 20 December at 5 pm');
  assert.equal(i.name, 'IIT Jammu winter school'); assert.deepEqual(i.time, { h: 17, m: 0 });
});
test('invalid date is reported', () => assert.deepEqual(extractItems('GATE mock test 31 nov', NOW).invalid, ['31 nov']));
test('fee red flag fires, "no fee" does not', () => {
  assert.ok(scanFlags('they asked me to pay registration fee').some((f) => f.code === 'fee'));
  assert.ok(!scanFlags('there is no registration fee').some((f) => f.code === 'fee'));
});
test('other red flags', () => {
  const c = (t) => scanFlags(t).map((f) => f.code);
  assert.ok(c('only on whatsapp').includes('chat_only'));
  assert.ok(c('guaranteed placement').includes('guarantee'));
  assert.ok(c('please send your aadhaar number').includes('id_docs'));
  assert.ok(c('selected without interview').includes('no_interview'));
});
test('flags attach to the items of that sentence', () => assert.ok(one('Codework internship pay fee last date 24 dec')[0].flags.length > 0));
test('intents', () => {
  assert.equal(classify('undo').intent, 'undo');
  assert.deepEqual(classify('what is due this week'), { intent: 'query', range: 'week' });
  assert.equal(classify('remove HUX').intent, 'delete');
  assert.equal(classify('i have applied to IBM SkillsBuild').intent, 'done');
  assert.equal(classify('change HUX to 26 dec').intent, 'edit');
  assert.equal(classify('export my calendar').intent, 'export');
  assert.equal(classify('HUX closes 25 dec').intent, 'new');
});
test('yes/no incl. Tamil', () => {
  assert.equal(yesNo('yes save it'), 'yes'); assert.equal(yesNo('சரி'), 'yes'); assert.equal(yesNo('no'), 'no'); assert.equal(yesNo('hmm'), null);
});
test('role answers', () => { assert.equal(roleAnswer('last date'), 'deadline'); assert.equal(roleAnswer('the event day'), 'event'); assert.equal(roleAnswer('both'), 'both'); });
test('fuzzy name match + ambiguity', () => {
  const items = [{ name: 'HUX AI' }, { name: 'Zoho hackathon' }, { name: 'Zoho interview' }];
  assert.equal(bestMatch('hux', items).item.name, 'HUX AI');
  assert.equal(bestMatch('zoho', items).ambiguous.length, 2);
  assert.equal(bestMatch('nothing', items).item, null);
});

test('real speech failure: spelled-out acronym and misheard "closes"', () => {
  const [i] = one('H u x a i application Clauses 25th December');
  assert.ok(/^HUXAI/.test(i.name), i.name);
  assert.equal(i.role, 'deadline'); assert.equal(toYmd(i.date), '2026-12-25');
});

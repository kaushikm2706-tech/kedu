import test from 'node:test';
import assert from 'node:assert/strict';
import { respond, initialState } from '../js/lib/dialogue.js';
const NOW = new Date(2026, 11, 21, 12, 0);

function session() {
  let st = initialState(); let items = []; const log = [];
  return {
    say(u) {
      const r = respond(st, u, { now: NOW, items, settings: { leadDays: 5 } }); st = r.state;
      for (const e of r.effects) {
        if (e.type === 'save') items = items.concat(e.items);
        if (e.type === 'delete') items = items.filter((i) => !e.ids.includes(i.id));
        if (e.type === 'update') items = items.map((i) => (i.id === e.id ? { ...i, ...e.patch } : i));
        if (e.type === 'clear') items = [];
      }
      log.push(r); return r.replies.map((x) => x.text).join(' | ');
    },
    get items() { return items; }, get state() { return st; },
  };
}

test('asks when the role is ambiguous, then reads back, then saves only on yes', () => {
  const s = session();
  assert.match(s.say('Zoho hackathon 3 Jan'), /last date to register, or the day of the event/);
  assert.equal(s.items.length, 0);
  assert.match(s.say('event day'), /Shall I save/);
  assert.equal(s.items.length, 0);           // not saved before the yes
  assert.match(s.say('yes'), /Saved 1 item/);
  assert.equal(s.items.length, 1); assert.equal(s.items[0].role, 'event'); assert.equal(s.items[0].date, '2027-01-03');
});
test('missing date is asked for', () => {
  const s = session();
  assert.match(s.say('Aspire Leaders Program'), /When is Aspire Leaders Program/);
  assert.match(s.say('10 jan'), /last date to register, or the day/);
});
test('impossible date does not get saved', () => {
  const s = session();
  assert.match(s.say('GATE mock test 31 nov'), /not a real date/);
  assert.equal(s.items.length, 0);
});
test('a date more than ~10 months away from a guessed year is double checked', () => {
  const s = session();
  assert.match(s.say('Odoo hackathon registration 20 dec'), /already passed|almost a year|last date|When/i);
});
test('"no" then a correction changes the item', () => {
  const s = session();
  s.say('HUX AI closes 25 dec');
  s.say('no'); assert.equal(s.state.phase, 'edit');
  assert.match(s.say('make it 26 dec'), /26 Dec/);
  s.say('yes'); assert.equal(s.items[0].date, '2026-12-26');
});
test('scam warning is shown with the read-back', () => {
  const s = session();
  assert.match(s.say('Codework internship they asked me to pay a fee last date 24 dec'), /Careful with Codework internship/);
});
test('queries, done, delete, ambiguity', () => {
  const s = session();
  s.say('HUX closes 25 dec'); s.say('yes');
  s.say('Zoho hackathon registration closes 3 jan'); s.say('yes');
  s.say('Zoho interview on 5 jan'); s.say('yes');
  assert.match(s.say('what is next'), /HUX/);
  assert.match(s.say('mark HUX done'), /Marked HUX/);
  assert.equal(s.items.find((i) => i.name === 'HUX').status, 'done');
  assert.match(s.say('remove zoho'), /Which one/);
  s.say('zoho interview'); assert.equal(s.items.length, 2);
});
test('undo drops the pending item mid-conversation', () => {
  const s = session(); s.say('HUX closes 25 dec'); assert.match(s.say('undo'), /dropped/); assert.equal(s.state.phase, 'idle');
});
test('clear-all needs a yes', () => {
  const s = session(); s.say('HUX closes 25 dec'); s.say('yes');
  assert.match(s.say('delete everything'), /Delete all 1/); s.say('no'); assert.equal(s.items.length, 1);
  s.say('delete everything'); s.say('yes'); assert.equal(s.items.length, 0);
});
test('gibberish is handled without crashing', () => {
  const s = session();
  assert.match(s.say('what'), /did not hear a deadline/);          // nothing usable at all
  assert.match(s.say(''), /did not hear anything/);                // empty speech result
  assert.match(s.say('asdf qwer'), /When is Asdf qwer/);           // looks like a name: Kedu asks, never saves a guess
  assert.match(s.say('cancel'), /cancelled/); assert.equal(s.items.length, 0); assert.equal(s.state.phase, 'idle');
});
test('two failed answers offer to skip', () => {
  const s = session(); s.say('Aspire Leaders Program'); s.say('blah'); assert.match(s.say('blah'), /skip/i);
});

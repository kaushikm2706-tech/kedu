// dialogue.js - the conversation brain. A pure function: (state, what you said, saved items) -> (new state, replies, effects).
// It never touches the screen, the microphone or storage, so it is easy to test and easy to explain.
//
// Phases:
//   idle     waiting for something new
//   ask      I asked one clarifying question (date / role / name / year / pick)
//   confirm  I read the items back and wait for yes or no
//   edit     you said no, I asked what to change
//   confirm_clear  asked whether to delete everything

import { extractItems, classify, yesNo, roleAnswer, bestMatch, detectKind, cleanName } from './parser.js';
import { parseDate, parseTime, toYmd, fromYmd, startOfDay, daysBetween, speakDate, countdown, shortDate, addDays, pad } from './dates.js';

export const initialState = () => ({ phase: 'idle', pending: [], ask: null, misses: 0, pick: null });

const ROLE_LABEL = (it) => it.role === 'deadline' ? 'last date' : it.kind === 'exam' ? 'exam day' : it.kind === 'interview' ? 'interview day' : 'event day';
const KIND_WORD = { hackathon: 'hackathon', internship: 'internship', fellowship: 'fellowship', scholarship: 'scholarship', exam: 'exam', interview: 'interview', course: 'course', event: 'event', contest: 'contest', application: 'application', other: '' };
export const kindWord = (k) => KIND_WORD[k] || '';

const fmtTime = (t) => { if (!t) return null; const h12 = t.h % 12 === 0 ? 12 : t.h % 12; return `${h12}${t.m ? ':' + pad(t.m) : ''} ${t.h >= 12 ? 'PM' : 'AM'}`; };
const say = (text, extra = {}) => ({ text, ...extra });

// pending items hold dates as Date objects while we talk; the store gets strings.
const dateOf = (it) => (it.date instanceof Date ? it.date : it.date ? fromYmd(it.date) : null);
export function itemDue(it) {
  const d = dateOf(it);
  if (!d) return null;
  const t = it.time ? (typeof it.time === 'string' ? { h: Number(it.time.slice(0, 2)), m: Number(it.time.slice(3, 5)) } : it.time) : { h: 23, m: 59 };
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), t.h, t.m);
}
const describe = (it, now) => {
  const d = dateOf(it);
  const t = it.time ? (typeof it.time === 'string' ? { h: Number(it.time.slice(0, 2)), m: Number(it.time.slice(3, 5)) } : it.time) : null;
  return `${it.name}, ${ROLE_LABEL(it)}, ${speakDate(d)}${t ? ' at ' + fmtTime(t) : ''} (${countdown(d, now)})`;
};

// ---------- slot filling ----------
function nextQuestion(pending, now) {
  const today = startOfDay(now);
  for (const it of pending) {
    if (!it.name) return { type: 'name', id: it.id };
    if (!it.date) return { type: 'date', id: it.id };
    const d = dateOf(it);
    const far = it.inferredYear && daysBetween(today, d) > 300;
    if (far && !it.yearOk) return { type: 'year', id: it.id };
    if (!it.inferredYear && d < today && !it.pastOk) return { type: 'past', id: it.id };
    if (!it.role) return { type: 'role', id: it.id };
  }
  return null;
}
function questionText(q, pending, now, hadInvalid) {
  const it = pending.find((p) => p.id === q.id);
  const nm = it && it.name ? it.name : 'that one';
  switch (q.type) {
    case 'name': return say(`What is the ${it.date ? speakDate(dateOf(it)) : 'date'} item called?`);
    case 'date': return say(`${hadInvalid ? 'That date does not exist. ' : ''}When is ${nm}? You can say something like "25 December" or "next Friday".`);
    case 'year': return say(`I read that as ${speakDate(dateOf(it))}, which is almost a year away. Is that right?`, { chips: ['Yes', 'No'] });
    case 'past': return say(`${speakDate(dateOf(it))} has already passed. Do you still want to save ${nm}?`, { chips: ['Yes, save it', 'No, change the date'] });
    case 'role': return say(`For ${nm}: is ${shortDate(dateOf(it))} the last date to register, or the day of the event?`, { chips: ['Last date', 'Event day', 'Both'] });
    default: return say('Sorry, could you say that again?');
  }
}
function confirmText(pending, now) {
  const lines = pending.map((it) => describe(it, now));
  const noTime = pending.some((it) => !it.time);
  const head = pending.length === 1 ? 'Here is what I heard.' : `Here is what I heard, ${pending.length} items.`;
  const spoken = pending.length <= 3 ? `${head} ${lines.join('. ')}.` : `${head} ${pending.slice(0, 3).map((it) => `${it.name}, ${shortDate(dateOf(it))}`).join('. ')}, and ${pending.length - 3} more.`;
  const tail = noTime ? ' I will use 11:59 PM as the cutoff unless you tell me a time. Shall I save it?' : ' Shall I save it?';
  return say(spoken + tail, { chips: ['Yes, save', 'No, change something'], list: lines });
}
function flagMessages(pending) {
  const seen = new Set(); const out = [];
  for (const it of pending) for (const f of it.flags || []) if (!seen.has(f.code)) { seen.add(f.code); out.push(say(`Careful with ${it.name}: ${f.advice}`, { warn: true })); }
  return out;
}
const toStored = (it, now) => ({
  id: it.id, name: it.name, kind: it.kind || 'other', date: toYmd(dateOf(it)),
  time: it.time ? `${pad(it.time.h !== undefined ? it.time.h : Number(it.time.slice(0, 2)))}:${pad(it.time.m !== undefined ? it.time.m : Number(it.time.slice(3, 5)))}` : null,
  role: it.role || 'deadline', status: 'open', flags: (it.flags || []).map((f) => f.code), source: it.source || '', createdAt: now.toISOString(),
});

// ---------- applying an answer to one question ----------
function answer(state, q, text, now) {
  const pending = state.pending.map((p) => ({ ...p }));
  const it = pending.find((p) => p.id === q.id);
  if (/^(?:skip|drop it|forget it|leave it)\b/i.test(text.trim())) {
    return { ok: true, pending: pending.filter((p) => p.id !== q.id), note: `Okay, I dropped ${it.name || 'that one'}.` };
  }
  if (q.type === 'name') {
    const nm = cleanName(text);
    if (!nm) return { ok: false };
    it.name = nm; it.kind = detectKind(nm) !== 'other' ? detectKind(nm) : it.kind;
    return { ok: true, pending };
  }
  if (q.type === 'date') {
    const dt = parseDate(text, now);
    if (dt && dt.invalid) return { ok: false, invalid: true };
    if (!dt) return { ok: false };
    it.date = dt.date; it.inferredYear = !!dt.inferredYear;
    const tm = parseTime(text); if (tm) it.time = { h: tm.h, m: tm.m };
    return { ok: true, pending };
  }
  if (q.type === 'year' || q.type === 'past') {
    const yn = yesNo(text);
    if (yn === 'yes') { if (q.type === 'year') it.yearOk = true; else it.pastOk = true; return { ok: true, pending }; }
    if (yn === 'no') { it.date = null; return { ok: true, pending, note: 'Okay.' }; }
    const dt = parseDate(text, now);
    if (dt && !dt.invalid) { it.date = dt.date; it.inferredYear = !!dt.inferredYear; it.yearOk = false; it.pastOk = false; return { ok: true, pending }; }
    return { ok: false };
  }
  if (q.type === 'role') {
    const r = roleAnswer(text);
    if (!r) return { ok: false };
    if (r === 'both') {
      it.role = 'deadline';
      pending.push({ ...it, id: it.id + 'e', role: 'event', date: null, time: null, inferredYear: false, yearOk: false, pastOk: false, flags: [] });
    } else it.role = r;
    return { ok: true, pending };
  }
  return { ok: false };
}

// "change HUX to 26 dec", "make it 26 december", "call it Zoho", "at 6 pm"
function applyEdit(items, targetText, restText, now, fallbackToOnly = true) {
  let target = null;
  if (targetText) {
    const m = bestMatch(targetText, items);
    if (m.item) target = m.item;
    else if (m.ambiguous.length) return { ambiguous: m.ambiguous };
  }
  if (!target && /^(?:it|that|this|that one)$/i.test((targetText || '').trim())) target = items[items.length - 1];
  if (!target && fallbackToOnly && items.length === 1) target = items[0];
  if (!target && !targetText && items.length) target = items[items.length - 1];
  if (!target) return { none: true };
  const patch = {};
  const dt = parseDate(restText, now);
  if (dt && dt.invalid) return { invalid: true, target };
  if (dt) { patch.date = dt.date; patch.inferredYear = !!dt.inferredYear; }
  const tm = parseTime(restText);
  if (tm) patch.time = { h: tm.h, m: tm.m };
  const rr = roleAnswer(restText);
  if (rr === 'deadline' || rr === 'event') patch.role = rr;
  const call = /(?:call it|rename (?:it )?(?:to)?|named?)\s+(.+)$/i.exec(restText);
  if (call) patch.name = cleanName(call[1]);
  if (!Object.keys(patch).length) return { nothing: true, target };
  return { target, patch };
}

// ---------- queries ----------
export function openItems(items) { return items.filter((i) => i.status !== 'done'); }
export function sortByDue(items) { return [...items].sort((a, b) => itemDue(a) - itemDue(b)); }
function queryReply(range, items, now) {
  const today = startOfDay(now);
  const open = sortByDue(openItems(items));
  if (!open.length) return say('You have nothing saved yet. Tell me a deadline and I will keep track of it.');
  const days = (it) => daysBetween(today, dateOf(it));
  const overdue = open.filter((it) => days(it) < 0);
  const upcoming = open.filter((it) => days(it) >= 0);
  let pick; let label;
  if (range === 'today') { pick = upcoming.filter((it) => days(it) === 0); label = 'today'; }
  else if (range === 'tomorrow') { pick = upcoming.filter((it) => days(it) === 1); label = 'tomorrow'; }
  else if (range === 'week') { pick = upcoming.filter((it) => days(it) <= 6); label = 'in the next 7 days'; }
  else if (range === 'month') { pick = upcoming.filter((it) => days(it) <= 29); label = 'in the next 30 days'; }
  else if (range === 'next') { pick = upcoming.slice(0, 1); label = 'next'; }
  else { pick = upcoming; label = 'coming up'; }
  const parts = [];
  if (!pick.length) parts.push(range === 'next' || range === 'all' ? 'Nothing is coming up.' : `Nothing is due ${label}.`);
  else {
    const head = range === 'next' ? 'Your next one is' : `${pick.length} ${pick.length === 1 ? 'item' : 'items'} ${label}:`;
    const spoken = pick.slice(0, 4).map((it) => `${it.name}, ${ROLE_LABEL(it)} ${countdown(dateOf(it), now)}, ${shortDate(dateOf(it))}`);
    parts.push(`${head} ${spoken.join('. ')}${pick.length > 4 ? `. And ${pick.length - 4} more.` : '.'}`);
  }
  if (overdue.length && range !== 'tomorrow') parts.push(`${overdue.length} ${overdue.length === 1 ? 'is' : 'are'} overdue: ${overdue.slice(0, 3).map((it) => it.name).join(', ')}.`);
  return say(parts.join(' '), { list: pick.map((it) => describe(it, now)) });
}

export const HELP = 'Tell me deadlines the way you would tell a friend. For example: "HUX AI registration closes 25 December, and Zoho hackathon is on 3 January." ' +
  'I ask what I am missing, read it back, and save it on a yes. You can also say: what is due this week, what is next, mark HUX done, remove Zoho, change HUX to 26 December, undo, or export my calendar.';

// ---------- the main function ----------
export function respond(state, utterance, ctx) {
  const now = ctx.now || new Date();
  const items = ctx.items || [];
  const settings = ctx.settings || { leadDays: 5 };
  const text = (utterance || '').trim();
  let st = { ...state, pending: state.pending.map((p) => ({ ...p })) };
  const effects = []; const replies = [];
  const meta = { intent: null };
  const finish = () => ({ state: st, replies, effects, meta });

  if (!text) { replies.push(say('I did not hear anything. Try again, or type it.')); meta.intent = 'empty'; return finish(); }
  const cls = classify(text);

  // ---- global escapes that work in every phase ----
  if (cls.intent === 'undo') {
    meta.intent = 'undo';
    if (st.pending.length) { st = initialState(); replies.push(say('Okay, I dropped what we were working on.')); }
    else { effects.push({ type: 'undo' }); replies.push(say('Undone. Say it again if you want to change it.')); }
    return finish();
  }
  if (cls.intent === 'help') { meta.intent = 'help'; replies.push(say(HELP, { chips: ['What is due this week?', 'Export my calendar'] })); return finish(); }
  if (/^(?:stop|cancel|never ?mind|forget it)$/i.test(text.toLowerCase().replace(/[.!]+$/, '')) && st.phase !== 'idle') {
    meta.intent = 'cancel'; st = initialState(); replies.push(say('Okay, cancelled.')); return finish();
  }

  // ---- waiting on a clarifying question ----
  if (st.phase === 'ask' && st.ask) {
    const q = st.ask; meta.intent = 'answer_' + q.type;
    // a question about the list while asking is still allowed
    if (cls.intent === 'query') { meta.intent = 'query'; replies.push(queryReply(cls.range, items, now)); replies.push(questionText(q, st.pending, now)); return finish(); }
    const r = answer(st, q, text, now);
    if (!r.ok) {
      st.misses += 1;
      if (st.misses >= 2) replies.push(say(`I am still not getting it. Say "skip" to drop this one, or type the date like 25-12-2026.`, { chips: ['Skip'] }));
      else replies.push(say(r.invalid ? 'That date does not exist. ' : 'Sorry, I did not catch that. ', {}));
      if (st.misses < 2) { replies[replies.length - 1] = say((r.invalid ? 'That date does not exist. ' : 'Sorry, I did not catch that. ') + questionText(q, st.pending, now, r.invalid).text, { chips: questionText(q, st.pending, now).chips }); }
      return finish();
    }
    st.misses = 0; st.pending = r.pending;
    if (r.note) replies.push(say(r.note));
    return advance(st, replies, effects, meta, now, settings);
  }

  // ---- waiting on yes / no ----
  if (st.phase === 'confirm') {
    meta.intent = 'confirm';
    const yn = yesNo(text);
    const edit = classify(text);
    // "no, make it 26 december" / "change HUX to 26 dec" / "26 december" right away
    const dateInText = parseDate(text, now);
    if (yn === 'yes' && !dateInText) return save(st, replies, effects, meta, now, settings);
    if (edit.intent === 'edit' || dateInText || /(?:call it|rename)/i.test(text)) {
      const body = edit.intent === 'edit' ? edit : { target: '', rest: text.replace(/^(?:no|nope|nah|wrong)[,\s]*/i, '') };
      const res = applyEdit(st.pending, body.target, body.rest, now);
      if (res.ambiguous) { replies.push(say(`Which one: ${res.ambiguous.map((a) => a.name).join(' or ')}?`)); return finish(); }
      if (res.invalid) { replies.push(say('That date does not exist. What should it be?')); return finish(); }
      if (res.patch) {
        st.pending = st.pending.map((p) => (p.id === res.target.id ? { ...p, ...res.patch, yearOk: false, pastOk: false } : p));
        replies.push(say('Changed.'));
        return advance(st, replies, effects, meta, now, settings);
      }
    }
    if (yn === 'no') { st.phase = 'edit'; replies.push(say('What should I change? For example, say "make HUX 26 December", or say cancel to drop it all.')); return finish(); }
    replies.push(say('Shall I save these? Say yes, or tell me what to change.', { chips: ['Yes, save', 'No, change something'] }));
    return finish();
  }
  if (st.phase === 'edit') {
    meta.intent = 'edit_pending';
    const edit = classify(text);
    const body = edit.intent === 'edit' ? edit : { target: '', rest: text };
    const res = applyEdit(st.pending, body.target, body.rest, now);
    if (res.ambiguous) { replies.push(say(`Which one: ${res.ambiguous.map((a) => a.name).join(' or ')}?`)); return finish(); }
    if (res.patch) {
      st.pending = st.pending.map((p) => (p.id === res.target.id ? { ...p, ...res.patch, yearOk: false, pastOk: false } : p));
      st.phase = 'idle'; replies.push(say('Changed.'));
      return advance(st, replies, effects, meta, now, settings);
    }
    if (res.invalid) { replies.push(say('That date does not exist. What should it be?')); return finish(); }
    replies.push(say('I did not get the change. Try: "make HUX 26 December", "call it Zoho Hack", or say cancel.'));
    return finish();
  }
  if (st.phase === 'confirm_clear') {
    meta.intent = 'confirm_clear';
    const yn = yesNo(text);
    st.phase = 'idle';
    if (yn === 'yes') { effects.push({ type: 'clear' }); replies.push(say('Everything is deleted. Say undo to bring it back.')); }
    else replies.push(say('Okay, I kept everything.'));
    return finish();
  }
  if (st.phase === 'pick' && st.pick) {
    meta.intent = 'pick';
    const m = bestMatch(text, st.pick.candidates);
    const act = st.pick.action; st.phase = 'idle'; const cand = st.pick.candidates; st.pick = null;
    if (!m.item) { replies.push(say('I could not tell which one. Say the full name, or ask again.')); return finish(); }
    return doAction(act, m.item, replies, effects, meta, st, now);
  }

  // ---- new request ----
  meta.intent = cls.intent;
  if (cls.intent === 'query') { replies.push(queryReply(cls.range, items, now)); return finish(); }
  if (cls.intent === 'export') {
    const open = openItems(items).length;
    if (!open) replies.push(say('There is nothing to export yet.')); else { effects.push({ type: 'export' }); replies.push(say(`Your calendar file with ${open} ${open === 1 ? 'item' : 'items'} is ready to download.`)); }
    return finish();
  }
  if (cls.intent === 'clear_all') {
    if (!items.length) { replies.push(say('There is nothing to delete.')); return finish(); }
    st.phase = 'confirm_clear'; replies.push(say(`Delete all ${items.length} saved items? This removes everything.`, { chips: ['Yes, delete all', 'No'] })); return finish();
  }
  if (cls.intent === 'delete' || cls.intent === 'done') {
    const m = bestMatch(cls.target, cls.intent === 'done' ? openItems(items) : items);
    if (m.ambiguous.length) { st.phase = 'pick'; st.pick = { action: cls.intent, candidates: m.ambiguous }; replies.push(say(`Which one: ${m.ambiguous.map((a) => a.name).join(' or ')}?`)); return finish(); }
    if (!m.item) { replies.push(say(`I could not find "${cls.target}" in your list.`)); return finish(); }
    return doAction(cls.intent, m.item, replies, effects, meta, st, now);
  }
  if (cls.intent === 'edit') {
    const res = applyEdit(items, cls.target, cls.rest, now, false);
    if (res.ambiguous) { replies.push(say(`Which one: ${res.ambiguous.map((a) => a.name).join(' or ')}?`)); return finish(); }
    if (res.invalid) { replies.push(say('That date does not exist.')); return finish(); }
    if (res.patch) {
      const patch = { ...res.patch };
      if (patch.date instanceof Date) patch.date = toYmd(patch.date);
      if (patch.time) patch.time = `${pad(patch.time.h)}:${pad(patch.time.m)}`;
      delete patch.inferredYear;
      effects.push({ type: 'update', id: res.target.id, patch });
      replies.push(say(`Updated ${res.target.name}${patch.date ? ' to ' + speakDate(fromYmd(patch.date)) : ''}.`));
      return finish();
    }
    // fall through: maybe it was a sentence like "set up HUX deadline 25 dec"
  }

  const { items: found, invalid } = extractItems(text, now);
  if (!found.length) {
    if (invalid.length) replies.push(say(`"${invalid[0]}" is not a real date. Which date did you mean?`));
    else { replies.push(say('I did not hear a deadline in that. Try: "HUX AI registration closes 25 December". Say help for more examples.', { chips: ['Help'] })); }
    st.misses = 0;
    return finish();
  }
  st.pending = found; st.misses = 0;
  if (invalid.length) replies.push(say(`Note: "${invalid[0]}" is not a real date, so I left it out of the list.`));
  return advance(st, replies, effects, meta, now, settings);
}

function doAction(action, item, replies, effects, meta, st, now) {
  if (action === 'done') { effects.push({ type: 'update', id: item.id, patch: { status: 'done' } }); replies.push(say(`Nice. Marked ${item.name} as done.`)); }
  else { effects.push({ type: 'delete', ids: [item.id] }); replies.push(say(`Removed ${item.name}. Say undo to bring it back.`)); }
  return { state: st, replies, effects, meta };
}

function advance(st, replies, effects, meta, now, settings) {
  const q = nextQuestion(st.pending, now);
  if (q) {
    st.phase = 'ask'; st.ask = q; st.misses = 0;
    replies.push(questionText(q, st.pending, now));
    return { state: st, replies, effects, meta };
  }
  if (!st.pending.length) { st.phase = 'idle'; st.ask = null; replies.push(say('Nothing left to save.')); return { state: st, replies, effects, meta }; }
  st.phase = 'confirm'; st.ask = null;
  replies.push(confirmText(st.pending, now));
  for (const w of flagMessages(st.pending)) replies.push(w);
  return { state: st, replies, effects, meta };
}

function save(st, replies, effects, meta, now, settings) {
  const stored = st.pending.map((p) => toStored(p, now));
  effects.push({ type: 'save', items: stored });
  const nearest = [...stored].sort((a, b) => a.date.localeCompare(b.date))[0];
  const nd = fromYmd(nearest.date);
  replies.push(say(`Saved ${stored.length} ${stored.length === 1 ? 'item' : 'items'}. The nearest is ${nearest.name}, ${countdown(nd, now)}. ` +
    `I will remind you every day for ${settings.leadDays} days before, and one hour before. Say "export my calendar" to get the reminders on your phone.`, { chips: ['Export my calendar', 'What is due this week?'] }));
  st.pending = []; st.phase = 'idle'; st.ask = null; st.misses = 0;
  return { state: st, replies, effects, meta };
}

// app.js - wires the screen, the microphone and the saved list to the conversation logic.
import { respond, initialState, itemDue, sortByDue } from './lib/dialogue.js';
import { makeStore } from './lib/store.js';
import { buildIcs, googleCalendarLink, toCsv } from './lib/ics.js';
import { urgency, rank } from './lib/priority.js';
import { runLab, SUITE } from './lib/lab.js';
import { fromYmd, startOfDay, daysBetween, countdown, shortDate, addDays, toYmd } from './lib/dates.js';
import { speechSupport, makeListener, speak, stopSpeaking } from './speech.js';

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// A fixed clock for demos and tests: open index.html?now=2026-12-21
const fixed = new URLSearchParams(location.search).get('now');
const getNow = () => (fixed ? new Date(`${fixed}T12:00:00`) : new Date());

const store = makeStore();
let dstate = initialState();
let sess = null;           // active test session
let lastWasVoice = false;
let turnCounter = 0;

// ---------- small helpers ----------
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toast.h); toast.h = setTimeout(() => t.classList.remove('show'), 2600); }
function download(name, text, type = 'text/plain') {
  const url = URL.createObjectURL(new Blob([text], { type: `${type};charset=utf-8` }));
  const a = Object.assign(document.createElement('a'), { href: url, download: name }); document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

// ---------- conversation view ----------
function addMsg(role, text, opts = {}) {
  const el = document.createElement('div');
  el.className = `msg ${role}${opts.warn ? ' warn' : ''}`;
  const id = ++turnCounter; el.dataset.turn = id;
  el.innerHTML = `<span class="who">${role === 'you' ? 'You' : 'Kedu'}</span>${esc(text)}`;
  if (opts.list && opts.list.length > 1) el.innerHTML += `<ul>${opts.list.map((l) => `<li>${esc(l)}</li>`).join('')}</ul>`;
  if (role === 'kedu' && sess) {
    const meta = document.createElement('div'); meta.className = 'meta';
    const b = document.createElement('button'); b.type = 'button'; b.textContent = 'That’s wrong';
    b.addEventListener('click', () => { markWrong(id, b); });
    meta.append(b); el.append(meta);
  }
  const log = $('#log'); log.append(el); log.scrollTop = log.scrollHeight;
  if (sess) sess.turns.push({ id, t: new Date().toISOString(), who: role, text, wrong: false, voice: role === 'you' ? lastWasVoice : undefined });
  return id;
}
function renderChips(chips) {
  const box = $('#chips'); box.innerHTML = '';
  (chips || []).forEach((c) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = c; b.addEventListener('click', () => handle(c, false)); box.append(b); });
}

// ---------- the main loop ----------
function handle(text, voice) {
  text = (text || '').trim(); if (!text) return;
  lastWasVoice = !!voice; stopSpeaking();
  addMsg('you', text); $('#text').value = ''; $('#interim').textContent = '';
  const res = respond(dstate, text, { now: getNow(), items: store.items, settings: store.settings });
  dstate = res.state;
  for (const e of res.effects) applyEffect(e);
  let spoken = [];
  let chips = [];
  for (const r of res.replies) { addMsg('kedu', r.text, { warn: r.warn, list: r.list }); spoken.push(r.text); if (r.chips) chips = r.chips; }
  renderChips(chips);
  render();
  if (store.settings.speak) {
    speak(spoken.join(' '), store.settings.lang, { onEnd: () => { if (voice && dstate.phase !== 'idle' && listener && !listener.listening) listener.start(); } });
  }
}

function applyEffect(e) {
  if (e.type === 'save') { store.save(e.items); }
  else if (e.type === 'update') store.update(e.id, e.patch);
  else if (e.type === 'delete') store.remove(e.ids);
  else if (e.type === 'clear') store.clear();
  else if (e.type === 'undo') { if (!store.undo()) toast('Nothing to undo'); }
  else if (e.type === 'export') doIcs();
}

// ---------- dashboard ----------
function itemRow(it, now) {
  const u = urgency(it, now);
  const d = fromYmd(it.date);
  const flags = (it.flags || []).map((f) => `<span class="tag warn">${esc(f.replace('_', ' '))}</span>`).join('');
  const time = it.time ? ` · ${it.time}` : '';
  const row = document.createElement('div');
  row.className = `item ${u.level}`;
  row.innerHTML = `<span class="bar"></span><div><div class="iname">${esc(it.name)}</div>
    <div class="imeta"><span class="tag">${esc(it.role === 'event' ? 'event day' : 'last date')}</span>${esc(it.kind !== 'other' ? it.kind : '')} ${esc(shortDate(d))}${esc(time)} · ${esc(countdown(d, now))} ${flags}</div></div>
    <div class="iact"><button data-a="done" title="Mark done">${it.status === 'done' ? 'Reopen' : 'Done'}</button><a href="${esc(googleCalendarLink(it))}" target="_blank" rel="noopener">Google Cal</a><button data-a="del" title="Delete">✕</button></div>`;
  row.querySelector('[data-a=done]').addEventListener('click', () => { store.update(it.id, { status: it.status === 'done' ? 'open' : 'done' }); render(); });
  row.querySelector('[data-a=del]').addEventListener('click', () => { store.remove([it.id]); render(); toast(`Removed ${it.name}. Say “undo” to bring it back.`); });
  return row;
}

function render() {
  const now = getNow(); const items = store.items;
  $('#count').textContent = items.length ? `${items.filter((i) => i.status !== 'done').length} open` : '';
  // next-up hero
  const open = sortByDue(items.filter((i) => i.status !== 'done' && urgency(i, now).level !== 'overdue'));
  const nx = $('#next');
  if (open.length) {
    const it = open[0]; const d = fromYmd(it.date); const days = daysBetween(startOfDay(now), d);
    nx.innerHTML = `<small>Next up</small><div class="big">${days === 0 ? 'Today' : days === 1 ? 'Tomorrow' : days + ' days'}</div><div class="name">${esc(it.name)}</div><div class="sub">${esc(it.role === 'event' ? 'Event day' : 'Last date')} · ${esc(shortDate(d))}${it.time ? ' · ' + esc(it.time) : it.role === 'event' ? '' : ' · by 11:59 PM'}</div>`;
  } else nx.innerHTML = '<small>Next up</small><div class="name" style="margin-top:6px">Nothing saved yet</div><div class="sub">Press the mic and say a deadline, or type it.</div>';
  // 30-day strip
  const strip = $('#strip'); strip.innerHTML = '';
  const today = startOfDay(now);
  for (let i = 0; i < 30; i++) {
    const d = addDays(today, i); const ymd = toYmd(d);
    const here = items.filter((x) => x.date === ymd && x.status !== 'done');
    const c = document.createElement('div'); c.className = 'cell' + (i === 0 ? ' today' : '');
    c.textContent = d.getDate();
    if (here.length) { c.classList.add('has', urgency(here[0], now).level); c.title = here.map((h) => h.name).join(', '); if (here.length > 1) c.innerHTML += `<span class="n">${here.length}</span>`; }
    strip.append(c);
  }
  // grouped list
  const list = $('#list'); list.innerHTML = '';
  if (!items.length) { list.innerHTML = '<div class="empty">No deadlines yet. Try: “HUX AI closes 25 December”.</div>'; return; }
  const groups = [['Overdue', (i) => urgency(i, now).level === 'overdue' && i.status !== 'done'], ['This week', (i) => ['critical', 'soon'].includes(urgency(i, now).level) && i.status !== 'done' && urgency(i, now).days <= 6],
    ['Later', (i) => i.status !== 'done' && !['overdue'].includes(urgency(i, now).level) && urgency(i, now).days > 6], ['Done', (i) => i.status === 'done']];
  for (const [title, test] of groups) {
    const g = sortByDue(items.filter(test)); if (!g.length) continue;
    const h = document.createElement('div'); h.className = 'group'; h.textContent = `${title} · ${g.length}`; list.append(h);
    g.forEach((it) => list.append(itemRow(it, now)));
  }
}

// ---------- exports ----------
function doIcs() {
  const open = store.items.filter((i) => i.status !== 'done');
  if (!open.length) { toast('Nothing to export yet'); return; }
  download('kedu-deadlines.ics', buildIcs(store.items, { leadDays: store.settings.leadDays, now: getNow() }), 'text/calendar');
  toast(`Exported ${open.length} ${open.length === 1 ? 'deadline' : 'deadlines'} with reminders`);
}
function digestText() {
  const now = getNow(); const open = sortByDue(store.items.filter((i) => i.status !== 'done'));
  if (!open.length) return 'No open deadlines.';
  return ['*My deadlines (Kedu)*', ...open.map((i) => `• ${i.name} - ${i.role === 'event' ? 'event' : 'last date'} ${shortDate(fromYmd(i.date))} (${countdown(fromYmd(i.date), now)})`)].join('\n');
}
$('#exIcs').addEventListener('click', doIcs);
$('#exCsv').addEventListener('click', () => { download('kedu-deadlines.csv', toCsv(store.items), 'text/csv'); });
$('#exJson').addEventListener('click', () => { download('kedu-backup.json', store.exportJson(), 'application/json'); });
$('#exWa').addEventListener('click', () => { window.open(`https://wa.me/?text=${encodeURIComponent(digestText())}`, '_blank', 'noopener'); });
$('#imJson').addEventListener('change', async (ev) => {
  const f = ev.target.files[0]; if (!f) return;
  try { const n = store.importJson(await f.text()); render(); toast(`Restored ${n} items`); } catch (e) { toast('That file is not a Kedu backup'); }
  ev.target.value = '';
});

// ---------- settings ----------
$('#lang').value = store.settings.lang; $('#lead').value = String(store.settings.leadDays); $('#speakToggle').checked = store.settings.speak;
$('#lang').addEventListener('change', (e) => { store.setSettings({ lang: e.target.value }); if (listener) listener.setLang(e.target.value); });
$('#lead').addEventListener('change', (e) => store.setSettings({ leadDays: Number(e.target.value) }));
$('#speakToggle').addEventListener('change', (e) => { store.setSettings({ speak: e.target.checked }); if (!e.target.checked) stopSpeaking(); });

// ---------- microphone ----------
const sup = speechSupport();
let listener = null;
const mic = $('#mic');
if (sup.stt) {
  listener = makeListener({
    lang: store.settings.lang,
    onInterim: (t) => { $('#interim').textContent = t; },
    onFinal: (t) => handle(t, true),
    onState: (s) => { mic.classList.toggle('on', s === 'listening'); mic.setAttribute('aria-label', s === 'listening' ? 'Stop listening' : 'Start talking'); if (s !== 'listening') $('#interim').textContent = ''; },
    onError: (e) => {
      const msg = { 'not-allowed': 'The microphone is blocked. Allow it in the address bar, or type instead.', 'no-speech': 'I did not hear anything. Try again.', 'network': 'Speech recognition needs a network connection in this browser.', 'language-not-supported': 'This browser cannot recognise that language. Type instead.', 'audio-capture': 'No microphone found.' }[e] || `Speech error: ${e}`;
      toast(msg);
    },
  });
  mic.addEventListener('click', () => { stopSpeaking(); listener.listening ? listener.stop() : listener.start(); });
  $('#supportHint').textContent = 'Voice works in Chrome and Edge. Everything also works by typing.';
} else {
  mic.disabled = true; mic.title = 'This browser has no speech recognition';
  $('#supportHint').textContent = 'This browser does not support speech recognition (try Chrome or Edge). You can type instead; everything else works.';
}
$('#composer').addEventListener('submit', (e) => { e.preventDefault(); handle($('#text').value, false); });

// ---------- tabs ----------
document.querySelectorAll('.tabs [role=tab]').forEach((b) => b.addEventListener('click', () => {
  document.querySelectorAll('.tabs [role=tab]').forEach((x) => x.setAttribute('aria-selected', String(x === b)));
  document.querySelectorAll('.panel').forEach((p) => { p.hidden = p.id !== `panel-${b.dataset.tab}`; });
}));

// ---------- reliability lab ----------
$('#labN').textContent = SUITE.length;
$('#noise').addEventListener('input', (e) => { $('#noiseOut').textContent = `${Math.round(e.target.value * 100)}%`; });
function drawLab() {
  const noise = Number($('#noise').value); const r = runLab({ noise });
  $('#labSummary').innerHTML = `<div class="stat"><b>${Math.round(r.accuracy * 100)}%</b>items fully right</div><div class="stat"><b>${r.right}/${r.total}</b>items</div><div class="stat"><b>${r.misses.length}</b>sentences with a miss</div>`;
  $('#labTable').innerHTML = `<table><thead><tr><th></th><th>You said</th><th>Kedu heard</th><th>What went wrong</th></tr></thead><tbody>${r.rows.map((x) => `<tr><td class="${x.notes.length ? 'bad' : 'ok'}">${x.notes.length ? '✕' : '✓'}</td><td>${esc(x.say)}</td><td>${esc(x.heard)}</td><td>${esc(x.notes.join('; ') || '')}</td></tr>`).join('')}</tbody></table>`;
}
$('#runLab').addEventListener('click', drawLab);

// ---------- test session ----------
function sessMarkdown() {
  if (!sess && !store.sessions.length) return 'No session recorded yet.';
  const s = sess || store.sessions[store.sessions.length - 1];
  const wrong = s.turns.filter((t) => t.wrong);
  return [`# Kedu test session`, ``, `- Tester: ${s.tester || '(not named)'}`, `- Started: ${s.startedAt}`, `- Ended: ${s.endedAt || '(still running)'}`, `- Turns: ${s.turns.length} (${s.turns.filter((t) => t.who === 'you').length} from tester, ${s.turns.filter((t) => t.voice).length} by voice)`, `- Marked wrong: ${wrong.length}`, ``,
    `## Tester's own words afterwards`, ``, s.comment ? s.comment : '(none written)', ``, `## Turns`, ``, ...s.turns.map((t) => `- ${t.t.slice(11, 19)} **${t.who === 'you' ? 'Tester' : 'Kedu'}**${t.voice ? ' (voice)' : ''}: ${t.text.replace(/\n/g, ' ')}${t.wrong ? '  ← MARKED WRONG' : ''}`), ``, `## Failure log`, ``, ...(wrong.length ? wrong.map((t) => `- ${t.t.slice(11, 19)}: Kedu said "${t.text}" and the tester said it was wrong. What was actually wrong: ____`) : ['(nothing marked wrong)'])].join('\n');
}
function drawSession() {
  const s = sess || store.sessions[store.sessions.length - 1];
  $('#sessStatus').textContent = sess ? `Session running for ${sess.tester || 'tester'}. Switch to the Talk tab and hand over the device.` : s ? `Last session: ${s.tester || 'tester'}, ${s.turns.length} turns.` : 'No session yet.';
  $('#sessStart').disabled = !!sess; $('#sessEnd').disabled = !sess;
  $('#sessTurns').innerHTML = s ? s.turns.map((t) => `<div class="turn ${t.wrong ? 'wrong' : ''}"><b>${t.who === 'you' ? 'Tester' : 'Kedu'}</b> ${esc(t.t.slice(11, 19))}${t.voice ? ' 🎙' : ''}: ${esc(t.text)}${t.wrong ? ' <b>← wrong</b>' : ''}</div>`).join('') : '';
}
function markWrong(id, btn) { const t = sess && sess.turns.find((x) => x.id === id); if (t) { t.wrong = !t.wrong; btn.textContent = t.wrong ? 'Marked wrong ✓' : 'That’s wrong'; drawSession(); } }
$('#sessStart').addEventListener('click', () => { sess = { tester: $('#testerName').value.trim(), startedAt: new Date().toISOString(), turns: [], comment: '' }; dstate = initialState(); $('#log').innerHTML = ''; addMsg('kedu', 'Hi, I am Kedu. Tell me a deadline the way you would tell a friend, for example: “HUX AI registration closes 25 December”.'); drawSession(); toast('Session started. Open the Talk tab.'); });
$('#sessEnd').addEventListener('click', () => { sess.endedAt = new Date().toISOString(); sess.comment = $('#sessComment').value; store.addSession(sess); const done = sess; sess = null; drawSession(); toast('Session saved'); });
$('#sessComment').addEventListener('input', (e) => { if (sess) sess.comment = e.target.value; });
$('#sessDl').addEventListener('click', () => { if (sess) sess.comment = $('#sessComment').value; download('kedu-test-session.md', sessMarkdown(), 'text/markdown'); });
$('#sessJson').addEventListener('click', () => { download('kedu-test-session.json', JSON.stringify(sess || store.sessions[store.sessions.length - 1] || {}, null, 2), 'application/json'); });

// ---------- start ----------
addMsg('kedu', 'Hi, I am Kedu. Tell me a deadline the way you would tell a friend, for example: “HUX AI registration closes 25 December”. Say “help” to see what else I can do.');
renderChips(['Help', 'What is due this week?']);
render(); drawSession(); drawLab();
window.__kedu = { handle, store, getState: () => dstate };

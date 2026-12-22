// lab.js - the Reliability Lab. Runs a fixed list of spoken sentences through the parser, with and without
// "speech recognition noise", and reports what it got right and what it missed. Misses are shown, not hidden.
import { extractItems } from './parser.js';
import { toYmd } from './dates.js';

// expected: list of {name (must be contained, lowercase), date (YYYY-MM-DD), role ('deadline'|'event'|null = "should ask")}
// "now" for the suite is fixed so the answers never change: Monday 21 Dec 2026.
export const LAB_NOW = () => new Date(2026, 11, 21, 12, 0);
export const SUITE = [
  { say: 'HUX AI registration closes 25 December', exp: [{ name: 'hux', date: '2026-12-25', role: 'deadline' }] },
  { say: 'Zoho hackathon last date 3 January', exp: [{ name: 'zoho', date: '2027-01-03', role: 'deadline' }] },
  { say: 'IBM SkillsBuild deadline 31 Dec', exp: [{ name: 'ibm', date: '2026-12-31', role: 'deadline' }] },
  { say: 'Unleash LLM hackathon on 30 december', exp: [{ name: 'unleash', date: '2026-12-30', role: null }] },
  { say: 'Infosys exam is on 25 January', exp: [{ name: 'infosys', date: '2027-01-25', role: 'event' }] },
  { say: 'TCS interview tomorrow', exp: [{ name: 'tcs', date: '2026-12-22', role: 'event' }] },
  { say: 'Aspire Leaders Program apply by 10 January', exp: [{ name: 'aspire', date: '2027-01-10', role: 'deadline' }] },
  { say: 'submit the Codework task by friday', exp: [{ name: 'codework', date: '2026-12-25', role: 'deadline' }] },
  { say: 'GATE mock test next friday', exp: [{ name: 'gate', date: '2027-01-01', role: 'event' }] },
  { say: 'Amazon online assessment in three days', exp: [{ name: 'amazon', date: '2026-12-24', role: 'event' }] },
  { say: 'BlueDot application closes in two weeks', exp: [{ name: 'bluedot', date: '2027-01-04', role: 'deadline' }] },
  { say: 'NASA hackathon registration last date 25/12/2026', exp: [{ name: 'nasa', date: '2026-12-25', role: 'deadline' }] },
  { say: 'Google scholarship deadline 5 jan at 5 pm', exp: [{ name: 'google', date: '2027-01-05', role: 'deadline' }] },
  { say: 'naalaikku Zoho interview', exp: [{ name: 'zoho', date: '2026-12-22', role: 'event' }] },
  { say: 'HUX deadline 25 Dec, Zoho hackathon 3 Jan', exp: [{ name: 'hux', date: '2026-12-25', role: 'deadline' }, { name: 'zoho', date: '2027-01-03', role: null }] },
  { say: 'Meta fellowship webinar on January 12th', exp: [{ name: 'meta', date: '2027-01-12', role: 'event' }] },
  { say: 'Kreyato round 2 submission due 28 december', exp: [{ name: 'kreyato', date: '2026-12-28', role: 'deadline' }] },
  { say: 'MLH fellowship applications close twelfth of january', exp: [{ name: 'mlh', date: '2027-01-12', role: 'deadline' }] },
  { say: 'Paytm hackathon final round 15 jan', exp: [{ name: 'paytm', date: '2027-01-15', role: 'event' }] },
  { say: 'Doodleblue drive registration ends end of month', exp: [{ name: 'doodleblue', date: '2026-12-31', role: 'deadline' }] },
  // Harder sentences. These are here on purpose: they show where rule-based parsing is weak.
  { say: 'Razorpay buildathon closes the week after next friday', exp: [{ name: 'razorpay', date: '2027-01-08', role: 'deadline' }] },
  { say: 'Adobe hackathon submission at midnight on 28 dec', exp: [{ name: 'adobe', date: '2026-12-28', role: 'deadline' }] },
  { say: 'InAmigos task one is due the day after tomorrow', exp: [{ name: 'inamigos', date: '2026-12-23', role: 'deadline' }] },
  { say: 'IIT Madras course starts on the first of february', exp: [{ name: 'iit madras', date: '2027-02-01', role: 'event' }] },
];

// ---- ASR noise: mistakes real speech recognisers make ----
function rng(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
const HOMOPHONES = [[/\b4\b/g, 'for'], [/\bfor\b/g, '4'], [/\bto\b/g, '2'], [/\bjan\b/g, 'jaan'], [/\bdec\b/g, 'deck'], [/\bdecember\b/g, 'december'], [/\bclose\b/g, 'clothes'], [/\bnext\b/g, 'nex'], [/\bfriday\b/g, 'fry day']];
export function addNoise(text, level, seed = 1) {
  if (level <= 0) return text;
  const r = rng(seed);
  let words = text.split(' ');
  // 1) drop filler/short words
  words = words.filter((w) => !(w.length <= 3 && r() < level * 0.5));
  // 2) swap a few homophones
  let t = words.join(' ');
  for (const [re, to] of HOMOPHONES) if (r() < level) t = t.replace(re, to);
  // 3) numbers spoken as digits stay, but "25 december" can come as "twenty five december" or "25th december"
  if (r() < level) t = t.replace(/\b(\d{1,2})\b(?=\s+(?:dec|jan|december|january))/i, (m, d) => ({ 25: 'twenty five', 31: 'thirty first', 3: 'third', 30: 'thirty' }[d] || d));
  // 4) all lowercase and no punctuation (recognisers usually give that)
  return t.toLowerCase().replace(/[,.]/g, '');
}

export function score(utterance, exp, now = LAB_NOW()) {
  const { items } = extractItems(utterance, now);
  const notes = [];
  let right = 0;
  for (const e of exp) {
    const hit = items.find((i) => i.name && i.name.toLowerCase().includes(e.name));
    if (!hit) { notes.push(`missed "${e.name}"`); continue; }
    const dateOk = hit.date && toYmd(hit.date) === e.date;
    const roleOk = e.role === null ? true : hit.role === e.role || hit.role === null; // asking a question counts as safe
    if (!dateOk) notes.push(`wrong date for "${e.name}": got ${hit.date ? toYmd(hit.date) : 'none'}, wanted ${e.date}`);
    else if (!roleOk) notes.push(`wrong role for "${e.name}": got ${hit.role}`);
    else right++;
  }
  return { right, total: exp.length, notes, got: items.map((i) => ({ name: i.name, date: i.date ? toYmd(i.date) : null, role: i.role })) };
}

export function runLab({ noise = 0, seed = 7, now = LAB_NOW() } = {}) {
  const rows = SUITE.map((c, k) => {
    const heard = addNoise(c.say, noise, seed + k);
    const s = score(heard, c.exp, now);
    return { say: c.say, heard, ...s };
  });
  const total = rows.reduce((a, r) => a + r.total, 0);
  const right = rows.reduce((a, r) => a + r.right, 0);
  return { noise, total, right, accuracy: total ? right / total : 0, rows, misses: rows.filter((r) => r.notes.length) };
}

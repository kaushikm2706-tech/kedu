// dates.js - turns spoken date and time words into real dates.
// Everything here is a pure function: same input, same output, no clock reads.
// "now" is always passed in, so tests can pretend it is any day they like.
//
// A "civil date" is just a local calendar day written 'YYYY-MM-DD'. No time zones until export.

const L = '(?<![\\p{L}\\p{M}\\p{N}])'; // "not preceded by a letter or digit" (works for Tamil too)
const R = '(?![\\p{L}\\p{M}\\p{N}])'; //  "not followed by a letter or digit"

export const MONTHS = {
  january: 1, jan: 1, 'ஜனவரி': 1,
  february: 2, feb: 2, 'பிப்ரவரி': 2,
  march: 3, mar: 3, 'மார்ச்': 3,
  april: 4, apr: 4, 'ஏப்ரல்': 4,
  may: 5, 'மே': 5,
  june: 6, jun: 6, 'ஜூன்': 6,
  july: 7, jul: 7, 'ஜூலை': 7,
  august: 8, aug: 8, 'ஆகஸ்ட்': 8,
  september: 9, sept: 9, sep: 9, 'செப்டம்பர்': 9,
  october: 10, oct: 10, 'அக்டோபர்': 10,
  november: 11, nov: 11, 'நவம்பர்': 11,
  december: 12, dec: 12, 'டிசம்பர்': 12,
};
export const MONTH_NAMES = ['', 'January', 'February', 'March', 'April', 'May', 'June', 'July',
  'August', 'September', 'October', 'November', 'December'];
export const WEEKDAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const WEEKDAYS = {
  sunday: 0, sun: 0, monday: 1, mon: 1, tuesday: 2, tue: 2, tues: 2, wednesday: 3, wed: 3,
  thursday: 4, thu: 4, thur: 4, thurs: 4, friday: 5, fri: 5, saturday: 6, sat: 6,
};

const MONTH_ALT = Object.keys(MONTHS).sort((a, b) => b.length - a.length).join('|');
const WEEKDAY_ALT = Object.keys(WEEKDAYS).sort((a, b) => b.length - a.length).join('|');

// ---------- civil date helpers ----------
export const pad = (n) => String(n).padStart(2, '0');
export const toYmd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export function fromYmd(s) {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
}
export function addDays(date, n) {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  d.setDate(d.getDate() + n);
  return d;
}
export function startOfDay(date) { return new Date(date.getFullYear(), date.getMonth(), date.getDate()); }
// whole calendar days from a to b (b later => positive). Uses UTC so daylight saving cannot skew it.
export function daysBetween(a, b) {
  const ua = Date.UTC(a.getFullYear(), a.getMonth(), a.getDate());
  const ub = Date.UTC(b.getFullYear(), b.getMonth(), b.getDate());
  return Math.round((ub - ua) / 86400000);
}
export function validCivil(y, m, d) {
  const t = new Date(y, m - 1, d);
  return t.getFullYear() === y && t.getMonth() === m - 1 && t.getDate() === d;
}
export function humanDate(date, withWeekday = true) {
  const base = `${date.getDate()} ${MONTH_NAMES[date.getMonth() + 1]} ${date.getFullYear()}`;
  return withWeekday ? `${WEEKDAY_NAMES[date.getDay()]}, ${base}` : base;
}
export function shortDate(date) {
  return `${date.getDate()} ${MONTH_NAMES[date.getMonth() + 1].slice(0, 3)}`;
}

// ---------- number words ("twenty fifth" -> 25) ----------
const UNITS = { zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9,
  ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17,
  eighteen: 18, nineteen: 19 };
const TENS = { twenty: 20, thirty: 30 };
const ORD_UNITS = { first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, seventh: 7, eighth: 8,
  ninth: 9, tenth: 10, eleventh: 11, twelfth: 12, thirteenth: 13, fourteenth: 14, fifteenth: 15,
  sixteenth: 16, seventeenth: 17, eighteenth: 18, nineteenth: 19, twentieth: 20, thirtieth: 30 };
const ORD_TENS_UNITS = { first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, seventh: 7,
  eighth: 8, ninth: 9 };
const MONTH_WORDS = new Set(Object.keys(MONTHS));

// Speech engines sometimes write numbers as words ("twenty fifth of december", "in three days", "five pm").
// We convert a number word only when the neighbours prove it is part of a date or time, so names such as
// "Round one" or "Second Sight Labs" are left alone.
const NEXT_TIME = new Set(['pm', 'am', 'p.m.', 'a.m.']);
const NEXT_SPAN = new Set(['day', 'days', 'week', 'weeks']);
function dateContext(prv, nxt) {
  return MONTH_WORDS.has(nxt) || MONTH_WORDS.has(prv) || nxt === 'of' || NEXT_TIME.has(nxt) ||
    (prv === 'in' && NEXT_SPAN.has(nxt));
}
export function normalizeNumberWords(text) {
  const toks = text.replace(/(?<=[a-z])-(?=[a-z])/gi, ' ').split(/\s+/).filter(Boolean);
  const clean = (t) => (t || '').toLowerCase().replace(/[.,]$/, '');
  const out = [];
  for (let i = 0; i < toks.length; i++) {
    const t = clean(toks[i]);
    const n1 = clean(toks[i + 1]); const n2 = clean(toks[i + 2]); const prv = clean(toks[i - 1]);
    // compound: "twenty five", "twenty fifth"
    if (t in TENS && (n1 in ORD_TENS_UNITS || (n1 in UNITS && UNITS[n1] >= 1 && UNITS[n1] <= 9))) {
      if (dateContext(prv, n2)) {
        out.push(String(TENS[t] + (n1 in ORD_TENS_UNITS ? ORD_TENS_UNITS[n1] : UNITS[n1]))); i++; continue;
      }
    }
    const value = t in ORD_UNITS ? ORD_UNITS[t] : t in TENS ? TENS[t] : t in UNITS ? UNITS[t] : null;
    if (value !== null && dateContext(prv, n1)) { out.push(String(value)); continue; }
    out.push(toks[i]);
  }
  return out.join(' ');
}

// ---------- time of day ----------
// Returns {h, m, text} and the matched text, or null. Looks for "5 pm", "5:30 pm", "17:00", "11.59 pm", "noon", "midnight".
export function parseTime(raw) {
  const text = raw.toLowerCase();
  let m;
  if ((m = new RegExp(`${L}(\\d{1,2})(?:[:.](\\d{2}))?\\s*(a\\.?m\\.?|p\\.?m\\.?)${R}`, 'iu').exec(text))) {
    let h = Number(m[1]); const min = Number(m[2] || 0); const pm = m[3].startsWith('p');
    if (h > 12 || min > 59 || h === 0) return null;
    if (pm && h < 12) h += 12;
    if (!pm && h === 12) h = 0;
    return { h, m: min, match: m[0], index: m.index };
  }
  if ((m = new RegExp(`${L}([01]?\\d|2[0-3]):([0-5]\\d)${R}`, 'u').exec(text))) {
    return { h: Number(m[1]), m: Number(m[2]), match: m[0], index: m.index };
  }
  if ((m = new RegExp(`${L}(midnight|noon|midday)${R}`, 'u').exec(text))) {
    // Midnight on a deadline almost always means the end of that day, so we use 23:59 (logged as a known ambiguity).
    return m[1] === 'midnight' ? { h: 23, m: 59, match: m[0], index: m.index, midnight: true }
      : { h: 12, m: 0, match: m[0], index: m.index };
  }
  return null;
}

// ---------- dates ----------
// Returns {date, match, index, relative, inferredYear} | {invalid:true, match} | null
export function parseDate(raw, now = new Date()) {
  const text = normalizeNumberWords(raw).toLowerCase();
  const today = startOfDay(now);
  let m;
  const done = (date, match, extra = {}) => ({ date, match, index: text.indexOf(match), ...extra });

  // ISO 2026-12-25
  if ((m = new RegExp(`${L}(\\d{4})-(\\d{1,2})-(\\d{1,2})${R}`, 'u').exec(text))) {
    const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
    return validCivil(y, mo, d) ? done(new Date(y, mo - 1, d), m[0]) : { invalid: true, match: m[0] };
  }
  // 25/12/2026, 25-12-26, 25.12 (India: day first)
  if ((m = new RegExp(`${L}(\\d{1,2})[/\\-.](\\d{1,2})(?:[/\\-.](\\d{2,4}))?${R}`, 'u').exec(text))) {
    const d = Number(m[1]); const mo = Number(m[2]);
    let y = m[3] ? Number(m[3]) : null; let inferred = false;
    if (y !== null && y < 100) y += 2000;
    if (y === null) { y = today.getFullYear(); inferred = true; }
    if (!validCivil(y, mo, d)) return { invalid: true, match: m[0] };
    let date = new Date(y, mo - 1, d);
    if (inferred && date < today) date = new Date(y + 1, mo - 1, d);
    return done(date, m[0], { inferredYear: inferred });
  }
  // 25 december [2026] / 25th of dec
  const dm = new RegExp(`${L}(\\d{1,2})(?:st|nd|rd|th)?\\s*(?:of\\s+)?(${MONTH_ALT})(?:\\s*,?\\s*(\\d{4}))?${R}`, 'iu');
  // december 25 [2026] / dec 25th
  const md = new RegExp(`${L}(${MONTH_ALT})\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:\\s*,?\\s*(\\d{4}))?${R}`, 'iu');
  let d, mo, y, match;
  if ((m = dm.exec(text))) { d = Number(m[1]); mo = MONTHS[m[2]]; y = m[3] ? Number(m[3]) : null; match = m[0]; }
  else if ((m = md.exec(text))) { mo = MONTHS[m[1]]; d = Number(m[2]); y = m[3] ? Number(m[3]) : null; match = m[0]; }
  if (match) {
    let inferred = false;
    if (y === null) { y = today.getFullYear(); inferred = true; }
    if (!validCivil(y, mo, d)) return { invalid: true, match };
    let date = new Date(y, mo - 1, d);
    if (inferred && date < today) date = new Date(y + 1, mo - 1, d);
    return done(date, match, { inferredYear: inferred });
  }

  // relative words (English, Tanglish, Tamil script)
  const rel = [
    [`${L}(day after tomorrow|naalai marunaal|நாளை மறுநாள்)${R}`, () => addDays(today, 2)],
    [`${L}(tomorrow|tmrw|naalaikku|naalaiku|naalai|nalaikku|நாளை|நாளைக்கு)${R}`, () => addDays(today, 1)],
    [`${L}(today|tonight|inniku|innaikku|indru|இன்று|இன்னைக்கு)${R}`, () => today],
    [`${L}in\\s+(\\d{1,3})\\s+(day|days|week|weeks)${R}`, (mm) => addDays(today, Number(mm[1]) * (mm[2].startsWith('w') ? 7 : 1))],
    [`${L}(end of (?:the |this )?month)${R}`, () => new Date(today.getFullYear(), today.getMonth() + 1, 0)],
    [`${L}(end of (?:the |this )?week)${R}`, () => addDays(today, (7 - today.getDay()) % 7)],
    [`${L}(next week)${R}`, () => addDays(today, 7 - ((today.getDay() + 6) % 7))], // Monday of next week
  ];
  for (const [src, fn] of rel) {
    if ((m = new RegExp(src, 'iu').exec(text))) return done(fn(m), m[0], { relative: true });
  }
  // weekdays: "friday", "this friday", "next friday"
  if ((m = new RegExp(`${L}(?:(this|next|coming)\\s+)?(${WEEKDAY_ALT})${R}`, 'iu').exec(text))) {
    const target = WEEKDAYS[m[2]];
    let delta = (target - today.getDay() + 7) % 7;
    if (delta === 0) delta = 7; // "friday" said on a Friday means next Friday
    if (m[1] === 'next') {
      // "next friday" = the Friday of the following week (Mon-Sun weeks). Known ambiguity, logged in docs/FAILURE_LOG.md.
      const nextMonday = addDays(today, 7 - ((today.getDay() + 6) % 7));
      delta = daysBetween(today, addDays(nextMonday, (target + 6) % 7));
    }
    return done(addDays(today, delta), m[0], { relative: true });
  }
  // "the 25th" (no month): this month if still ahead, otherwise next month
  if ((m = new RegExp(`${L}(?:the\\s+)?(\\d{1,2})(st|nd|rd|th)${R}`, 'iu').exec(text))) {
    const day = Number(m[1]);
    let cand = new Date(today.getFullYear(), today.getMonth(), day);
    if (!validCivil(cand.getFullYear(), cand.getMonth() + 1, day)) return { invalid: true, match: m[0] };
    if (cand < today) cand = new Date(today.getFullYear(), today.getMonth() + 1, day);
    return done(cand, m[0], { relative: true, noMonth: true });
  }
  return null;
}

// Spoken form used by the voice: "Friday, 25 December 2026".
export function speakDate(date) { return humanDate(date, true); }

// "in 4 days", "tomorrow", "today", "3 days ago"
export function countdown(date, now = new Date()) {
  const n = daysBetween(startOfDay(now), startOfDay(date));
  if (n === 0) return 'today';
  if (n === 1) return 'tomorrow';
  if (n === -1) return 'yesterday';
  if (n > 1) return `in ${n} days`;
  return `${-n} days ago`;
}

// parser.js - understands one spoken sentence. No AI model: plain rules you can read and change.
//
// Strategy (so you can explain it): split the sentence into clauses, then in each clause pull out the
// time, then the date, then the role words ("last date to register" vs "event day"), and treat what is
// left as the name of the opportunity.

import { parseDate, parseTime, normalizeNumberWords } from './dates.js';

// ---------- kinds ----------
const KIND_RULES = [
  ['hackathon', /(hackathon|hack ?week|buildathon|codeathon|ideathon|datathon)/i],
  ['internship', /(internship|intern\b|trainee)/i],
  ['fellowship', /(fellowship|fellows?\b|residency)/i],
  ['scholarship', /(scholarship|stipend|grant)/i],
  ['exam', /(exam|examination|test\b|quiz|assessment|screening)/i],
  ['interview', /(interview|gd\b|group discussion)/i],
  ['course', /(course|certification|certificate|bootcamp|training|nptel|cohort)/i],
  ['event', /(webinar|workshop|conference|summit|meetup|session|talk|fest)/i],
  ['contest', /(contest|competition|challenge|olympiad|ctf|sprint)/i],
  ['application', /(application|apply|admission|program(me)?)/i],
];
export function detectKind(text) {
  for (const [kind, re] of KIND_RULES) if (re.test(text)) return kind;
  return 'other';
}

// ---------- role: is this date a deadline or an event day? ----------
const DEADLINE_RE = /(deadline|dead line|last date|last day|closes|closing|close on|closed by|ends?|registrations?|register|apply|applications?|submit|submission|due|before|kadaisi|kadaisi naal|கடைசி|பதிவு)/i;
const EVENT_RE = /(starts?|begins?|held|conducted|happening|exam|test|interview|webinar|workshop|session|round|finale|final|results?|announced|kick ?off|event day|event)/i;
export function detectRole(text, kind) {
  const d = DEADLINE_RE.test(text); const e = EVENT_RE.test(text);
  if (d && !e) return 'deadline';
  if (e && !d) return 'event';
  if (!d && !e && ['exam', 'interview'].includes(kind)) return 'event';
  return null; // unknown: the dialogue will ask
}

// ---------- name cleanup ----------
const STOP = new Set(('the a an is are was will be on by at for of to my i me we have has had there it its and also then ' +
  'please add set remind about last date day deadline dead line closes closing close closed ends end registration registrations ' +
  'register apply application applications submit submission due before starts start begins held conducted happening ' +
  'event new another one this that um uh okay ok so like just only from in with kadaisi naal results result announced ' +
  'where which what when they them their asked ask pay paying fee fees money told said கடைசி தேதி பதிவு நாள்').split(' '));
const KEEP_IN_NAME = /(hackathon|internship|fellowship|scholarship|exam|test|quiz|interview|course|webinar|workshop|contest|challenge)/i;

export function cleanName(text) {
  const words = text.replace(/[^\p{L}\p{M}\p{N}\s.&'+#-]/gu, ' ').split(/\s+/).filter(Boolean);
  const kept = words.filter((w) => !STOP.has(w.toLowerCase()) || KEEP_IN_NAME.test(w));
  let name = kept.join(' ').trim();
  name = name.replace(/^[-.&'+#]+|[-.&'+#]+$/g, '').trim();
  return name ? name.charAt(0).toUpperCase() + name.slice(1) : '';
}

// ---------- scam / red flag scan ----------
const FLAG_RULES = [
  ['fee', /(?<!no\s)(?<!zero\s)(?<!without\s)(registration fee|application fee|processing fee|training fee|security deposit|refundable deposit|\bfees?\b|\bdeposit\b|pay (?:rs|inr|₹)|asked (?:me )?to pay|need to pay|have to pay|pay first|pay money)/i,
    'They asked for money. Real internships and jobs rarely charge candidates. Check the company page and LinkedIn before paying anything.'],
  ['chat_only', /(only (?:on|via|through) (?:whatsapp|telegram)|whatsapp (?:only|number)|telegram (?:only|group))/i,
    'Everything is only on WhatsApp or Telegram. Ask for an email from the company domain.'],
  ['free_mail', /(?:hr|recruiter|recruitment|company|offer|careers?).{0,40}(?:gmail|yahoo|hotmail|outlook)\.com|(?:gmail|yahoo|hotmail)\.com.{0,40}(?:hr|recruiter|offer letter)/i,
    'The company email is a free mail address (gmail, yahoo). Check that the company really uses it.'],
  ['guarantee', /guarantee(?:d)?\s+(?:job|placement|offer|selection|stipend)/i,
    'A guaranteed job or selection is a common scam promise.'],
  ['no_interview', /(?:offer|selected|selection).{0,30}(?:without|no)\s+(?:an\s+)?interview|(?:without|no)\s+interview/i,
    'An offer without any interview is unusual. Verify the company first.'],
  ['id_docs', /(?:send|share|asked|give|upload).{0,25}(?:aadhaar|aadhar|pan card|bank (?:account|details)|otp|password|passport)/i,
    'They asked for ID or bank details. Do not share these before you have verified the company.'],
];
export function scanFlags(text) {
  const t = text.toLowerCase();
  const out = [];
  if (/\b(no|zero)\s+(registration\s+|application\s+)?fees?\b/.test(t) || /\bfree of charge\b/.test(t)) {
    // "no fee" cancels only the fee rule
    return FLAG_RULES.filter(([code, re]) => code !== 'fee' && re.test(text)).map(([code, , advice]) => ({ code, advice }));
  }
  for (const [code, re, advice] of FLAG_RULES) if (re.test(text)) out.push({ code, advice });
  return out;
}

// ---------- extracting opportunities from a sentence ----------
const FILLER_START = /^(?:(?:um+|uh+|okay|ok|so|hey|hi|kedu|please|also|and|then|add|set|note|note down|remind me|remember|i (?:have|got|need)|there(?:'s| is| are)|we have)\s+)+/i;

function splitClauses(text) {
  return text.split(/\s*(?:[,;]|\band\b|\bthen\b|\balso\b|\bplus\b|\bnext one\b|\band then\b)\s*/i).map((s) => s.trim()).filter(Boolean);
}
function removeSpan(text, match) {
  if (!match) return text;
  const i = text.toLowerCase().indexOf(match.toLowerCase());
  return i < 0 ? text : (text.slice(0, i) + ' ' + text.slice(i + match.length)).replace(/\s+/g, ' ').trim();
}

let seq = 0;
export const newId = () => `k${Date.now().toString(36)}${(seq++).toString(36)}`;

// Returns {items: [...], flags: [...], invalid: [..matches]}.
// Speech recognisers often spell acronyms out ("h u x a i") and mishear "closes". Fix both before parsing.
export function cleanSpeech(text) {
  return text
    .replace(/(?<![\p{L}\p{N}])(?:\p{L}\s+){1,}\p{L}(?![\p{L}\p{N}])/gu, (m) => m.replace(/\s+/g, '').toUpperCase())
    .replace(/\b(?:clauses|clothes|clothe|clothing)\b/gi, 'closes');
}

export function extractItems(utterance, now = new Date()) {
  const normalized = normalizeNumberWords(cleanSpeech(utterance)).replace(/^\s+|\s+$/g, '');
  const body = normalized.replace(FILLER_START, '');
  const flagsAll = scanFlags(utterance);
  const clauses = splitClauses(body);
  const items = [];
  const invalid = [];
  let pendingName = null; // a name that was said before its date: "HUX AI, 25 December"

  for (const clause of clauses) {
    let rest = clause;
    const time = parseTime(rest);
    if (time) rest = removeSpan(rest, time.match);
    const dt = parseDate(rest, now);
    if (dt && dt.invalid) { invalid.push(dt.match); rest = removeSpan(rest, dt.match); }
    else if (dt) rest = removeSpan(rest, dt.match);
    const name = cleanName(rest);
    const roleText = clause;
    const kind = detectKind(clause);
    const hasDate = dt && !dt.invalid;

    if (hasDate) {
      let finalName = name;
      if (!finalName && pendingName) { finalName = pendingName; pendingName = null; }
      if (!finalName && items.length) finalName = items[items.length - 1].name; // "... and event on 3 jan"
      const prevKind = items.length ? items[items.length - 1].kind : 'other';
      const k = kind === 'other' && !name ? prevKind : kind;
      items.push({
        id: newId(), name: finalName, kind: k, date: dt.date, time: time ? { h: time.h, m: time.m } : null,
        role: detectRole(roleText, k), inferredYear: !!dt.inferredYear, noMonth: !!dt.noMonth, midnight: !!(time && time.midnight),
        flags: [], source: clause,
      });
    } else if (name) {
      // a name without a date: keep it for the next clause, or create a dateless item at the end
      if (pendingName) items.push({ id: newId(), name: pendingName, kind: detectKind(pendingName), date: null, time: null, role: null, flags: [], source: pendingName });
      pendingName = name;
    }
  }
  if (pendingName) {
    const nm = String(pendingName);
    items.push({ id: newId(), name: nm, kind: detectKind(nm), date: null, time: null, role: detectRole(body, detectKind(nm)), flags: [], source: nm });
  }
  // attach flags to every item from the sentence that raised them (simple and honest: the user said it in this sentence)
  if (flagsAll.length) for (const it of items) it.flags = flagsAll.map((f) => ({ ...f }));
  return { items, flags: flagsAll, invalid };
}

// ---------- short answers ----------
const YES_RE = /^(?:yes|yeah|yep|yup|ya|ok|okay|sure|correct|right|exactly|save|save it|confirm|do it|go ahead|sounds good|sari|saree|aama|aamam|ஆமா|ஆம்|சரி)(?![\p{L}\p{M}])/iu;
const NO_RE = /^(?:no|nope|nah|wrong|not right|incorrect|illa|illai|venda|வேண்டாம்|இல்ல|இல்லை)(?![\p{L}\p{M}])/iu;
export function yesNo(text) {
  const t = text.trim();
  if (YES_RE.test(t)) return 'yes';
  if (NO_RE.test(t)) return 'no';
  return null;
}
// Answer to "is that the last date to register, or the event day?"
export function roleAnswer(text) {
  const t = text.toLowerCase();
  if (/\bboth\b/.test(t)) return 'both';
  const d = DEADLINE_RE.test(t) || /\b(first|1st|register|registration)\b/.test(t);
  const e = EVENT_RE.test(t) || /\b(second|2nd|day of|actual)\b/.test(t);
  if (d && !e) return 'deadline';
  if (e && !d) return 'event';
  return null;
}

// ---------- intents ----------
const rangeOf = (t) => {
  if (/\btomorrow\b/.test(t)) return 'tomorrow';
  if (/\btoday\b|\btonight\b/.test(t)) return 'today';
  if (/\b(this week|next 7 days|coming week|week)\b/.test(t)) return 'week';
  if (/\b(month)\b/.test(t)) return 'month';
  if (/\b(next|first|nearest|urgent)\b/.test(t)) return 'next';
  return 'all';
};
export function classify(utterance) {
  const t = utterance.toLowerCase().trim().replace(/[?.!]+$/g, '');
  if (!t) return { intent: 'empty' };
  if (/^(?:undo|undo that|cancel that|never ?mind|ignore that|scratch that)$/.test(t)) return { intent: 'undo' };
  if (/^(?:help|what can you do|how does this work|how do i use (?:this|you)|commands|examples)$/.test(t)) return { intent: 'help' };
  if (/\b(export|download)\b|calendar file|\.ics|add (?:it )?to (?:my )?(?:google )?calendar/.test(t)) return { intent: 'export' };
  if (/^(?:delete|remove|forget|drop)\s+(?:everything|all)\b/.test(t)) return { intent: 'clear_all' };
  let m;
  if ((m = /^(?:delete|remove|cancel|forget|drop)\s+(?:the\s+)?(.+)$/.exec(t))) return { intent: 'delete', target: m[1] };
  if ((m = /^(?:i (?:have |already )?(?:applied|registered|submitted|completed|finished)(?: to| for| the)?\s+)(.+)$/.exec(t))) return { intent: 'done', target: m[1] };
  if ((m = /^(?:mark\s+)?(?:the\s+)?(.+?)\s+(?:as\s+)?(?:is\s+)?(?:done|completed|finished|submitted|applied|registered)$/.exec(t))) return { intent: 'done', target: m[1] };
  if (/(what(?:'s| is| are)?|show|list|any(?:thing)?|tell me|read|how many|which).*(due|deadline|pending|coming|upcoming|next|left|urgent|opportunit|have i got|do i have)/.test(t) ||
      /^(?:what'?s next|next deadline|my deadlines|list|status|summary|read (?:it )?out)$/.test(t)) {
    return { intent: 'query', range: rangeOf(t) };
  }
  if ((m = /^(?:change|move|reschedule|update|set|make)\s+(?:the\s+)?(.+?)\s+(?:to|for|as)\s+(.+)$/.exec(t))) return { intent: 'edit', target: m[1], rest: m[2] };
  return { intent: 'new' };
}

// ---------- matching a spoken name to a saved one ----------
const tok = (s) => s.toLowerCase().split(/[^\p{L}\p{M}\p{N}]+/u).filter((w) => w && !STOP.has(w));
export function bestMatch(query, items) {
  const q = tok(query);
  if (!q.length || !items.length) return { item: null, ambiguous: [] };
  let best = []; let bestScore = 0;
  for (const it of items) {
    const n = new Set(tok(it.name));
    const hit = q.filter((w) => n.has(w) || [...n].some((x) => x.startsWith(w) || w.startsWith(x))).length;
    const score = hit / q.length;
    if (score > bestScore + 1e-9) { bestScore = score; best = [it]; } else if (Math.abs(score - bestScore) < 1e-9 && score > 0) best.push(it);
  }
  if (bestScore < 0.5) return { item: null, ambiguous: [] };
  return best.length === 1 ? { item: best[0], ambiguous: [] } : { item: null, ambiguous: best };
}

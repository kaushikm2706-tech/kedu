// ics.js - builds a calendar file (.ics) that opens in Google Calendar, Apple Calendar and Outlook.
// Each opportunity becomes one event on its due day, with alarms (VALARM):
//   - one alarm 1 hour before the due time
//   - one alarm at 9:00 AM on each of the N days before (default 5)
// Times are written as "floating" local time (no timezone), so 11:59 PM means 11:59 PM wherever the phone is.

import { fromYmd, pad, addDays } from './dates.js';

const esc = (s) => String(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
const stamp = (d) => `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}T${pad(d.getHours())}${pad(d.getMinutes())}00`;
const utcStamp = (d) => `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`;

// RFC 5545 says lines must be at most 75 bytes; longer lines are folded with CRLF + space.
function fold(line) {
  const enc = new TextEncoder(); const dec = new TextDecoder();
  if (enc.encode(line).length <= 75) return line;
  const out = []; let cur = ''; let curBytes = 0;
  for (const ch of line) {
    const b = enc.encode(ch).length;
    if (curBytes + b > (out.length ? 74 : 75)) { out.push(cur); cur = ''; curBytes = 0; }
    cur += ch; curBytes += b;
  }
  out.push(cur);
  return out.join('\r\n ');
}

export function itemDueDate(it) {
  const d = fromYmd(it.date);
  const [h, m] = it.time ? it.time.split(':').map(Number) : [23, 59];
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), h, m);
}

export function buildIcs(items, { leadDays = 5, now = new Date(), reminderHour = 9 } = {}) {
  const L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Kedu//Deadline voice agent//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'X-WR-CALNAME:Kedu deadlines'];
  for (const it of items.filter((i) => i.status !== 'done')) {
    const due = itemDueDate(it);
    const start = new Date(due.getTime() - 30 * 60000);
    const label = it.role === 'event' ? 'Event' : 'Last date';
    L.push('BEGIN:VEVENT');
    L.push(`UID:${it.id}@kedu.local`);
    L.push(`DTSTAMP:${utcStamp(now)}`);
    L.push(`DTSTART:${stamp(it.time ? due : start)}`);
    L.push(`DTEND:${stamp(it.time ? new Date(due.getTime() + 30 * 60000) : due)}`);
    L.push(`SUMMARY:${esc(`${label}: ${it.name}`)}`);
    L.push(`DESCRIPTION:${esc(`${it.name} (${it.kind}). ${label} ${it.date}${it.time ? ' ' + it.time : ' 11:59 PM'}.${it.flags && it.flags.length ? ' Check first: ' + it.flags.join(', ') + '.' : ''} Added with Kedu.`)}`);
    L.push('TRANSP:TRANSPARENT');
    // 1 hour before
    L.push('BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${esc(`In 1 hour: ${it.name}`)}`, 'TRIGGER:-PT1H', 'END:VALARM');
    // daily reminders at reminderHour on each of the N days before the due day
    for (let n = leadDays; n >= 1; n--) {
      const day = addDays(fromYmd(it.date), -n);
      const at = new Date(day.getFullYear(), day.getMonth(), day.getDate(), reminderHour, 0);
      const minutes = Math.round((due - at) / 60000);
      if (minutes <= 0) continue;
      L.push('BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${esc(`${n} day${n > 1 ? 's' : ''} left: ${it.name}`)}`, `TRIGGER:-PT${minutes}M`, 'END:VALARM');
    }
    L.push('END:VEVENT');
  }
  L.push('END:VCALENDAR');
  return L.map(fold).join('\r\n') + '\r\n';
}

export function googleCalendarLink(it) {
  const due = itemDueDate(it);
  const start = new Date(due.getTime() - 30 * 60000);
  const p = new URLSearchParams({
    action: 'TEMPLATE', text: `${it.role === 'event' ? 'Event' : 'Last date'}: ${it.name}`,
    dates: `${stamp(start)}/${stamp(due)}`, details: `Added with Kedu. ${it.kind}.`,
  });
  return `https://calendar.google.com/calendar/render?${p.toString()}`;
}

export function toCsv(items) {
  const cols = ['name', 'kind', 'role', 'date', 'time', 'status', 'flags'];
  const q = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  return [cols.join(','), ...items.map((i) => cols.map((c) => q(Array.isArray(i[c]) ? i[c].join('|') : i[c])).join(','))].join('\n') + '\n';
}

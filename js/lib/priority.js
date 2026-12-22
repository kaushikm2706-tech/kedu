// priority.js - which deadline should you look at first? Simple, explainable score.
// score = urgency (days left, closer = higher) + a boost for an item that can't be undone (exam, interview) + a boost for flagged items.
import { fromYmd, startOfDay, daysBetween } from './dates.js';

export function urgency(it, now = new Date()) {
  const d = daysBetween(startOfDay(now), fromYmd(it.date));
  if (it.status === 'done') return { level: 'done', days: d };
  if (d < 0) return { level: 'overdue', days: d };
  if (d <= 1) return { level: 'critical', days: d };
  if (d <= 4) return { level: 'soon', days: d };
  if (d <= 14) return { level: 'later', days: d };
  return { level: 'calm', days: d };
}

export function score(it, now = new Date()) {
  const { level, days } = urgency(it, now);
  if (level === 'done') return -1;
  if (level === 'overdue') return 50 + Math.min(-days, 10);
  let s = 100 / (days + 1);
  if (it.kind === 'exam' || it.kind === 'interview') s += 4;
  if (it.role === 'deadline') s += 2;
  return Math.round(s * 10) / 10;
}

export function rank(items, now = new Date()) {
  return [...items].sort((a, b) => score(b, now) - score(a, now));
}

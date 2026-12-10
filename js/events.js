// events.js — expansion des événements récurrents, partagée par Calendrier, Briefing et Accueil.
// Une occurrence est calculée depuis la date d’origine, jamais depuis la précédente : pas de dérive.
import { addDays, formatISODate, startOfWeek, todayStr } from './core.js';

const DAY_MS = 86400000;

function addMonthsClamped(dateStr, months) {
  const [year, month, day] = String(dateStr).slice(0, 10).split('-').map(Number);
  const target = new Date(year, month - 1 + months, 1);
  const lastDay = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
  target.setDate(Math.min(day, lastDay));
  return formatISODate(target);
}

function* occurrences(event) {
  const repeat = event.repeat || 'none';
  if (!event.date) return;
  if (repeat === 'none') { yield event.date; return; }
  if (repeat === 'monthly' || repeat === 'yearly') {
    const step = repeat === 'monthly' ? 1 : 12;
    for (let n = 0; n < 300; n++) yield addMonthsClamped(event.date, n * step);
    return;
  }
  if (repeat === 'weekly' && Array.isArray(event.repeatDays) && event.repeatDays.length) {
    const days = [...new Set(event.repeatDays.map(Number).filter((d) => d >= 0 && d <= 6))];
    let weekStart = startOfWeek(event.date);
    for (let week = 0; week < 400; week++) {
      const inWeek = days.map((day) => addDays(weekStart, (day + 6) % 7)).sort();
      for (const date of inWeek) if (date >= event.date) yield date;
      weekStart = addDays(weekStart, 7);
    }
    return;
  }
  let cursor = event.date;
  for (let n = 0; n < 4000; n++) {
    yield cursor;
    if (repeat === 'daily') cursor = addDays(cursor, 1);
    else if (repeat === 'weekdays') { cursor = addDays(cursor, 1); while ([0, 6].includes(new Date(cursor + 'T12:00:00').getDay())) cursor = addDays(cursor, 1); }
    else if (repeat === 'weekly') cursor = addDays(cursor, 7);
    else break;
  }
}

export function expandEventDates(event, { from = addDays(todayStr(), -120), to = addMonthsClamped(todayStr(), 18), max = 600 } = {}) {
  const dates = [];
  if (!event?.date) return dates;
  for (const date of occurrences(event)) {
    if (date > to) break;
    if (date >= from) dates.push(date);
    if (dates.length >= max) break;
  }
  return dates;
}

export function eventOccurrencesOn(events, date) {
  const out = [];
  for (const event of events || []) {
    if (!event?.date) continue;
    if (expandEventDates(event, { from: date, to: date, max: 1 }).includes(date)) out.push({ ...event, date, occurrence: date !== event.date });
  }
  return out.sort((a, b) => (a.startTime || '99').localeCompare(b.startTime || '99'));
}

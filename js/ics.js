// ics.js — import/export iCalendar RFC 5545 léger : VEVENT + VTODO + VALARM + RRULE + CRLF + folding
import { todayStr, formatISODate } from './core.js';

function pad(n) { return String(n).padStart(2, '0'); }
function esc(s) { return String(s ?? '').replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/,/g, '\\,').replace(/;/g, '\\;'); }
function icsDate(dateStr, time = '', durationMinutes = 0) { // floating local time pour VEVENT simples
  const [y, m, d] = String(dateStr || todayStr()).slice(0, 10).split('-').map(Number); if (!y || !m || !d) return '';
  if (!time) return `${y}${pad(m)}${pad(d)}`; const [hh, mm] = String(time).split(':').map(Number); return `${y}${pad(m)}${pad(d)}T${pad(hh || 0)}${pad(mm || 0)}00`;
}
function icsStamp(iso) { const d = iso ? new Date(iso) : new Date(); if (isNaN(d.getTime())) return stampNow(); return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`; }
function stampNow() { return icsStamp(new Date().toISOString()); }
function icsStampLocalDateTime(iso) { // pour VALARM absolu
  const d = new Date(iso); if (isNaN(d.getTime())) return ''; return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`; }
function fold(line) { let s = String(line); const out = []; while (s.length > 73) { out.push(s.slice(0, 73)); s = ' ' + s.slice(73); } out.push(s); return out.join('\r\n'); }

function rrule(repeat = 'none') { const map = { daily: 'FREQ=DAILY', weekly: 'FREQ=WEEKLY', monthly: 'FREQ=MONTHLY', yearly: 'FREQ=YEARLY', weekdays: 'FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR' }; return map[repeat] || ''; }

function alarm(trigger = '-PT15M', description = 'Rappel') { return ['BEGIN:VALARM', `TRIGGER:${trigger}`, 'ACTION:DISPLAY', `DESCRIPTION:${esc(description)}`, 'END:VALARM']; }

export function buildICS(s) {
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Atlas local//Atlas Calendar 1.0//FR', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'X-WR-CALNAME:Atlas', 'X-WR-TIMEZONE:' + (Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC')];

  // Événements
  for (const e of s.events || []) {
    const date = e.date || todayStr(); const hasTime = !!e.startTime; const start = icsDate(date, e.startTime || ''); const end = hasTime ? icsDate(date, e.endTime || '') : icsDate(date, ''); if (!start) continue;
    lines.push('BEGIN:VEVENT', `UID:atlas-event-${e.id}@local`, `DTSTAMP:${stampNow()}`, `DTSTART${hasTime ? '' : ';VALUE=DATE'}:${start}`);
    if (hasTime) { if (e.endTime) lines.push(`DTEND:${end}`); else lines.push('DURATION:PT30M'); }
    else { // DTEND exclusif pour all-day
      const [y, m, d] = date.split('-').map(Number); const next = new Date(y, m - 1, d + 1); lines.push(`DTEND;VALUE=DATE:${next.getFullYear()}${pad(next.getMonth() + 1)}${pad(next.getDate())}`);
    }
    lines.push(`SUMMARY:${esc(e.title || 'Événement')}`); if (e.description) lines.push(`DESCRIPTION:${esc(e.description)}`); if (e.color) lines.push(`X-APPLE-CALENDAR-COLOR:${e.color}`);
    const r = rrule(e.repeat); if (r) lines.push('RRULE:' + r); lines.push(...alarm('-PT15M', e.title || 'Rappel')); lines.push('END:VEVENT');
  }

  // Tâches + échéances + récurrence
  for (const t of s.tasks || []) {
    const dueDate = t.dueDate || t.scheduledDate || ''; const completed = t.status === 'done';
    lines.push('BEGIN:VTODO', `UID:atlas-task-${t.id}@local`, `DTSTAMP:${stampNow()}`, `SUMMARY:${esc(t.title || 'Tâche')}`, `STATUS:${completed ? 'COMPLETED' : t.blocked ? 'NEEDS-ACTION' : t.status === 'doing' ? 'IN-PROCESS' : 'NEEDS-ACTION'}`);
    if (dueDate) lines.push(`DUE;VALUE=DATE:${icsDate(dueDate)}`); if (t.description) lines.push(`DESCRIPTION:${esc(t.description)}`); if (t.priority === 'urgent' || t.priority === 'high') lines.push('PRIORITY:1'); else if (t.priority === 'medium') lines.push('PRIORITY:5'); else if (t.priority === 'low') lines.push('PRIORITY:9');
    if (t.estimatedMinutes) lines.push(`X-ATLAS-ESTIMATED-MINUTES:${Number(t.estimatedMinutes) || 0}`); const r = rrule(t.repeat); if (r) lines.push('RRULE:' + r); if (completed && t.completedAt) lines.push(`COMPLETED:${icsStamp(t.completedAt)}`, 'PERCENT-COMPLETE:100'); lines.push('END:VTODO');
  }

  // Rappels autonomes + liés (VALARM inclus sur événements ; ici VEVENT déclencheur + VALARM)
  for (const rem of s.reminders || []) {
    if (!rem.enabled || !rem.at) continue; const start = icsStampLocalDateTime(rem.at); if (!start) continue;
    lines.push('BEGIN:VEVENT', `UID:atlas-reminder-${rem.id}@local`, `DTSTAMP:${stampNow()}`, `DTSTART:${start}`, 'DURATION:PT5M', `SUMMARY:${esc(rem.title || 'Rappel')}`); if (rem.message) lines.push(`DESCRIPTION:${esc(rem.message)}`);
    const r = rrule(rem.repeat); if (r) lines.push('RRULE:' + r); lines.push(...alarm('PT0M', rem.title || 'Rappel')); lines.push('END:VEVENT');
  }

  lines.push('END:VCALENDAR'); return lines.filter(Boolean).map(fold).join('\r\n') + '\r\n';
}

// ---------- import ----------
function unfoldICS(text) { return String(text || '').replace(/\r\n?/g, '\n').replace(/\n[ \t]/g, ''); }

function unescapeICS(value) {
  return String(value ?? '')
    .replace(/\\n/gi, '\n').replace(/\\N/g, '\n')
    .replace(/\\,/g, ',').replace(/\\;/g, ';').replace(/\\\\/g, '\\');
}

function parsePropertyLine(line) {
  const idx = line.indexOf(':'); if (idx === -1) return null;
  const left = line.slice(0, idx); const value = line.slice(idx + 1);
  const [name, ...paramParts] = left.split(';'); const params = {};
  for (const part of paramParts) { const eq = part.indexOf('='); if (eq === -1) continue; params[part.slice(0, eq).toUpperCase()] = part.slice(eq + 1).replace(/^"|"$/g, ''); }
  return { name: name.toUpperCase(), params, value };
}

function zonedToLocal(y, mo, d, hh, mm, ss, timeZone) {
  try {
    const target = Date.UTC(Number(y), Number(mo) - 1, Number(d), Number(hh), Number(mm), Number(ss || 0));
    let utc = target;
    const formatter = new Intl.DateTimeFormat('en-US', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false });
    for (let i = 0; i < 4; i++) {
      const parts = Object.fromEntries(formatter.formatToParts(new Date(utc)).map((p) => [p.type, p.value]));
      const wallAtUtc = Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day), Number(parts.hour) % 24, Number(parts.minute), Number(parts.second));
      const diff = target - wallAtUtc;
      utc += diff;
      if (Math.abs(diff) < 1000) break;
    }
    const local = new Date(utc);
    if (isNaN(local.getTime())) return null;
    return { date: `${local.getFullYear()}-${pad(local.getMonth() + 1)}-${pad(local.getDate())}`, time: `${pad(local.getHours())}:${pad(local.getMinutes())}`, dateOnly: false };
  } catch { return null; }
}

function parseICSDate(value, params = {}) {
  const v = String(value || '').trim();
  const m = v.match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/);
  if (!m) return null;
  const [, y, mo, d, hh, mm, ss, z] = m;
  const dateOnly = !hh || String(params.VALUE || '').toUpperCase() === 'DATE';
  if (dateOnly) return { date: `${y}-${mo}-${d}`, time: '', dateOnly: true };
  if (z) {
    // UTC : convertir dans le fuseau local de l’appareil
    const dt = new Date(Date.UTC(Number(y), Number(mo) - 1, Number(d), Number(hh), Number(mm), Number(ss || 0)));
    if (isNaN(dt.getTime())) return null;
    return { date: `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}`, time: `${pad(dt.getHours())}:${pad(dt.getMinutes())}`, dateOnly: false };
  }
  if (params.TZID) {
    const converted = zonedToLocal(y, mo, d, hh, mm, ss, params.TZID);
    if (converted) return converted;
  }
  // Sans fuseau exploitable : heure locale telle quelle.
  return { date: `${y}-${mo}-${d}`, time: `${hh}:${mm}`, dateOnly: false };
}

function parseRRule(value) {
  const out = {};
  for (const part of String(value || '').split(';')) { const eq = part.indexOf('='); if (eq > 0) out[part.slice(0, eq).toUpperCase()] = part.slice(eq + 1); }
  return out;
}

const WEEK_CODE = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
const DAY_MS = 86400000;

function expandOccurrences(startDate, rruleText, exdates, rangeStart, rangeEnd) {
  const start = new Date(startDate + 'T12:00:00');
  if (isNaN(start.getTime())) return [];
  if (!rruleText) return [startDate];
  const rule = parseRRule(rruleText);
  const freq = String(rule.FREQ || '').toUpperCase();
  const interval = Math.max(1, Number(rule.INTERVAL) || 1);
  const count = Number(rule.COUNT) || 0;
  const until = rule.UNTIL ? parseICSDate(rule.UNTIL)?.date || '' : '';
  const byday = (rule.BYDAY || '').split(',').map((x) => x.trim().toUpperCase().slice(-2)).filter((x) => WEEK_CODE.includes(x));
  const weekAnchor = new Date(start); weekAnchor.setDate(start.getDate() - ((start.getDay() + 6) % 7)); // lundi
  const out = []; let cursor = new Date(start); let produced = 0; let guard = 0;
  while (guard++ < 1600) {
    const ds = formatISODate(cursor);
    if (ds > rangeEnd) break;
    if (until && ds > until) break;
    if (count && produced >= count) break;
    const diffDays = Math.round((cursor - start) / DAY_MS);
    let occurs = false;
    if (freq === 'DAILY') occurs = diffDays % interval === 0;
    else if (freq === 'WEEKLY') {
      const weekIndex = Math.floor((cursor - weekAnchor) / (7 * DAY_MS));
      const dayOk = byday.length ? byday.includes(WEEK_CODE[cursor.getDay()]) : cursor.getDay() === start.getDay();
      occurs = dayOk && weekIndex % interval === 0;
    } else if (freq === 'MONTHLY') {
      const months = (cursor.getFullYear() - start.getFullYear()) * 12 + cursor.getMonth() - start.getMonth();
      occurs = cursor.getDate() === start.getDate() && months % interval === 0;
    } else if (freq === 'YEARLY') {
      const years = cursor.getFullYear() - start.getFullYear();
      occurs = cursor.getDate() === start.getDate() && cursor.getMonth() === start.getMonth() && years % interval === 0;
    } else occurs = diffDays === 0;
    if (occurs) {
      produced++;
      if (ds >= rangeStart && !exdates.has(ds)) out.push(ds);
      if (out.length >= 500) break;
    }
    cursor = new Date(cursor.getTime() + DAY_MS);
  }
  return out;
}

/**
 * Lit un calendrier ICS et renvoie des événements prêts pour Atlas.
 * @returns {{ name: string, events: Array, warnings: string[] }}
 */
export function parseICS(text, { rangeStart = todayStr(), rangeEnd = '' } = {}) {
  const lines = unfoldICS(text).split('\n');
  const events = []; const warnings = []; let name = '';
  const end = rangeEnd || (() => { const d = new Date(rangeStart + 'T12:00:00'); d.setMonth(d.getMonth() + 6); return formatISODate(d); })();
  let block = null;
  const flush = () => {
    if (!block) return; const props = block.props; const get = (k) => props[k]?.[0];
    const uid = get('UID')?.value || `ics-${events.length}-${block.index}`;
    const summary = unescapeICS(get('SUMMARY')?.value || 'Événement sans titre');
    const description = unescapeICS(get('DESCRIPTION')?.value || '');
    const location = unescapeICS(get('LOCATION')?.value || '');
    const dtstartProp = get('DTSTART'); if (dtstartProp) {
      const dtstart = parseICSDate(dtstartProp.value, dtstartProp.params);
      if (dtstart) {
        const dtendProp = get('DTEND'); const dtend = dtendProp ? parseICSDate(dtendProp.value, dtendProp.params) : null;
        const exdates = new Set((props.EXDATE || []).flatMap((p) => String(p.value).split(',')).map((v) => parseICSDate(v.trim())?.date).filter(Boolean));
        const occurrences = expandOccurrences(dtstart.date, get('RRULE')?.value, exdates, rangeStart, end);
        for (const date of occurrences) {
          events.push({
            title: summary, date, startTime: dtstart.time || '', endTime: dtend?.time || '',
            description: [description, location ? `Lieu : ${location}` : ''].filter(Boolean).join('\n'),
            externalUid: uid, externalStart: `${date}T${dtstart.time || 'all-day'}`,
            imported: true, repeat: 'none',
          });
        }
      } else warnings.push(`Date illisible pour « ${summary} ».`);
    }
    block = null;
  };
  lines.forEach((line, index) => {
    if (/^BEGIN:VEVENT/i.test(line)) { flush(); block = { props: {}, index }; return; }
    if (/^END:VEVENT/i.test(line)) { flush(); return; }
    if (!block) { if (/^X-WR-CALNAME:/i.test(line)) name = unescapeICS(line.slice(line.indexOf(':') + 1)); return; }
    const prop = parsePropertyLine(line); if (!prop) return;
    (block.props[prop.name] ||= []).push(prop);
  });
  flush();
  const unique = new Map();
  for (const ev of events) unique.set(`${ev.externalUid}@${ev.externalStart}`, ev);
  return { name, events: [...unique.values()].sort((a, b) => (a.date + a.startTime).localeCompare(b.date + b.startTime)), warnings };
}


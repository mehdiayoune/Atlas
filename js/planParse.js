// planParse.js — comprend une phrase de planification en français, sans serveur ni IA distante.
// Ex. « cours de maths mardi 14h pendant 1h toutes les semaines »
import { todayStr, addDays } from './core.js';

const WEEKDAYS = { lundi: 0, mardi: 1, mercredi: 2, jeudi: 3, vendredi: 4, samedi: 5, dimanche: 6 };
const JS_DAYS = { dimanche: 0, lundi: 1, mardi: 2, mercredi: 3, jeudi: 4, vendredi: 5, samedi: 6 };
const MONTHS = { janvier: 1, 'février': 2, fevrier: 2, mars: 3, avril: 4, mai: 5, juin: 6, juillet: 7, 'août': 8, aout: 8, septembre: 9, octobre: 10, novembre: 11, 'décembre': 12, decembre: 12 };
const pad = (n) => String(n).padStart(2, '0');

function nextWeekday(name, from) {
  const target = WEEKDAYS[name];
  if (target == null) return '';
  const d = new Date(from + 'T12:00:00');
  const current = (d.getDay() + 6) % 7;
  let diff = (target - current + 7) % 7;
  if (diff === 0) diff = 7;
  return addDays(from, diff);
}

function addMinutes(time, minutes) {
  const [h, m] = String(time).split(':').map(Number);
  const total = (h * 60 + m + Number(minutes || 0)) % (24 * 60);
  return `${pad(Math.floor(total / 60))}:${pad(total % 60)}`;
}

export function parsePlan(raw, { today = todayStr() } = {}) {
  let text = ` ${String(raw || '').trim()} `;
  const result = { title: '', date: today, startTime: '', endTime: '', repeat: 'none', repeatDays: [], note: '' };

  // Fréquence
  const repeats = [
    [/\b(?:tous les jours|chaque jour|quotidien(?:ne)?)\b/i, 'daily'],
    [/\b(?:toutes les semaines|chaque semaine|hebdomadaire)\b/i, 'weekly'],
    [/\b(?:tous les mois|chaque mois|mensuel(?:le)?)\b/i, 'monthly'],
    [/\b(?:tous les ans|chaque ann[ée]e|annuel(?:le)?)\b/i, 'yearly'],
    [/\b(?:jours ouvr[ée]s|du lundi au vendredi|en semaine)\b/i, 'weekdays'],
  ];
  for (const [re, value] of repeats) { if (re.test(text)) { result.repeat = value; text = text.replace(re, ' '); break; } }

  // Plusieurs jours par semaine : « tous les samedi et dimanche ».
  let dateFound = false;
  const dayWords = [...text.matchAll(/\b(lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche)\b/gi)].map((m) => m[1].toLowerCase());
  const everyWord = /\b(?:tous les|toutes les|chaque)\b/i.test(text);
  if (dayWords.length && (everyWord || dayWords.length >= 2)) {
    result.repeat = 'weekly';
    result.repeatDays = [...new Set(dayWords.map((day) => JS_DAYS[day]))].sort();
    result.date = nextWeekday(dayWords[0], today);
    text = text.replace(/\b(?:tous les|toutes les|chaque)\b/gi, ' ').replace(/\b(?:lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche)\b/gi, ' ');
    dateFound = true;
  }
  if (!dateFound && /\bweek-?end\b/i.test(text)) {
    result.repeat = 'weekly';
    result.repeatDays = [0, 6];
    result.date = nextWeekday('samedi', today);
    text = text.replace(/\bweek-?end\b/gi, ' ');
    dateFound = true;
  }

  // Vacances scolaires : ce n’est pas une règle de récurrence calculable ici, on la garde en note.
  const holidays = text.match(/\bvacances\s+scolaires(?:\s+zone\s+[a-c])?\b/i);
  if (holidays) { result.note = holidays[0].replace(/\s+/g, ' '); text = text.replace(holidays[0], ' '); }

  // Date : aujourd’hui, demain, après-demain, jour de la semaine, 12/12, 12 décembre
  const simpleDates = [
    [/\baujourd['’]hui\b/i, today],
    [/\bapr[eè]s[- ]demain\b/i, addDays(today, 2)],
    [/\bdemain\b/i, addDays(today, 1)],
  ];
  for (const [re, value] of simpleDates) { if (re.test(text)) { result.date = value; text = text.replace(re, ' '); dateFound = true; break; } }
  if (!dateFound) {
    const m = text.match(/\b(lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche)\b/i);
    if (m) { result.date = nextWeekday(m[1].toLowerCase(), today); text = text.replace(m[0], ' '); dateFound = true; }
  }
  if (!dateFound) {
    const m = text.match(/\b(?:le\s+)?(\d{1,2})[\/.](\d{1,2})(?:[\/.](\d{2,4}))?\b/);
    if (m) {
      const year = m[3] ? (m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3])) : Number(today.slice(0, 4));
      result.date = `${year}-${pad(m[2])}-${pad(m[1])}`;
      text = text.replace(m[0], ' '); dateFound = true;
    }
  }
  if (!dateFound) {
    const m = text.match(/\b(?:le\s+)?(\d{1,2})\s+(janvier|f[ée]vrier|mars|avril|mai|juin|juillet|ao[uû]t|septembre|octobre|novembre|d[ée]cembre)\b/i);
    if (m) {
      const month = MONTHS[m[2].toLowerCase()] || 1;
      let year = Number(today.slice(0, 4));
      const candidate = `${year}-${pad(month)}-${pad(m[1])}`;
      if (candidate < today) year++;
      result.date = `${year}-${pad(month)}-${pad(m[1])}`;
      text = text.replace(m[0], ' ');
    }
  }

  // Durée explicite : « pendant 1h30 », « durée 45 min »
  let duration = 0;
  const durationMatch = text.match(/\b(?:pendant|durant|dur[ée]e\s*:?)\s*(\d+)\s*(?:h|heures?)\s*(\d{1,2})?\b/i);
  if (durationMatch) { duration = Number(durationMatch[1]) * 60 + Number(durationMatch[2] || 0); text = text.replace(durationMatch[0], ' '); }
  else {
    const minutesMatch = text.match(/\b(\d+)\s*min(?:utes)?\b/i);
    if (minutesMatch) { duration = Number(minutesMatch[1]); text = text.replace(minutesMatch[0], ' '); }
  }

  // Heure de début : « 14h », « 14h30 », « 14 heures », « à 9:00 »
  const timeMatch = text.match(/\b(?:[àa]\s*)?(\d{1,2})\s*(?:h|heures?|:)\s*(\d{2})?\b/);
  if (timeMatch && Number(timeMatch[1]) <= 23) {
    result.startTime = `${pad(timeMatch[1])}:${pad(timeMatch[2] || 0)}`;
    text = text.replace(timeMatch[0], ' ');
    if (duration) result.endTime = addMinutes(result.startTime, duration);
  }
  if (!result.startTime) {
    if (/\bmidi\b/i.test(text)) { result.startTime = '12:00'; text = text.replace(/\bmidi\b/gi, ' '); }
    else if (/\bminuit\b/i.test(text)) { result.startTime = '00:00'; text = text.replace(/\bminuit\b/gi, ' '); }
    if (result.startTime && duration) result.endTime = addMinutes(result.startTime, duration);
  }

  // Heure de fin explicite : « 14h-16h », « de 9h à 11h »
  if (result.startTime) {
    // « 14h-16h » ou « 10h à 11h » : le \b ne marche pas devant « à », on gère les deux formes.
    const endMatch = text.match(/(?:[-–]\s*|(?:^|\s)[àa]\s*)(\d{1,2})\s*(?:h|:)\s*(\d{2})?\b/);
    if (endMatch) {
      const end = `${pad(endMatch[1])}:${pad(endMatch[2] || 0)}`;
      if (end > result.startTime) result.endTime = end;
      text = text.replace(endMatch[0], ' ');
    }
  }

  // Titre : on retire seulement la consigne de départ, pas les mots du titre.
  result.title = text
    .replace(/^\s*(?:ajoute[rz]?|ajouter|cr[ée]e[rz]?|cr[ée]er|planifie[rz]?|planifier|mets?|mettre)\s+/i, '')
    .replace(/\b(et)\s+\1\b/gi, '$1')
    .replace(/\s+/g, ' ')
    .replace(/(?:\s+(?:et|de|du|des|à|a|le|la|les|pour))+\s*$/i, '')
    .replace(/^[\s,;:–-]+|[\s,;:–-]+$/g, '')
    .trim();

  return result;
}

const DAY_NAMES = ['dim.', 'lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.'];

export function describePlan(plan) {
  const date = plan.date ? new Date(plan.date + 'T12:00:00').toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' }) : '';
  const time = plan.startTime ? `${plan.startTime}${plan.endTime ? `–${plan.endTime}` : ''}` : '';
  const repeat = plan.repeat === 'weekly' && plan.repeatDays?.length
    ? `chaque ${plan.repeatDays.map((day) => DAY_NAMES[day]).join(', ')}`
    : ({ none: '', daily: 'tous les jours', weekdays: 'jours ouvrés', weekly: 'toutes les semaines', monthly: 'tous les mois', yearly: 'tous les ans' }[plan.repeat] || '');
  const note = plan.note ? `${plan.note} (noté, pas planifié)` : '';
  return [plan.title || 'Sans titre', date, time, repeat, note].filter(Boolean).join(' · ');
}

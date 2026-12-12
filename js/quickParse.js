// quickParse.js — saisie rapide naturelle (FR + anglais simples) pour les tâches
import { todayStr, addDays } from './core.js';

const WEEKDAYS = { lundi: 0, mardi: 1, mercredi: 2, jeudi: 3, vendredi: 4, samedi: 5, dimanche: 6, monday: 0, tuesday: 1, wednesday: 2, thursday: 3, friday: 4, saturday: 5, sunday: 6 };

function strip(token) { return token.replace(/[.,;:!?)]+$/g, ''); }
function escapeRegex(s) { return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }

function nextWeekday(name, from = todayStr()) {
  const target = WEEKDAYS[name]; if (target == null) return null;
  const d = new Date(from + 'T12:00:00');
  const current = (d.getDay() + 6) % 7;
  let diff = (target - current + 7) % 7; if (diff === 0) diff = 7;
  return addDays(from, diff);
}

function matchProject(token, projects = []) {
  const name = token.trim().toLowerCase(); if (!name) return null;
  return projects.find((p) => (p.name || '').trim().toLowerCase() === name)
    || projects.find((p) => (p.name || '').trim().toLowerCase().startsWith(name + ' '))
    || projects.find((p) => (p.name || '').trim().toLowerCase().startsWith(name))
    || projects.find((p) => (p.name || '').trim().toLowerCase().includes(name))
    || null;
}

export function parseQuickTask(raw, projects = [], from = todayStr()) {
  let title = String(raw || '');
  const patch = {};

  // Priorité : p1..p4, !urgent, !haute, !haut, !moyenne, !basse, !low, !high, !medium
  const prioPatterns = [
    [/\bp1\b/i, 'urgent'], [/\bp2\b/i, 'high'], [/\bp3\b/i, 'medium'], [/\bp4\b/i, 'low'],
    [/!urgent\b/i, 'urgent'], [/!high\b/i, 'high'], [/!haute?\b/i, 'high'], [/!medium\b/i, 'medium'], [/!moyenne\b/i, 'medium'], [/!low\b/i, 'low'], [/!basse?\b/i, 'low'], [/!important\b/i, 'high'],
  ];
  for (const [re, value] of prioPatterns) { if (re.test(title)) { patch.priority = value; title = title.replace(re, ' '); break; } }

  // Durée estimée : 30m, 45min, 1h, 1h30, 2 h
  // « 30m » ou « 30 min » = durée ; « 2 m » (mètres) n’en est pas une.
  let m = title.match(/\b(\d+)\s*min(?:utes?)?\b/i) || title.match(/\b(\d+)m\b/); if (m) { patch.estimatedMinutes = Number(m[1]); title = title.replace(m[0], ' '); }
  m = title.match(/\b(\d+)\s*h\s*(\d{1,2})\b/i); if (m) { patch.estimatedMinutes = Number(m[1]) * 60 + Number(m[2]); title = title.replace(m[0], ' '); }
  else {
    // « 14h » dans « RDV dentiste demain 14h » est une heure, pas 14 h de durée.
    m = title.match(/\b(\d+)\s*(?:h|heure?s?)\b/i);
    const timeContext = /\b(?:demain|aujourd|hier|midi|minuit|matin|soir|apr[eè]s-midi|rdv|rendez-vous|prochain|ce|à)\b/i.test(title);
    if (m && (!timeContext || /\b(?:pendant|dur[ée]e|durant)\b/i.test(title))) { patch.estimatedMinutes = Number(m[1]) * 60; title = title.replace(m[0], ' '); }
  }

  // Date simple : aujourd'hui / aujourd’hui / today / demain / tomorrow / après-demain / dans N jours / dans N semaines / weekend
  const lowered = title.toLowerCase();
  const simpleDates = [
    [/\baujourd['’]hui\b/i, () => from], [/\btoday\b/i, () => from],
    [/\bapr[eè]s[- ]demain\b/i, () => addDays(from, 2)], [/\bdemain\b/i, () => addDays(from, 1)], [/\btomorrow\b/i, () => addDays(from, 1)],
    [/\b(?:la\s+)?semaine\s+prochaine\b/i, () => addDays(from, 7)], [/\bnext\s+week\b/i, () => addDays(from, 7)],
    [/\bweekend\b/i, () => nextWeekday('samedi', from)], [/\bce\s+weekend\b/i, () => nextWeekday('samedi', from)],
  ];
  let matchedDate = false;
  for (const [re, fn] of simpleDates) { if (re.test(title)) { const d = fn(); if (d) patch.scheduledDate = d; title = title.replace(re, ' '); matchedDate = true; break; } }
  if (!matchedDate) {
    m = title.match(/\bdans\s+(\d+)\s+jours?\b/i); if (m) { patch.scheduledDate = addDays(from, Number(m[1])); title = title.replace(m[0], ' '); matchedDate = true; }
  }
  if (!matchedDate) {
    m = title.match(/\bdans\s+(\d+)\s+semaines?\b/i); if (m) { patch.scheduledDate = addDays(from, Number(m[1]) * 7); title = title.replace(m[0], ' '); matchedDate = true; }
  }
  if (!matchedDate) {
    for (const day of Object.keys(WEEKDAYS)) { const re = new RegExp(`\\b${day}\\b`, 'i'); if (re.test(lowered)) { const d = nextWeekday(day, from); if (d) patch.scheduledDate = d; title = title.replace(re, ' '); matchedDate = true; break; } }
  }

  // Récurrence simple
  const repeatPatterns = [
    [/\b(?:tous\s+les\s+jours|every\s+day|daily)\b/i, 'daily'],
    [/\b(?:jours?\s+ouvr[ée]s?|every\s+weekday|weekdays)\b/i, 'weekdays'],
    [/\b(?:toutes?\s+les\s+semaines?|every\s+week|weekly)\b/i, 'weekly'],
    [/\b(?:tous\s+les\s+mois|every\s+month|monthly)\b/i, 'monthly'],
    [/\b(?:tous\s+les\s+ans|every\s+year|yearly)\b/i, 'yearly'],
  ];
  for (const [re, value] of repeatPatterns) { if (re.test(title)) { patch.repeat = value; title = title.replace(re, ' '); break; } }

  // Un jour
  if (/\b(?:un\s+jour|someday|plus\s+tard)\b/i.test(title)) { patch.someday = true; title = title.replace(/\b(?:un\s+jour|someday|plus\s+tard)\b/i, ' '); }

  // Échéance si le marqueur !due / échéance / deadline / due est présent ou pattern `{...}` (simplifié)
  if (patch.scheduledDate && /\b(?:échéance|echeance|deadline|due|avant)\b/i.test(title)) { patch.dueDate = patch.scheduledDate; title = title.replace(/\b(?:échéance|echeance|deadline|due|avant)\b/i, ' '); }

  // Projet : @Nom, @{Nom du projet}, ou @Nom du projet quand le nom d’un projet existant est reconnu
  m = title.match(/@\{([^}]+)\}/); if (m) { const p = matchProject(m[1], projects); if (p) patch.projectId = p.id; title = title.replace(m[0], ' '); }
  else {
    const namedProject = [...projects].sort((a, b) => (b.name || '').length - (a.name || '').length).find((p) => { const name = (p.name || '').trim(); return name && new RegExp(`@${escapeRegex(name)}(?=\\s|$|[.,;:!?])`, 'i').test(title); });
    if (namedProject) { patch.projectId = namedProject.id; title = title.replace(new RegExp(`@${escapeRegex(namedProject.name.trim())}`, 'i'), ' '); }
    else { m = title.match(/@([\wÀ-ÿ-]+)/u); if (m) { const p = matchProject(m[1], projects); if (p) patch.projectId = p.id; if (p) title = title.replace(m[0], ' '); } }
  }

  // Tags : #tag (ne pas confondre avec projet @)
  const tags = [];
  title = title.replace(/(^|\s)#([\wÀ-ÿ-]+)/gu, (_m, pre, tag) => { tags.push(tag); return pre; });
  if (tags.length) patch.tags = tags;

  title = title.replace(/\s+/g, ' ').replace(/\s+([.,;:!?])/g, '$1').trim();
  // retirer les conjonctions de fin laissées par le retrait des marqueurs
  title = title.replace(/\s+(?:le|la|les|for|on|pour)$/i, '').trim();

  return { title: title || String(raw || '').trim(), ...patch };
}

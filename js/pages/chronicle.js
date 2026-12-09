// pages/chronicle.js — chronique complète : tout retracer, auto + manuel, filtres, stats
import { escapeHtml, todayStr, addDays, formatDateFr, relativeTime, formatMinutes, formatTimeFr } from '../core.js';
import { getState, ACTIVITY_TYPES, addManualActivity, deleteFocusSession } from '../store.js';
import { icon } from '../icons.js';
import { statCard, emptyState, openModal, field, input, select, textarea, toast, formData } from '../components.js';

export const MANUAL_CATEGORIES = [
  { value: 'travail', label: 'Travail', emoji: '💼' },
  { value: 'études', label: 'Études', emoji: '🎓' },
  { value: 'projet', label: 'Projet', emoji: '🚀' },
  { value: 'sport', label: 'Sport', emoji: '🏃' },
  { value: 'santé', label: 'Santé', emoji: '❤️' },
  { value: 'apprentissage', label: 'Apprentissage', emoji: '🧠' },
  { value: 'social', label: 'Social', emoji: '🤝' },
  { value: 'repos', label: 'Repos', emoji: '😴' },
  { value: 'loisirs', label: 'Loisirs', emoji: '🎨' },
  { value: 'perso', label: 'Perso', emoji: '🏠' },
  { value: 'autre', label: 'Autre', emoji: '📌' },
];

function dayOf(iso) { return todayStr(new Date(iso)); }

// navigation vers l'élément source
function targetFor(a) {
  const meta = a.meta || {};
  if (a.type === 'project' && meta.id) return `#/projects/${meta.id}`;
  if (a.type === 'task' && meta.id) return `#/tasks/${meta.id}`;
  if (a.type === 'habit' && meta.id) return `#/habits/${meta.id}`;
  if (a.type === 'note' && meta.id) return `#/notes/${meta.id}`;
  if (a.type === 'goal' && meta.id) return `#/goals/${meta.id}`;
  if (a.type === 'journal' && meta.date) return `#/journal/${meta.date}`;
  if (a.type === 'journal' && meta.id) return `#/journal`;
  if (a.type === 'calendar' && meta.date) return `#/calendar?day=${meta.date}`;
  if (a.type === 'focus') return `#/focus`;
  if (a.type === 'review' && meta.weekStart) return `#/review?week=${meta.weekStart}`;
  return null;
}

function renderActivityItem(a) {
  const typeInfo = ACTIVITY_TYPES[a.type] || ACTIVITY_TYPES.system;
  const target = targetFor(a);
  const meta = a.meta || {};
  const inner = `
    <span class="activity-icon" style="--act-color:${typeInfo.color}">${typeInfo.emoji}</span>
    <span class="activity-msg">${escapeHtml(a.message)}</span>
    ${a.type === 'manual' && meta.durationMinutes ? `<span class="chip">⏱️ ${formatMinutes(meta.durationMinutes)}</span>` : ''}
    ${a.type === 'manual' && meta.category ? `<span class="chip">${escapeHtml((MANUAL_CATEGORIES.find((c) => c.value === meta.category) || MANUAL_CATEGORIES[MANUAL_CATEGORIES.length - 1]).label)}</span>` : ''}
    <span class="activity-time" title="${formatTimeFr(a.at, true)}">${formatTimeFr(a.at)} · ${relativeTime(a.at)}</span>`;
  return target ? `<a class="activity-item clickable" href="${target}">${inner}</a>` : `<div class="activity-item">${inner}</div>`;
}

export function renderChronicle(params = {}, query = {}) {
  const s = getState();
  const typeFilter = query.type || '';
  const q = (query.q || '').trim().toLowerCase();
  const from = query.from || '';
  const to = query.to || '';
  const categoryFilter = query.category || '';

  let activities = [...s.activities].sort((a, b) => (b.at || '').localeCompare(a.at || ''));
  if (typeFilter) activities = activities.filter((a) => a.type === typeFilter);
  if (categoryFilter) activities = activities.filter((a) => a.type === 'manual' && (a.meta || {}).category === categoryFilter);
  if (q) activities = activities.filter((a) => `${a.message} ${(a.meta && a.meta.note) || ''}`.toLowerCase().includes(q));
  if (from) activities = activities.filter((a) => dayOf(a.at) >= from);
  if (to) activities = activities.filter((a) => dayOf(a.at) <= to);

  // grouper par jour
  const byDay = {};
  for (const a of activities.slice(0, 400)) { const key = dayOf(a.at); (byDay[key] = byDay[key] || []).push(a); }
  const days = Object.keys(byDay).sort((a, b) => b.localeCompare(a));

  // stats
  const today = todayStr();
  const totalToday = s.activities.filter((a) => dayOf(a.at) === today).length;
  const totalWeek = s.activities.filter((a) => dayOf(a.at) >= addDays(today, -6)).length;
  const manualMinutesWeek = s.activities.filter((a) => a.type === 'manual' && dayOf(a.at) >= addDays(today, -6)).reduce((acc, a) => acc + (Number(a.meta?.durationMinutes) || 0), 0);
  const typeCounts = {};
  for (const a of s.activities) typeCounts[a.type] = (typeCounts[a.type] || 0) + 1;
  const topType = Object.entries(typeCounts).sort((a, b) => b[1] - a[1])[0];
  const topTypeInfo = topType ? (ACTIVITY_TYPES[topType[0]] || ACTIVITY_TYPES.system) : null;

  const types = Object.entries(ACTIVITY_TYPES).map(([value, info]) => ({ value, label: `${info.emoji} ${info.label}` }));

  return `
  <div class="page">
    <div class="page-toolbar">
      <div class="toolbar-left"><input class="input search-input" id="chronicle-search" type="search" aria-label="Rechercher dans la chronique" placeholder="Rechercher dans la chronique…" value="${escapeHtml(query.q || '')}"></div>
      <div class="toolbar-right"><button class="btn btn-primary" data-action="add-manual">${icon('plus')} Ajouter une entrée</button></div>
    </div>

    <div class="stat-grid small">
      ${statCard('Aujourd’hui', totalToday, 'actions tracées', 'activity', 'var(--accent)')}
      ${statCard('Cette semaine', totalWeek, '', 'calendar', '#60a5fa')}
      ${statCard('Temps suivi', formatMinutes(manualMinutesWeek), 'saisi cette semaine', 'clock', '#fbbf24')}
      ${statCard('Type le + fréquent', topTypeInfo ? topTypeInfo.label : '—', topType ? `${topType[1]} fois` : '', 'stats', '#a78bfa')}
      ${statCard('Total', s.activities.length, 'entrées', 'list', '#34d399')}
    </div>

    <div class="chip-row">
      ${select('filter-type', [{ value: '', label: 'Tous types' }, ...types], typeFilter, { placeholder: null, ariaLabel: 'Filtrer par type' })}
      <input class="input input-sm" type="date" id="chronicle-from" value="${escapeHtml(from)}" aria-label="Du">
      <input class="input input-sm" type="date" id="chronicle-to" value="${escapeHtml(to)}" aria-label="Au">
      ${(q || typeFilter || from || to || categoryFilter) ? `<button class="chip chip-btn" data-action="clear-filters">Réinitialiser</button>` : ''}
    </div>

    ${days.length ? `<div class="chronicle">${days.map((day) => `
        <section class="chronicle-day">
          <h3 class="chronicle-day-title">${escapeHtml(formatDateFr(day, true))} ${day === today ? '<span class="chip">Aujourd’hui</span>' : ''} <span class="muted small">${byDay[day].length}</span></h3>
          <div class="activity-list">${byDay[day].map(renderActivityItem).join('')}</div>
        </section>`).join('')}</div>`
      : emptyState('chronicle', 'Rien à afficher', s.activities.length ? 'Aucune entrée ne correspond.' : 'Tout ce que tu fais sera tracé ici. Ajoute une première entrée !', `<button class="btn btn-sm btn-primary" data-action="add-manual">Ajouter</button>`)}
  </div>`;
}

export function mountChronicle(root, params = {}, query = {}) {
  const replaceQuery = (patch) => {
    const params = new URLSearchParams(location.hash.split('?')[1] || '');
    for (const [k, v] of Object.entries(patch)) { if (v) params.set(k, v); else params.delete(k); }
    const s = params.toString();
    location.hash = `#/chronicle${s ? '?' + s : ''}`;
  };
  root.querySelector('#chronicle-search')?.addEventListener('input', (e) => { clearTimeout(root._c); root._c = setTimeout(() => replaceQuery({ q: e.target.value }), 250); });
  root.querySelector('[name="filter-type"]')?.addEventListener('change', (e) => replaceQuery({ type: e.target.value }));
  root.querySelector('#chronicle-from')?.addEventListener('change', (e) => replaceQuery({ from: e.target.value }));
  root.querySelector('#chronicle-to')?.addEventListener('change', (e) => replaceQuery({ to: e.target.value }));
  root.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-action]');
    if (!btn) return;
    if (btn.dataset.action === 'add-manual') addManualModal();
    else if (btn.dataset.action === 'clear-filters') { location.hash = '#/chronicle'; }
  });
}

export function addManualModal() {
  const now = new Date();
  const local = `${todayStr()}T${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  const body = `
    <form id="manual-activity-form">
      ${field('Que fais-tu / as-tu fait ?', input('message', '', { required: true, placeholder: 'Ex. Réunion projet, Boxe, Lu 20 pages…' }))}
      <div class="form-row">
        ${field('Catégorie', select('category', MANUAL_CATEGORIES.map((c) => ({ value: c.value, label: `${c.emoji} ${c.label}` })), 'autre'))}
        ${field('Durée (min)', input('durationMinutes', '', { type: 'number', min: 0, placeholder: '30' }))}
      </div>
      ${field('Quand', input('at', local, { type: 'datetime-local' }))}
      ${field('Note', textarea('note', '', { rows: 2 }))}
      <div class="modal-footer-inline"><button type="submit" class="btn btn-primary">Ajouter</button></div>
    </form>`;
  return openModal(body, {
    title: 'Ajouter à la chronique',
    className: 'modal-md',
    onMount: (overlay, close) => {
      const form = overlay.querySelector('#manual-activity-form');
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const data = formData(form);
        const message = (data.message || '').trim();
        if (!message) return;
        addManualActivity({
          message,
          category: data.category || 'autre',
          durationMinutes: Number(data.durationMinutes) || 0,
          at: data.at ? new Date(data.at).toISOString() : new Date().toISOString(),
          note: data.note || '',
        });
        toast('Entrée ajoutée', 'success'); close();
      });
    },
  });
}

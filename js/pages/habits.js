// pages/habits.js — habitudes : suivi quotidien, séries, heatmap + fiche
import { escapeHtml, todayStr, addDays, clamp } from '../core.js';
import {
  getState, createHabit, updateHabit, deleteHabit, toggleHabitDay, setHabitDay, habitDayCount, isHabitDone, isScheduled, isHabitSkipped,
  habitStreak, habitBestStreak, habitRate, habitTotalCheckIns, getHabit,
} from '../store.js';
import { icon, HABIT_EMOJIS } from '../icons.js';
import { statCard, progressBar, emptyState, openModal, field, input, textarea, toast, formData, confirmDialog } from '../components.js';
import { heatmapHTML } from '../charts.js';
import { navigate } from '../router.js';
import { createReminderModal, remindersForTarget } from '../reminders.js';

const WEEKDAYS = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'];

export function habitFormModal(habit = null) {
  const isEdit = !!habit;
  const h = habit || {};
  const weekDays = h.weekDays || [0, 1, 2, 3, 4, 5, 6];
  const body = `
    <form id="habit-form">
      <div class="form-row">
        ${field('Nom', input('name', h.name || '', { required: true, placeholder: 'Ex. Sport, Lecture, Eau…' }))}
        ${field('Emoji', input('emoji', h.emoji || '🔁'))}
      </div>
      <div class="emoji-suggestions">${HABIT_EMOJIS.map((e) => `<button type="button" class="emoji-sugg" data-emoji="${e}">${e}</button>`).join('')}</div>
      ${field('Description', textarea('description', h.description || '', { rows: 2 }))}
      <div class="form-row">
        ${field('Fréquence', `<select class="input" name="frequency"><option value="daily" ${(h.frequency || 'daily') === 'daily' ? 'selected' : ''}>Tous les jours</option><option value="weekly" ${h.frequency === 'weekly' ? 'selected' : ''}>Certains jours</option></select>`)}
        ${field('Objectif par jour', input('target', String(h.target || 1), { type: 'number', min: 1, max: 999 }))}
      </div>
      <div class="form-row">
        ${field('Unité (optionnel)', input('unit', h.unit || '', { placeholder: 'verres, pages…' }))}
        ${field('Couleur', `<input class="input input-color" type="color" name="color" value="${h.color || '#9b7cff'}">`)}
      </div>
      <div class="field" id="weekdays-field" ${(h.frequency || 'daily') === 'weekly' ? '' : 'hidden'}>
        <span class="field-label">Jours</span>
        <div class="weekday-picker">${WEEKDAYS.map((d, i) => `<label class="weekday ${weekDays.includes(i) ? 'checked' : ''}"><input type="checkbox" name="weekDay_${i}" ${weekDays.includes(i) ? 'checked' : ''}> ${d}</label>`).join('')}</div>
      </div>
      <div class="modal-footer-inline"><button type="submit" class="btn btn-primary">${isEdit ? 'Enregistrer' : 'Créer'}</button></div>
    </form>`;
  return openModal(body, {
    title: isEdit ? 'Modifier l’habitude' : 'Nouvelle habitude',
    className: 'modal-md',
    onMount: (overlay, close) => {
      const form = overlay.querySelector('#habit-form');
      overlay.querySelectorAll('.emoji-sugg').forEach((btn) => btn.addEventListener('click', () => { form.querySelector('[name="emoji"]').value = btn.dataset.emoji; }));
      const freqSel = form.querySelector('[name="frequency"]');
      freqSel?.addEventListener('change', () => { overlay.querySelector('#weekdays-field').hidden = freqSel.value !== 'weekly'; });
      form.querySelectorAll('.weekday').forEach((wd) => { const cb = wd.querySelector('input'); cb?.addEventListener('change', () => wd.classList.toggle('checked', cb.checked)); });

      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const data = formData(form);
        const name = (data.name || '').trim();
        if (!name) return;
        const weekDays = [];
        for (let i = 0; i < 7; i++) if (form.querySelector(`[name="weekDay_${i}"]`)?.checked) weekDays.push(i);
        const payload = {
          name,
          emoji: (data.emoji || '🔁').trim() || '🔁',
          description: data.description || '',
          frequency: data.frequency || 'daily',
          target: clamp(Number(data.target) || 1, 1, 999),
          unit: data.unit || '',
          color: data.color || '#7c5cff',
          weekDays: weekDays.length ? weekDays : [0, 1, 2, 3, 4, 5, 6],
        };
        if (isEdit) { updateHabit(habit.id, payload); toast('Habitude enregistrée', 'success'); }
        else { createHabit(payload); toast('Habitude créée', 'success'); }
        close();
      });
    },
  });
}

function renderHabitCard(h, today) {
  const scheduled = isScheduled(h, today);
  const done = isHabitDone(h, today);
  const count = habitDayCount(h, today);
  const target = Number(h.target) || 1;
  const streak = habitStreak(h, today);
  const rate = habitRate(h, 30, today);
  // 7 derniers jours
  const last7 = [];
  for (let i = 6; i >= 0; i--) { const d = addDays(today, -i); last7.push({ d, scheduled: isScheduled(h, d), done: isHabitDone(h, d), skipped: isHabitSkipped(h, d) }); }
  const weekDots = last7.map((x) => {
    const classes = ['habit-week-dot', x.done ? 'done' : '', x.skipped ? 'skipped' : '', x.scheduled ? '' : 'unscheduled'].filter(Boolean).join(' ');
    const title = x.d + (x.skipped ? ' — sauté' : '');
    const marker = x.d === today ? '·' : '';
    return `<span class="${classes}" title="${title}">${marker}</span>`;
  }).join('');

  return `
    <article class="card habit-card" style="--habit-color:${h.color || 'var(--accent)'}">
      <a class="habit-card-link" href="#/habits/${h.id}">
        <div class="habit-card-head">
          <span class="habit-emoji big">${escapeHtml(h.emoji || '🔁')}</span>
          <div><h3>${escapeHtml(h.name)}</h3>${h.description ? `<p class="muted small">${escapeHtml(h.description)}</p>` : ''}</div>
        </div>
      </a>
      <div class="habit-week-mini">${weekDots}</div>
      <div class="habit-card-foot">
        <span class="chip chip-flame">🔥 ${streak} j</span>
        <span class="muted small">${rate} % (30 j)</span>
      </div>
      <button class="habit-today-btn ${done ? 'done' : ''} ${scheduled ? '' : 'unscheduled'}" data-action="toggle-habit" data-id="${h.id}" type="button">
        ${done ? '✔ Fait aujourd’hui' : scheduled ? (target > 1 ? `${count}/${target} aujourd’hui` : 'Marquer comme fait') : 'Non prévu aujourd’hui'}
      </button>
    </article>`;
}

export function renderHabits(params = {}, query = {}) {
  const s = getState();
  const today = todayStr();
  const q = (query.q || '').trim().toLowerCase();
  const showArchived = query.archived === '1';
  let habits = s.habits.filter((h) => (showArchived ? true : !h.archived));
  if (q) habits = habits.filter((h) => `${h.name} ${h.description}`.toLowerCase().includes(q));

  const scheduledToday = s.habits.filter((h) => !h.archived && isScheduled(h, today));
  const doneToday = scheduledToday.filter((h) => isHabitDone(h, today));
  const totalStreak = s.habits.filter((h) => !h.archived).reduce((m, h) => Math.max(m, habitStreak(h, today)), 0);
  const avgRate = scheduledToday.length ? Math.round(scheduledToday.reduce((a, h) => a + habitRate(h, 30, today), 0) / scheduledToday.length) : 0;

  return `
  <div class="page">
    <div class="page-toolbar">
      <div class="toolbar-left"><input class="input search-input" id="habits-search" type="search" aria-label="Rechercher une habitude" placeholder="Rechercher…" value="${escapeHtml(query.q || '')}"></div>
      <div class="toolbar-right">
        <label class="checkbox-field"><input type="checkbox" id="show-archived" ${showArchived ? 'checked' : ''}> Archivées</label>
        <button class="btn btn-primary" data-action="create-habit">${icon('plus')} Nouvelle habitude</button>
      </div>
    </div>

    <div class="stat-grid small">
      ${statCard('Aujourd’hui', `${doneToday.length}/${scheduledToday.length}`, 'accomplies', 'check-circle', '#34d399')}
      ${statCard('Meilleure série', `${totalStreak} j`, 'en cours', 'flame', '#fb923c')}
      ${statCard('Régularité', `${avgRate} %`, 'moyenne 30 jours', 'stats', '#60a5fa')}
      ${statCard('Habitudes', s.habits.filter((h) => !h.archived).length, `${s.habits.filter((h) => h.archived).length} archivée(s)`, 'habits', 'var(--accent)')}
    </div>

    ${habits.length ? `<div class="grid-3">${habits.map((h) => renderHabitCard(h, today)).join('')}</div>`
      : emptyState('habits', 'Aucune habitude', s.habits.length ? 'Aucun résultat.' : 'Crée une habitude et construis une série !', `<button class="btn btn-sm btn-primary" data-action="create-habit">Créer</button>`)}
  </div>`;
}

export function mountHabits(root, params = {}, query = {}) {
  root.querySelector('#habits-search')?.addEventListener('input', (e) => { clearTimeout(root._h); root._h = setTimeout(() => replaceQuery({ q: e.target.value }), 250); });
  root.querySelector('#show-archived')?.addEventListener('change', (e) => replaceQuery({ archived: e.target.checked ? '1' : '' }));
  root.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-action]');
    if (!btn) return;
    if (btn.dataset.action === 'toggle-habit') toggleHabitDay(btn.dataset.id);
    else if (btn.dataset.action === 'create-habit') habitFormModal();
  });
}

function replaceQuery(patch) {
  const params = new URLSearchParams(location.hash.split('?')[1] || '');
  for (const [k, v] of Object.entries(patch)) { if (v) params.set(k, v); else params.delete(k); }
  const s = params.toString();
  location.hash = `#/habits${s ? '?' + s : ''}`;
}

// ============ fiche habitude ============
export function renderHabit(params = {}) {
  const s = getState();
  const h = s.habits.find((x) => x.id === params.id);
  if (!h) return emptyState('habits', 'Habitude introuvable', '', `<a class="btn btn-sm" href="#/habits">Retour</a>`);
  const today = todayStr();
  const streak = habitStreak(h, today);
  const best = habitBestStreak(h, 365, today);
  const rate30 = habitRate(h, 30, today);
  const rate90 = habitRate(h, 90, today);
  const total = habitTotalCheckIns(h);
  const scheduledToday = isScheduled(h, today);
  const doneToday = isHabitDone(h, today);
  const target = Number(h.target) || 1;
  const countToday = habitDayCount(h, today);

  const logsForHeatmap = {};
  for (const [d, count] of Object.entries(h.logs || {})) logsForHeatmap[d] = count;

  // check-ins récents
  const recentDays = [];
  for (let i = 13; i >= 0; i--) { const d = addDays(today, -i); recentDays.push({ d, scheduled: isScheduled(h, d), done: isHabitDone(h, d), skipped: isHabitSkipped(h, d), count: habitDayCount(h, d) }); }

  const scheduleLabel = h.frequency === 'weekly'
    ? `Certains jours : ${(h.weekDays || []).map((i) => WEEKDAYS[i]).join(', ')}`
    : 'Tous les jours';
  const linkedReminders = remindersForTarget('habit', h.id);

  return `
  <div class="page" style="--habit-color:${h.color || 'var(--accent)'}">
    <div class="page-toolbar"><a class="btn btn-ghost btn-sm" href="#/habits">← Habitudes</a>
      <div class="toolbar-right">
        <button class="btn btn-ghost btn-sm" data-action="edit-habit">${icon('edit')} Modifier</button>
        <button class="btn btn-ghost btn-sm" data-action="archive-habit">${h.archived ? 'Désarchiver' : 'Archiver'}</button>
        <button class="btn btn-danger btn-sm" data-action="delete-habit" aria-label="Supprimer l’habitude">${icon('trash')}</button>
      </div>
    </div>

    <header class="card project-header">
      <span class="habit-emoji big">${escapeHtml(h.emoji || '🔁')}</span>
      <div class="project-header-main">
        <h2>${escapeHtml(h.name)}</h2>
        ${h.description ? `<p class="muted">${escapeHtml(h.description)}</p>` : ''}
        <div class="project-header-meta">
          <span class="chip">${scheduleLabel}</span>
          ${target > 1 ? `<span class="chip">Objectif : ${target}${h.unit ? ' ' + escapeHtml(h.unit) : ''}/jour</span>` : ''}
        </div>
      </div>
      <div class="project-header-stats">
        ${statCard('Série', `${streak} j`, 'actuelle', 'flame', '#fb923c')}
        ${statCard('Record', `${best} j`, 'meilleure série', 'trophy', '#fbbf24')}
        ${statCard('Régularité', `${rate30} %`, '30 jours', 'stats', '#60a5fa')}
        ${statCard('Total', total, 'check-ins', 'check-circle', '#34d399')}
      </div>
    </header>

    <section class="card" style="margin-top:16px">
      <div class="habit-today-panel">
        <button class="habit-today-btn big ${doneToday ? 'done' : ''}" data-action="toggle-today" ${scheduledToday ? '' : ''}>${doneToday ? '✔ Fait aujourd’hui' : isHabitSkipped(h, today) ? 'Jour sauté' : target > 1 ? `${countToday}/${target}` : 'Marquer comme fait'}</button>
        <button class="btn btn-sm btn-ghost" type="button" data-action="skip-today">${isHabitSkipped(h, today) ? 'Annuler le jour sauté' : 'Marquer comme sauté / repos'}</button>
        ${target > 1 ? `
          <div class="habit-stepper">
            <button class="icon-btn" data-action="step" data-delta="-1">−</button>
            <span>${countToday} / ${target}</span>
            <button class="icon-btn" data-action="step" data-delta="1">+</button>
          </div>` : ''}
        <span class="muted small">Régularité 90 jours : ${rate90} %</span>
      </div>
    </section>

    <section class="card" style="margin-top:16px">
      <div class="section-header"><div><h3>Rappels</h3><p class="muted small">Un check-in récurrent, une relance douce.</p></div><button class="btn btn-sm btn-primary" data-action="habit-reminder">🔔 Ajouter</button></div>
      <p class="muted small">${linkedReminders.length ? `${linkedReminders.length} rappel${linkedReminders.length > 1 ? 's' : ''} lié${linkedReminders.length > 1 ? 's' : ''}.` : 'Aucun rappel.'}</p>
    </section>

    <section class="card" style="margin-top:16px">
      <h3>12 dernières semaines</h3>
      ${heatmapHTML(logsForHeatmap, 12, today, { color: h.color || 'var(--accent)' })}
    </section>

    <div class="grid-2" style="margin-top:16px">
      <section class="card">
        <h3>14 derniers jours</h3>
        <div class="recent-days">${recentDays.map((x) => `
            <button class="recent-day ${x.done ? 'done' : ''} ${x.skipped ? 'skipped' : ''} ${x.scheduled ? '' : 'unscheduled'}" data-action="set-day" data-date="${x.d}" title="${x.d}${x.skipped ? ' — sauté' : x.count ? ' — ' + x.count : ''}">
              <span class="recent-day-label">${x.d.slice(8, 10)}</span><span class="recent-day-dot"></span>
            </button>`).join('')}</div>
      </section>
      <section class="card">
        <h3>Calendrier du mois</h3>
        <p class="muted small">Clique sur les jours ci-dessus pour corriger. Vue d’ensemble dans l’onglet Statistiques.</p>
        ${progressBar(rate30, h.color || 'var(--accent)', 8, `${rate30} % sur 30 jours`)}
      </section>
    </div>
  </div>`;
}

export function mountHabit(root, params = {}) {
  const id = params.id;
  root.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-action]');
    if (!btn) return;
    const action = btn.dataset.action;
    if (action === 'toggle-today') toggleHabitDay(id);
    else if (action === 'toggle-task') toggleHabitDay(id);
    else if (action === 'skip-today') { const h = getHabit(id); if (h) { const today = todayStr(); setHabitDay(id, today, isHabitSkipped(h, today) ? 0 : -1); } }
    else if (action === 'habit-reminder') { const h = getHabit(id); if (h) { const at = new Date(); at.setHours(9, 0, 0, 0); if (at.getTime() < Date.now()) at.setDate(at.getDate() + 1); createReminderModal({ targetType: 'habit', targetId: id, title: `Rappel : ${h.name}`, message: h.description || '', repeat: h.frequency === 'weekly' ? 'weekly' : 'daily', at: at.toISOString() }); } }
    else if (action === 'edit-habit') { const h = getHabit(id); if (h) habitFormModal(h); }
    else if (action === 'archive-habit') { const h = getHabit(id); if (h) updateHabit(id, { archived: !h.archived }); }
    else if (action === 'delete-habit') { if (await confirmDialog('Supprimer cette habitude et son historique ?', { title: 'Supprimer', danger: true, confirmText: 'Supprimer' })) { deleteHabit(id); toast('Habitude supprimée', 'success'); navigate('/habits'); } }
    else if (action === 'step') { const h = getHabit(id); if (h) { const today = todayStr(); const cur = habitDayCount(h, today); const target = Number(h.target) || 1; setHabitDay(id, today, clamp(cur + Number(btn.dataset.delta), 0, target)); } }
    else if (action === 'set-day') { const h = getHabit(id); if (h) { const d = btn.dataset.date; if (isHabitDone(h, d) || isHabitSkipped(h, d)) setHabitDay(id, d, 0); else setHabitDay(id, d, Number(h.target) || 1); } }
  });
}

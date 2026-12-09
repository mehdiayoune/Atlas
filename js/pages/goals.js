// pages/goals.js — objectifs mesurables + jalons + progression
import { escapeHtml, formatDateFr, todayStr, clamp, relativeTime } from '../core.js';
import { renderMarkdown } from '../markdown.js';
import {
  getState, createGoal, updateGoal, deleteGoal, goalProgress, isGoalComplete, GOAL_TYPES, addGoalMilestone, toggleGoalMilestone, getGoal,
} from '../store.js';
import { icon } from '../icons.js';
import { statCard, progressBar, progressRing, emptyState, openModal, field, input, select, textarea, toast, formData, confirmDialog } from '../components.js';
import { navigate } from '../router.js';
import { createReminderModal, remindersForTarget } from '../reminders.js';

function daysLeft(deadline) { if (!deadline) return null; return Math.ceil((new Date(deadline + 'T12:00:00') - new Date(todayStr() + 'T12:00:00')) / 86400000); }

export function goalFormModal(goal = null) {
  const isEdit = !!goal;
  const g = goal || {};
  const projects = getState().projects.filter((p) => p.status !== 'archived');
  const body = `
    <form id="goal-form">
      ${field('Titre', input('title', g.title || '', { required: true, placeholder: 'Ex. Lire 24 livres, Courir 100 km…' }))}
      ${field('Description', textarea('description', g.description || '', { rows: 3 }))}
      <div class="form-row">
        ${field('Type', select('type', GOAL_TYPES.map((x) => ({ value: x.value, label: `${x.emoji} ${x.label}` })), g.type || 'numeric'))}
        ${field('Échéance', input('deadline', g.deadline || '', { type: 'date' }))}
      </div>
      <div class="form-row numeric-only">
        ${field('Cible', input('target', String(g.target ?? 100), { type: 'number', min: 0, step: 'any' }))}
        ${field('Actuel', input('current', String(g.current ?? 0), { type: 'number', step: 'any' }))}
      </div>
      <div class="form-row numeric-only">
        ${field('Unité', input('unit', g.unit || '', { placeholder: 'km, livres, kg…' }))}
        ${field('Valeur de départ', input('startValue', String(g.startValue ?? 0), { type: 'number', step: 'any' }))}
      </div>
      ${field('Projets liés', `<div class="checkbox-list">${projects.map((p) => `<label class="checkbox-field"><input type="checkbox" name="linkedProject_${p.id}" ${(g.linkedProjectIds || []).includes(p.id) ? 'checked' : ''}> ${escapeHtml((p.emoji || '📁') + ' ' + p.name)}</label>`).join('') || '<span class="muted small">Aucun projet.</span>'}</div>`)}
      <div class="modal-footer-inline"><button type="submit" class="btn btn-primary">${isEdit ? 'Enregistrer' : 'Créer'}</button></div>
    </form>`;
  return openModal(body, {
    title: isEdit ? 'Modifier l’objectif' : 'Nouvel objectif',
    className: 'modal-md',
    onMount: (overlay, close) => {
      const form = overlay.querySelector('#goal-form');
      const typeSel = form.querySelector('[name="type"]');
      const syncType = () => { form.querySelectorAll('.numeric-only').forEach((x) => { x.hidden = typeSel.value !== 'numeric'; }); };
      typeSel?.addEventListener('change', syncType); syncType();
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const data = formData(form);
        const title = (data.title || '').trim();
        if (!title) return;
        const linkedProjectIds = projects.filter((p) => form.querySelector(`[name="linkedProject_${p.id}"]`)?.checked).map((p) => p.id);
        const payload = {
          title,
          description: data.description || '',
          type: data.type || 'numeric',
          target: Number(data.target) || 0,
          current: Number(data.current) || 0,
          unit: data.unit || '',
          startValue: Number(data.startValue) || 0,
          deadline: data.deadline || '',
          linkedProjectIds,
        };
        if (isEdit) { updateGoal(goal.id, payload); toast('Objectif enregistré', 'success'); }
        else { const created = createGoal(payload); toast('Objectif créé', 'success'); close(); navigate(`/goals/${created.id}`); return; }
        close();
      });
    },
  });
}

function renderGoalCard(g) {
  const pct = goalProgress(g);
  const complete = isGoalComplete(g);
  const left = daysLeft(g.deadline);
  return `
    <a class="card goal-card ${complete ? 'complete' : ''}" href="#/goals/${g.id}">
      <div class="goal-card-head">
        <span class="goal-type">${(GOAL_TYPES.find((x) => x.value === g.type) || GOAL_TYPES[0]).emoji}</span>
        <h3>${escapeHtml(g.title)}</h3>
        ${complete ? `<span class="chip chip-success">✔ Atteint</span>` : ''}
      </div>
      ${progressRing(pct, 76, 8, complete ? 'var(--success)' : 'var(--accent)')}
      <div class="goal-card-body">
        ${g.type === 'numeric' ? `<p class="goal-numbers"><strong>${g.current}</strong> / ${g.target} ${escapeHtml(g.unit || '')}</p>` : ''}
        ${g.type === 'milestone' ? `<p class="muted small">${(g.milestones || []).filter((m) => m.done).length}/${(g.milestones || []).length} jalons</p>` : ''}
        ${g.type === 'boolean' ? `<p class="muted small">${complete ? 'Fait' : 'Pas encore'}</p>` : ''}
        ${g.deadline ? `<p class="muted small ${left != null && left < 0 && !complete ? 'overdue-text' : ''}">📅 ${escapeHtml(formatDateFr(g.deadline))}${left != null ? ` · ${left >= 0 ? `${left} j restant${left > 1 ? 's' : ''}` : `${-left} j de retard`}` : ''}</p>` : ''}
      </div>
    </a>`;
}

export function renderGoals(params = {}, query = {}) {
  const s = getState();
  const q = (query.q || '').trim().toLowerCase();
  let goals = [...s.goals];
  if (q) goals = goals.filter((g) => `${g.title} ${g.description}`.toLowerCase().includes(q));
  const statusFilter = query.status || '';
  if (statusFilter === 'done') goals = goals.filter((g) => isGoalComplete(g));
  else if (statusFilter === 'in-progress') goals = goals.filter((g) => !isGoalComplete(g));
  goals.sort((a, b) => (a.deadline || '9999').localeCompare(b.deadline || '9999'));

  const totalPct = s.goals.length ? Math.round(s.goals.reduce((a, g) => a + goalProgress(g), 0) / s.goals.length) : 0;

  return `
  <div class="page">
    <div class="page-toolbar">
      <div class="toolbar-left">
        <input class="input search-input" id="goals-search" type="search" aria-label="Rechercher un objectif" placeholder="Rechercher…" value="${escapeHtml(query.q || '')}">
        <select class="input" id="goals-status" aria-label="Filtrer par statut"><option value="">Tous</option><option value="in-progress" ${statusFilter === 'in-progress' ? 'selected' : ''}>En cours</option><option value="done" ${statusFilter === 'done' ? 'selected' : ''}>Atteints</option></select>
      </div>
      <div class="toolbar-right"><button class="btn btn-primary" data-action="create-goal">${icon('plus')} Nouvel objectif</button></div>
    </div>

    <div class="stat-grid small">
      ${statCard('Objectifs', s.goals.length, '', 'goals', 'var(--accent)')}
      ${statCard('Atteints', s.goals.filter(isGoalComplete).length, '', 'check-circle', '#34d399')}
      ${statCard('Progression', `${totalPct} %`, 'moyenne', 'stats', '#60a5fa')}
      ${statCard('Échéance proche', s.goals.filter((g) => { const l = daysLeft(g.deadline); return !isGoalComplete(g) && l != null && l >= 0 && l <= 7; }).length, '7 jours', 'clock', '#fbbf24')}
    </div>

    ${goals.length ? `<div class="grid-3">${goals.map(renderGoalCard).join('')}</div>`
      : emptyState('goals', 'Aucun objectif', s.goals.length ? 'Aucun résultat.' : 'Définis ce que tu veux accomplir.', `<button class="btn btn-sm btn-primary" data-action="create-goal">Créer</button>`)}
  </div>`;
}

export function mountGoals(root, params = {}, query = {}) {
  root.querySelector('#goals-search')?.addEventListener('input', (e) => { clearTimeout(root._g); root._g = setTimeout(() => replaceQuery({ q: e.target.value }), 250); });
  root.querySelector('#goals-status')?.addEventListener('change', (e) => replaceQuery({ status: e.target.value }));
  root.addEventListener('click', (e) => { const btn = e.target.closest('[data-action="create-goal"]'); if (btn) goalFormModal(); });
}

function replaceQuery(patch) {
  const params = new URLSearchParams(location.hash.split('?')[1] || '');
  for (const [k, v] of Object.entries(patch)) { if (v) params.set(k, v); else params.delete(k); }
  const s = params.toString();
  location.hash = `#/goals${s ? '?' + s : ''}`;
}

// ---------- fiche ----------
export function renderGoal(params = {}) {
  const s = getState();
  const g = s.goals.find((x) => x.id === params.id);
  if (!g) return emptyState('goals', 'Objectif introuvable', '', `<a class="btn btn-sm" href="#/goals">Retour</a>`);
  const pct = goalProgress(g);
  const complete = isGoalComplete(g);
  const left = daysLeft(g.deadline);
  const milestones = g.milestones || [];
  const linkedProjects = (g.linkedProjectIds || []).map((id) => s.projects.find((p) => p.id === id)).filter(Boolean);
  const linkedReminders = remindersForTarget('goal', g.id);

  return `
  <div class="page">
    <div class="page-toolbar"><a class="btn btn-ghost btn-sm" href="#/goals">← Objectifs</a>
      <div class="toolbar-right"><button class="btn btn-ghost btn-sm" data-action="goal-reminder">🔔 Rappel</button><button class="btn btn-ghost btn-sm" data-action="edit-goal">${icon('edit')} Modifier</button><button class="btn btn-danger btn-sm" data-action="delete-goal" aria-label="Supprimer l’objectif">${icon('trash')}</button></div>
    </div>

    <header class="card project-header">
      ${progressRing(pct, 96, 10, complete ? 'var(--success)' : 'var(--accent)')}
      <div class="project-header-main">
        <h1>${escapeHtml(g.title)} ${complete ? '<span class="chip chip-success">✔ Atteint</span>' : ''}</h1>
        ${g.description ? `<div class="muted markdown-body">${renderMarkdown(g.description)}</div>` : ''}
        <div class="project-header-meta">
          ${g.deadline ? `<span class="chip ${left != null && left < 0 && !complete ? 'overdue' : ''}">📅 ${escapeHtml(formatDateFr(g.deadline))}</span>` : ''}
          ${linkedReminders.length ? `<span class="chip">🔔 ${linkedReminders.length}</span>` : ''}
          ${g.unit ? `<span class="chip">${escapeHtml(g.unit)}</span>` : ''}
          ${linkedProjects.map((p) => `<a class="chip chip-project" href="#/projects/${p.id}" style="--chip-color:${p.color}">${escapeHtml(p.emoji || '📁')} ${escapeHtml(p.name)}</a>`).join('')}
        </div>
      </div>
      <div class="project-header-stats"><span class="muted small">Créé ${relativeTime(g.createdAt)}<br>Modifié ${relativeTime(g.updatedAt)}</span></div>
    </header>

    <div class="grid-2" style="margin-top:16px">
      <section class="card">
        <h3>Progression</h3>
        ${g.type === 'numeric' ? `
          <p class="goal-numbers-big"><strong id="goal-current-display">${g.current}</strong> <span class="muted">/ ${g.target} ${escapeHtml(g.unit || '')}</span></p>
          ${progressBar(pct, complete ? 'var(--success)' : 'var(--accent)', 10)}
          <div class="goal-stepper" style="margin-top:14px">
            <button class="icon-btn" data-action="step" data-delta="-1">−</button>
            <input class="input" type="number" id="goal-current-input" step="any" value="${g.current}">
            <button class="icon-btn" data-action="step" data-delta="1">+</button>
            <button class="btn btn-sm btn-ghost" data-action="set-current">OK</button>
          </div>
          ${!complete && g.target > (g.current || 0) ? `<p class="muted small" style="margin-top:8px">Il reste ${Math.max(0, (Number(g.target) || 0) - (Number(g.current) || 0))} ${escapeHtml(g.unit || '')}</p>` : ''}` : ''}
        ${g.type === 'boolean' ? `<button class="habit-today-btn big ${complete ? 'done' : ''}" data-action="toggle-boolean">${complete ? '✔ Fait' : 'Marquer comme fait'}</button>` : ''}
        ${g.type === 'milestone' ? `${milestones.length ? `<ul class="milestone-list">${milestones.map((m) => `
            <li class="milestone ${m.done ? 'done' : ''}"><button class="task-check ${m.done ? 'checked' : ''}" data-action="toggle-milestone" data-id="${m.id}">${m.done ? '✔' : ''}</button><span class="milestone-title">${escapeHtml(m.title)}</span></li>`).join('')}</ul>` : `<p class="muted">Aucun jalon.</p>`}` : ''}
      </section>

      <section class="card">
        <h3>Jalons ${g.type === 'milestone' ? '' : 'de suivi'}</h3>
        ${g.type === 'milestone' ? `
          <form class="inline-add" data-form="add-milestone"><input class="input" name="title" placeholder="Nouveau jalon…"><button class="btn btn-sm" type="submit">+</button></form>` : `<p class="muted small">Les jalons sont disponibles pour les objectifs de type « Jalons ».</p>`}
        <h3 style="margin-top:18px">Conseils</h3>
        <ul class="tips-list">
          <li>Rends-le <strong>mesurable</strong> : un chiffre clair.</li>
          <li>Fixe une <strong>échéance</strong>.</li>
          <li>Découpe en <strong>petites étapes</strong>.</li>
          <li>Relis-le chaque semaine.</li>
        </ul>
      </section>
    </div>
  </div>`;
}

export function mountGoal(root, params = {}) {
  const id = params.id;
  root.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-action]');
    if (!btn) return;
    const action = btn.dataset.action;
    const g = getGoal(id);
    if (!g) return;
    if (action === 'goal-reminder') { let at = new Date(Date.now() + 3600000); if (g.deadline) { at = new Date(g.deadline + 'T09:00:00'); } createReminderModal({ targetType: 'goal', targetId: id, title: `Rappel : ${g.title}`, message: g.description || '', at: at.toISOString() }); }
    else if (action === 'edit-goal') goalFormModal(g);
    else if (action === 'delete-goal') { if (await confirmDialog('Supprimer cet objectif ?', { title: 'Supprimer', danger: true, confirmText: 'Supprimer' })) { deleteGoal(id); toast('Objectif supprimé', 'success'); navigate('/goals'); } }
    else if (action === 'toggle-boolean') updateGoal(id, { current: Number(g.current) >= 1 ? 0 : 1 });
    else if (action === 'toggle-milestone') toggleGoalMilestone(id, btn.dataset.id);
    else if (action === 'step') { const cur = Number(g.current) || 0; const delta = Number(btn.dataset.delta); updateGoal(id, { current: clamp(cur + delta, 0, Number.MAX_SAFE_INTEGER) }); }
    else if (action === 'set-current') { const val = Number(root.querySelector('#goal-current-input')?.value) || 0; updateGoal(id, { current: val }); }
  });
  root.querySelector('form[data-form="add-milestone"]')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const title = (e.target.querySelector('[name="title"]')?.value || '').trim();
    if (title) { addGoalMilestone(id, title); e.target.reset(); }
  });
}

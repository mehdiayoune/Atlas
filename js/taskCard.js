// taskCard.js — rendu d'une tâche réutilisable
import { escapeHtml, dueLabel, todayStr, formatDateShortFr } from './core.js';
import { priorityOf, statusOf, getState } from './store.js';
import { renderTags } from './components.js';

export function subtaskProgress(t) {
  const subs = t.subtasks || [];
  if (!subs.length) return null;
  const done = subs.filter((x) => x.done).length;
  return { done, total: subs.length, pct: Math.round((done / subs.length) * 100) };
}

export function dueClass(dateStr, done = false) {
  if (!dateStr || done) return '';
  const today = todayStr();
  if (dateStr < today) return 'overdue';
  if (dateStr === today) return 'due-today';
  return '';
}

export function renderTaskCard(t, s = getState(), opts = {}) {
  const { showProject = true, compact = false, selectable = false, selected = false } = opts;
  const done = t.status === 'done';
  // Anime seulement la validation qui vient d’avoir lieu, pas toutes les cartes à chaque rendu.
  const justCompleted = done && t.completedAt && (Date.now() - new Date(t.completedAt).getTime() < 2500);
  const project = t.projectId ? s.projects.find((p) => p.id === t.projectId) : null;
  const prio = priorityOf(t.priority);
  const sub = subtaskProgress(t);
  const due = t.dueDate ? `<span class="chip chip-due ${dueClass(t.dueDate, done)}" title="Échéance">📅 ${escapeHtml(formatDateShortFr(t.dueDate))}${!done ? ` · ${escapeHtml(dueLabel(t.dueDate))}` : ''}</span>` : '';
  const scheduled = t.scheduledDate && t.scheduledDate !== t.dueDate ? `<span class="chip">🗓️ ${escapeHtml(formatDateShortFr(t.scheduledDate))}</span>` : '';
  return `
    <article class="task-card ${done ? 'is-done' : ''} ${justCompleted ? 'just-completed' : ''} ${compact ? 'compact' : ''} ${selected ? 'selected' : ''}" data-task-id="${t.id}" tabindex="0" aria-label="Tâche : ${escapeHtml(t.title || 'sans titre')}">
      ${selectable ? `<input class="task-select" type="checkbox" data-action="select-task" data-id="${t.id}" ${selected ? 'checked' : ''} aria-label="Sélectionner « ${escapeHtml(t.title || 'tâche')} »">` : ''}
      <button class="task-check ${done ? 'checked' : ''}" data-action="toggle-task" data-id="${t.id}" aria-label="${done ? 'Rouvrir' : 'Terminer'} la tâche" title="${done ? 'Rouvrir' : 'Terminer'}">${done ? '✔' : ''}</button>
      <div class="task-main">
        <a class="task-title" href="#/tasks/${t.id}">${escapeHtml(t.title || 'Sans titre')}</a>
        ${t.cue ? `<span class="task-cue">↳ ${escapeHtml(t.cue)}</span>` : ''}
        <div class="task-meta">
          <span class="prio-dot" style="--prio-color:${prio.color}" title="Priorité ${prio.label}">${prio.emoji}</span>
          ${showProject && project ? `<a class="chip chip-project" href="#/projects/${project.id}" style="--chip-color:${project.color || 'var(--accent)'}">${escapeHtml(project.emoji || '📁')} ${escapeHtml(project.name)}</a>` : ''}
          ${due}${scheduled}
          ${t.estimatedMinutes ? `<span class="chip">⏱️ ${t.estimatedMinutes} min</span>` : ''}
          ${sub ? `<span class="chip">${sub.done}/${sub.total} sous-tâches</span>` : ''}
        </div>
        ${renderTags((t.tags || []).slice(0, 4))}
        ${t.someday ? `<span class="chip">Un jour</span>` : ''}
        ${t.blocked ? `<span class="chip chip-blocked" title="${escapeHtml(t.blockedReason || '')}">🚧 Bloquée</span>` : ''}
        ${sub && !compact ? `<div class="mini-progress"><div class="mini-progress-fill" style="width:${sub.pct}%"></div></div>` : ''}
        ${opts.quickSchedule && !done ? `
          <div class="task-schedule" aria-label="Replanifier">
            <button type="button" data-action="schedule-task" data-id="${t.id}" data-when="today" title="Aujourd’hui">Auj.</button>
            <button type="button" data-action="schedule-task" data-id="${t.id}" data-when="tomorrow" title="Demain">Demain</button>
            <button type="button" data-action="schedule-task" data-id="${t.id}" data-when="week" title="Dans une semaine">+1 sem.</button>
            <button type="button" data-action="schedule-task" data-id="${t.id}" data-when="someday" title="Un jour">Un jour</button>
            ${opts.inbox ? `<select class="input task-project-picker" data-id="${t.id}" aria-label="Choisir un projet"><option value="">Projet…</option>${(s.projects || []).filter((p) => p.status !== 'archived').map((p) => `<option value="${p.id}">${escapeHtml(p.name)}</option>`).join('')}</select>` : ''}
          </div>` : ''}
      </div>
      <div class="task-actions">
        <span class="status-pill" style="--status-color:${statusOf(t.status).color}">${statusOf(t.status).label}</span>
      </div>
    </article>`;
}

export function renderTaskLine(t, s = getState()) {
  const done = t.status === 'done';
  const justCompleted = done && t.completedAt && (Date.now() - new Date(t.completedAt).getTime() < 2500);
  return `
    <div class="task-line ${done ? 'is-done' : ''} ${justCompleted ? 'just-completed' : ''}">
      <button class="task-check ${done ? 'checked' : ''}" data-action="toggle-task" data-id="${t.id}" aria-label="Terminer">${done ? '✔' : ''}</button>
      <a class="task-title" href="#/tasks/${t.id}">${escapeHtml(t.title || 'Sans titre')}</a>
      ${t.dueDate ? `<span class="chip chip-due ${dueClass(t.dueDate, done)}">${escapeHtml(formatDateShortFr(t.dueDate))}</span>` : ''}
    </div>`;
}

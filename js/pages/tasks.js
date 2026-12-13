// pages/tasks.js — liste des tâches + fiche tâche + formulaire
import { escapeHtml, formatDateFr, formatDateShortFr, todayStr, addDays, relativeTime, uid } from '../core.js';
import { renderMarkdown } from '../markdown.js';
import {
  getState, createTask, updateTask, deleteTask, toggleTask, addSubtask, toggleSubtask, deleteSubtask, addComment, deleteComment,
  PRIORITIES, TASK_STATUSES, priorityOf, statusOf, projectTasks, ACTIVITY_TYPES, getTask, undoLast, setSettings, TASK_REPEATS,
} from '../store.js';
import { icon } from '../icons.js';
import { statCard, progressBar, emptyState, renderTags, openModal, field, input, select, textarea, toast, formData, confirmDialog, parseTags, toastUndo } from '../components.js';
import { renderTaskCard, subtaskProgress } from '../taskCard.js';
import { navigate, refresh } from '../router.js';
import { parseQuickTask } from '../quickParse.js';
import { createReminderModal, remindersForTarget, formatReminderAt } from '../reminders.js';

// ============ formulaire création ============
export function createTaskModal(preset = {}) {
  const s = getState();
  const projects = s.projects.filter((p) => p.status !== 'archived');
  const body = `
    <form id="task-form">
      ${field('Titre', input('title', preset.title || '', { required: true, placeholder: 'Que faut-il faire ?' }))}
      ${field('Détails', textarea('description', preset.description || '', { rows: 3, placeholder: 'Détails, contexte, critères… (markdown)' }))}
      <div class="form-row">
        ${field('Projet', select('projectId', projects.map((p) => ({ value: p.id, label: `${p.emoji || '📁'} ${p.name}` })), preset.projectId || '', { placeholder: 'Aucun projet' }))}
        ${field('Priorité', select('priority', PRIORITIES.map((x) => ({ value: x.value, label: `${x.emoji} ${x.label}` })), preset.priority || 'medium'))}
      </div>
      <div class="form-row">
        ${field('Échéance', input('dueDate', preset.dueDate || '', { type: 'date' }))}
        ${field('Planifiée pour', input('scheduledDate', preset.scheduledDate || '', { type: 'date' }))}
      </div>
      <div class="form-row">
        ${field('Statut', select('status', TASK_STATUSES.map((x) => ({ value: x.value, label: x.label })), preset.status || 'todo'))}
        ${field('Temps estimé (min)', input('estimatedMinutes', String(preset.estimatedMinutes || ''), { type: 'number', min: 0, step: 5, placeholder: '30' }))}
      </div>
      ${field('Tags (séparés par des virgules)', input('tags', (preset.tags || []).join(', ')))}
      <div class="modal-footer-inline"><button type="submit" class="btn btn-primary">Créer la tâche</button></div>
    </form>`;

  return openModal(body, {
    title: 'Nouvelle tâche',
    className: 'modal-md',
    onMount: (overlay, close) => {
      const form = overlay.querySelector('#task-form');
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const data = formData(form);
        const title = (data.title || '').trim();
        if (!title) return;
        const t = createTask({
          title,
          description: data.description || '',
          projectId: data.projectId || '',
          priority: data.priority || 'medium',
          dueDate: data.dueDate || '',
          scheduledDate: data.scheduledDate || '',
          status: data.status || 'todo',
          estimatedMinutes: Number(data.estimatedMinutes) || 0,
          tags: parseTags(data.tags),
        });
        toast('Tâche créée', 'success');
        close();
        navigate(`/tasks/${t.id}`);
      });
    },
  });
}

// ============ liste ============
let selectedTasks = new Set();

const SMART_VIEWS = [
  { key: 'all', label: 'Tout' },
  { key: 'inbox', label: 'Boîte de réception' },
  { key: 'today', label: 'Aujourd’hui' },
  { key: 'upcoming', label: 'À venir' },
  { key: 'anytime', label: 'Possible' },
  { key: 'someday', label: 'Un jour' },
  { key: 'overdue', label: 'En retard' },
  { key: 'done', label: 'Terminé' },
];

function applySmartView(tasks, view = 'all', today = todayStr()) {
  let list = [...tasks];
  if (view === 'done') return list.filter((t) => t.status === 'done');
  list = list.filter((t) => t.status !== 'done');
  if (view === 'inbox') return list.filter((t) => !t.projectId && !t.dueDate && !t.scheduledDate && !t.someday);
  if (view === 'someday') return list.filter((t) => t.someday);
  if (view === 'anytime') return list.filter((t) => !t.dueDate && !t.scheduledDate && !t.someday);
  if (view === 'overdue') return list.filter((t) => t.dueDate && t.dueDate < today && !(t.scheduledDate && t.scheduledDate >= today));
  if (view === 'today') return list.filter((t) => { const eff = t.scheduledDate || t.dueDate; return eff && eff <= today; });
  if (view === 'upcoming') return list.filter((t) => { const eff = t.scheduledDate || t.dueDate; return eff && eff > today; });
  return list;
}

function renderSmartViews(s, activeView = 'all', keys = null) {
  const views = keys ? SMART_VIEWS.filter((v) => keys.includes(v.key)) : SMART_VIEWS;
  return `<nav class="chip-row smart-views" aria-label="Vues">
    ${views.map((v) => { const count = applySmartView(s.tasks, v.key).length; const href = `#/tasks${v.key === 'all' ? '' : `?view=${v.key}`}`; return `<a class="chip chip-btn ${activeView === v.key ? 'active' : ''}" href="${href}" ${activeView === v.key ? 'aria-current="page"' : ''}>${v.label}${count ? ` <span class="muted">${count}</span>` : ''}</a>`; }).join('')}
  </nav>`;
}

function renderSavedViews(query = {}) {
  const views = getState().settings.savedViews || [];
  const hasFilters = Object.keys(query).some((key) => query[key]);
  if (!views.length && !hasFilters) return '';
  return `<div class="chip-row saved-views" aria-label="Vues sauvegardées">
    ${views.map((v) => `<span class="chip saved-chip"><button class="saved-apply" type="button" data-action="apply-saved-view" data-id="${v.id}">${escapeHtml(v.name)}</button><button class="saved-del" type="button" data-action="delete-saved-view" data-id="${v.id}" aria-label="Supprimer la vue ${escapeHtml(v.name)}">×</button></span>`).join('')}
    ${hasFilters ? `<button class="chip chip-btn" type="button" data-action="save-view">+ Garder cette vue</button>` : ''}
  </div>`;
}

function askViewName(defaultName = 'Ma vue') {
  return new Promise((resolve) => {
    openModal(`<form id="view-name-form">
      <label class="field"><span class="field-label">Nom de la vue</span><input class="input" name="name" value="${escapeHtml(defaultName)}" required></label>
      <p class="muted small">Elle gardera les filtres actuels et sera disponible en un clic.</p>
      <div class="modal-footer-inline"><button class="btn btn-ghost" type="button" id="view-name-cancel">Annuler</button><button class="btn btn-primary" type="submit">Garder</button></div>
    </form>`, {
      title: 'Garder cette vue',
      onMount: (overlay, close) => {
        const form = overlay.querySelector('#view-name-form');
        form?.addEventListener('submit', (event) => { event.preventDefault(); const name = (form.querySelector('[name="name"]')?.value || '').trim(); close(); resolve(name); });
        overlay.querySelector('#view-name-cancel')?.addEventListener('click', () => { close(); resolve(''); });
        setTimeout(() => form?.querySelector('[name="name"]')?.focus(), 50);
      },
    });
  });
}

function renderSimpleTasks(s, query = {}) {
  const view = query.view || 'all';
  const q = (query.q || '').trim().toLowerCase();
  let list = applySmartView(s.tasks, view);
  if (q) list = list.filter((t) => `${t.title} ${t.description}`.toLowerCase().includes(q));
  const open = list.filter((t) => t.status !== 'done').sort((a, b) => ((a.scheduledDate || a.dueDate || '9999').localeCompare(b.scheduledDate || b.dueDate || '9999')));
  // En vue « Tout », garder les terminées visibles : sinon la carte disparaît
  // dès la validation et l’animation de récompense ne se voit jamais.
  const done = view === 'done'
    ? list
    : view === 'all'
      ? s.tasks.filter((t) => t.status === 'done' && (!q || `${t.title} ${t.description}`.toLowerCase().includes(q)))
      : [];
  const recentDone = done.some((t) => t.completedAt && Date.now() - new Date(t.completedAt).getTime() < 2500);
  const viewLabel = SMART_VIEWS.find((x) => x.key === view)?.label || 'Tâches';
  const viewHelp = {
    all: 'Toutes les actions non terminées + celles déjà finies. Choisis une prochaine action plutôt que de tout relire.',
    inbox: 'Ce qui n’est pas encore classé : pas de projet, pas de date. Ajoute date ou projet seulement si utile.',
    today: 'Ce qui est en retard ou prévu aujourd’hui. Une chose à la fois ; le reste peut attendre.',
    upcoming: 'Ce qui est déjà planifié plus tard. Pas besoin d’agir maintenant.',
    anytime: 'Actions sans date. Choisis-en une ou planifie-la si tu veux vraiment la faire.',
    someday: 'Idées à garder sans pression. Sors-en une seulement quand tu veux la faire.',
    overdue: 'Ce qui a dépassé son échéance. Choisis : faire, replanifier ou supprimer ; pas de punition.',
    done: 'Ce qui est terminé. Tu peux relire ou rouvrir une tâche si besoin.',
  }[view] || 'Choisis une prochaine action. Le reste peut attendre.';
  const visible = view === 'done' ? done.slice(0, 50) : open.slice(0, 100);
  const emptyText = view === 'inbox'
    ? ['Tout est trié', 'Aucune action en attente de classement. Une nouvelle tâche sans date ni projet apparaîtra ici.']
    : view === 'today'
      ? ['Rien pour aujourd’hui', 'Pas de tâche en retard ni prévue aujourd’hui. Tu peux choisir une action « Possible » ou faire autre chose.']
      : view === 'overdue'
        ? ['Aucun retard', 'Rien n’a dépassé son échéance. Ce n’est pas une punition, juste une information.']
        : view === 'done'
          ? ['Rien de terminé ici', 'Les tâches que tu termines apparaîtront ici. Une seule prochaine action suffit pour commencer.']
          : [`Rien dans ${viewLabel}`, 'Ajoute une action concrète. Tu pourras la clarifier, la planifier et la terminer ensuite.'];

  return `
  <div class="page simple-tasks">
    <div class="card simple-task-capture">
      <form class="inline-add" id="quick-add-task">
        <input class="input" name="title" placeholder="Ajouter une action… essaie « Réviser demain p1 @Projet #études »" aria-label="Ajouter une tâche">
        <button class="btn btn-primary" type="submit">Ajouter</button>
      </form>
      <details class="simple-help"><summary>Aide pour formuler</summary><p class="muted small quick-add-hint"><strong>Saisie rapide :</strong> verbe + résultat · demain · aujourd’hui · vendredi · dans 3 jours · p1-p4 · @projet · #tag · 30m · un jour · tous les jours</p></details>
    </div>
    ${renderSmartViews(s, view, ['today', 'all', 'someday', 'done'])}
    ${renderSavedViews(query)}
    <details class="more-views" ${['today', 'all', 'someday', 'done'].includes(view) ? '' : 'open'}>
      <summary>Plus de vues</summary>
      ${renderSmartViews(s, view, ['inbox', 'upcoming', 'anytime', 'overdue'])}
    </details>
    <div class="card simple-task-list-card">
      <div class="section-header"><div><h2>${viewLabel}</h2><p class="muted small">${viewHelp}</p></div><span class="chip">${list.length} tâche${list.length > 1 ? 's' : ''}</span></div>
      ${visible.length ? `<div class="task-list">${visible.map((t) => renderTaskCard(t, s, { compact: true, quickSchedule: view !== 'done', inbox: view === 'inbox' })).join('')}</div>`
        : emptyState('check', emptyText[0], emptyText[1], view === 'done' ? '' : '<button class="btn btn-sm btn-primary" data-action="create-task">Ajouter</button>')}
      ${view !== 'done' && done.length ? `<details class="done-details" ${recentDone ? 'open' : ''}><summary>${done.length} terminée${done.length > 1 ? 's' : ''}</summary><div class="task-list">${done.slice(0, 50).map((t) => renderTaskCard(t, s, { compact: true })).join('')}</div></details>` : ''}
    </div>
    <div class="simple-footer">
      <span>Besoin de filtres, sélection, Kanban, sous-tâches… ?</span>
      <button class="btn btn-ghost btn-sm" type="button" data-action="enable-advanced">Mode avancé</button>
      <a class="btn btn-ghost btn-sm" href="#/help">Aide</a>
    </div>
  </div>`;
}

function applyFilters(tasks, query, s) {
  let list = [...tasks];
  const q = (query.q || '').trim().toLowerCase();
  if (q) list = list.filter((t) => `${t.title} ${t.description} ${(t.tags || []).join(' ')}`.toLowerCase().includes(q));
  if (query.status) list = list.filter((t) => t.status === query.status);
  if (query.priority) list = list.filter((t) => t.priority === query.priority);
  if (query.project) list = list.filter((t) => t.projectId === query.project);
  if (query.tag) list = list.filter((t) => (t.tags || []).includes(query.tag));
  if (query.due) {
    const today = todayStr();
    if (query.due === 'today') list = list.filter((t) => t.dueDate === today);
    else if (query.due === 'overdue') list = list.filter((t) => t.status !== 'done' && t.dueDate && t.dueDate < today);
    else if (query.due === 'upcoming') list = list.filter((t) => t.dueDate && t.dueDate > today);
    else if (query.due === 'week') list = list.filter((t) => t.dueDate && t.dueDate >= today && t.dueDate <= addDays(today, 7));
    else if (query.due === 'none') list = list.filter((t) => !t.dueDate);
  }
  const sort = query.sort || 'due';
  const prioWeight = Object.fromEntries(PRIORITIES.map((p) => [p.value, p.weight]));
  const sorters = {
    due: (a, b) => (a.dueDate || '9999').localeCompare(b.dueDate || '9999'),
    created: (a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''),
    updated: (a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''),
    priority: (a, b) => (prioWeight[b.priority] || 0) - (prioWeight[a.priority] || 0),
    title: (a, b) => (a.title || '').localeCompare(b.title || ''),
  };
  list.sort(sorters[sort] || sorters.due);
  return list;
}

export function renderTasks(params = {}, query = {}) {
  const s = getState();
  if (s.settings.simpleMode !== false) return renderSimpleTasks(s, query);
  const today = todayStr();
  const filtered = applyFilters(s.tasks, query, s);
  const open = filtered.filter((t) => t.status !== 'done');
  const done = filtered.filter((t) => t.status === 'done');
  const projects = s.projects.filter((p) => p.status !== 'archived');
  const allTags = [...new Set(s.tasks.flatMap((t) => t.tags || []))].sort();

  // nettoyer la sélection
  const validIds = new Set(s.tasks.map((t) => t.id));
  for (const id of [...selectedTasks]) if (!validIds.has(id)) selectedTasks.delete(id);

  const totalOpen = s.tasks.filter((t) => t.status !== 'done').length;
  const dueToday = s.tasks.filter((t) => t.status !== 'done' && t.dueDate === today).length;
  const overdue = s.tasks.filter((t) => t.status !== 'done' && t.dueDate && t.dueDate < today).length;
  const doneThisWeek = s.tasks.filter((t) => t.completedAt && todayStr(new Date(t.completedAt)) >= addDays(today, -6)).length;

  return `
  <div class="page">
    <div class="page-toolbar">
      <div class="toolbar-left">
        <input class="input search-input" id="tasks-search" type="search" placeholder="Rechercher…" value="${escapeHtml(query.q || '')}">
        ${select('filter-status', [{ value: '', label: 'Tous statuts' }, ...TASK_STATUSES], query.status || '', { placeholder: null })}
        ${select('filter-priority', [{ value: '', label: 'Toutes priorités' }, ...PRIORITIES.map((x) => ({ value: x.value, label: x.label }))], query.priority || '', { placeholder: null })}
      </div>
      <div class="toolbar-right">
        <button class="btn btn-primary" data-action="create-task">${icon('plus')} Nouvelle tâche</button>
      </div>
    </div>

    <div class="chip-row">
      ${select('filter-project', [{ value: '', label: 'Tous projets' }, ...projects.map((p) => ({ value: p.id, label: p.name }))], query.project || '', { placeholder: null })}
      ${select('filter-due', [
        { value: '', label: 'Toutes échéances' }, { value: 'today', label: 'Aujourd’hui' }, { value: 'overdue', label: 'En retard' },
        { value: 'upcoming', label: 'À venir' }, { value: 'week', label: 'Cette semaine' }, { value: 'none', label: 'Sans échéance' },
      ], query.due || '', { placeholder: null })}
      ${select('filter-sort', [
        { value: 'due', label: 'Tri : échéance' }, { value: 'priority', label: 'Tri : priorité' }, { value: 'created', label: 'Tri : création' }, { value: 'updated', label: 'Tri : modification' }, { value: 'title', label: 'Tri : titre' },
      ], query.sort || 'due', { placeholder: null })}
      ${query.q || query.status || query.priority || query.project || query.due || query.tag ? `<button class="chip chip-btn" data-action="clear-filters">Réinitialiser</button>` : ''}
    </div>
    ${renderSavedViews(query)}
    ${allTags.length ? `<div class="chip-row">${allTags.map((t) => `<button class="chip chip-btn ${query.tag === t ? 'active' : ''}" data-action="filter-tag" data-tag="${escapeHtml(t)}">${escapeHtml(t)}</button>`).join('')}</div>` : ''}

    <div class="stat-grid small">
      ${statCard('À faire', totalOpen, '', 'tasks', 'var(--accent)')}
      ${statCard('Aujourd’hui', dueToday, 'échéances', 'calendar', '#60a5fa')}
      ${statCard('En retard', overdue, '', 'warning', '#f87171')}
      ${statCard('Terminées (7 j)', doneThisWeek, '', 'check-circle', '#34d399')}
    </div>

    <div class="card">
      <form class="inline-add" id="quick-add-task">
        <input class="input" name="title" placeholder="Ajouter rapidement une tâche…" >
        <button class="btn btn-primary" type="submit">Ajouter</button>
      </form>
    </div>

    <div class="card" style="margin-top:16px">
      <p class="muted small" style="margin-bottom:12px">${filtered.length} tâche${filtered.length > 1 ? 's' : ''} · ${open.length} en cours · ${done.length} terminée${done.length > 1 ? 's' : ''}</p>
      ${open.length ? `<div class="task-list">${open.slice(0, 200).map((t) => renderTaskCard(t, s, { selectable: true, selected: selectedTasks.has(t.id) })).join('')}</div>` : ''}
      ${done.length ? `<details class="done-details" ${open.length ? '' : 'open'}><summary>${done.length} terminée${done.length > 1 ? 's' : ''}</summary><div class="task-list">${done.slice(0, 100).map((t) => renderTaskCard(t, s, { selectable: true, selected: selectedTasks.has(t.id) })).join('')}</div></details>` : ''}
      ${!filtered.length ? emptyState('check', 'Aucune tâche', s.tasks.length ? 'Aucune tâche ne correspond.' : 'Capture ta première tâche !', '<button class="btn btn-sm btn-primary" data-action="create-task">Nouvelle tâche</button>') : ''}
      ${selectedTasks.size ? `
        <div class="bulk-bar" role="region" aria-label="Actions groupées">
          <span class="chip chip-success">${selectedTasks.size} sélectionnée${selectedTasks.size > 1 ? 's' : ''}</span>
          <button class="btn btn-sm" data-action="bulk-set-status" data-status="done">✔ Terminer</button>
          <button class="btn btn-sm" data-action="bulk-set-status" data-status="doing">🔵 En cours</button>
          <button class="btn btn-sm" data-action="bulk-schedule" data-when="today">📅 Aujourd’hui</button>
          <button class="btn btn-sm" data-action="bulk-schedule" data-when="tomorrow">📅 Demain</button>
          <button class="btn btn-sm" data-action="bulk-priority" data-priority="high">🔺 Haute</button>
          <button class="btn btn-sm btn-danger" data-action="bulk-delete">🗑️ Supprimer</button>
          <button class="btn btn-sm btn-ghost" data-action="bulk-clear">Effacer</button>
        </div>` : ''}
    </div>
  </div>`;
}

function openTaskPeek(id) {
  const s = getState(); const t = s.tasks.find((x) => x.id === id); if (!t) return;
  const project = t.projectId ? s.projects.find((p) => p.id === t.projectId) : null;
  const prio = priorityOf(t.priority);
  openModal(`
    <div class="task-peek">
      <p class="muted small">${prio.emoji} ${prio.label}${project ? ` · ${escapeHtml(project.name)}` : ''}${t.scheduledDate ? ` · ${escapeHtml(formatDateShortFr(t.scheduledDate))}` : ''}</p>
      ${t.description ? `<div class="markdown-body">${renderMarkdown(t.description)}</div>` : `<p class="muted">Pas de détail.</p>`}
      ${(t.subtasks || []).length ? `<ul>${t.subtasks.map((x) => `<li class="${x.done ? 'is-done' : ''}">${x.done ? '☑' : '☐'} ${escapeHtml(x.title)}</li>`).join('')}</ul>` : ''}
      <div class="modal-footer-inline"><a class="btn btn-primary" href="#/tasks/${t.id}">Ouvrir</a></div>
    </div>`, { title: t.title || 'Aperçu', className: 'modal-md' });
}

function scheduleTaskQuick(id, when) {
  const today = todayStr();
  const patch = { someday: false };
  if (when === 'today') patch.scheduledDate = today;
  else if (when === 'tomorrow') patch.scheduledDate = addDays(today, 1);
  else if (when === 'week') patch.scheduledDate = addDays(today, 7);
  else if (when === 'someday') { patch.someday = true; patch.scheduledDate = ''; }
  else if (when === 'clear') patch.scheduledDate = '';
  updateTask(id, patch);
}

export function mountTasks(root, params = {}, query = {}) {
  const currentQuery = { ...query };
  const replaceQuery = (patch) => {
    const params = new URLSearchParams(location.hash.split('?')[1] || '');
    for (const [k, v] of Object.entries(patch)) { if (v) params.set(k, v); else params.delete(k); }
    const str = params.toString();
    location.hash = `#/tasks${str ? '?' + str : ''}`;
  };

  root.querySelector('#tasks-search')?.addEventListener('input', (e) => { clearTimeout(root._t); root._t = setTimeout(() => replaceQuery({ q: e.target.value }), 250); });
  root.querySelector('[name="filter-status"]')?.addEventListener('change', (e) => replaceQuery({ status: e.target.value }));
  root.querySelector('[name="filter-priority"]')?.addEventListener('change', (e) => replaceQuery({ priority: e.target.value }));
  root.querySelector('[name="filter-project"]')?.addEventListener('change', (e) => replaceQuery({ project: e.target.value }));
  root.querySelector('[name="filter-due"]')?.addEventListener('change', (e) => replaceQuery({ due: e.target.value }));
  root.querySelector('[name="filter-sort"]')?.addEventListener('change', (e) => replaceQuery({ sort: e.target.value }));

  root.querySelector('#quick-add-task')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const title = (e.target.querySelector('[name="title"]')?.value || '').trim();
    if (title) { createTask(parseQuickTask(title, getState().projects)); e.target.reset(); }
  });

  root.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-action]');
    if (!btn) return;
    const action = btn.dataset.action;
    if (action === 'toggle-task') toggleTask(btn.dataset.id);
    else if (action === 'create-task') createTaskModal({ projectId: query.project || '' });
    else if (action === 'clear-filters') navigate('/tasks');
    else if (action === 'filter-tag') { const tag = btn.dataset.tag; replaceQuery({ tag: query.tag === tag ? '' : tag }); }
    else if (action === 'enable-advanced') { setSettings({ simpleMode: false }); document.dispatchEvent(new CustomEvent('atlas:rendershell')); }
    else if (action === 'save-view') {
      const fallback = SMART_VIEWS.find((x) => x.key === query.view)?.label || 'Ma vue';
      const name = await askViewName(fallback);
      if (name) setSettings({ savedViews: [...(getState().settings.savedViews || []), { id: uid('view'), name, query: { ...query }, createdAt: new Date().toISOString() }] });
    }
    else if (action === 'apply-saved-view') { const v = (getState().settings.savedViews || []).find((x) => x.id === btn.dataset.id); if (v) navigate('/tasks', { query: v.query }); }
    else if (action === 'delete-saved-view') { setSettings({ savedViews: (getState().settings.savedViews || []).filter((x) => x.id !== btn.dataset.id) }); }
    // replanification rapide
    else if (action === 'schedule-task') { scheduleTaskQuick(btn.dataset.id, btn.dataset.when); }
    // sélection + actions groupées
    else if (action === 'select-task') { /* géré en change */ }
    else if (action === 'bulk-clear') { selectedTasks.clear(); refresh(); }
    else if (action === 'bulk-set-status') { const ids = [...selectedTasks]; ids.forEach((id) => updateTask(id, { status: btn.dataset.status })); selectedTasks.clear(); refresh(); }
    else if (action === 'bulk-priority') { const ids = [...selectedTasks]; ids.forEach((id) => updateTask(id, { priority: btn.dataset.priority })); }
    else if (action === 'bulk-schedule') { const ids = [...selectedTasks]; const base = todayStr(); const date = btn.dataset.when === 'tomorrow' ? (() => { const d = new Date(base + 'T12:00:00'); d.setDate(d.getDate() + 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; })() : base; ids.forEach((id) => updateTask(id, { dueDate: date })); }
    else if (action === 'bulk-delete') { if (await confirmDialog(`Supprimer ${selectedTasks.size} tâche(s) ?`, { title: 'Supprimer', danger: true, confirmText: 'Supprimer' })) { const ids = [...selectedTasks]; ids.forEach((id) => deleteTask(id)); selectedTasks.clear(); refresh(); } }
  });

  // Clavier liste : J/K, X, Entrée, Espace, replanification, Ctrl+A, Esc
  root.addEventListener('keydown', (e) => {
    const card = e.target.closest?.('.task-card'); if (!card) return;
    const id = card.dataset.taskId;
    const cards = [...root.querySelectorAll('.task-card')];
    const index = cards.indexOf(card);
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') { e.preventDefault(); e.stopPropagation(); const ids = cards.map((x) => x.dataset.taskId); ids.forEach((x) => selectedTasks.add(x)); refresh(); return; }
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); selectedTasks.clear(); refresh(); return; }
    if (e.key === 'j' || e.key === 'J' || e.key === 'ArrowDown') { e.preventDefault(); e.stopPropagation(); cards[Math.min(index + 1, cards.length - 1)]?.focus(); return; }
    if (e.key === 'k' || e.key === 'K' || e.key === 'ArrowUp') { e.preventDefault(); e.stopPropagation(); cards[Math.max(index - 1, 0)]?.focus(); return; }
    if (e.key === 'Enter' && e.target === card) { e.preventDefault(); e.stopPropagation(); navigate(`/tasks/${id}`); return; }
    if (e.key === ' ' || e.key === 'Spacebar') { e.preventDefault(); e.stopPropagation(); openTaskPeek(id); return; }
    if (e.key === 'x' || e.key === 'X') { e.preventDefault(); e.stopPropagation(); const checkbox = card.querySelector('.task-select'); if (checkbox) checkbox.click(); else toggleTask(id); return; }
    if (e.key === 't' || e.key === 'T') { e.preventDefault(); e.stopPropagation(); scheduleTaskQuick(id, 'today'); return; }
    if (e.key === 'm' || e.key === 'M') { e.preventDefault(); e.stopPropagation(); scheduleTaskQuick(id, 'tomorrow'); return; }
    if (e.key === 's' || e.key === 'S') { e.preventDefault(); e.stopPropagation(); scheduleTaskQuick(id, 'someday'); return; }
  });

  // sélection individuelle (input checkbox : pas de bubbling click conflict) + projet rapide
  root.addEventListener('change', (e) => {
    const cb = e.target.closest('.task-select');
    if (cb) { if (cb.checked) selectedTasks.add(cb.dataset.id); else selectedTasks.delete(cb.dataset.id); refresh(); return; }
    const picker = e.target.closest('.task-project-picker');
    if (picker) { updateTask(picker.dataset.id, { projectId: picker.value }); }
  });
}

// ============ fiche tâche ============
export function renderTaskDetail(params = {}) {
  const s = getState();
  const t = s.tasks.find((x) => x.id === params.id);
  if (!t) return emptyState('tasks', 'Tâche introuvable', 'Elle a peut-être été supprimée.', `<a class="btn btn-sm" href="#/tasks">Retour</a>`);

  const done = t.status === 'done';
  const project = t.projectId ? s.projects.find((p) => p.id === t.projectId) : null;
  const prio = priorityOf(t.priority);
  const sub = subtaskProgress(t);
  const projects = s.projects.filter((p) => p.status !== 'archived');
  const relatedActivity = s.activities.filter((a) => a.meta && a.meta.id === t.id).sort((a, b) => b.at.localeCompare(a.at)).slice(0, 20);
  const linkedReminders = remindersForTarget('task', t.id);
  const today = todayStr();
  const overdue = !done && t.dueDate && t.dueDate < today;

  return `
  <div class="page task-detail">
    <div class="page-toolbar"><a class="btn btn-ghost btn-sm" href="#/tasks">← Tâches</a>
      <div class="toolbar-right"><button class="btn btn-danger btn-sm" data-action="delete-task">${icon('trash')} Supprimer</button></div>
    </div>

    <div class="grid-2 task-detail-grid">
      <div>
        <section class="card">
          <div class="task-detail-header">
            <button class="task-check big ${done ? 'checked' : ''}" data-action="toggle-task" id="task-toggle">${done ? '✔' : ''}</button>
            <div style="flex:1">
              <input class="input task-title-input ${done ? 'is-done' : ''}" id="task-title" aria-label="Titre de la tâche" value="${escapeHtml(t.title)}" placeholder="Titre">
            </div>
          </div>

          <div class="form-row" style="margin-top:14px">
            <label class="field"><span class="field-label">Statut</span>
              <select class="input" id="task-status">${TASK_STATUSES.map((x) => `<option value="${x.value}" ${x.value === t.status ? 'selected' : ''}>${x.emoji} ${x.label}</option>`).join('')}</select></label>
            <label class="field"><span class="field-label">Priorité</span>
              <select class="input" id="task-priority">${PRIORITIES.map((x) => `<option value="${x.value}" ${x.value === t.priority ? 'selected' : ''}>${x.emoji} ${x.label}</option>`).join('')}</select></label>
          </div>
          <div class="form-row">
            <label class="field"><span class="field-label">Projet</span>
              <select class="input" id="task-project"><option value="">Aucun projet</option>${projects.map((p) => `<option value="${p.id}" ${p.id === t.projectId ? 'selected' : ''}>${escapeHtml((p.emoji || '📁') + ' ' + p.name)}</option>`).join('')}</select></label>
            <label class="field"><span class="field-label">Temps estimé (min)</span><input class="input" type="number" min="0" step="5" id="task-estimated" value="${t.estimatedMinutes || ''}"></label>
          </div>
          <div class="form-row">
            <label class="field"><span class="field-label">Échéance ${overdue ? '<span class="overdue-text">(en retard)</span>' : ''}</span><input class="input" type="date" id="task-due" value="${t.dueDate || ''}"></label>
            <label class="field"><span class="field-label">Planifiée pour</span><input class="input" type="date" id="task-scheduled" value="${t.scheduledDate || ''}"></label>
          </div>
          <div class="form-row">
            <label class="field"><span class="field-label">Répétition</span>
              <select class="input" id="task-repeat">${TASK_REPEATS.map((x) => `<option value="${x.value}" ${(t.repeat || 'none') === x.value ? 'selected' : ''}>${x.label}</option>`).join('')}</select></label>
            <label class="field"><span class="field-label">Calculer à partir de</span>
              <select class="input" id="task-repeat-mode"><option value="schedule" ${(t.repeatMode || 'schedule') === 'schedule' ? 'selected' : ''}>Date prévue</option><option value="completion" ${t.repeatMode === 'completion' ? 'selected' : ''}>Date de complétion</option></select></label>
          </div>
          <label class="field"><span class="field-label">Tags</span><input class="input" id="task-tags" value="${escapeHtml((t.tags || []).join(', '))}" placeholder="tag1, tag2"></label>
          <label class="field"><span class="field-label">Déclencheur (quand / après quoi ?)</span><input class="input" id="task-cue" value="${escapeHtml(t.cue || '')}" placeholder="Ex. après le café, en arrivant au cours…"><span class="field-hint">Une action accroche mieux à un moment précis qu’à une date vague.</span></label>
          <label class="checkbox-field"><input type="checkbox" id="task-blocked" ${t.blocked ? 'checked' : ''}> Tâche bloquée</label>
          <label class="field"><span class="field-label">Bloquant / qui / quoi attendu / prochaine action</span><input class="input" id="task-blocked-reason" value="${escapeHtml(t.blockedReason || '')}" placeholder="Ex. Attend réponse Paul ; relancer jeudi ; préparer…"></label>

          <div class="chip-row" style="margin-top:10px">
            ${renderTags(t.tags || [])}
            ${t.spentMinutes ? `<span class="chip">⏱️ ${t.spentMinutes} min passées</span>` : ''}
            ${project ? `<a class="chip chip-project" href="#/projects/${project.id}">${escapeHtml(project.emoji || '📁')} ${escapeHtml(project.name)}</a>` : ''}
          </div>
        </section>

        <section class="card" style="margin-top:16px">
          <div class="section-header"><h3>Description</h3><div class="section-actions"><button class="btn btn-sm btn-ghost" data-action="toggle-preview" id="desc-preview-btn">Aperçu</button><button class="btn btn-sm btn-primary" data-action="save-description">Enregistrer</button></div></div>
          <textarea class="input" id="task-description" aria-label="Description de la tâche" rows="8" placeholder="Détails, contexte, checklist… (markdown)">${escapeHtml(t.description || '')}</textarea>
          <div class="markdown-body" id="task-description-preview" hidden></div>
        </section>

        <section class="card" style="margin-top:16px">
          <a class="btn btn-ghost btn-sm" href="#/focus?task=${t.id}">${icon('focus')} Démarrer un focus sur cette tâche</a>
        </section>

        <section class="card" style="margin-top:16px">
          <div class="section-header"><h3>Rappels</h3><button class="btn btn-sm btn-primary" data-action="add-task-reminder">🔔 Ajouter</button></div>
          ${linkedReminders.length ? `<ul class="reminder-list">${linkedReminders.map((r) => `<li>${r.enabled ? '🔔' : '🔕'} <span>${escapeHtml(r.title)}</span> <small class="muted">${escapeHtml(formatReminderAt(r.at))}</small></li>`).join('')}</ul>` : `<p class="muted small">Aucun rappel lié. Programme une notification pour ne pas oublier.</p>`}
        </section>
      </div>

      <div>
        <section class="card">
          <div class="section-header"><h3>Sous-tâches</h3>${sub ? `<span class="muted small">${sub.done}/${sub.total}</span>` : ''}</div>
          ${sub ? `<div class="mini-progress" style="margin-bottom:12px"><div class="mini-progress-fill" style="width:${sub.pct}%"></div></div>` : ''}
          <ul class="subtask-list">
            ${(t.subtasks || []).map((x) => `
              <li class="subtask ${x.done ? 'done' : ''}">
                <button class="task-check ${x.done ? 'checked' : ''}" data-action="toggle-subtask" data-id="${x.id}">${x.done ? '✔' : ''}</button>
                <span class="subtask-title">${escapeHtml(x.title)}</span>
                <button class="icon-btn" data-action="delete-subtask" data-id="${x.id}" aria-label="Supprimer">${icon('trash')}</button>
              </li>`).join('')}
          </ul>
          <form class="inline-add" data-form="add-subtask"><input class="input" name="title" placeholder="Ajouter une sous-tâche…" aria-label="Nouvelle sous-tâche"><button class="btn btn-sm" type="submit">+</button></form>
        </section>

        <section class="card" style="margin-top:16px">
          <div class="section-header"><h3>Commentaires</h3><span class="muted small">${(t.comments || []).length}</span></div>
          ${(t.comments || []).length ? `<div class="comments">${[...t.comments].reverse().map((c) => `
              <div class="comment">
                <div class="comment-meta">${relativeTime(c.at)} <button class="icon-btn" data-action="delete-comment" data-id="${c.id}" aria-label="Supprimer">${icon('trash')}</button></div>
                <div class="comment-body markdown-body">${renderMarkdown(c.content)}</div>
              </div>`).join('')}</div>` : `<p class="muted small">Aucun commentaire.</p>`}
          <form class="inline-add" data-form="add-comment" style="margin-top:12px"><input class="input" name="content" placeholder="Ajouter un commentaire…" aria-label="Nouveau commentaire"><button class="btn btn-sm" type="submit">Envoyer</button></form>
        </section>

        <section class="card" style="margin-top:16px">
          <h3>Infos</h3>
          <dl class="info-list">
            <dt>Créée</dt><dd>${formatDateFr(todayStr(new Date(t.createdAt)))} · ${relativeTime(t.createdAt)}</dd>
            <dt>Modifiée</dt><dd>${relativeTime(t.updatedAt)}</dd>
            ${t.completedAt ? `<dt>Terminée</dt><dd>${relativeTime(t.completedAt)}</dd>` : ''}
          </dl>
        </section>

        <section class="card" style="margin-top:16px">
          <div class="section-header"><h3>Activité</h3></div>
          ${relatedActivity.length ? `<div class="activity-list compact-activity">${relatedActivity.map((a) => `<div class="activity-item"><span class="activity-msg">${escapeHtml(a.message)}</span><span class="activity-time">${relativeTime(a.at)}</span></div>`).join('')}</div>` : `<p class="muted small">Aucune activité.</p>`}
        </section>
      </div>
    </div>
  </div>`;
}

export function mountTaskDetail(root, params = {}) {
  const id = params.id;

  root.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-action], #task-toggle');
    if (!btn) return;
    const action = btn.dataset.action || (btn.id === 'task-toggle' ? 'toggle-task' : '');
    if (action === 'toggle-task') toggleTask(id);
    else if (action === 'add-task-reminder') { const t = getTask(id); if (t) createReminderModal({ targetType: 'task', targetId: id, title: `Rappel : ${t.title}`, message: t.description ? String(t.description).slice(0, 300) : '', at: t.dueDate ? new Date(t.dueDate + 'T09:00:00').toISOString() : undefined }); }
    else if (action === 'delete-task') { if (await confirmDialog('Supprimer cette tâche ?', { title: 'Supprimer', danger: true, confirmText: 'Supprimer' })) { deleteTask(id); navigate('/tasks'); toastUndo('Tâche supprimée', () => undoLast()); } }
    else if (action === 'toggle-subtask') toggleSubtask(id, btn.dataset.id);
    else if (action === 'delete-subtask') deleteSubtask(id, btn.dataset.id);
    else if (action === 'delete-comment') deleteComment(id, btn.dataset.id);
    else if (action === 'save-description') { updateTask(id, { description: root.querySelector('#task-description').value }); toast('Description enregistrée', 'success'); }
    else if (action === 'toggle-preview') {
      const ta = root.querySelector('#task-description');
      const prev = root.querySelector('#task-description-preview');
      const btnEl = root.querySelector('#desc-preview-btn');
      if (prev.hidden) { prev.innerHTML = renderMarkdown(ta.value); prev.hidden = false; ta.hidden = true; btnEl.textContent = 'Éditer'; }
      else { prev.hidden = true; ta.hidden = false; btnEl.textContent = 'Aperçu'; }
    }
  });

  // Champs simples : sauvegarde automatique sur changement
  const bind = (selector, patchFn) => {
    root.querySelector(selector)?.addEventListener('change', (e) => patchFn(e.target.value));
  };
  root.querySelector('#task-title')?.addEventListener('change', (e) => updateTask(id, { title: e.target.value.trim() || 'Sans titre' }));
  root.querySelector('#task-status')?.addEventListener('change', (e) => updateTask(id, { status: e.target.value }));
  bind('#task-priority', (v) => updateTask(id, { priority: v }));
  bind('#task-project', (v) => updateTask(id, { projectId: v }));
  bind('#task-due', (v) => updateTask(id, { dueDate: v }));
  bind('#task-scheduled', (v) => updateTask(id, { scheduledDate: v }));
  bind('#task-repeat', (v) => updateTask(id, { repeat: v || 'none' }));
  bind('#task-repeat-mode', (v) => updateTask(id, { repeatMode: v === 'completion' ? 'completion' : 'schedule' }));
  bind('#task-estimated', (v) => updateTask(id, { estimatedMinutes: Number(v) || 0 }));
  root.querySelector('#task-tags')?.addEventListener('change', (e) => updateTask(id, { tags: parseTags(e.target.value) }));
  root.querySelector('#task-blocked')?.addEventListener('change', (e) => updateTask(id, { blocked: e.target.checked }));
  bind('#task-cue', (v) => updateTask(id, { cue: v }));
  bind('#task-blocked-reason', (v) => updateTask(id, { blockedReason: v }));

  root.querySelector('form[data-form="add-subtask"]')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const title = (e.target.querySelector('[name="title"]')?.value || '').trim();
    if (title) { addSubtask(id, title); e.target.reset(); }
  });
  root.querySelector('form[data-form="add-comment"]')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const content = (e.target.querySelector('[name="content"]')?.value || '').trim();
    if (content) { addComment(id, content); e.target.reset(); }
  });
}

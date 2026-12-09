// pages/projects.js — liste + fiche projet + sous-pages
import { escapeHtml, formatDateFr, formatDateShortFr, todayStr, addDays, relativeTime, stripMarkdown, truncate, pickColor, uid, safeUrl } from '../core.js';
import { renderMarkdown } from '../markdown.js';
import {
  getState, createProject, updateProject, deleteProject, projectProgress, projectTasks, projectStatusOf, PROJECT_STATUSES,
  PRIORITIES, createTask, toggleTask, addMilestone, toggleMilestone, deleteMilestone, pushActivity, mutate,
  TASK_STATUSES, setTaskStatus, ACTIVITY_TYPES, setSettings,
} from '../store.js';
import { icon, PROJECT_EMOJIS } from '../icons.js';
import { statCard, progressBar, progressRing, emptyState, renderTags, openModal, field, input, select, textarea, toast, formData, confirmDialog, parseTags } from '../components.js';
import { renderTaskCard } from '../taskCard.js';
import { navigate } from '../router.js';
import { createReminderModal, remindersForTarget, formatReminderAt } from '../reminders.js';

// ============ formulaires ============
export function projectFormModal(project = null) {
  const isEdit = !!project;
  const p = project || {};
  const body = `
    <form id="project-form">
      <div class="form-row">
        ${field('Nom du projet', input('name', p.name || '', { required: true, placeholder: 'Mon projet' }))}
        ${field('Emoji', input('emoji', p.emoji || '📁', { placeholder: '📁' }))}
      </div>
      <div class="emoji-suggestions">${PROJECT_EMOJIS.map((e) => `<button type="button" class="emoji-sugg" data-emoji="${e}">${e}</button>`).join('')}</div>
      ${field('Description', textarea('description', p.description || '', { rows: 3, placeholder: 'Quel est le but ? Quels sont les critères de réussite ?' }))}
      <div class="form-row">
        ${field('Statut', select('status', PROJECT_STATUSES.map((x) => ({ value: x.value, label: `${x.emoji} ${x.label}` })), p.status || 'in-progress'))}
        ${field('Priorité', select('priority', PRIORITIES.map((x) => ({ value: x.value, label: x.label })), p.priority || 'medium'))}
      </div>
      <div class="form-row">
        ${field('Catégorie', input('category', p.category || '', { placeholder: 'Études, Perso, Travail…' }))}
        ${field('Couleur', `<input class="input input-color" type="color" name="color" value="${p.color || pickColor(getState().projects.length)}">`)}
      </div>
      <div class="form-row">
        ${field('Date de début', input('startDate', p.startDate || '', { type: 'date' }))}
        ${field('Échéance', input('dueDate', p.dueDate || '', { type: 'date' }))}
      </div>
      ${field('Tags (séparés par des virgules)', input('tags', (p.tags || []).join(', '), { placeholder: 'web, études, urgent' }))}
      <div class="modal-footer-inline">
        <button type="submit" class="btn btn-primary">${isEdit ? 'Enregistrer' : 'Créer le projet'}</button>
      </div>
    </form>`;

  return openModal(body, {
    title: isEdit ? 'Modifier le projet' : 'Nouveau projet',
    className: 'modal-md',
    onMount: (overlay, close) => {
      const form = overlay.querySelector('#project-form');
      overlay.querySelectorAll('.emoji-sugg').forEach((btn) => btn.addEventListener('click', () => { form.querySelector('[name="emoji"]').value = btn.dataset.emoji; }));
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const data = formData(form);
        const payload = {
          name: (data.name || '').trim() || 'Sans nom',
          emoji: (data.emoji || '📁').trim() || '📁',
          description: data.description || '',
          status: data.status || 'in-progress',
          priority: data.priority || 'medium',
          category: data.category || '',
          color: data.color || pickColor(0),
          startDate: data.startDate || '',
          dueDate: data.dueDate || '',
          tags: parseTags(data.tags),
        };
        if (isEdit) { updateProject(project.id, payload); toast('Projet enregistré', 'success'); }
        else { const created = createProject(payload); toast('Projet créé', 'success'); close(); navigate(`/projects/${created.id}`); return; }
        close();
      });
    },
  });
}

// ============ liste ============
function renderSimpleProjects(s, query = {}) {
  const q = (query.q || '').trim().toLowerCase();
  let projects = s.projects.filter((p) => p.status !== 'archived');
  if (q) projects = projects.filter((p) => `${p.name} ${p.description}`.toLowerCase().includes(q));
  projects.sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));

  return `
  <div class="page simple-projects">
    <div class="card">
      <form class="inline-add" id="simple-project-form">
        <input class="input" name="name" placeholder="Créer un projet…" aria-label="Créer un projet" required>
        <button class="btn btn-primary" type="submit">Créer</button>
      </form>
      <p class="muted small" style="margin-top:8px">Un nom suffit. Tu pourras ajouter détails, tâches et échéances après.</p>
    </div>
    ${projects.length ? `<div class="projects-grid" style="margin-top:16px">${projects.map((p) => renderProjectCard(p, s)).join('')}</div>`
      : `<div style="margin-top:16px">${emptyState('projects', 'Aucun projet', 'Crée ton premier projet.', '<button class="btn btn-sm btn-primary" data-action="create-project">Créer un projet</button>')}</div>`}
    <div class="simple-footer">
      <span>Catégories, priorités, jalons, liens, filtres…</span>
      <button class="btn btn-ghost btn-sm" type="button" data-action="enable-advanced">Mode avancé</button>
    </div>
  </div>`;
}

function renderProjectCard(p, s) {
  const pct = projectProgress(p, s);
  const tasks = s.tasks.filter((t) => t.projectId === p.id);
  const done = tasks.filter((t) => t.status === 'done').length;
  const status = projectStatusOf(p.status);
  const overdue = p.dueDate && p.dueDate < todayStr() && p.status !== 'done';
  const nextAction = projectNextAction(p, s);
  return `
    <article class="card project-card" style="--project-color:${p.color || 'var(--accent)'}">
      <a class="project-card-link" href="#/projects/${p.id}">
        <div class="project-card-head">
          <span class="project-emoji big">${escapeHtml(p.emoji || '📁')}</span>
          <div class="project-card-title">
            <h3>${escapeHtml(p.name)}</h3>
            ${p.category ? `<span class="muted small">${escapeHtml(p.category)}</span>` : ''}
          </div>
          <span class="chip" style="--chip-color:${status.color}">${status.emoji} ${status.label}</span>
        </div>
        ${p.description ? `<p class="project-desc">${escapeHtml(truncate(stripMarkdown(p.description), 110))}</p>` : `<p class="project-desc muted">Un résultat clair suffit. Ajoute une prochaine action concrète.</p>`}
        <div class="project-next"><span>Prochaine action</span><strong>${nextAction ? escapeHtml(nextAction.title) : 'Ajouter une action'}</strong></div>
        ${progressBar(pct, p.color || 'var(--accent)')}
        <div class="project-card-foot">
          <span>${done}/${tasks.length} tâche${tasks.length > 1 ? 's' : ''}</span>
          <span>${pct} %</span>
        </div>
        <div class="project-card-meta">
          ${p.dueDate ? `<span class="chip ${overdue ? 'overdue' : ''}">📅 ${escapeHtml(formatDateShortFr(p.dueDate))}</span>` : ''}
          ${renderTags(p.tags || [], 3)}
          ${p.milestones?.length ? `<span class="chip">🏁 ${p.milestones.filter((m) => m.done).length}/${p.milestones.length}</span>` : ''}
        </div>
      </a>
    </article>`;
}

export function projectNextAction(p, s = getState()) {
  const prioWeight = { urgent: 4, high: 3, medium: 2, low: 1 };
  const tasks = projectTasks(p.id, s).filter((t) => t.status !== 'done' && !t.blocked).sort((a, b) => ((a.scheduledDate || a.dueDate || '9999').localeCompare(b.scheduledDate || b.dueDate || '9999')) || (prioWeight[b.priority] || 0) - (prioWeight[a.priority] || 0)); if (tasks[0]) return tasks[0];
  const blocked = projectTasks(p.id, s).filter((t) => t.status !== 'done' && t.blocked); if (blocked[0]) return { ...blocked[0], title: `Débloquer : ${blocked[0].title}` };
  const milestone = (p.milestones || []).find((m) => !m.done); return milestone ? { title: milestone.title, id: '', synthetic: true } : null;
}

export function projectHealth(p, s = getState()) {
  if (p.status === 'done') return { level: 'green', label: 'Terminé', reasons: [] }; if (p.status === 'paused' || p.status === 'archived') return { level: 'amber', label: 'En pause', reasons: ['Projet non actif'] };
  const tasks = projectTasks(p.id, s); const open = tasks.filter((t) => t.status !== 'done'); const today = todayStr();
  const overdue = open.filter((t) => t.dueDate && t.dueDate < today); const blocked = open.filter((t) => t.blocked); const next = projectNextAction(p, s); const reasons = [];
  if (overdue.length) reasons.push(`${overdue.length} tâche(s) en retard`); if (blocked.length) reasons.push(`${blocked.length} bloquant(s)`); if (!next && open.length === 0 && !(p.milestones || []).some((m) => !m.done)) reasons.push('Aucune prochaine action');
  if (!next && open.length === 0 && (p.milestones || []).some((m) => !m.done)) reasons.push('Jalon restant sans tâche active');
  if (p.dueDate && p.dueDate < today) reasons.push('Projet en retard'); else if (p.dueDate && p.dueDate <= addDays(today, 7) && projectProgress(p, s) < 100) reasons.push('Échéance proche');
  let level = 'green'; if (overdue.length || blocked.length || p.dueDate && p.dueDate < today) level = 'red'; else if (reasons.length) level = 'amber';
  return { level, label: level === 'green' ? 'Sain' : level === 'amber' ? 'À surveiller' : 'À risque', reasons };
}

export function renderProjects(params = {}, query = {}) {
  const s = getState();
  if (s.settings.simpleMode !== false) return renderSimpleProjects(s, query);
  const q = (query.q || '').trim().toLowerCase();
  const statusFilter = query.status || '';
  const tagFilter = query.tag || '';
  const sort = query.sort || 'updated';

  let projects = [...s.projects];
  if (q) projects = projects.filter((p) => `${p.name} ${p.description} ${(p.tags || []).join(' ')} ${p.category}`.toLowerCase().includes(q));
  if (statusFilter) projects = projects.filter((p) => p.status === statusFilter);
  else projects = projects.filter((p) => p.status !== 'archived' || query.showArchived);
  if (tagFilter) projects = projects.filter((p) => (p.tags || []).includes(tagFilter));

  const sorters = {
    name: (a, b) => (a.name || '').localeCompare(b.name || ''),
    created: (a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''),
    updated: (a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''),
    due: (a, b) => (a.dueDate || '9999').localeCompare(b.dueDate || '9999'),
    progress: (a, b) => projectProgress(b, s) - projectProgress(a, s),
  };
  projects.sort(sorters[sort] || sorters.updated);

  const allTags = [...new Set(s.projects.flatMap((p) => p.tags || []))].sort();
  const totalTasks = s.tasks.length;
  const doneTasks = s.tasks.filter((t) => t.status === 'done').length;

  return `
  <div class="page">
    <div class="page-toolbar">
      <div class="toolbar-left">
        <input class="input search-input" id="projects-search" type="search" placeholder="Rechercher un projet…" value="${escapeHtml(query.q || '')}">
        ${select('status-filter', [{ value: '', label: 'Tous les statuts' }, ...PROJECT_STATUSES.map((x) => ({ value: x.value, label: x.label }))], statusFilter, { placeholder: null })}
      </div>
      <div class="toolbar-right">
        ${select('sort', [
          { value: 'updated', label: 'Récemment modifiés' }, { value: 'created', label: 'Récemment créés' }, { value: 'name', label: 'Nom' }, { value: 'due', label: 'Échéance' }, { value: 'progress', label: 'Progression' },
        ], sort, { placeholder: null })}
        <button class="btn btn-primary" data-action="create-project">${icon('plus')} Nouveau projet</button>
      </div>
    </div>

    ${allTags.length ? `<div class="chip-row" id="tag-filters">${allTags.map((t) => `<button class="chip chip-btn ${tagFilter === t ? 'active' : ''}" data-action="filter-tag" data-tag="${escapeHtml(t)}">${escapeHtml(t)}</button>`).join('')}</div>` : ''}

    <div class="stat-grid small">
      ${statCard('Projets', s.projects.filter((p) => p.status !== 'archived').length, `${s.projects.filter((p) => p.status === 'done').length} terminés`, 'projects', 'var(--accent)')}
      ${statCard('En cours', s.projects.filter((p) => p.status === 'in-progress').length, 'actifs', 'activity', '#60a5fa')}
      ${statCard('Tâches liées', totalTasks, `${doneTasks} terminées`, 'tasks', '#34d399')}
      ${statCard('Échéance proche', s.projects.filter((p) => p.dueDate && p.dueDate <= addDays(todayStr(), 7) && p.status !== 'done' && p.status !== 'archived').length, 'dans les 7 jours', 'calendar', '#fbbf24')}
    </div>

    ${projects.length ? `<div class="grid-3 projects-grid">${projects.map((p) => renderProjectCard(p, s)).join('')}</div>`
      : emptyState('projects', 'Aucun projet', s.projects.length ? 'Aucun projet ne correspond à ta recherche.' : 'Crée ton premier projet pour t’organiser.', `<button class="btn btn-primary btn-sm" data-action="create-project">Nouveau projet</button>`)}
  </div>`;
}

export function mountProjects(root, params = {}, query = {}) {
  root.querySelector('#simple-project-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const name = (e.target.querySelector('[name="name"]')?.value || '').trim();
    if (!name) return;
    const p = createProject({ name });
    navigate(`/projects/${p.id}`);
  });

  root.querySelector('#projects-search')?.addEventListener('input', (e) => {
    const value = e.target.value;
    clearTimeout(root._searchT);
    root._searchT = setTimeout(() => replaceQuery({ q: value }), 250);
  });
  root.querySelector('[name="status-filter"]')?.addEventListener('change', (e) => replaceQuery({ status: e.target.value, tag: '' }));
  root.querySelector('[name="sort"]')?.addEventListener('change', (e) => replaceQuery({ sort: e.target.value }));

  root.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-action]');
    if (!btn) return;
    const action = btn.dataset.action;
    if (action === 'create-project') projectFormModal();
    else if (action === 'enable-advanced') { setSettings({ simpleMode: false }); document.dispatchEvent(new CustomEvent('atlas:rendershell')); }
    else if (action === 'filter-tag') { const tag = btn.dataset.tag; replaceQuery({ tag: query.tag === tag ? '' : tag }); }
    else if (action === 'toggle-task') toggleTask(btn.dataset.id);
  });
}

function replaceQuery(patch) {
  const params = new URLSearchParams(location.hash.split('?')[1] || '');
  for (const [k, v] of Object.entries(patch)) { if (v) params.set(k, v); else params.delete(k); }
  const s = params.toString();
  location.hash = `#/projects${s ? '?' + s : ''}`;
}

// ============ fiche projet ============
export function renderProject(params = {}, query = {}) {
  const s = getState();
  const p = s.projects.find((x) => x.id === params.id);
  if (!p) return emptyState('projects', 'Projet introuvable', 'Il a peut-être été supprimé.', `<a class="btn btn-sm" href="#/projects">Retour</a>`);

  const pct = projectProgress(p, s);
  const health = projectHealth(p, s); const nextAction = projectNextAction(p, s);
  const tasks = projectTasks(p.id, s);
  const doneTasks = tasks.filter((t) => t.status === 'done').length;
  const doingTasks = tasks.filter((t) => t.status === 'doing').length;
  const todoTasks = tasks.filter((t) => t.status === 'todo').length;
  const status = projectStatusOf(p.status);
  const milestones = p.milestones || [];
  const links = p.links || [];
  const linkedReminders = remindersForTarget('project', p.id);
  const overdue = p.dueDate && p.dueDate < todayStr() && p.status !== 'done';
  const tab = query.tab || 'overview';

  const projectActivities = s.activities
    .filter((a) => a.meta && (a.meta.id === p.id || a.meta.projectId === p.id))
    .sort((a, b) => b.at.localeCompare(a.at)).slice(0, 30);

  const tabs = [
    { key: 'overview', label: 'Vue d’ensemble', icon: 'home' },
    { key: 'tasks', label: `Tâches (${tasks.length})`, icon: 'tasks' },
    { key: 'kanban', label: 'Kanban', icon: 'kanban' },
    { key: 'milestones', label: `Jalons (${milestones.filter((m) => m.done).length}/${milestones.length})`, icon: 'flag' },
    { key: 'notes', label: 'Notes', icon: 'note' },
    { key: 'links', label: `Liens (${links.length})`, icon: 'link' },
    { key: 'activity', label: 'Activité', icon: 'activity' },
  ];

  const tabHtml = tabs.map((t) => `<a class="tab ${tab === t.key ? 'active' : ''}" href="#/projects/${p.id}?tab=${t.key}">${icon(t.icon)} ${escapeHtml(t.label)}</a>`).join('');

  let body = '';

  if (tab === 'overview') {
    const recent = [...tasks].sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || '')).slice(0, 5);
    body = `
      <div class="grid-2">
        <div>
          ${p.description ? `<div class="card markdown-body">${renderMarkdown(p.description)}</div>` : `<div class="card">${emptyState('note', 'Pas de description', 'Ajoute une description pour cadrer le projet.')}</div>`}
          <div class="card" style="margin-top:16px">
            <h3>Dernières tâches</h3>
            ${recent.length ? `<div class="task-list">${recent.map((t) => renderTaskCard(t, s, { compact: true, showProject: false })).join('')}</div>` : `<p class="muted">Aucune tâche pour l’instant.</p>`}
          </div>
        </div>
        <div>
          <div class="card">
            <h3>Infos</h3>
            <dl class="info-list">
              <dt>Statut</dt><dd><span class="chip" style="--chip-color:${status.color}">${status.emoji} ${status.label}</span></dd>
              <dt>Priorité</dt><dd>${(PRIORITIES.find((x) => x.value === p.priority) || PRIORITIES[1]).label}</dd>
              <dt>Catégorie</dt><dd>${p.category ? escapeHtml(p.category) : '—'}</dd>
              <dt>Créé le</dt><dd>${p.createdAt ? formatDateFr(todayStr(new Date(p.createdAt))) : '—'}</dd>
              <dt>Début</dt><dd>${p.startDate ? formatDateFr(p.startDate) : '—'}</dd>
              <dt>Échéance</dt><dd>${p.dueDate ? `${formatDateFr(p.dueDate)} ${overdue ? '<span class="overdue-text">(en retard)</span>' : ''}` : '—'}</dd>
              <dt>Tags</dt><dd>${renderTags(p.tags || []) || '—'}</dd>
              <dt>Modifié</dt><dd>${relativeTime(p.updatedAt)}</dd>
            </dl>
          </div>
          <div class="card" style="margin-top:16px">
            <h3>Progression</h3>
            ${progressBar(pct, p.color || 'var(--accent)', 10)}
            <p class="muted small" style="margin-top:8px">${doneTasks}/${tasks.length} tâches · ${milestones.filter((m) => m.done).length}/${milestones.length} jalons</p>
          </div>
        </div>
      </div>`;
  } else if (tab === 'tasks') {
    const open = tasks.filter((t) => t.status !== 'done');
    const done = tasks.filter((t) => t.status === 'done');
    body = `
      <div class="card">
        <form class="inline-add" data-form="add-task">
          <input class="input" name="title" placeholder="Ajouter une tâche…" required>
          <select class="input" name="priority"><option value="low">Basse</option><option value="medium" selected>Moyenne</option><option value="high">Haute</option><option value="urgent">Urgente</option></select>
          <input class="input" type="date" name="dueDate">
          <button class="btn btn-primary" type="submit">Ajouter</button>
        </form>
      </div>
      <div class="card" style="margin-top:16px">
        ${open.length ? `<div class="task-list">${open.map((t) => renderTaskCard(t, s, { showProject: false })).join('')}</div>` : `<p class="muted">Aucune tâche en cours.</p>`}
        ${done.length ? `<details class="done-details"><summary>${done.length} tâche${done.length > 1 ? 's' : ''} terminée${done.length > 1 ? 's' : ''}</summary><div class="task-list">${done.map((t) => renderTaskCard(t, s, { showProject: false })).join('')}</div></details>` : ''}
      </div>`;
  } else if (tab === 'kanban') {
    body = `
      <div class="kanban">
        ${TASK_STATUSES.map((col) => {
          const colTasks = tasks.filter((t) => t.status === col.value).sort((a, b) => (a.order || 0) - (b.order || 0));
          return `
            <div class="kanban-col">
              <div class="kanban-col-head"><span class="kanban-col-title">${col.emoji} ${col.label}</span><span class="kanban-count">${colTasks.length}</span></div>
              <div class="kanban-list">
                ${colTasks.map((t) => `
                  <a class="kanban-card" href="#/tasks/${t.id}">
                    <div class="kanban-card-title">${escapeHtml(t.title)}</div>
                    <div class="kanban-card-meta">
                      ${(PRIORITIES.find((x) => x.value === t.priority) || PRIORITIES[1]).emoji}
                      ${t.dueDate ? `📅 ${escapeHtml(formatDateShortFr(t.dueDate))}` : ''}
                    </div>
                  </a>`).join('') || `<div class="kanban-empty">Vide</div>`}
              </div>
              <form class="kanban-add" data-form="kanban-add" data-status="${col.value}">
                <input class="input" name="title" placeholder="+ Ajouter" >
              </form>
            </div>`;
        }).join('')}
      </div>
      <p class="muted small" style="margin-top:12px">Pour le glisser-déposer entre colonnes, utilise la page <a href="#/kanban?project=${p.id}">Kanban</a>.</p>`;
  } else if (tab === 'milestones') {
    body = `
      <div class="card">
        <form class="inline-add" data-form="add-milestone">
          <input class="input" name="title" placeholder="Nouveau jalon…" required>
          <button class="btn btn-primary" type="submit">Ajouter</button>
        </form>
      </div>
      <div class="card" style="margin-top:16px">
        ${milestones.length ? `<ul class="milestone-list">${milestones.map((m) => `
            <li class="milestone ${m.done ? 'done' : ''}">
              <button class="task-check ${m.done ? 'checked' : ''}" data-action="toggle-milestone" data-id="${m.id}" aria-label="Terminer">${m.done ? '✔' : ''}</button>
              <span class="milestone-title">${escapeHtml(m.title)}</span>
              <button class="icon-btn" data-action="delete-milestone" data-id="${m.id}" aria-label="Supprimer">${icon('trash')}</button>
            </li>`).join('')}</ul>` : emptyState('flag', 'Aucun jalon', 'Découpe ton projet en étapes claires.')}
      </div>`;
  } else if (tab === 'notes') {
    body = `
      <div class="card">
        <textarea class="input" id="project-notes" rows="14" placeholder="Notes libres, idées, liens, décisions… (markdown)">${escapeHtml(p.notes || '')}</textarea>
        <div class="editor-actions"><button class="btn btn-primary btn-sm" data-action="save-notes">Enregistrer</button></div>
      </div>
      ${p.notes ? `<div class="card markdown-body" style="margin-top:16px">${renderMarkdown(p.notes)}</div>` : ''}`;
  } else if (tab === 'links') {
    body = `
      <div class="card">
        <form class="inline-add" data-form="add-link">
          <input class="input" name="title" placeholder="Titre du lien" required>
          <input class="input" name="url" type="url" placeholder="https://…" required>
          <button class="btn btn-primary" type="submit">Ajouter</button>
        </form>
      </div>
      <div class="card" style="margin-top:16px">
        ${links.length ? `<ul class="links-list">${links.map((l, i) => `
            <li>${safeUrl(l.url) ? `<a href="${escapeHtml(safeUrl(l.url))}" target="_blank" rel="noopener noreferrer">${escapeHtml(l.title || l.url)} ↗</a>` : `<span class="muted">${escapeHtml(l.title || l.url)} (lien non ouvrable)</span>`}
            <button class="icon-btn" data-action="delete-link" data-index="${i}" aria-label="Supprimer">${icon('trash')}</button></li>`).join('')}</ul>` : `<p class="muted">Aucun lien.</p>`}
      </div>`;
  } else if (tab === 'activity') {
    body = `<div class="card">${projectActivities.length ? `<div class="activity-list">${projectActivities.map((a) => {
      const typeInfo = ACTIVITY_TYPES[a.type] || ACTIVITY_TYPES.system;
      return `<div class="activity-item"><span class="activity-icon" style="--act-color:${typeInfo.color}">${typeInfo.emoji}</span><span class="activity-msg">${escapeHtml(a.message)}</span><span class="activity-time">${relativeTime(a.at)}</span></div>`;
    }).join('')}</div>` : `<p class="muted">Aucune activité.</p>`}</div>`;
  }

  return `
  <div class="page project-detail" style="--project-color:${p.color || 'var(--accent)'}">
    <div class="page-toolbar">
      <a class="btn btn-ghost btn-sm" href="#/projects">← Projets</a>
      <div class="toolbar-right">
        <button class="btn btn-ghost btn-sm" data-action="edit-project">${icon('edit')} Modifier</button>
        <select class="input input-sm" id="project-status-select" aria-label="Statut">
          ${PROJECT_STATUSES.map((x) => `<option value="${x.value}" ${x.value === p.status ? 'selected' : ''}>${x.emoji} ${x.label}</option>`).join('')}
        </select>
        <button class="btn btn-ghost btn-sm" data-action="archive-project">${p.status === 'archived' ? 'Désarchiver' : 'Archiver'}</button>
        <button class="btn btn-danger btn-sm" data-action="delete-project" aria-label="Supprimer le projet">${icon('trash')}</button>
      </div>
    </div>

    <header class="project-header card">
      ${progressRing(pct, 88, 9, p.color || 'var(--accent)')}
      <div class="project-header-main">
        <h1><span class="project-emoji big">${escapeHtml(p.emoji || '📁')}</span> ${escapeHtml(p.name)}</h1>
        ${p.description && tab !== 'overview' ? `<p class="muted">${escapeHtml(truncate(stripMarkdown(p.description), 160))}</p>` : ''}
        <div class="project-header-meta">
          <span class="chip" style="--chip-color:${status.color}">${status.emoji} ${status.label}</span>
          ${p.dueDate ? `<span class="chip ${overdue ? 'overdue' : ''}">📅 ${escapeHtml(formatDateFr(p.dueDate))}</span>` : ''}
          ${renderTags(p.tags || [], 5)}
        </div>
      </div>
      <div class="project-header-stats">
        ${statCard('À faire', todoTasks, '', 'circle', '#94a3b8')}
        ${statCard('En cours', doingTasks, '', 'activity', '#60a5fa')}
        ${statCard('Terminées', doneTasks, '', 'check-circle', '#34d399')}
      </div>
    </header>

    <section class="card project-health" style="margin-top:16px">
      <div class="section-header"><div><h3>Santé du projet</h3><p class="muted small">${health.reasons.length ? escapeHtml(health.reasons.join(' · ')) : 'Rien ne bloque. Continue.'}</p></div><span class="health-badge health-${health.level}">${health.label}</span></div>
      <div class="grid-2">
        <div><h4>Prochaine action</h4>${nextAction ? `${nextAction.id ? `<a href="#/tasks/${nextAction.id}">${escapeHtml(nextAction.title)}</a>` : escapeHtml(nextAction.title)}` : `<span class="muted">Ajoute une tâche ou un jalon concret.</span>`}</div>
        <div><h4>Bloquants</h4>${tasks.filter((t) => t.status !== 'done' && t.blocked).length ? `<ul class="blockers-list">${tasks.filter((t) => t.status !== 'done' && t.blocked).slice(0, 5).map((t) => `<li><a href="#/tasks/${t.id}">${escapeHtml(t.title)}</a>${t.blockedReason ? `<span class="muted small">${escapeHtml(t.blockedReason)}</span>` : ''}</li>`).join('')}</ul>` : `<span class="muted">Aucun blocage signalé.</span>`}</div>
      </div>
    </section>

    <section class="card project-reminders" style="margin-top:16px">
      <div class="section-header"><div><h3>Rappels projet</h3><p class="muted small">Échéances, relances, check-ins.${linkedReminders.length ? ` ${linkedReminders.length} rappel${linkedReminders.length > 1 ? 's' : ''}.` : ''}</p></div><button class="btn btn-sm btn-primary" data-action="add-project-reminder">🔔 Ajouter un rappel</button></div>
      ${linkedReminders.length ? `<ul class="reminder-list">${linkedReminders.map((r) => `<li>${r.enabled ? '🔔' : '🔕'} ${escapeHtml(r.title)} <small class="muted">${escapeHtml(formatReminderAt(r.at))}</small></li>`).join('')}</ul>` : ''}
    </section>

    <nav class="tabs">${tabHtml}</nav>
    <section class="tab-body">${body}</section>
  </div>`;
}

export function mountProject(root, params = {}, query = {}) {
  const id = params.id;
  const p = getState().projects.find((x) => x.id === id);
  if (!p) return;

  root.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-action]');
    if (!btn) return;
    const action = btn.dataset.action;
    if (action === 'toggle-task') toggleTask(btn.dataset.id);
    else if (action === 'add-project-reminder') { createReminderModal({ targetType: 'project', targetId: id, title: `Rappel projet : ${p.name}`, message: p.description ? p.description.slice(0, 300) : '', at: p.dueDate ? new Date(p.dueDate + 'T09:00:00').toISOString() : undefined }); }
    else if (action === 'edit-project') projectFormModal(p);
    else if (action === 'delete-project') {
      if (await confirmDialog(`Supprimer le projet « ${p.name} » ? Les tâches seront conservées mais détachées.`, { title: 'Supprimer le projet', danger: true, confirmText: 'Supprimer' })) {
        deleteProject(id); toast('Projet supprimé', 'success'); navigate('/projects');
      }
    } else if (action === 'archive-project') { updateProject(id, { status: p.status === 'archived' ? 'in-progress' : 'archived' }); }
    else if (action === 'toggle-milestone') toggleMilestone(id, btn.dataset.id);
    else if (action === 'delete-milestone') deleteMilestone(id, btn.dataset.id);
    else if (action === 'save-notes') { const ta = root.querySelector('#project-notes'); if (ta) { updateProject(id, { notes: ta.value }); toast('Notes enregistrées', 'success'); } }
    else if (action === 'delete-link') {
      const links = [...(p.links || [])]; links.splice(Number(btn.dataset.index), 1); updateProject(id, { links });
    }
  });

  root.querySelector('#project-status-select')?.addEventListener('change', (e) => updateProject(id, { status: e.target.value }));

  root.querySelector('form[data-form="add-task"]')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const data = formData(e.target);
    const title = (data.title || '').trim();
    if (!title) return;
    createTask({ title, projectId: id, priority: data.priority || 'medium', dueDate: data.dueDate || '' });
    e.target.reset();
  });

  root.querySelectorAll('form[data-form="kanban-add"]').forEach((form) => form.addEventListener('submit', (e) => {
    e.preventDefault();
    const title = (form.querySelector('[name="title"]')?.value || '').trim();
    if (!title) return;
    createTask({ title, projectId: id, status: form.dataset.status || 'todo' });
    form.reset();
  }));

  root.querySelector('form[data-form="add-milestone"]')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const input = e.target.querySelector('[name="title"]');
    const title = (input?.value || '').trim();
    if (title) { addMilestone(id, title); e.target.reset(); }
  });

  root.querySelector('form[data-form="add-link"]')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const data = formData(e.target);
    const url = (data.url || '').trim();
    const title = (data.title || '').trim();
    if (!url) return;
    const links = [...(p.links || []), { title: title || url, url }];
    updateProject(id, { links });
    e.target.reset();
  });
}

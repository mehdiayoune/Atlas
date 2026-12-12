// pages/kanban.js — tableau Kanban drag & drop
import { escapeHtml, formatDateShortFr, todayStr } from '../core.js';
import { getState, TASK_STATUSES, PRIORITIES, setTaskStatus, createTask, toggleTask, priorityOf } from '../store.js';
import { icon } from '../icons.js';
import { emptyState, renderTags } from '../components.js';
import { navigate } from '../router.js';
import { createTaskModal } from './tasks.js';

let draggingId = null;

function renderKanbanCard(t, s) {
  const prio = priorityOf(t.priority);
  const project = t.projectId ? s.projects.find((p) => p.id === t.projectId) : null;
  const subs = t.subtasks || [];
  const subDone = subs.filter((x) => x.done).length;
  const overdue = t.status !== 'done' && t.dueDate && t.dueDate < todayStr();
  return `
    <div class="kanban-card" draggable="true" data-task-id="${t.id}" tabindex="0" role="listitem" aria-describedby="kanban-instructions">
      <div class="kanban-card-title">${escapeHtml(t.title || 'Sans titre')}</div>
      <div class="kanban-card-meta">
        <span title="Priorité ${prio.label}">${prio.emoji}</span>
        ${t.dueDate ? `<span class="chip chip-due ${overdue ? 'overdue' : ''}">📅 ${escapeHtml(formatDateShortFr(t.dueDate))}</span>` : ''}
        ${project ? `<span class="chip chip-project" style="--chip-color:${project.color || 'var(--accent)'}">${escapeHtml(project.emoji || '📁')} ${escapeHtml(project.name)}</span>` : ''}
      </div>
      ${renderTags((t.tags || []).slice(0, 3))}
      ${subs.length ? `<div class="mini-progress" title="${subDone}/${subs.length}"><div class="mini-progress-fill" style="width:${Math.round((subDone / subs.length) * 100)}%"></div></div>` : ''}

    </div>`;
}

export function renderKanban(params = {}, query = {}) {
  const s = getState();
  const projectFilter = query.project || '';
  const q = (query.q || '').trim().toLowerCase();
  const projects = s.projects.filter((p) => p.status !== 'archived');

  let tasks = [...s.tasks];
  if (projectFilter) tasks = tasks.filter((t) => t.projectId === projectFilter);
  if (q) tasks = tasks.filter((t) => `${t.title} ${t.description}`.toLowerCase().includes(q));

  const columns = TASK_STATUSES.map((col) => {
    const colTasks = tasks.filter((t) => t.status === col.value).sort((a, b) => (a.order || 0) - (b.order || 0));
    return `
      <section class="kanban-col" data-status="${col.value}" aria-label="${col.label}">
        <header class="kanban-col-head">
          <span class="kanban-col-title">${col.emoji} ${col.label}</span>
          <span class="kanban-count">${colTasks.length}</span>
        </header>
        <div class="kanban-list" data-status="${col.value}" role="list" aria-label="${col.label}">
          ${colTasks.map((t) => renderKanbanCard(t, s)).join('') || `<div class="kanban-empty">Glisse une tâche ici</div>`}
        </div>
        <form class="kanban-add" data-form="kanban-add" data-status="${col.value}">
          <input class="input" name="title" placeholder="+ Ajouter une tâche" aria-label="Ajouter une tâche">
        </form>
      </section>`;
  }).join('');

  return `
  <div class="page kanban-page">
    <div class="page-toolbar">
      <div class="toolbar-left">
        <select class="input" id="kanban-project" aria-label="Projet"><option value="">Tous les projets</option>${projects.map((p) => `<option value="${p.id}" ${p.id === projectFilter ? 'selected' : ''}>${escapeHtml((p.emoji || '📁') + ' ' + p.name)}</option>`).join('')}</select>
        <input class="input search-input" id="kanban-search" type="search" aria-label="Filtrer les tâches" placeholder="Filtrer…" value="${escapeHtml(query.q || '')}">
      </div>
      <div class="toolbar-right"><button class="btn btn-primary" data-action="create-task">${icon('plus')} Nouvelle tâche</button></div>
    </div>
    <p id="kanban-instructions" class="sr-only">Glisse une carte d’une colonne à l’autre. Au clavier : flèche gauche ou droite change la carte de colonne, Entrée ouvre la tâche. Sur écran tactile, des boutons de déplacement restent disponibles.</p>
    <p class="kanban-hint muted small">Glisse une carte entre les colonnes. Au clavier : flèches gauche / droite.</p>
    <div class="kanban">${columns}</div>
    ${!tasks.length ? emptyState('kanban', 'Aucune tâche', 'Ajoute des tâches et organise-les par colonne.') : ''}
  </div>`;
}

export function mountKanban(root, params = {}, query = {}) {
  // Filtres
  root.querySelector('#kanban-project')?.addEventListener('change', (e) => replaceQuery({ project: e.target.value }));
  root.querySelector('#kanban-search')?.addEventListener('input', (e) => { clearTimeout(root._kt); root._kt = setTimeout(() => replaceQuery({ q: e.target.value }), 250); });

  root.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-action="create-task"]');
    if (btn) { createTaskModal({ projectId: query.project || '' }); return; }
    // clic sur carte (si pas de drag), sauf contrôles internes
    if (e.target.closest('.kanban-move-select, .kanban-add, .kanban-card-controls')) return;
    const card = e.target.closest('.kanban-card');
    if (card && !root._justDragged) navigate(`/tasks/${card.dataset.taskId}`);
  });

  // Alternative sans glisser-déposer + clavier + annonce
  root.addEventListener('change', (e) => {
    const sel = e.target.closest('.kanban-move-select');
    if (!sel || !sel.value) return;
    const id = sel.dataset.id; const status = sel.value;
    const task = getState().tasks.find((t) => t.id === id);
    const col = TASK_STATUSES.find((x) => x.value === status);
    setTaskStatus(id, status);
    const msg = `« ${task?.title || 'Tâche'} » déplacée vers ${col?.label || status}.`;
    const announcer = document.getElementById('sr-announcer'); if (announcer) announcer.textContent = msg;
    setTimeout(() => { document.querySelector(`.kanban-card[data-task-id="${CSS.escape(id)}"] .kanban-move-select`)?.focus(); }, 0);
  });

  root.querySelectorAll('.kanban-card').forEach((card) => {
    card.addEventListener('click', (e) => { if (e.target.closest('.kanban-move-select')) e.stopPropagation(); });
    card.addEventListener('keydown', (e) => {
      if (e.target !== card) return;
      if (e.key === 'Enter') { e.preventDefault(); navigate(`/tasks/${card.dataset.taskId}`); return; }
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        e.preventDefault();
        const t = getState().tasks.find((x) => x.id === card.dataset.taskId); if (!t) return;
        const idx = TASK_STATUSES.findIndex((x) => x.value === t.status);
        const nextIdx = e.key === 'ArrowRight' ? Math.min(TASK_STATUSES.length - 1, idx + 1) : Math.max(0, idx - 1);
        if (nextIdx === idx) return;
        setTaskStatus(t.id, TASK_STATUSES[nextIdx].value);
        const announcer = document.getElementById('sr-announcer'); if (announcer) announcer.textContent = `« ${t.title || 'Tâche'} » déplacée vers ${TASK_STATUSES[nextIdx].label}.`;
      }
    });
  });

  root.querySelectorAll('form[data-form="kanban-add"]').forEach((form) => form.addEventListener('submit', (e) => {
    e.preventDefault();
    const title = (form.querySelector('[name="title"]')?.value || '').trim();
    if (!title) return;
    createTask({ title, status: form.dataset.status || 'todo', projectId: query.project || '' });
    form.reset();
  }));

  // Pendant un drag de carte, neutraliser le comportement par défaut (texte collé, sélection).
  root.addEventListener('dragover', (e) => { if (!draggingId) return; e.preventDefault(); try { e.dataTransfer.dropEffect = 'move'; } catch { /* noop */ } });
  root.addEventListener('drop', (e) => { if (draggingId) e.preventDefault(); });

  // ---- Drag & drop ----
  root.querySelectorAll('.kanban-card').forEach((card) => {
    card.addEventListener('dragstart', (e) => {
      draggingId = card.dataset.taskId;
      root._justDragged = true;
      e.stopPropagation();
      e.dataTransfer.effectAllowed = 'move';
      // Type dédié : aucun texte/lien ne peut être collé dans un champ par accident.
      try { e.dataTransfer.setData('application/x-atlas-task', draggingId); } catch { /* certains navigateurs limitent les types */ }
      try { e.dataTransfer.setData('text/plain', ''); } catch { /* noop */ }
      card.classList.add('dragging');
    });
    card.addEventListener('dragend', () => {
      card.classList.remove('dragging');
      draggingId = null;
      setTimeout(() => { root._justDragged = false; }, 50);
      root.querySelectorAll('.kanban-col').forEach((l) => l.classList.remove('drop-target'));
    });
  });

  // Glisser tactile (téléphone / tablette) : appui long puis déplacement, sans « mode » séparé.
  root.querySelectorAll('.kanban-card').forEach((card) => {
    card.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse') return; // la souris garde le drag natif
      if (e.target.closest('button, select, input, a, textarea')) return;
      const id = card.dataset.taskId;
      const startX = e.clientX; const startY = e.clientY;
      let active = false; let ghost = null; let targetCol = null;

      const timer = setTimeout(() => {
        active = true;
        root._justDragged = true;
        card.classList.add('touch-dragging');
        ghost = card.cloneNode(true);
        ghost.className = 'kanban-card touch-ghost';
        ghost.style.width = `${card.offsetWidth}px`;
        document.body.appendChild(ghost);
        moveGhost(startX, startY);
        if (navigator.userActivation?.isActive) navigator.vibrate?.(15);
      }, 260);

      function moveGhost(x, y) { if (!ghost) return; ghost.style.left = `${x - 24}px`; ghost.style.top = `${y - 24}px`; }
      function cleanup() {
        clearTimeout(timer);
        ghost?.remove(); card.classList.remove('touch-dragging'); targetCol?.classList.remove('drop-target');
        document.removeEventListener('pointermove', onMove);
        document.removeEventListener('pointerup', onUp);
        document.removeEventListener('pointercancel', onUp);
        setTimeout(() => { root._justDragged = false; }, 60);
      }
      function onMove(ev) {
        if (ev.pointerId !== e.pointerId) return;
        if (!active) { if (Math.hypot(ev.clientX - startX, ev.clientY - startY) > 10) cleanup(); return; }
        ev.preventDefault();
        moveGhost(ev.clientX, ev.clientY);
        const col = document.elementFromPoint(ev.clientX, ev.clientY)?.closest?.('.kanban-col') || null;
        if (col !== targetCol) { targetCol?.classList.remove('drop-target'); targetCol = col; targetCol?.classList.add('drop-target'); }
      }
      function onUp(ev) {
        if (ev.pointerId !== e.pointerId) return;
        if (active && targetCol) {
          const task = getState().tasks.find((t) => t.id === id);
          if (task && task.status !== targetCol.dataset.status) setTaskStatus(id, targetCol.dataset.status);
        }
        cleanup();
      }
      document.addEventListener('pointermove', onMove, { passive: false });
      document.addEventListener('pointerup', onUp);
      document.addEventListener('pointercancel', onUp);
    });
  });

  root.querySelectorAll('.kanban-col').forEach((col) => {
    const list = col.querySelector('.kanban-list');
    col.addEventListener('dragover', (e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; col.classList.add('drop-target'); });
    col.addEventListener('dragleave', (e) => { if (!col.contains(e.relatedTarget)) col.classList.remove('drop-target'); });
    col.addEventListener('drop', (e) => {
      e.preventDefault(); e.stopPropagation();
      col.classList.remove('drop-target');
      const id = e.dataTransfer.getData('application/x-atlas-task') || e.dataTransfer.getData('text/plain') || draggingId;
      if (!id) return;
      const status = col.dataset.status;
      const s = getState();
      const inCol = s.tasks.filter((t) => t.status === status && t.id !== id).sort((a, b) => (a.order || 0) - (b.order || 0));
      // insérer selon la position verticale
      let insertIndex = inCol.length;
      const cards = [...list.querySelectorAll('.kanban-card')].filter((c) => c.dataset.taskId !== id);
      for (let i = 0; i < cards.length; i++) {
        const rect = cards[i].getBoundingClientRect();
        if (e.clientY < rect.top + rect.height / 2) { insertIndex = i; break; }
      }
      const neighbors = inCol.slice();
      let order;
      if (!neighbors.length) order = 1;
      else if (insertIndex === 0) order = (neighbors[0].order || 1) - 1;
      else if (insertIndex >= neighbors.length) order = (neighbors[neighbors.length - 1].order || 0) + 1;
      else order = ((neighbors[insertIndex - 1].order || 0) + (neighbors[insertIndex].order || 0)) / 2;
      setTaskStatus(id, status, order);
    });
  });
}

function replaceQuery(patch) {
  const params = new URLSearchParams(location.hash.split('?')[1] || '');
  for (const [k, v] of Object.entries(patch)) { if (v) params.set(k, v); else params.delete(k); }
  const s = params.toString();
  location.hash = `#/kanban${s ? '?' + s : ''}`;
}

export { toggleTask };

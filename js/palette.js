// palette.js — palette de commandes (Ctrl+K) : navigation, actions, recherche, récents, groupes, fuzzy
import { escapeHtml } from './core.js';
import { icon } from './icons.js';
import { navigate, currentPath } from './router.js';
import { allNavItems } from './layout.js';
import { searchAll, TYPE_LABELS } from './search.js';

let openState = false;
let query = '';
let selectedIndex = 0;
let commands = []; // commandes dynamiques enregistrées
let lastFocused = null;

const RECENT_KEY = 'atlas-palette-recent';
const recentIds = loadRecent();

function loadRecent() { try { return JSON.parse(localStorage.getItem(RECENT_KEY) || '[]'); } catch { return []; } }
function saveRecent() { try { localStorage.setItem(RECENT_KEY, JSON.stringify(recentIds.slice(0, 12))); } catch { /* noop */ } }
function recordRecent(id) { if (!id) return; const i = recentIds.indexOf(id); if (i >= 0) recentIds.splice(i, 1); recentIds.unshift(id); saveRecent(); }

export function registerCommands(cmds) { commands.push(...cmds); }

// ---------- scoring fuzzy ----------
function fuzzyScore(text, query) {
  if (!query) return 0;
  const t = String(text || '').toLowerCase(); const q = query.toLowerCase();
  if (!t) return -1;
  if (t === q) return 100;
  if (t.startsWith(q)) return 60 + q.length;
  const idx = t.indexOf(q); if (idx >= 0) return 40 - Math.min(idx, 30);
  // sous-séquence
  let ti = 0; let qi = 0; let gaps = 0;
  while (ti < t.length && qi < q.length) { if (t[ti] === q[qi]) qi++; else if (qi > 0) gaps++; ti++; }
  if (qi === q.length) return Math.max(1, 20 - gaps);
  // acronyme
  const acronym = t.split(/\s+/).map((w) => w[0] || '').join('');
  if (acronym.includes(q)) return 15;
  return -1;
}

function commandScore(c, q) {
  if (!q) return 0;
  const labelScore = fuzzyScore(c.label, q);
  const keywordScore = fuzzyScore(`${c.keywords || ''} ${c.hint || ''}`, q) - 8;
  const subtitleScore = fuzzyScore(c.subtitle || '', q) - 12;
  return Math.max(labelScore, keywordScore, subtitleScore);
}

function builtinCommands() {
  const pages = allNavItems().map((item) => ({
    id: `nav:${item.path}`, label: `Aller à : ${item.label}`, icon: item.icon, hint: 'Navigation', group: 'Pages',
    keywords: `navigation ${item.label}`.toLowerCase(), shortcut: '', run: () => navigate(item.path),
  }));
  return pages;
}

function contextualCommands() {
  const path = currentPath();
  const list = [];
  if (path.startsWith('/projects/')) {
    const id = path.split('/')[2];
    if (id) {
      list.push({ id: `ctx:project-tasks`, label: 'Voir les tâches du projet', icon: 'tasks', hint: 'Contexte', group: 'Contexte', run: () => navigate(`/projects/${id}?tab=tasks`) });
      list.push({ id: `ctx:project-kanban`, label: 'Ouvrir le Kanban du projet', icon: 'kanban', hint: 'Contexte', group: 'Contexte', run: () => navigate(`/kanban?project=${id}`) });
      list.push({ id: `ctx:project-add`, label: 'Ajouter une tâche au projet', icon: 'plus', hint: 'Contexte', group: 'Contexte', run: () => document.dispatchEvent(new CustomEvent('atlas:quickadd', { detail: { type: 'task' } })) });
    }
  }
  if (path.startsWith('/tasks/')) {
    list.push({ id: `ctx:task-focus`, label: 'Focus sur cette tâche', icon: 'focus', hint: 'Contexte', group: 'Contexte', run: () => { const id = path.split('/')[2]; navigate(`/focus?task=${id}`); } });
  }
  if (path === '/kanban') list.push({ id: 'ctx:kanban-create', label: 'Nouvelle tâche Kanban', icon: 'plus', hint: 'Contexte', group: 'Contexte', run: () => document.dispatchEvent(new CustomEvent('atlas:quickadd', { detail: { type: 'task' } })) });
  if (path === '/calendar') list.push({ id: 'ctx:calendar-week', label: 'Vue semaine', icon: 'calendar', hint: 'Contexte', group: 'Contexte', run: () => { const p = new URLSearchParams(location.hash.split('?')[1] || ''); p.set('view', 'week'); location.hash = `#/calendar?${p}`; } });
  return list;
}

function dynamicCommands(q) {
  if (!q || q.length < 1) return [];
  const results = searchAll(q, 14).map((r) => ({
    id: `find:${r.type}:${r.id}`, label: r.title, icon: r.icon || 'search', hint: TYPE_LABELS[r.type] || 'Résultat', group: 'Résultats', subtitle: r.subtitle, run: () => navigate(r.path),
  }));
  return results;
}

function noResultsCommands(q) {
  const query = q.trim(); if (!query) return [];
  return [
    { id: `create-task:${query}`, label: `Créer la tâche « ${query} »`, icon: 'tasks', hint: 'Créer', group: 'Suggestions', run: () => createPrefilled('task', query) },
    { id: `create-note:${query}`, label: `Créer la note « ${query} »`, icon: 'note', hint: 'Créer', group: 'Suggestions', run: () => createPrefilled('note', query) },
    { id: `search-query:${query}`, label: `Rechercher « ${query} » dans tout`, icon: 'search', hint: 'Recherche', group: 'Suggestions', run: () => navigate('/search', { query: { q: query } }) },
    { id: `create-project:${query}`, label: `Créer le projet « ${query} »`, icon: 'projects', hint: 'Créer', group: 'Suggestions', run: () => createPrefilled('project', query) },
  ];
}

function createPrefilled(type, title) {
  document.dispatchEvent(new CustomEvent('atlas:quickadd', { detail: { type, title } }));
}

function uniqueById(list) { const seen = new Set(); return list.filter((c) => { if (seen.has(c.id)) return false; seen.add(c.id); return true; }); }

function filterCommands(q) {
  const query = q.trim().toLowerCase();
  const all = uniqueById([...commands, ...builtinCommands(), ...contextualCommands()]);
  if (!query) {
    const byId = new Map(all.map((c) => [c.id, c]));
    const recents = recentIds.map((id) => byId.get(id)).filter(Boolean).map((c) => ({ ...c, group: 'Récents' }));
    const suggested = commands.slice(0, 4).map((c) => ({ ...c, group: 'Suggestions' }));
    const pages = builtinCommands().slice(0, 12);
    const ctx = contextualCommands();
    return uniqueById([...recents, ...ctx, ...suggested, ...pages, ...commands]).slice(0, 28);
  }
  const scored = all
    .map((c) => ({ c, score: commandScore(c, query) }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .map((x) => x.c);
  const dyn = dynamicCommands(q);
  const merged = uniqueById([...scored, ...dyn]);
  return (merged.length ? merged : noResultsCommands(q)).slice(0, 32);
}

function groupOf(c, i, list) { return c.group || (c.hint === 'Navigation' ? 'Pages' : c.id?.startsWith('find:') ? 'Résultats' : c.hint === 'Contexte' ? 'Contexte' : 'Actions'); }

function renderPalette() {
  const root = document.getElementById('palette-root');
  if (!root || !openState) { if (root) root.innerHTML = ''; return; }
  const list = filterCommands(query);
  if (selectedIndex >= list.length) selectedIndex = Math.max(0, list.length - 1);

  // groupes preservant l'ordre
  const groups = [];
  const byGroup = new Map();
  list.forEach((c, i) => { const g = groupOf(c, i, list); if (!byGroup.has(g)) { byGroup.set(g, []); groups.push(g); } byGroup.get(g).push({ c, i }); });

  const listHtml = list.length
    ? groups.map((g) => `
        <div class="palette-group-label" role="presentation">${escapeHtml(g)}</div>
        ${byGroup.get(g).map(({ c, i }) => `
          <button class="palette-item ${i === selectedIndex ? 'selected' : ''}" data-index="${i}" type="button" role="option" id="palette-option-${i}" aria-selected="${i === selectedIndex}">
            <span class="palette-icon">${icon(c.icon) || escapeHtml(c.icon || '•')}</span>
            <span class="palette-label">${escapeHtml(c.label)}</span>
            ${c.subtitle ? `<span class="palette-subtitle">${escapeHtml(c.subtitle)}</span>` : ''}
            ${c.shortcut ? `<kbd class="palette-shortcut">${escapeHtml(c.shortcut)}</kbd>` : c.hint ? `<span class="palette-hint">${escapeHtml(c.hint)}</span>` : ''}
          </button>`).join('')}`).join('')
    : `<div class="palette-empty"><strong>Aucun résultat pour « ${escapeHtml(query)} »</strong><span>Essaie un autre mot, ou crée quelque chose.</span></div>`;

  root.innerHTML = `
    <div class="palette-overlay" id="palette-overlay">
      <div class="palette" role="dialog" aria-modal="true" aria-label="Palette de commandes">
        <div class="palette-input-wrap">
          ${icon('search')}
          <input class="palette-input" id="palette-input" type="text" role="combobox" aria-expanded="true" aria-controls="palette-list" aria-activedescendant="${list.length ? `palette-option-${selectedIndex}` : ''}" placeholder="Tape une commande ou cherche…" value="${escapeHtml(query)}" autocomplete="off" spellcheck="false">
          <kbd>Esc</kbd>
        </div>
        <div class="palette-list" id="palette-list" role="listbox">${listHtml}</div>
        <div class="palette-footer"><kbd>↑</kbd><kbd>↓</kbd> naviguer <kbd>Entrée</kbd> ouvrir <kbd>Esc</kbd> fermer · <kbd>Ctrl K</kbd> rouvrir</div>
      </div>
    </div>`;

  const input = document.getElementById('palette-input');
  input?.addEventListener('input', (e) => { query = e.target.value; selectedIndex = 0; renderPalette(); focusPaletteInput(true); });
  input?.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); selectedIndex = Math.min(selectedIndex + 1, list.length - 1); renderPalette(); focusPaletteInput(); scrollSelected(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); selectedIndex = Math.max(selectedIndex - 1, 0); renderPalette(); focusPaletteInput(); scrollSelected(); }
    else if (e.key === 'Home') { e.preventDefault(); selectedIndex = 0; renderPalette(); focusPaletteInput(); scrollSelected(); }
    else if (e.key === 'End') { e.preventDefault(); selectedIndex = list.length - 1; renderPalette(); focusPaletteInput(); scrollSelected(); }
    else if (e.key === 'Enter') { e.preventDefault(); runSelected(list); }
    else if (e.key === 'Escape') { e.preventDefault(); closePalette(); }
    else if (e.key === 'Tab') { e.preventDefault(); } // focus reste dans l'input ; liste pilotée par flèches
  });
  root.querySelector('#palette-overlay')?.addEventListener('mousedown', (e) => { if (e.target.id === 'palette-overlay') closePalette(); });
  root.querySelectorAll('.palette-item').forEach((btn) => {
    btn.addEventListener('click', () => { selectedIndex = Number(btn.dataset.index); runSelected(list); });
    btn.addEventListener('mousemove', () => { const i = Number(btn.dataset.index); if (i !== selectedIndex) { selectedIndex = i; renderPalette(); focusPaletteInput(); } });
  });
  focusPaletteInput();
}

function focusPaletteInput(restoreCaretEnd = false) {
  const input = document.getElementById('palette-input');
  if (!input) return;
  if (document.activeElement !== input) input.focus();
  if (restoreCaretEnd) { const len = input.value.length; input.setSelectionRange(len, len); }
}

function scrollSelected() { document.getElementById(`palette-option-${selectedIndex}`)?.scrollIntoView({ block: 'nearest' }); }

function runSelected(list) {
  const cmd = list[selectedIndex];
  if (!cmd) return;
  recordRecent(cmd.id);
  closePalette();
  try { cmd.run(); } catch (e) { console.error(e); }
}

export function openPalette() { lastFocused = document.activeElement; openState = true; query = ''; selectedIndex = 0; renderPalette(); }
export function closePalette() { openState = false; query = ''; selectedIndex = 0; renderPalette(); try { lastFocused?.focus?.(); } catch { /* noop */ } lastFocused = null; }
export function togglePalette() { openState ? closePalette() : openPalette(); }
export function isPaletteOpen() { return openState; }

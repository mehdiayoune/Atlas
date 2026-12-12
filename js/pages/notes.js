// pages/notes.js — notes markdown + dossiers + tags + épingles
import { escapeHtml, relativeTime, wordCount, stripMarkdown, truncate, todayStr } from '../core.js';
import { renderMarkdown, toggleChecklistInSource } from '../markdown.js';
import { getState, createNote, updateNote, updateNoteQuiet, deleteNote, getNote } from '../store.js';
import { icon } from '../icons.js';
import { statCard, emptyState, renderTags, toast, confirmDialog } from '../components.js';
import { navigate, renderCurrent } from '../router.js';
import { createReminderModal } from '../reminders.js';

const NOTE_TEMPLATES = {
  blank: { title: '', content: '' },
  meeting: { title: 'Réunion', content: '# Réunion\n\n**Date :**\n**Participants :**\n\n## Objectif\n\n## Notes\n\n## Décisions\n\n## Actions\n- [ ] …' },
  idea: { title: 'Idée', content: '# Idée\n\n## Le problème\n\n## L’idée\n\n## Pourquoi ça marche\n\n## Prochain pas\n- [ ] …' },
  project: { title: 'Projet', content: '# Projet\n\n## Objectif\n\n## Critères de réussite\n- [ ] …\n\n## Plan\n1. …\n\n## Risques\n\n## Ressources' },
  review: { title: 'Revue', content: '# Revue\n\n## Ce qui a bien marché\n\n## Ce qui a coincé\n\n## Leçons\n\n## Priorités\n1. …\n2. …\n3. …' },
};

export function renderNoteMarkdown(content, s = getState()) {
  let src = String(content || '');
  // liens internes [[Titre de note]], [[Titre de note|label]], [[Titre de note#Section]]
  src = src.replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_m, targetName, label) => {
    const [titlePart] = String(targetName).split('#');
    const target = s.notes.find((n) => (n.title || '').trim().toLowerCase() === titlePart.trim().toLowerCase());
    const display = (label || titlePart).trim(); const section = String(targetName).includes('#') ? String(targetName).split('#').slice(1).join('#') : '';
    return target ? `[${display}](#/notes/${target.id}${section ? `#${encodeURIComponent(section)}` : ''})` : display;
  });
  return renderMarkdown(src);
}

function noteLinkTargets(content) { const out = []; const re = /\[\[([^\]|]+)(?:\|[^\]]+)?\]\]/g; let m; while ((m = re.exec(String(content || '')))) { const [title] = m[1].split('#'); if (title.trim()) out.push(title.trim()); } return out; }

function noteTitleKey(s) { return String(s || '').trim().toLowerCase(); }

function escapeRegexLocal(s) { return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }

function renameNoteLinks(content, oldTitle, newTitle) {
  const re = new RegExp(`\\[\\[${escapeRegexLocal(oldTitle)}((?:#[^\\]\\n]*)?(?:\\|[^\\]\\n]*)?)\\]\\]`, 'gi');
  return String(content || '').replace(re, (_match, rest) => `[[${newTitle}${rest || ''}]]`);
}

function noteBacklinks(note, s = getState()) {
  const title = (note.title || '').trim(); if (!title) return { linked: [], unlinked: [] }; const key = noteTitleKey(title); const linked = []; const unlinked = [];
  for (const other of s.notes) { if (other.id === note.id) continue; const links = noteLinkTargets(other.content).map(noteTitleKey); if (links.includes(key)) { linked.push(other); continue; } const stripped = String(other.content || '').replace(/\[\[[^\]]+\]\]/g, ' '); if (title.length > 1 && new RegExp(`(^|[^\\wÀ-ÿ])${escapeRegexLocal(title)}([^\\wÀ-ÿ]|$)`, 'i').test(stripped)) unlinked.push(other); }
  return { linked, unlinked };
}

function noteOutline(content) {
  const headings = [];
  for (const line of String(content || '').split('\n')) { const m = line.match(/^(#{1,4})\s+(.*)$/); if (m) headings.push({ level: m[1].length, title: m[2].trim() }); }
  return headings;
}

// ---------- liste ----------
export function renderNotes(params = {}, query = {}) {
  const s = getState();
  const q = (query.q || '').trim().toLowerCase();
  const tagFilter = query.tag || '';
  const folderFilter = query.folder || '';

  let notes = [...s.notes];
  if (q) notes = notes.filter((n) => `${n.title} ${n.content} ${(n.tags || []).join(' ')} ${n.folder}`.toLowerCase().includes(q));
  if (tagFilter) notes = notes.filter((n) => (n.tags || []).includes(tagFilter));
  if (folderFilter) notes = notes.filter((n) => n.folder === folderFilter);

  notes.sort((a, b) => { if (a.pinned !== b.pinned) return a.pinned ? -1 : 1; return (b.updatedAt || '').localeCompare(a.updatedAt || ''); });

  const folders = [...new Set(s.notes.map((n) => n.folder).filter(Boolean))].sort();
  const allTags = [...new Set(s.notes.flatMap((n) => n.tags || []))].sort();
  const pinned = s.notes.filter((n) => n.pinned).length;

  return `
  <div class="page">
    <div class="page-toolbar">
      <div class="toolbar-left"><input class="input search-input" id="notes-search" type="search" aria-label="Rechercher dans les notes" placeholder="Rechercher dans les notes…" value="${escapeHtml(query.q || '')}"></div>
      <div class="toolbar-right">
        <button class="btn btn-primary" data-action="create-note">${icon('plus')} Nouvelle note</button>
        <button class="btn btn-ghost btn-sm" data-action="create-note-template" data-template="meeting">Réunion</button>
        <button class="btn btn-ghost btn-sm" data-action="create-note-template" data-template="idea">Idée</button>
        <button class="btn btn-ghost btn-sm" data-action="create-note-template" data-template="project">Projet</button>
      </div>
    </div>

    <div class="stat-grid small">
      ${statCard('Notes', s.notes.length, `${pinned} épinglée${pinned > 1 ? 's' : ''}`, 'notes', 'var(--accent)')}
      ${statCard('Dossiers', folders.length, '', 'folder', '#60a5fa')}
      ${statCard('Mots', s.notes.reduce((a, n) => a + wordCount(n.content), 0), 'au total', 'note', '#34d399')}
      ${statCard('Modifiées', s.notes.filter((n) => (n.updatedAt || '').slice(0, 10) === todayStr()).length, 'aujourd’hui', 'clock', '#fbbf24')}
    </div>

    ${folders.length || allTags.length ? `<div class="chip-row">
      ${folders.map((f) => `<button class="chip chip-btn ${folderFilter === f ? 'active' : ''}" data-action="filter-folder" data-folder="${escapeHtml(f)}">📁 ${escapeHtml(f)}</button>`).join('')}
      ${allTags.map((t) => `<button class="chip chip-btn ${tagFilter === t ? 'active' : ''}" data-action="filter-tag" data-tag="${escapeHtml(t)}">${escapeHtml(t)}</button>`).join('')}
      ${(q || tagFilter || folderFilter) ? `<button class="chip chip-btn" data-action="clear-filters">Réinitialiser</button>` : ''}
    </div>` : ''}

    ${notes.length ? `<div class="grid-3 notes-grid">${notes.map((n) => `
        <a class="card note-card ${n.pinned ? 'pinned' : ''}" href="#/notes/${n.id}">
          <div class="note-card-head"><h3>${n.pinned ? '📌 ' : ''}${escapeHtml(n.title || 'Sans titre')}</h3></div>
          ${n.folder ? `<span class="chip">📁 ${escapeHtml(n.folder)}</span>` : ''}
          <p class="note-excerpt">${escapeHtml(truncate(stripMarkdown(n.content), 150))}</p>
          ${renderTags(n.tags || [], 4)}
          <span class="muted small">modifiée ${relativeTime(n.updatedAt)} · ${wordCount(n.content)} mots</span>
        </a>`).join('')}</div>`
      : emptyState('notes', 'Aucune note', s.notes.length ? 'Aucune note ne correspond.' : 'Capture tes idées en markdown.', `<button class="btn btn-sm btn-primary" data-action="create-note">Créer</button>`)}
  </div>`;
}

export function mountNotes(root, params = {}, query = {}) {
  const replaceQuery = (patch) => {
    const params = new URLSearchParams(location.hash.split('?')[1] || '');
    for (const [k, v] of Object.entries(patch)) { if (v) params.set(k, v); else params.delete(k); }
    const s = params.toString();
    location.hash = `#/notes${s ? '?' + s : ''}`;
  };
  root.querySelector('#notes-search')?.addEventListener('input', (e) => { clearTimeout(root._n); root._n = setTimeout(() => replaceQuery({ q: e.target.value }), 250); });
  root.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-action]');
    if (!btn) return;
    const action = btn.dataset.action;
    if (action === 'create-note') { const n = createNote({ title: '', content: '' }); navigate(`/notes/${n.id}`); }
    else if (action === 'create-note-template') { const tpl = NOTE_TEMPLATES[btn.dataset.template] || NOTE_TEMPLATES.blank; const n = createNote({ title: tpl.title, content: tpl.content, folder: '' }); navigate(`/notes/${n.id}`); }
    else if (action === 'filter-tag') { const tag = btn.dataset.tag; replaceQuery({ tag: query.tag === tag ? '' : tag }); }
    else if (action === 'filter-folder') { const folder = btn.dataset.folder; replaceQuery({ folder: query.folder === folder ? '' : folder }); }
    else if (action === 'clear-filters') navigate('/notes');
  });
}

// ---------- éditeur ----------
export function renderNote(params = {}) {
  const s = getState();
  const n = s.notes.find((x) => x.id === String(params.id || '').split('#')[0]);
  if (!n) return emptyState('notes', 'Note introuvable', '', `<a class="btn btn-sm" href="#/notes">Retour</a>`);
  const noteId = String(params.id || '').split('#')[0];
  // renderNote reçoit déjà n retrouvé par id nettoyé ; cette ligne documente le cas [[Note#Section]]
  const folders = [...new Set(s.notes.map((x) => x.folder).filter(Boolean))].sort();
  const outline = noteOutline(n.content || '');
  const { linked: backlinks, unlinked: unlinkedMentions } = noteBacklinks(n, s);

  return `
  <div class="page note-editor">
    <div class="page-toolbar"><a class="btn btn-ghost btn-sm" href="#/notes">← Notes</a>
      <div class="toolbar-right">
        <button class="btn btn-sm btn-ghost" data-action="note-reminder">🔔 Rappel</button>
        <button class="btn btn-sm btn-ghost" data-action="toggle-pin">${n.pinned ? '📌 Désépingler' : '📌 Épingler'}</button>
        <button class="btn btn-sm btn-ghost" data-action="toggle-preview" id="preview-btn">Aperçu</button>
        <button class="btn btn-danger btn-sm" data-action="delete-note" aria-label="Supprimer la note">${icon('trash')}</button>
      </div>
    </div>

    <div class="grid-2 note-editor-grid">
      <div class="card">
        <input class="input note-title-input" id="note-title" aria-label="Titre de la note" placeholder="Titre" value="${escapeHtml(n.title || '')}">
        <details class="note-metadata">
          <summary>Dossier + tags <span class="muted small">facultatif</span></summary>
          <div class="form-row">
            <input class="input" id="note-folder" aria-label="Dossier de la note" placeholder="Dossier" value="${escapeHtml(n.folder || '')}" list="folders-list">
            <datalist id="folders-list">${folders.map((f) => `<option value="${escapeHtml(f)}">`).join('')}</datalist>
            <input class="input" id="note-tags" aria-label="Tags de la note" placeholder="tags séparés par des virgules" value="${escapeHtml((n.tags || []).join(', '))}">
          </div>
        </details>
        <textarea class="input note-content" id="note-content" aria-label="Contenu de la note" rows="24" placeholder="Écris en markdown…">${escapeHtml(n.content || '')}</textarea>
        <p class="muted small note-help-line" style="margin-top:8px"><span id="note-wordcount">${wordCount(n.content)} mots</span> · Markdown simple : <code>**gras**</code>, <code># titre</code>, <code>- [ ] tâche</code> · <a href="#/help">Aide</a></p>
        <p class="muted small" id="note-saved"></p>
      </div>
      <div>
        <div class="card markdown-body" id="note-preview">${renderNoteMarkdown(n.content || '', s) || `<p class="muted">Aperçu…</p>`}</div>
        ${outline.length ? `<details class="card note-outline" style="margin-top:12px"><summary>Plan</summary><ul>${outline.map((h) => `<li class="outline-level-${h.level}">${escapeHtml(h.title)}</li>`).join('')}</ul></details>` : ''}
      </div>
    </div>

    <details class="card note-knowledge" style="margin-top:16px" ${backlinks.length || unlinkedMentions.length ? 'open' : ''}>
      <summary>Backlinks + mentions <span class="muted small">${backlinks.length} liée${backlinks.length > 1 ? 's' : ''} · ${unlinkedMentions.length} non liée${unlinkedMentions.length > 1 ? 's' : ''}</span></summary>
      <div class="grid-2 note-links-grid">
        <section><h3>Backlinks <span class="muted small">${backlinks.length}</span></h3>${backlinks.length ? `<ul class="note-link-list">${backlinks.map((x) => `<li><a href="#/notes/${x.id}">${escapeHtml(x.title || 'Sans titre')}</a><span class="muted small">${escapeHtml(x.folder || '')}</span></li>`).join('')}</ul>` : `<p class="muted small">Aucune note ne pointe vers celle-ci.</p>`}</section>
        <section><h3>Mentions non liées <span class="muted small">${unlinkedMentions.length}</span></h3>${unlinkedMentions.length ? `<ul class="note-link-list">${unlinkedMentions.map((x) => `<li><a href="#/notes/${x.id}">${escapeHtml(x.title || 'Sans titre')}</a><button class="btn btn-sm btn-ghost" type="button" data-action="link-unlinked" data-note-id="${x.id}">Lier</button></li>`).join('')}</ul>` : `<p class="muted small">Aucune mention en texte simple.</p>`}</section>
      </div>
    </details>
  </div>`;
}

export function mountNote(root, params = {}) {
  const id = String(params.id || '').split('#')[0];
  const titleEl = root.querySelector('#note-title');
  const contentEl = root.querySelector('#note-content');
  const folderEl = root.querySelector('#note-folder');
  const tagsEl = root.querySelector('#note-tags');
  const previewEl = root.querySelector('#note-preview');
  const wordEl = root.querySelector('#note-wordcount');
  const savedEl = root.querySelector('#note-saved');
  let savedTimer = null;
  let previewMode = false;
  let initialTitle = (getNote(id)?.title || '').trim();

  function renderNotePreview() {
    if (!previewEl) return;
    previewEl.innerHTML = renderNoteMarkdown(contentEl?.value || '') || `<p class="muted">Aperçu…</p>`;
    previewEl.querySelectorAll('li.checkbox').forEach((li) => {
      li.addEventListener('click', (e) => { if (e.target.closest('a')) return; e.preventDefault(); const i = Number(li.dataset.checkboxIndex); if (!contentEl) return; contentEl.value = toggleChecklistInSource(contentEl.value, i); clearTimeout(savedTimer); savedTimer = setTimeout(autosaveQuiet, 300); renderNotePreview(); });
      li.addEventListener('keydown', (e) => { if (e.target.closest('a')) return; if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); li.click(); } });
    });
  }

  function currentPatch() {
    return { title: titleEl?.value || '', content: contentEl?.value || '', folder: folderEl?.value || '', tags: (tagsEl?.value || '').split(',').map((t) => t.trim()).filter(Boolean) };
  }
  function autosaveQuiet() { updateNoteQuiet(id, currentPatch()); if (savedEl) savedEl.textContent = `Enregistré ${new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}`; }

  contentEl?.addEventListener('input', () => { renderNotePreview(); if (wordEl) wordEl.textContent = `${wordCount(contentEl.value)} mots`; clearTimeout(savedTimer); savedTimer = setTimeout(autosaveQuiet, 600); });
  titleEl?.addEventListener('input', () => { clearTimeout(savedTimer); savedTimer = setTimeout(autosaveQuiet, 600); });
  titleEl?.addEventListener('change', () => {
    // L’autosave a déjà pu enregistrer le nouveau titre : on compare au titre d’origine du montage.
    const oldTitle = initialTitle;
    const newTitle = (titleEl.value || '').trim();
    if (!oldTitle || oldTitle === newTitle) { initialTitle = newTitle; return; }
    clearTimeout(savedTimer);
    // Enregistre d’abord l’état courant, puis met à jour tous les liens [[Titre]], [[Titre|label]], [[Titre#Section…]].
    updateNoteQuiet(id, { ...currentPatch(), title: newTitle });
    for (const other of getState().notes) {
      const updated = renameNoteLinks(other.content, oldTitle, newTitle);
      if (updated !== (other.content || '')) updateNoteQuiet(other.id, { content: updated });
    }
    initialTitle = newTitle;
    renderCurrent(); // rafraîchit backlinks, mentions, aperçu et liens renommés
  });
  folderEl?.addEventListener('input', () => { clearTimeout(savedTimer); savedTimer = setTimeout(autosaveQuiet, 600); });
  tagsEl?.addEventListener('input', () => { clearTimeout(savedTimer); savedTimer = setTimeout(autosaveQuiet, 600); });

  renderNotePreview();

  root.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-action]');
    if (!btn) return;
    const action = btn.dataset.action;
    if (action === 'note-reminder') { const n = getNote(id); if (n) createReminderModal({ targetType: 'note', targetId: id, title: `Rappel : ${n.title || 'Note'}`, message: String(n.content || '').slice(0, 300) }); }
    else if (action === 'link-unlinked') { const other = getNote(btn.dataset.noteId); const current = getNote(id); if (other && current?.title) { const title = current.title.trim(); const re = new RegExp(`(^|[^\\wÀ-ÿ])(${escapeRegexLocal(title)})([^\\wÀ-ÿ]|$)`, 'i'); updateNote(other.id, { content: (other.content || '').replace(re, (_m, before, _match, after) => `${before || ''}[[${title}]]${after || ''}`) }); } }
    else if (action === 'toggle-pin') { const n = getNote(id); if (n) updateNote(id, { pinned: !n.pinned }); }
    else if (action === 'toggle-preview') {
      previewMode = !previewMode;
      if (previewMode) renderNotePreview();
      root.querySelector('.note-editor-grid')?.classList.toggle('preview-focus', previewMode);
      root.querySelector('#preview-btn').textContent = previewMode ? 'Éditer' : 'Aperçu';
    }
    else if (action === 'delete-note') { if (await confirmDialog('Supprimer cette note ?', { title: 'Supprimer', danger: true, confirmText: 'Supprimer' })) { deleteNote(id); toast('Note supprimée', 'success'); navigate('/notes'); } }
  });
}

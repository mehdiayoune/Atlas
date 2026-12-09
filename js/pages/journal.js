// pages/journal.js — journal quotidien markdown + humeur + énergie + tags
import { escapeHtml, todayStr, addDays, formatDateFr, wordCount, stripMarkdown, truncate, parseISODate } from '../core.js';
import { renderMarkdown } from '../markdown.js';
import { getState, upsertJournal, upsertJournalQuiet, deleteJournal, getJournalEntry } from '../store.js';
import { icon, MOODS, ENERGY } from '../icons.js';
import { statCard, emptyState, renderTags, toast, confirmDialog } from '../components.js';
import { navigate } from '../router.js';
import { createReminderModal } from '../reminders.js';

function moodEmoji(v) { return (MOODS.find((m) => m.value === Number(v)) || MOODS[2]).emoji; }
function moodLabel(v) { return (MOODS.find((m) => m.value === Number(v)) || MOODS[2]).label; }
function energyEmoji(v) { return (ENERGY.find((m) => m.value === Number(v)) || ENERGY[2]).emoji; }

// ---------- liste ----------
export function renderJournal(params = {}, query = {}) {
  const s = getState();
  const q = (query.q || '').trim().toLowerCase();
  const tagFilter = query.tag || '';
  const moodFilter = query.mood || '';

  let entries = [...s.journal].sort((a, b) => b.date.localeCompare(a.date));
  if (q) entries = entries.filter((j) => `${j.title} ${j.content} ${(j.tags || []).join(' ')} ${j.date}`.toLowerCase().includes(q));
  if (tagFilter) entries = entries.filter((j) => (j.tags || []).includes(tagFilter));
  if (moodFilter) entries = entries.filter((j) => String(j.mood) === String(moodFilter));

  const allTags = [...new Set(s.journal.flatMap((j) => j.tags || []))].sort();
  const today = todayStr();
  const hasToday = s.journal.some((j) => j.date === today);
  const last30 = s.journal.filter((j) => j.date >= addDays(today, -29));
  const avgMood = last30.length ? (last30.reduce((a, j) => a + (Number(j.mood) || 3), 0) / last30.length).toFixed(1) : '—';
  const avgEnergy = last30.length ? (last30.reduce((a, j) => a + (Number(j.energy) || 3), 0) / last30.length).toFixed(1) : '—';
  const totalWords = s.journal.reduce((a, j) => a + wordCount(j.content), 0);

  // série
  let streak = 0; let cur = today;
  const has = (d) => s.journal.some((j) => j.date === d && ((j.content || '').trim() || (j.title || '').trim()));
  if (!has(cur)) cur = addDays(cur, -1);
  while (has(cur) && streak < 500) { streak++; cur = addDays(cur, -1); }

  return `
  <div class="page">
    <div class="page-toolbar">
      <div class="toolbar-left"><input class="input search-input" id="journal-search" type="search" aria-label="Rechercher dans le journal" placeholder="Rechercher dans le journal…" value="${escapeHtml(query.q || '')}"></div>
      <div class="toolbar-right"><button class="btn btn-primary" data-action="today">${icon('edit')} ${hasToday ? 'Continuer aujourd’hui' : 'Écrire aujourd’hui'}</button></div>
    </div>

    <div class="stat-grid small">
      ${statCard('Entrées', s.journal.length, `${entries.length} affichée${entries.length > 1 ? 's' : ''}`, 'journal', 'var(--accent)')}
      ${statCard('Série', `${streak} j`, 'jours consécutifs', 'flame', '#fb923c')}
      ${statCard('Humeur moy.', avgMood, 'sur 5 · 30 j', 'heart', '#f472b6')}
      ${statCard('Énergie moy.', avgEnergy, 'sur 5 · 30 j', 'bolt', '#fbbf24')}
      ${statCard('Mots', totalWords, 'au total', 'note', '#60a5fa')}
    </div>

    <div class="chip-row">
      ${select_mood(moodFilter)}
      ${allTags.length ? allTags.map((t) => `<button class="chip chip-btn ${tagFilter === t ? 'active' : ''}" data-action="filter-tag" data-tag="${escapeHtml(t)}">${escapeHtml(t)}</button>`).join('') : ''}
      ${(q || tagFilter || moodFilter) ? `<button class="chip chip-btn" data-action="clear-filters">Réinitialiser</button>` : ''}
    </div>

    ${entries.length ? `<div class="journal-list">${entries.slice(0, 60).map((j) => `
        <a class="card journal-card" href="#/journal/${j.date}">
          <div class="journal-card-head">
            <span class="journal-date">${escapeHtml(formatDateFr(j.date, true))}</span>
            <span class="journal-mood" title="Humeur : ${moodLabel(j.mood)}">${moodEmoji(j.mood)}</span>
            <span class="journal-mood" title="Énergie">${energyEmoji(j.energy)}</span>
          </div>
          ${j.title ? `<h3>${escapeHtml(j.title)}</h3>` : ''}
          <p class="journal-excerpt">${escapeHtml(truncate(stripMarkdown(j.content), 180))}</p>
          ${renderTags(j.tags || [], 4)}
          <span class="muted small">${wordCount(j.content)} mots</span>
        </a>`).join('')}</div>`
      : emptyState('journal', 'Aucune entrée', s.journal.length ? 'Aucune entrée ne correspond.' : 'Commence à écrire. Un peu chaque jour suffit.', `<button class="btn btn-sm btn-primary" data-action="today">Écrire aujourd’hui</button>`)}
  </div>`;
}

function select_mood(value) {
  return `<select class="input input-sm" id="filter-mood" aria-label="Humeur"><option value="">Toutes humeurs</option>${MOODS.map((m) => `<option value="${m.value}" ${String(value) === String(m.value) ? 'selected' : ''}>${m.emoji} ${m.label}</option>`).join('')}</select>`;
}

export function mountJournalList(root, params = {}, query = {}) {
  const replaceQuery = (patch) => {
    const params = new URLSearchParams(location.hash.split('?')[1] || '');
    for (const [k, v] of Object.entries(patch)) { if (v) params.set(k, v); else params.delete(k); }
    const s = params.toString();
    location.hash = `#/journal${s ? '?' + s : ''}`;
  };
  root.querySelector('#journal-search')?.addEventListener('input', (e) => { clearTimeout(root._j); root._j = setTimeout(() => replaceQuery({ q: e.target.value }), 250); });
  root.querySelector('#filter-mood')?.addEventListener('change', (e) => replaceQuery({ mood: e.target.value }));
  root.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-action]');
    if (!btn) return;
    if (btn.dataset.action === 'today') navigate('/journal/' + todayStr());
    else if (btn.dataset.action === 'filter-tag') { const tag = btn.dataset.tag; replaceQuery({ tag: query.tag === tag ? '' : tag }); }
    else if (btn.dataset.action === 'clear-filters') navigate('/journal');
  });
}

// ---------- éditeur d'un jour ----------
export function renderJournalDay(params = {}) {
  const s = getState();
  const date = params.date || todayStr();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return emptyState('journal', 'Date invalide', '', `<a class="btn btn-sm" href="#/journal">Retour</a>`);
  const entry = getJournalEntry(date);
  const e = entry || { title: '', content: '', mood: 3, energy: 3, tags: [] };
  const today = todayStr();

  // navigation jours
  const prev = addDays(date, -1); const next = addDays(date, 1);

  return `
  <div class="page journal-day">
    <div class="page-toolbar">
      <a class="btn btn-ghost btn-sm" href="#/journal">← Journal</a>
      <div class="calendar-nav">
        <button class="icon-btn" data-action="prev-day" aria-label="Jour précédent">${icon('chevron-left')}</button>
        <input class="input input-sm" type="date" id="journal-date-picker" aria-label="Date du journal" value="${date}">
        <button class="icon-btn" data-action="next-day" aria-label="Jour suivant">${icon('chevron-right')}</button>
      </div>
      <div class="toolbar-right">
        <button class="btn btn-sm btn-ghost" data-action="journal-reminder">🔔 Rappel</button>
        ${date === today ? `<span class="chip">Aujourd’hui</span>` : `<button class="btn btn-sm btn-ghost" data-action="go-today">Aujourd’hui</button>`}
        ${entry ? `<button class="btn btn-sm btn-danger" data-action="delete-entry" aria-label="Supprimer l’entrée">${icon('trash')}</button>` : ''}
      </div>
    </div>

    <div class="grid-2 journal-editor-grid">
      <div>
        <section class="card">
          <p class="hero-date">${escapeHtml(formatDateFr(date, true))}</p>
          <input class="input journal-title-input" id="journal-title" aria-label="Titre de la journée" placeholder="Titre de la journée (optionnel)" value="${escapeHtml(e.title || '')}">

          <div class="journal-scales">
            <div class="scale-group"><span class="field-label">Humeur</span>
              <div class="scale-buttons" id="mood-scale">${MOODS.map((m) => `<button type="button" class="scale-btn ${Number(e.mood) === m.value ? 'selected' : ''}" data-value="${m.value}" title="${m.label}">${m.emoji}</button>`).join('')}</div>
            </div>
            <div class="scale-group"><span class="field-label">Énergie</span>
              <div class="scale-buttons" id="energy-scale">${ENERGY.map((m) => `<button type="button" class="scale-btn ${Number(e.energy) === m.value ? 'selected' : ''}" data-value="${m.value}" title="${m.label}">${m.emoji}</button>`).join('')}</div>
            </div>
          </div>

          <input type="hidden" id="journal-mood" value="${e.mood || 3}">
          <input type="hidden" id="journal-energy" value="${e.energy || 3}">

          <textarea class="input journal-content" id="journal-content" aria-label="Contenu du journal" rows="16" placeholder="Qu’est-ce qui s’est passé ? Qu’as-tu appris ? Comment tu te sens ? (markdown)">${escapeHtml(e.content || '')}</textarea>

          <div class="form-row" style="margin-top:10px">
            <input class="input" id="journal-tags" aria-label="Tags du journal" placeholder="tags séparés par des virgules" value="${escapeHtml((e.tags || []).join(', '))}">
            <button class="btn btn-primary" data-action="save">Enregistrer</button>
          </div>
          <p class="muted small" id="journal-wordcount" style="margin-top:8px">${wordCount(e.content)} mots</p>
          <p class="muted small" id="journal-saved" style="margin-top:4px"></p>
        </section>
      </div>

      <div>
        <section class="card markdown-body" id="journal-preview">${renderMarkdown(e.content || '') || `<p class="muted">Aperçu…</p>`}</section>
        <section class="card" style="margin-top:16px">
          <h3>Prompts si tu ne sais pas quoi écrire</h3>
          <ul class="prompts-list">
            <li data-action="prompt" data-text="Quels sont mes 3 moments forts d’aujourd’hui ?">Quels sont mes 3 moments forts d’aujourd’hui ?</li>
            <li data-action="prompt" data-text="Qu’est-ce qui m’a freiné ? Qu’est-ce qui m’a aidé ?">Qu’est-ce qui m’a freiné ? Qu’est-ce qui m’a aidé ?</li>
            <li data-action="prompt" data-text="Qu’ai-je appris aujourd’hui ?">Qu’ai-je appris aujourd’hui ?</li>
            <li data-action="prompt" data-text="Pour quoi suis-je reconnaissant ?">Pour quoi suis-je reconnaissant ?</li>
            <li data-action="prompt" data-text="Quelle est ma priorité demain ?">Quelle est ma priorité demain ?</li>
          </ul>
        </section>
      </div>
    </div>
  </div>`;
}

export function mountJournalDay(root, params = {}) {
  const date = params.date || todayStr();
  const titleEl = root.querySelector('#journal-title');
  const contentEl = root.querySelector('#journal-content');
  const tagsEl = root.querySelector('#journal-tags');
  const moodEl = root.querySelector('#journal-mood');
  const energyEl = root.querySelector('#journal-energy');
  const previewEl = root.querySelector('#journal-preview');
  const wordEl = root.querySelector('#journal-wordcount');
  const savedEl = root.querySelector('#journal-saved');
  let savedTimer = null;

  function currentPatch() {
    return {
      title: titleEl?.value || '',
      content: contentEl?.value || '',
      mood: Number(moodEl?.value) || 3,
      energy: Number(energyEl?.value) || 3,
      tags: (tagsEl?.value || '').split(',').map((t) => t.trim()).filter(Boolean),
    };
  }
  function autosaveQuiet() { upsertJournalQuiet(date, currentPatch()); if (savedEl) savedEl.textContent = `Enregistré automatiquement à ${new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}`; }

  contentEl?.addEventListener('input', () => {
    if (previewEl) previewEl.innerHTML = renderMarkdown(contentEl.value) || `<p class="muted">Aperçu…</p>`;
    if (wordEl) wordEl.textContent = `${wordCount(contentEl.value)} mots`;
    clearTimeout(savedTimer); savedTimer = setTimeout(autosaveQuiet, 600);
  });
  titleEl?.addEventListener('input', () => { clearTimeout(savedTimer); savedTimer = setTimeout(autosaveQuiet, 600); });
  tagsEl?.addEventListener('input', () => { clearTimeout(savedTimer); savedTimer = setTimeout(autosaveQuiet, 600); });

  // humeur / énergie
  root.querySelector('#mood-scale')?.addEventListener('click', (e) => { const btn = e.target.closest('.scale-btn'); if (!btn) return; mo(root, '#mood-scale', btn); moodEl.value = btn.dataset.value; autosaveQuiet(); });
  root.querySelector('#energy-scale')?.addEventListener('click', (e) => { const btn = e.target.closest('.scale-btn'); if (!btn) return; mo(root, '#energy-scale', btn); energyEl.value = btn.dataset.value; autosaveQuiet(); });

  root.querySelector('#journal-date-picker')?.addEventListener('change', (e) => { if (e.target.value) navigate('/journal/' + e.target.value); });

  root.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-action]');
    if (!btn) return;
    const action = btn.dataset.action;
    if (action === 'journal-reminder') { const j = getJournalEntry(date); createReminderModal({ targetType: 'journal', targetId: j?.id || '', title: `Rappel journal : ${date}`, message: j?.content ? String(j.content).slice(0, 300) : '' }); }
    else if (action === 'save') { upsertJournal(date, currentPatch()); toast('Entrée enregistrée', 'success'); }
    else if (action === 'prev-day') navigate('/journal/' + addDays(date, -1));
    else if (action === 'next-day') navigate('/journal/' + addDays(date, 1));
    else if (action === 'go-today') navigate('/journal/' + todayStr());
    else if (action === 'delete-entry') { const entry = getJournalEntry(date); if (entry && await confirmDialog('Supprimer cette entrée de journal ?', { title: 'Supprimer', danger: true, confirmText: 'Supprimer' })) { deleteJournal(entry.id); toast('Entrée supprimée', 'success'); navigate('/journal'); } }
    else if (action === 'prompt') { const text = btn.dataset.text || ''; if (contentEl) { contentEl.value = contentEl.value ? contentEl.value + '\n\n' + text + '\n' : text + '\n'; contentEl.focus(); contentEl.dispatchEvent(new Event('input')); } }
  });
}

function mo(root, containerSel, btn) { root.querySelector(containerSel)?.querySelectorAll('.scale-btn').forEach((b) => b.classList.remove('selected')); btn.classList.add('selected'); }

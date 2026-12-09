// pages/searchPage.js — recherche globale
import { escapeHtml, truncate } from '../core.js';
import { searchAll, TYPE_LABELS, highlight } from '../search.js';
import { emptyState } from '../components.js';
import { icon } from '../icons.js';

export function renderSearch(params = {}, query = {}) {
  const q = query.q || query.query || '';
  const typeFilter = query.type || '';
  // Un seul scan des données : les compteurs et les résultats viennent du même ensemble.
  const all = q ? searchAll(q, 200) : [];
  const results = (typeFilter ? all.filter((r) => r.type === typeFilter) : all).slice(0, 100);

  const types = Object.keys(TYPE_LABELS);
  const counts = {};
  for (const r of all) counts[r.type] = (counts[r.type] || 0) + 1;

  return `
  <div class="page">
    <div class="search-hero card">
      <input class="input search-input big" id="search-input" type="search" aria-label="Rechercher dans Atlas" placeholder="Cherche dans tout : projets, tâches, notes, journal, habitudes, objectifs…" value="${escapeHtml(q)}" autofocus>
      <div class="chip-row" style="margin-top:12px">
        <button class="chip chip-btn ${!typeFilter ? 'active' : ''}" data-action="set-type" data-type="">Tout ${q && results.length ? `(${results.length})` : ''}</button>
        ${types.filter((t) => counts[t]).map((t) => `<button class="chip chip-btn ${typeFilter === t ? 'active' : ''}" data-action="set-type" data-type="${t}">${TYPE_LABELS[t]} (${counts[t] || 0})</button>`).join('')}
      </div>
    </div>

    ${!q ? `<div style="margin-top:16px">${emptyState('search', 'Cherche quoi que ce soit', 'Tape un mot-clé. La recherche couvre tout : contenu, tags, commentaires, dates…')}</div>`
      : results.length ? `
      <div class="search-results" style="margin-top:16px">
        ${results.map((r) => `
          <a class="card search-result" href="#${r.path}">
            <span class="search-result-icon">${escapeHtml(r.icon || icon('search'))}</span>
            <span class="search-result-body">
              <span class="search-result-title">${highlight(truncate(r.title, 90), q)}</span>
              ${r.subtitle ? `<span class="search-result-sub">${highlight(truncate(r.subtitle, 120), q)}</span>` : ''}
            </span>
            <span class="chip">${TYPE_LABELS[r.type] || r.type}</span>
          </a>`).join('')}
      </div>`
      : `<div style="margin-top:16px">${emptyState('search', 'Aucun résultat', `Rien ne correspond à « ${q} ».`)}</div>`}
  </div>`;
}

export function mountSearch(root, params = {}, query = {}) {
  const replaceQuery = (patch) => {
    const params = new URLSearchParams(location.hash.split('?')[1] || '');
    for (const [k, v] of Object.entries(patch)) { if (v) params.set(k, v); else params.delete(k); }
    const s = params.toString();
    location.hash = `#/search${s ? '?' + s : ''}`;
  };
  root.querySelector('#search-input')?.addEventListener('input', (e) => { clearTimeout(root._s); root._s = setTimeout(() => replaceQuery({ q: e.target.value }), 200); });
  root.addEventListener('click', (e) => { const btn = e.target.closest('[data-action="set-type"]'); if (btn) replaceQuery({ type: btn.dataset.type }); });
}

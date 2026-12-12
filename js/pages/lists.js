// pages/lists.js — listes simples (courses, valise, ménage) partageables.
import { escapeHtml } from '../core.js';
import { getState, createList, updateList, deleteList, addListItem, toggleListItem, deleteListItem, listAsText } from '../store.js';
import { icon } from '../icons.js';
import { emptyState, toast, confirmDialog } from '../components.js';

function renderListCard(list) {
  const done = list.items.filter((item) => item.done).length;
  return `
  <section class="card list-card" data-list-id="${list.id}">
    <div class="list-card-head">
      <input class="input list-title-input" id="list-title-${list.id}" data-action="rename-list" data-id="${list.id}" value="${escapeHtml(list.title || '')}" placeholder="Titre de la liste" aria-label="Titre de la liste">
      <span class="chip">${done}/${list.items.length}</span>
    </div>
    ${list.items.length ? `<ul class="list-items">${list.items.map((item) => `
      <li class="${item.done ? 'is-done' : ''}">
        <label class="list-item"><input type="checkbox" data-action="toggle-list-item" data-list-id="${list.id}" data-item-id="${item.id}" ${item.done ? 'checked' : ''}><span>${escapeHtml(item.text)}</span></label>
        <button class="icon-btn" type="button" data-action="delete-list-item" data-list-id="${list.id}" data-item-id="${item.id}" aria-label="Retirer">${icon('x')}</button>
      </li>`).join('')}</ul>` : `<p class="muted small">Rien pour l’instant.</p>`}
    <form class="inline-add list-add" data-list-add="${list.id}">
      <input class="input" id="list-add-${list.id}" name="text" placeholder="Ajouter…" aria-label="Ajouter un élément" autocomplete="off">
      <button class="btn btn-sm" type="submit" aria-label="Ajouter">${icon('plus')}</button>
    </form>
    <div class="list-card-foot">
      <button class="btn btn-sm btn-ghost" type="button" data-action="share-list" data-id="${list.id}">${icon('upload')} Partager</button>
      <button class="btn btn-sm btn-ghost" type="button" data-action="delete-list" data-id="${list.id}">${icon('trash')} Supprimer</button>
    </div>
  </section>`;
}

export function renderLists() {
  const lists = [...getState().lists].sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
  return `
  <div class="page lists-page">
    <form class="inline-add" id="list-create">
      <input class="input" name="title" placeholder="Nouvelle liste : courses, valise, ménage…" aria-label="Titre de la nouvelle liste" required>
      <button class="btn btn-primary" type="submit">${icon('plus')} Créer</button>
    </form>
    ${lists.length ? `<div class="lists-grid" style="margin-top:16px">${lists.map(renderListCard).join('')}</div>`
      : `<div style="margin-top:16px">${emptyState('check', 'Aucune liste', 'Une liste, c’est une suite de choses à cocher : courses, valise, choses à faire.')}</div>`}
  </div>`;
}

export function mountLists(root) {
  root.querySelector('#list-create')?.addEventListener('submit', (event) => {
    event.preventDefault();
    const title = (event.target.querySelector('[name="title"]')?.value || '').trim();
    if (title) createList({ title });
  });

  root.addEventListener('submit', (event) => {
    const form = event.target.closest('[data-list-add]');
    if (!form) return;
    event.preventDefault();
    const text = (form.querySelector('[name="text"]')?.value || '').trim();
    const id = form.dataset.listAdd;
    if (!text) return;
    addListItem(id, text);
    const next = document.getElementById(`list-add-${id}`);
    if (next) { next.value = ''; next.focus(); }
  });

  root.addEventListener('change', (event) => {
    const title = event.target.closest('[data-action="rename-list"]');
    if (title) { updateList(title.dataset.id, { title: title.value }); return; }
    const box = event.target.closest('[data-action="toggle-list-item"]');
    if (box) toggleListItem(box.dataset.listId, box.dataset.itemId);
  });

  root.addEventListener('click', async (event) => {
    const btn = event.target.closest('[data-action]');
    if (!btn) return;
    const action = btn.dataset.action;
    if (action === 'delete-list-item') deleteListItem(btn.dataset.listId, btn.dataset.itemId);
    else if (action === 'share-list') {
      const list = getState().lists.find((l) => l.id === btn.dataset.id);
      if (!list) return;
      const text = listAsText(list);
      if (navigator.share) { try { await navigator.share({ title: list.title || 'Liste', text }); return; } catch { return; } }
      try { await navigator.clipboard.writeText(text); toast('Liste copiée', 'success'); }
      catch { toast('Copie impossible : sélectionne le texte à la main', 'warning'); }
    } else if (action === 'delete-list') {
      if (await confirmDialog('Supprimer cette liste ?', { title: 'Supprimer', danger: true, confirmText: 'Supprimer' })) { deleteList(btn.dataset.id); toast('Liste supprimée', 'success'); }
    }
  });
}

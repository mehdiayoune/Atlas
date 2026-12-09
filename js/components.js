// components.js — composants d'interface réutilisables (HTML + modales + toasts)
import { escapeHtml, escapeAttr, clamp } from './core.js';
import { icon } from './icons.js';

// ---------- Toasts ----------
export function toast(message, type = 'info', timeout = 3200) {
  const root = document.getElementById('toast-root');
  if (!root) return;
  const el = document.createElement('div');
  el.className = `toast toast-${type}`;
  const icons = { info: 'ℹ️', success: '✅', error: '❌', warning: '⚠️' };
  el.innerHTML = `
    <span class="toast-icon">${icons[type] || 'ℹ️'}</span>
    <span class="toast-msg">${escapeHtml(message)}</span>
    <button class="toast-close" aria-label="Fermer">${icon('x')}</button>`;
  root.appendChild(el);
  requestAnimationFrame(() => el.classList.add('show'));
  const close = () => { el.classList.remove('show'); setTimeout(() => el.remove(), 250); };
  el.querySelector('.toast-close').addEventListener('click', close);
  if (timeout) setTimeout(close, timeout);
  return close;
}

export function toastUndo(message, onUndo, timeout = 6000) {
  const root = document.getElementById('toast-root');
  if (!root) return;
  const el = document.createElement('div');
  el.className = 'toast toast-success toast-with-action';
  el.innerHTML = `<span class="toast-icon">✅</span><span class="toast-msg">${escapeHtml(message)}</span><button class="btn btn-sm btn-ghost toast-undo" type="button">Annuler</button><button class="toast-close" aria-label="Fermer">${icon('x')}</button>`;
  root.appendChild(el);
  requestAnimationFrame(() => el.classList.add('show'));
  const close = () => { el.classList.remove('show'); setTimeout(() => el.remove(), 250); };
  el.querySelector('.toast-close').addEventListener('click', close);
  el.querySelector('.toast-undo').addEventListener('click', async () => { try { await onUndo(); } finally { close(); } });
  if (timeout) setTimeout(close, timeout);
  return close;
}

// Récompense courte après une action tenue (pas de points, pas de perte).
export function celebrate(message = 'C’est fait') {
  const el = document.createElement('div');
  el.className = 'celebrate';
  el.setAttribute('aria-live', 'polite');
  el.innerHTML = `<div class="celebrate-ring" aria-hidden="true"><span>✓</span></div><p>${escapeHtml(message)}</p>`;
  document.body.appendChild(el);
  requestAnimationFrame(() => el.classList.add('show'));
  setTimeout(() => { el.classList.remove('show'); setTimeout(() => el.remove(), 320); }, 1300);
}

// ---------- Modales ----------
let modalSeq = 0;

export function openModal(html, opts = {}) {
  const { title = '', onMount = null, className = '', persistent = false, footer = '' } = opts;
  const root = document.getElementById('modal-root');
  const id = `modal_${++modalSeq}`;
  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay';
  overlay.id = id;
  overlay.innerHTML = `
    <div class="modal ${className}" role="dialog" aria-modal="true" aria-label="${escapeAttr(title)}">
      ${title ? `<header class="modal-header"><h3>${escapeHtml(title)}</h3><button class="icon-btn modal-close" aria-label="Fermer">${icon('x')}</button></header>` : `<button class="icon-btn modal-close modal-close-float" aria-label="Fermer">${icon('x')}</button>`}
      <div class="modal-body">${html}</div>
      ${footer ? `<footer class="modal-footer">${footer}</footer>` : ''}
    </div>`;
  root.appendChild(overlay);
  requestAnimationFrame(() => overlay.classList.add('show'));

  const previouslyFocused = document.activeElement;
  const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex="0"]';
  const getFocusable = () => [...overlay.querySelectorAll(FOCUSABLE)].filter((el) => el.offsetParent !== null || el === document.activeElement);

  const close = () => {
    overlay.classList.remove('show');
    setTimeout(() => overlay.remove(), 180);
    document.removeEventListener('keydown', onKey);
    try { previouslyFocused?.focus?.(); } catch { /* noop */ }
  };
  const onKey = (e) => {
    if (e.key === 'Escape') { e.stopPropagation(); close(); return; }
    if (e.key === 'Tab') {
      const focusables = getFocusable();
      if (!focusables.length) { e.preventDefault(); return; }
      const first = focusables[0]; const last = focusables[focusables.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      else if (!overlay.contains(document.activeElement)) { e.preventDefault(); first.focus(); }
    }
  };
  document.addEventListener('keydown', onKey);

  overlay.querySelectorAll('.modal-close').forEach((btn) => btn.addEventListener('click', close));
  if (!persistent) {
    overlay.addEventListener('mousedown', (e) => { if (e.target === overlay) close(); });
  }

  // piège de focus + restauration
  setTimeout(() => { const first = getFocusable()[0]; (first || overlay.querySelector('.modal-close'))?.focus(); }, 50);

  if (onMount) onMount(overlay, close);
  return { close, el: overlay };
}

export function closeAllModals() {
  document.querySelectorAll('.modal-overlay').forEach((m) => m.remove());
}

export function confirmDialog(message, opts = {}) {
  const { title = 'Confirmer', confirmText = 'Confirmer', cancelText = 'Annuler', danger = false } = opts;
  return new Promise((resolve) => {
    let settled = false;
    const overlay = document.createElement('div');
    overlay.className = 'modal-overlay';
    overlay.innerHTML = `
      <div class="modal modal-sm" role="alertdialog" aria-modal="true">
        <header class="modal-header"><h3>${escapeHtml(title)}</h3></header>
        <div class="modal-body"><p class="confirm-msg">${escapeHtml(message)}</p></div>
        <footer class="modal-footer">
          <button class="btn btn-ghost" type="button" data-action="confirm-no">${escapeHtml(cancelText)}</button>
          <button class="btn ${danger ? 'btn-danger' : 'btn-primary'}" type="button" data-action="confirm-yes">${escapeHtml(confirmText)}</button>
        </footer>
      </div>`;
    document.body.appendChild(overlay);
    requestAnimationFrame(() => overlay.classList.add('show'));

    const finish = (val) => {
      if (settled) return;
      settled = true;
      overlay.classList.remove('show');
      setTimeout(() => overlay.remove(), 180);
      document.removeEventListener('keydown', onKey, true);
      try { previouslyFocused?.focus?.(); } catch { /* noop */ }
      resolve(val);
    };
    const previouslyFocused = document.activeElement;
    const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex="0"]';
    const getFocusable = () => [...overlay.querySelectorAll(FOCUSABLE)].filter((el) => el.offsetParent !== null || el === document.activeElement);
    const onKey = (e) => {
      if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); finish(false); return; }
      if (e.key === 'Enter' && e.target.tagName !== 'BUTTON') { finish(true); return; }
      if (e.key === 'Tab') {
        const focusables = getFocusable(); if (!focusables.length) { e.preventDefault(); return; }
        const first = focusables[0]; const last = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    };
    document.addEventListener('keydown', onKey, true);
    overlay.querySelector('[data-action="confirm-yes"]').addEventListener('click', () => finish(true));
    overlay.querySelector('[data-action="confirm-no"]').addEventListener('click', () => finish(false));
    overlay.addEventListener('mousedown', (e) => { if (e.target === overlay) finish(false); });
    overlay.querySelector('[data-action="confirm-yes"]').focus();
  });
}

// ---------- Petits composants HTML ----------
export function emptyState(iconName, title, subtitle = '', actionHtml = '') {
  return `
    <div class="empty-state">
      <div class="empty-icon">${icon(iconName)}</div>
      <h3>${escapeHtml(title)}</h3>
      ${subtitle ? `<p>${escapeHtml(subtitle)}</p>` : ''}
      ${actionHtml ? `<div class="empty-action">${actionHtml}</div>` : ''}
    </div>`;
}

export function progressBar(pct, color = 'var(--accent)', height = 8, label = '') {
  const p = clamp(Math.round(Number(pct) || 0), 0, 100);
  return `
    <div class="progress" style="height:${height}px" role="progressbar" aria-valuenow="${p}" aria-valuemin="0" aria-valuemax="100" title="${p} %">
      <div class="progress-fill" style="width:${p}%; background:${color}"></div>
    </div>
    ${label ? `<span class="progress-label">${escapeHtml(label)}</span>` : ''}`;
}

export function progressRing(pct, size = 72, stroke = 8, color = 'var(--accent)', label = '') {
  const p = clamp(Number(pct) || 0, 0, 100);
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const offset = c - (p / 100) * c;
  return `
    <div class="progress-ring" style="width:${size}px;height:${size}px">
      <svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" aria-hidden="true">
        <circle class="ring-bg" cx="${size / 2}" cy="${size / 2}" r="${r}" stroke-width="${stroke}" fill="none"/>
        <circle class="ring-fg" cx="${size / 2}" cy="${size / 2}" r="${r}" stroke-width="${stroke}" fill="none"
          stroke="${color}" stroke-linecap="round" stroke-dasharray="${c}" stroke-dashoffset="${offset}"
          transform="rotate(-90 ${size / 2} ${size / 2})"/>
      </svg>
      <span class="ring-label">${label || `${Math.round(p)}<small>%</small>`}</span>
    </div>`;
}

export function statCard(label, value, sub = '', iconName = 'stats', color = 'var(--accent)', trend = null) {
  return `
    <div class="card stat-card">
      <div class="stat-icon" style="background: color-mix(in srgb, ${color} 16%, transparent); color:${color}">${icon(iconName)}</div>
      <div class="stat-body">
        <div class="stat-value">${value}</div>
        <div class="stat-label">${escapeHtml(label)}</div>
        ${sub ? `<div class="stat-sub">${sub}</div>` : ''}
      </div>
      ${trend != null ? `<span class="stat-trend ${trend >= 0 ? 'up' : 'down'}">${trend >= 0 ? '▲' : '▼'} ${Math.abs(trend)}</span>` : ''}
    </div>`;
}

export function badge(text, color = 'var(--accent)', cls = '') {
  return `<span class="badge ${cls}" style="--badge-color:${color}">${escapeHtml(text)}</span>`;
}

export function tagChip(tag, color = null) {
  const c = color || 'var(--accent)';
  return `<span class="tag-chip" style="--tag-color:${c}">${escapeHtml(tag)}</span>`;
}

export function renderTags(tags = [], max = 99) {
  const list = (tags || []).slice(0, max);
  if (!list.length) return '';
  return `<span class="tags">${list.map((t) => tagChip(t)).join('')}</span>`;
}

export function kbd(...keys) {
  return keys.map((k) => `<kbd>${escapeHtml(k)}</kbd>`).join(' + ');
}

export function sectionHeader(title, subtitle = '', actionsHtml = '') {
  return `
    <div class="section-header">
      <div>
        <h2>${escapeHtml(title)}</h2>
        ${subtitle ? `<p class="muted">${escapeHtml(subtitle)}</p>` : ''}
      </div>
      ${actionsHtml ? `<div class="section-actions">${actionsHtml}</div>` : ''}
    </div>`;
}

export function field(label, inputHtml, hint = '') {
  return `
    <label class="field">
      <span class="field-label">${escapeHtml(label)}</span>
      ${inputHtml}
      ${hint ? `<span class="field-hint">${escapeHtml(hint)}</span>` : ''}
    </label>`;
}

export function input(name, value = '', opts = {}) {
  const { type = 'text', placeholder = '', required = false, min = null, max = null, step = null, id = '', list = '', disabled = false } = opts;
  return `<input class="input" name="${escapeAttr(name)}" type="${type}" value="${escapeAttr(value)}"
    ${placeholder ? `placeholder="${escapeAttr(placeholder)}"` : ''}
    ${required ? 'required' : ''} ${min != null ? `min="${min}"` : ''} ${max != null ? `max="${max}"` : ''} ${step != null ? `step="${step}"` : ''}
    ${id ? `id="${id}"` : ''} ${list ? `list="${list}"` : ''} ${disabled ? 'disabled' : ''}>`;
}

export function textarea(name, value = '', opts = {}) {
  const { placeholder = '', rows = 4, required = false } = opts;
  return `<textarea class="input" name="${escapeAttr(name)}" rows="${rows}" ${placeholder ? `placeholder="${escapeAttr(placeholder)}"` : ''} ${required ? 'required' : ''}>${escapeHtml(value)}</textarea>`;
}

export function select(name, options = [], value = '', opts = {}) {
  const { required = false, placeholder = null, ariaLabel = '' } = opts;
  const optsHtml = [];
  if (placeholder != null && placeholder !== false) optsHtml.push(`<option value="" ${value === '' ? 'selected' : ''}>${escapeHtml(placeholder || '—')}</option>`);
  for (const o of options) {
    const val = typeof o === 'string' ? o : o.value;
    const label = typeof o === 'string' ? o : o.label;
    const color = typeof o === 'object' && o.color ? ` style="color:${o.color}"` : '';
    optsHtml.push(`<option value="${escapeAttr(val)}" ${val === value ? 'selected' : ''}${color}>${escapeHtml(label)}</option>`);
  }
  return `<select class="input" name="${escapeAttr(name)}" ${required ? 'required' : ''}${ariaLabel ? ` aria-label="${escapeAttr(ariaLabel)}"` : ''}>${optsHtml.join('')}</select>`;
}

export function checkbox(name, checked = false, label = '') {
  return `<label class="checkbox-field"><input type="checkbox" name="${escapeAttr(name)}" ${checked ? 'checked' : ''}> ${escapeHtml(label)}</label>`;
}

export function formData(form) {
  const data = {};
  const fd = new FormData(form);
  for (const [k, v] of fd.entries()) data[k] = v;
  // cases à cocher non cochées
  form.querySelectorAll('input[type="checkbox"]').forEach((cb) => { if (!(cb.name in data)) data[cb.name] = ''; });
  return data;
}

export function parseTags(str) {
  return String(str || '').split(',').map((t) => t.trim()).filter(Boolean);
}

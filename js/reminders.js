// reminders.js — rappels persistants + notifications in-app + notifications navigateur + récurrence
import { escapeHtml, uid, nowIso, todayStr, addDays, formatDateShortFr, formatTimeFr, formatISODate, pad, clamp, relativeTime } from './core.js';
import { icon } from './icons.js';
import { getState, mutate, pushActivity } from './store.js';
import { openModal, field, input, select, textarea, toast, formData, confirmDialog } from './components.js';
import { navigate } from './router.js';
import { buildBriefing, briefingSummary } from './briefing.js';

export const REMINDER_REPEATS = [
  { value: 'none', label: 'Une seule fois' },
  { value: 'daily', label: 'Tous les jours' },
  { value: 'weekdays', label: 'Jours ouvrés' },
  { value: 'weekly', label: 'Toutes les semaines' },
  { value: 'monthly', label: 'Tous les mois' },
  { value: 'yearly', label: 'Tous les ans' },
];

export const REMINDER_TARGETS = [
  { value: 'custom', label: 'Rappel personnel', emoji: '🔔' },
  { value: 'task', label: 'Tâche', emoji: '✅' },
  { value: 'project', label: 'Projet', emoji: '📁' },
  { value: 'event', label: 'Événement', emoji: '📅' },
  { value: 'habit', label: 'Habitude', emoji: '🔁' },
  { value: 'goal', label: 'Objectif', emoji: '🎯' },
  { value: 'note', label: 'Note', emoji: '🗒️' },
  { value: 'journal', label: 'Journal', emoji: '📓' },
];

const TARGET_EMOJI = Object.fromEntries(REMINDER_TARGETS.map((x) => [x.value, x.emoji]));

// ---------- dates ----------
export function toDatetimeLocal(iso) {
  const d = iso ? new Date(iso) : new Date(); if (isNaN(d.getTime())) return '';
  return `${formatISODate(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
export function fromDatetimeLocal(value) { const d = new Date(value); return isNaN(d.getTime()) ? '' : d.toISOString(); }
export function formatReminderAt(iso) {
  if (!iso) return '—'; const d = new Date(iso); if (isNaN(d.getTime())) return '—';
  return `${formatDateShortFr(formatISODate(d))} · ${formatTimeFr(iso)}`;
}

function weekdayIndex(d) { return (d.getDay() + 6) % 7; }

function clampMonthDay(year, month, day) { return Math.min(day, new Date(year, month + 1, 0).getDate()); }

export function advanceRecurrence(iso, repeat = 'daily', weekDays = []) {
  const original = new Date(iso); if (isNaN(original.getTime())) return new Date().toISOString();
  const d = new Date(original);
  if (repeat === 'daily') { d.setDate(d.getDate() + 1); return d.toISOString(); }
  if (repeat === 'weekdays') return advanceWeekdays(iso);
  if (repeat === 'weekly') { d.setDate(d.getDate() + 7); return d.toISOString(); }
  if (repeat === 'monthly') { const day = d.getDate(); d.setDate(1); d.setMonth(d.getMonth() + 1); d.setDate(clampMonthDay(d.getFullYear(), d.getMonth(), day)); return d.toISOString(); }
  if (repeat === 'yearly') { const day = d.getDate(); const month = d.getMonth(); d.setDate(1); d.setFullYear(d.getFullYear() + 1); d.setMonth(month); d.setDate(clampMonthDay(d.getFullYear(), month, day)); return d.toISOString(); }
  return addDays(iso.slice(0, 10), 1) + iso.slice(10); // fallback
}

// Correction weekend : lundi=0 … dimanche=6 ; weekend = samedi(5)/dimanche(6)
function advanceWeekdays(iso) { const d = new Date(iso); do { d.setDate(d.getDate() + 1); } while ([5, 6].includes(weekdayIndex(d))); return d.toISOString(); }

function recurringNext(iso, repeat, weekDays = []) { return repeat === 'weekdays' ? advanceWeekdays(iso) : advanceRecurrence(iso, repeat, weekDays); }

function reminderDueAt(r) { return r.snoozeUntil || r.at; }
function reminderMs(r) { const t = new Date(reminderDueAt(r)).getTime(); return isNaN(t) ? 0 : t; }

// ---------- liens ----------
export function reminderTargetPath(r) {
  const s = getState(); const type = r.targetType || 'custom'; const id = r.targetId || '';
  if (type === 'task' && id) return `/tasks/${id}`;
  if (type === 'project' && id) return `/projects/${id}`;
  if (type === 'habit' && id) return `/habits/${id}`;
  if (type === 'goal' && id) return `/goals/${id}`;
  if (type === 'note' && id) return `/notes/${id}`;
  if (type === 'journal') { const j = s.journal.find((x) => x.id === id); return `/journal/${j?.date || todayStr()}`; }
  if (type === 'event') { const e = s.events.find((x) => x.id === id); return `/calendar?day=${e?.date || todayStr()}`; }
  if (type === 'briefing') return '/briefing';
  return '/reminders';
}
export function remindersForTarget(targetType, targetId) { return (getState().reminders || []).filter((r) => r.targetType === targetType && r.targetId === targetId); }

// ---------- CRUD ----------
export function createReminder(data = {}) {
  return mutate((s) => {
    const r = {
      id: uid('rem'),
      title: data.title || 'Rappel',
      message: data.message || '',
      at: data.at || new Date(Date.now() + 3600000).toISOString(),
      repeat: data.repeat || 'none',
      targetType: data.targetType || 'custom',
      targetId: data.targetId || '',
      insistence: data.insistence || 'normal', // normale | importante | maximale (relances)
      enabled: data.enabled !== false,
      createdAt: nowIso(), updatedAt: nowIso(),
      lastTriggeredAt: null, snoozeUntil: null,
      source: data.source || 'user',
      ...data,
    };
    if (!r.at || isNaN(new Date(r.at).getTime())) r.at = new Date(Date.now() + 3600000).toISOString();
    s.reminders.push(r);
    pushActivity(s, 'reminder', `Rappel créé : ${r.title}`, { id: r.id, targetType: r.targetType, targetId: r.targetId });
    scheduleNativeTrigger(r).catch(() => {});
    return r;
  });
}

export function updateReminder(id, patch = {}) {
  return mutate((s) => {
    const r = s.reminders.find((x) => x.id === id); if (!r) return null;
    Object.assign(r, patch, { updatedAt: nowIso() });
    scheduleNativeTrigger(r).catch(() => {});
    return r;
  });
}

export function deleteReminder(id) {
  const result = mutate((s) => { s.reminders = s.reminders.filter((x) => x.id !== id); pushActivity(s, 'reminder', 'Rappel supprimé', { id }); });
  cancelNativeTrigger(id).catch(() => {});
  return result;
}

export function setReminderEnabled(id, enabled) { updateReminder(id, { enabled, snoozeUntil: enabled ? null : null }); }
export function snoozeReminder(id, minutes = null) { const mins = Number(minutes) || Number(getState().settings.reminderSnoozeMinutes) || 10; const until = new Date(Date.now() + mins * 60000).toISOString(); return updateReminder(id, { enabled: true, snoozeUntil: until }); }
export function snoozeReminderUntil(id, iso) { return updateReminder(id, { enabled: true, snoozeUntil: iso || new Date(Date.now() + 600000).toISOString() }); }
export function dismissReminder(id) { return updateReminder(id, { enabled: false, snoozeUntil: null }); }
export function markReminderNotificationRead(id) { return mutate((s) => { const n = s.notifications.find((x) => x.id === id); if (n) n.read = true; }); }
export function markReminderNotificationReadByReminder(reminderId) { return mutate((s) => { for (const n of s.notifications) if (n.reminderId === reminderId) n.read = true; }); }
export function markAllReminderNotificationsRead() { return mutate((s) => { for (const n of s.notifications) n.read = true; }); }
export function deleteReminderNotification(id) { return mutate((s) => { s.notifications = s.notifications.filter((x) => x.id !== id); }); }
export function clearReadReminderNotifications() { return mutate((s) => { s.notifications = s.notifications.filter((x) => !x.read); }); }

// Actions « Reporter / Fait » cliquées sur une notification alors qu’Atlas était fermé.
function readQueuedActions() {
  return new Promise((resolve) => {
    let request;
    try { request = indexedDB.open('atlas-sw-actions', 1); } catch { resolve([]); return; }
    request.onupgradeneeded = () => { const db = request.result; if (!db.objectStoreNames.contains('actions')) db.createObjectStore('actions', { autoIncrement: true }); };
    request.onerror = () => resolve([]);
    request.onsuccess = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains('actions')) { db.close(); resolve([]); return; }
      const all = db.transaction('actions', 'readonly').objectStore('actions').getAll();
      all.onsuccess = () => { const value = all.result || []; db.close(); resolve(value); };
      all.onerror = () => { db.close(); resolve([]); };
    };
  });
}

function clearQueuedActions() {
  return new Promise((resolve) => {
    const request = indexedDB.open('atlas-sw-actions', 1);
    request.onerror = () => resolve();
    request.onsuccess = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains('actions')) { db.close(); resolve(); return; }
      const tx = db.transaction('actions', 'readwrite');
      tx.objectStore('actions').clear();
      tx.oncomplete = () => { db.close(); resolve(); };
      tx.onerror = () => { db.close(); resolve(); };
    };
  });
}

export async function applyQueuedNotificationActions() {
  const actions = await readQueuedActions();
  if (!actions.length) return 0;
  let applied = 0;
  for (const entry of actions) {
    if (!entry?.reminderId) continue;
    if (entry.type === 'snooze-reminder') { snoozeReminder(entry.reminderId, Number(entry.minutes) || 10); applied++; }
    else if (entry.type === 'dismiss-reminder') { dismissReminder(entry.reminderId); applied++; }
  }
  await clearQueuedActions();
  return applied;
}
export function unreadReminderCount() { return (getState().notifications || []).filter((n) => !n.read).length; }

// ---------- firing ----------
function pushNotification(s, data) {
  const n = { id: uid('notif'), read: false, createdAt: nowIso(), kind: 'reminder', ...data };
  s.notifications.unshift(n); if (s.notifications.length > 1000) s.notifications = s.notifications.slice(0, 1000);
  return n;
}

function reminderNotification(r) {
  return {
    reminderId: r.id, title: r.title || 'Rappel', message: r.message || '', at: new Date().toISOString(),
    targetType: r.targetType || 'custom', targetId: r.targetId || '', kind: 'reminder', url: reminderTargetPath(r),
  };
}

export function checkReminders() {
  const s0 = getState(); if (!s0.settings.remindersEnabled) return;
  const now = new Date(); const nowMs = now.getTime(); const toFire = [];

  // Rien à faire ? Ne pas réécrire l’état ni re-rendre toute la page toutes les 15 s.
  const hasDue = (s0.reminders || []).some((r) => r.enabled && r.at && reminderMs(r) && reminderMs(r) <= nowMs);
  if (!hasDue) { checkDailyDigest(); return; }

  mutate((s) => {
    for (const r of s.reminders || []) {
      if (!r.enabled || !r.at) continue;
      const dueAtMs = reminderMs(r); if (!dueAtMs || dueAtMs > nowMs) continue;
      const firedAt = new Date().toISOString();
      pushNotification(s, reminderNotification(r)); toFire.push({ ...r });
      r.lastTriggeredAt = firedAt; r.updatedAt = firedAt; r.snoozeUntil = null;
      pushActivity(s, 'reminder', `Rappel déclenché : ${r.title}`, { id: r.id, targetType: r.targetType, targetId: r.targetId });
      if (!r.repeat || r.repeat === 'none') { r.enabled = false; }
      else {
        let at = r.at; let guard = 0;
        while (new Date(at).getTime() <= nowMs && guard < 500) { at = recurringNext(at, r.repeat, r.weekDays || []); guard++; }
        r.at = at;
      }
    }
  });

  for (const r of toFire) { playReminderSound(); showBrowserNotification(r).catch(() => {}); try { toast(`🔔 ${r.title}${r.message ? ` — ${r.message}` : ''}`, 'info', 5000); } catch { /* noop */ } }
  checkDailyDigest();
}

export function checkDailyDigest() {
  const s0 = getState(); if (!s0.settings.remindersEnabled || !s0.settings.dailyDigest) return;
  const today = todayStr(); if (s0.settings.lastDigestDate === today) return;
  const time = s0.settings.dailyDigestTime || '08:30'; const now = new Date();
  const hhmm = `${pad(now.getHours())}:${pad(now.getMinutes())}`; if (hhmm < time) return;

  let notification = null;
  mutate((s) => {
    const message = briefingSummary(buildBriefing(s, now));
    notification = pushNotification(s, { reminderId: `daily-briefing-${today}`, title: 'Briefing du jour', message, kind: 'briefing', targetType: 'briefing', targetId: today, url: '/briefing' });
    pushActivity(s, 'reminder', 'Briefing quotidien', {});
    s.settings.lastDigestDate = today;
  });
  if (notification) { playReminderSound(); showBrowserNotification({ title: 'Briefing du jour', message: notification.message, targetType: 'briefing', targetId: today, id: notification.reminderId }).catch(() => {}); }
}

export function playReminderSound() {
  const s = getState(); if (s.settings.reminderSound === false) return;
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext; if (!AudioCtx) return; const ctx = new AudioCtx(); const now = ctx.currentTime;
    [[659.25, 0], [830.61, .12], [987.77, .24]].forEach(([freq, offset]) => { const osc = ctx.createOscillator(); const gain = ctx.createGain(); osc.type = 'sine'; osc.frequency.value = freq; gain.gain.setValueAtTime(.0001, now + offset); gain.gain.exponentialRampToValueAtTime(.11, now + offset + .02); gain.gain.exponentialRampToValueAtTime(.0001, now + offset + .24); osc.connect(gain); gain.connect(ctx.destination); osc.start(now + offset); osc.stop(now + offset + .26); });
    setTimeout(() => ctx.close(), 800);
  } catch { /* noop */ }
}

export async function requestNotificationPermission() {
  if (!('Notification' in window)) { toast('Notifications non supportées par ce navigateur', 'warning'); return 'unsupported'; }
  try { const perm = await Notification.requestPermission(); if (perm === 'granted') { mutate((s) => { s.settings.browserNotifications = true; }); toast('Notifications autorisées', 'success'); } else toast('Notifications non autorisées', 'warning'); return perm; }
  catch { return 'denied'; }
}

export async function showBrowserNotification(r) {
  const s = getState(); if (!s.settings.remindersEnabled || !s.settings.browserNotifications) return; if (!('Notification' in window) || Notification.permission !== 'granted') return;
  const title = r.title || 'Rappel Atlas'; const body = r.message || ''; const url = '#' + reminderTargetPath(r); const tag = `atlas-reminder-${r.id || 'reminder'}`;
  const options = { body, icon: '/icons/icon-192.png', badge: '/icons/icon-192.png', tag, renotify: true, data: { url, reminderId: r.id || '', targetType: r.targetType || '', targetId: r.targetId || '' }, actions: [{ action: 'open', title: 'Ouvrir' }, { action: 'snooze-10', title: 'Reporter 10 min' }, { action: 'done', title: 'Fait' }] };
  try { if (navigator.serviceWorker?.ready) { const reg = await navigator.serviceWorker.ready; if (reg.showNotification) { await reg.showNotification(title, options); return; } } } catch { /* fallback */ }
  try { const n = new Notification(title, { body, icon: '/icons/icon-192.png', tag }); n.onclick = () => { window.focus(); location.hash = url; n.close(); }; } catch { /* noop */ }
}

// Optionnel : Notification Triggers (non standard) si le navigateur le supporte
export async function scheduleNativeTrigger(r) {
  if (!r?.enabled || (!r.at && !r.snoozeUntil)) return; if ((r.repeat && r.repeat !== 'none') && !r.snoozeUntil) return; if (!('Notification' in window) || Notification.permission !== 'granted') return; if (!window.TimestampTrigger || !navigator.serviceWorker?.ready) return;
  try { const reg = await navigator.serviceWorker.ready; const triggerAt = new Date(r.snoozeUntil || r.at).getTime(); if (triggerAt <= Date.now()) return; await reg.showNotification(r.title || 'Rappel', { body: r.message || '', tag: `atlas-trigger-${r.id}`, showTrigger: new window.TimestampTrigger(triggerAt), data: { reminderId: r.id, url: '#' + reminderTargetPath(r) } }); } catch { /* non supporté */ }
}
export async function cancelNativeTrigger(id) { try { const reg = await navigator.serviceWorker?.ready; const list = await reg?.getNotifications?.({ tag: `atlas-trigger-${id}`, includeTriggered: false }); list?.forEach((n) => n.close()); } catch { /* noop */ } }

// Optionnel : Periodic Background Sync (dépend du navigateur / installation / permissions)
export async function registerPeriodicSync() {
  try { const reg = await navigator.serviceWorker?.ready; if (!reg?.periodicSync) return false; const perm = await navigator.permissions?.query?.({ name: 'periodic-background-sync' }); if (perm?.state !== 'granted') return false; await reg.periodicSync.register('atlas-reminders', { minInterval: 15 * 60 * 1000 }); return true; } catch { return false; }
}

// ---------- formulaire ----------
function targetOptions(s, targetType = 'custom', targetId = '') {
  if (targetType === 'custom') return '';
  let items = [];
  if (targetType === 'task') items = s.tasks.map((x) => ({ value: x.id, label: x.title || 'Tâche' }));
  else if (targetType === 'project') items = s.projects.map((x) => ({ value: x.id, label: x.name || 'Projet' }));
  else if (targetType === 'event') items = s.events.map((x) => ({ value: x.id, label: `${x.title || 'Événement'} · ${x.date}` }));
  else if (targetType === 'habit') items = s.habits.map((x) => ({ value: x.id, label: x.name || 'Habitude' }));
  else if (targetType === 'goal') items = s.goals.map((x) => ({ value: x.id, label: x.title || 'Objectif' }));
  else if (targetType === 'note') items = s.notes.map((x) => ({ value: x.id, label: x.title || 'Note' }));
  else if (targetType === 'journal') items = s.journal.map((x) => ({ value: x.id, label: `${x.date}${x.title ? ' · ' + x.title : ''}` }));
  return field('Élément lié', select('targetId', items.map((x) => ({ value: x.value, label: x.label })), targetId, { placeholder: 'Choisir…' }));
}

export function createReminderModal(preset = {}) {
  const s = getState(); const isEdit = !!preset.id;
  let targetType = preset.targetType || 'custom'; let targetId = preset.targetId || '';
  const at = preset.at ? toDatetimeLocal(preset.at) : toDatetimeLocal(new Date(Date.now() + 3600000).toISOString());
  const body = `
    <form id="reminder-form">
      ${field('Titre du rappel', input('title', preset.title || '', { required: true, placeholder: 'Ex. Relancer, rendre, sport, revoir…' }))}
      ${field('Message', textarea('message', preset.message || '', { rows: 3, placeholder: 'Ce qu’il faut faire / noter…' }))}
      <div class="form-row">${field('Quand', input('at', at, { type: 'datetime-local', required: true }))}${field('Répéter', select('repeat', REMINDER_REPEATS, preset.repeat || 'none'))}</div>
      <div class="form-row">${field('Insistance', select('insistence', [{ value: 'normal', label: 'Normale : 1 notification' }, { value: 'important', label: 'Importante : 2 notifications' }, { value: 'max', label: 'Maximale : 3 notifications' }], preset.insistence || 'normal'))}</div>
      <p class="muted small" style="margin-top:-6px">Les relances n’arrivent que si le serveur push est activé sur cet appareil.</p>
      <div class="chip-row preset-row"><button class="chip chip-btn" type="button" data-preset-minutes="5">Dans 5 min</button><button class="chip chip-btn" type="button" data-preset-minutes="60">Dans 1 h</button><button class="chip chip-btn" type="button" data-preset-tomorrow="9">Demain 9 h</button><button class="chip chip-btn" type="button" data-preset-days="7">Dans 1 sem.</button></div>
      <div class="form-row">
        ${field('Lien', select('targetType', REMINDER_TARGETS.map((x) => ({ value: x.value, label: `${x.emoji} ${x.label}` })), targetType))}
        ${field('Déjà actif', `<select class="input" name="enabled"><option value="1" ${preset.enabled !== false ? 'selected' : ''}>Oui</option><option value="0" ${preset.enabled === false ? 'selected' : ''}>Non</option></select>`)}
      </div>
      <div id="reminder-target-wrap">${targetOptions(s, targetType, targetId)}</div>
      <div class="modal-footer-inline"><button type="submit" class="btn btn-primary">${isEdit ? 'Enregistrer' : 'Créer le rappel'}</button></div>
    </form>`;

  return openModal(body, {
    title: isEdit ? 'Modifier le rappel' : 'Nouveau rappel', className: 'modal-md',
    onMount: (overlay, close) => {
      const form = overlay.querySelector('#reminder-form'); const atInput = form.querySelector('[name="at"]'); const typeSel = form.querySelector('[name="targetType"]'); const wrap = overlay.querySelector('#reminder-target-wrap');
      typeSel.addEventListener('change', () => { targetType = typeSel.value; const tid = form.querySelector('[name="targetId"]')?.value || targetId || ''; wrap.innerHTML = targetOptions(getState(), targetType, tid); });
      form.querySelectorAll('[data-preset-minutes]').forEach((btn) => btn.addEventListener('click', () => { atInput.value = toDatetimeLocal(new Date(Date.now() + Number(btn.dataset.presetMinutes) * 60000).toISOString()); }));
      form.querySelectorAll('[data-preset-days]').forEach((btn) => btn.addEventListener('click', () => { atInput.value = toDatetimeLocal(new Date(Date.now() + Number(btn.dataset.presetDays) * 86400000).toISOString()); }));
      form.querySelectorAll('[data-preset-tomorrow]').forEach((btn) => btn.addEventListener('click', () => { const d = new Date(); d.setDate(d.getDate() + 1); d.setHours(Number(btn.dataset.presetTomorrow) || 9, 0, 0, 0); atInput.value = toDatetimeLocal(d.toISOString()); }));
      form.addEventListener('submit', (e) => {
        e.preventDefault(); const data = formData(form); const payload = { title: (data.title || '').trim() || 'Rappel', message: data.message || '', at: fromDatetimeLocal(data.at) || new Date().toISOString(), repeat: data.repeat || 'none', targetType: data.targetType || 'custom', targetId: data.targetId || '', insistence: data.insistence || 'normal', enabled: data.enabled !== '0' };
        if (isEdit) updateReminder(preset.id, payload); else createReminder(payload); toast(isEdit ? 'Rappel enregistré' : 'Rappel créé', 'success'); close(); checkReminders();
      });
    },
  });
}

// ---------- rendu page ----------
function reminderState(r) { if (!r.enabled) return 'disabled'; const due = reminderMs(r); if (due && due < Date.now()) return 'overdue'; return 'upcoming'; }
function reminderStatusLabel(r) { const state = reminderState(r); if (state === 'disabled') return r.lastTriggeredAt ? 'Fait / inactif' : 'Inactif'; if (state === 'overdue') return 'En retard'; return 'À venir'; }

function renderReminderCard(r) {
  const state = reminderState(r); const type = r.targetType || 'custom'; const emoji = TARGET_EMOJI[type] || '🔔'; const targetPath = reminderTargetPath(r); const repeat = REMINDER_REPEATS.find((x) => x.value === r.repeat)?.label || 'Une seule fois';
  return `<article class="card reminder-card reminder-${state}">
    <div class="reminder-card-head"><span class="reminder-icon">${emoji}</span><div class="reminder-title"><h3>${escapeHtml(r.title)}</h3><p class="muted small">${escapeHtml(formatReminderAt(reminderDueAt(r)))}</p></div><span class="chip ${state === 'overdue' ? 'overdue' : ''}">${reminderStatusLabel(r)}</span></div>
    ${r.message ? `<p class="reminder-message">${escapeHtml(r.message)}</p>` : ''}
    <div class="chip-row"><span class="chip">${escapeHtml(repeat)}</span><span class="chip">${escapeHtml(type)}</span>${r.insistence && r.insistence !== 'normal' ? `<span class="chip">${r.insistence === 'max' ? 'Insistance maximale' : 'Insistante'}</span>` : ''}${r.snoozeUntil ? `<span class="chip">Reporté à ${escapeHtml(formatReminderAt(r.snoozeUntil))}</span>` : ''}</div>
    <div class="reminder-actions">
      <button class="btn btn-sm btn-ghost" type="button" data-action="edit-reminder" data-id="${r.id}">Modifier</button>
      <button class="btn btn-sm btn-ghost" type="button" data-action="snooze-reminder" data-id="${r.id}" data-minutes="10" title="Le rappel revient dans 10 minutes">Reporter 10 min</button>
      <button class="btn btn-sm btn-ghost" type="button" data-action="snooze-reminder" data-id="${r.id}" data-minutes="60" title="Le rappel revient dans une heure">Reporter 1 h</button>
      <details class="reminder-more">
        <summary>Plus d’actions</summary>
        <div class="reminder-more-menu">
          <button class="btn btn-sm btn-ghost" type="button" data-action="snooze-tomorrow" data-id="${r.id}" title="Le rappel revient demain à 9 h">Reporter à demain</button>
          <button class="btn btn-sm btn-ghost" type="button" data-action="toggle-reminder" data-id="${r.id}" data-enabled="${r.enabled ? '0' : '1'}">${r.enabled ? 'Désactiver' : 'Activer'}</button>
          ${type !== 'custom' ? `<a class="btn btn-sm btn-ghost" href="#${targetPath}">Ouvrir</a>` : ''}
          <button class="btn btn-sm btn-danger" type="button" data-action="delete-reminder" data-id="${r.id}">Supprimer</button>
        </div>
      </details>
    </div>
  </article>`;
}

function renderNotification(n) {
  const isBriefing = n.kind === 'briefing' || n.kind === 'digest';
  const targetPath = n.url || reminderTargetPath(n);
  return `<div class="notification-item ${n.read ? '' : 'unread'}">
    <span class="notification-icon">${isBriefing ? icon('sunrise') : icon('bell')}</span>
    <div class="notification-body">
      <strong>${escapeHtml(n.title)}</strong>
      ${n.message ? `<p class="muted small">${escapeHtml(n.message)}</p>` : ''}
      <span class="notification-time" title="${escapeHtml(formatReminderAt(n.at))}">${relativeTime(n.at)}</span>
    </div>
    <div class="notification-actions">${!n.read ? `<button class="btn btn-sm btn-ghost" data-action="mark-read" data-id="${n.id}">Lu</button>` : ''}${targetPath && targetPath !== '/reminders' ? `<a class="btn btn-sm btn-ghost" href="${targetPath.startsWith('#') ? targetPath : '#' + targetPath}">Ouvrir</a>` : ''}<button class="icon-btn" data-action="delete-notification" data-id="${n.id}" aria-label="Supprimer">${icon('x')}</button></div>
  </div>`;
}

export function renderReminders(params = {}, query = {}) {
  const s = getState(); const reminders = [...(s.reminders || [])]; const view = query.view || 'upcoming'; const now = Date.now(); const today = todayStr();
  reminders.sort((a, b) => reminderMs(a) - reminderMs(b));
  const enabled = reminders.filter((r) => r.enabled); const overdue = enabled.filter((r) => reminderMs(r) && reminderMs(r) < now); const upcoming = enabled.filter((r) => !reminderMs(r) || reminderMs(r) >= now); const disabled = reminders.filter((r) => !r.enabled); const dueToday = enabled.filter((r) => formatISODate(new Date(reminderDueAt(r))) === today); const notifications = [...(s.notifications || [])]; const unread = notifications.filter((n) => !n.read);
  let shown = reminders; if (view === 'upcoming') shown = upcoming; else if (view === 'overdue') shown = overdue; else if (view === 'disabled') shown = disabled; else if (view === 'history') shown = disabled.filter((r) => r.lastTriggeredAt).slice(0, 50); shown = shown.slice(0, 200);
  const permission = !('Notification' in window) ? 'unsupported' : Notification.permission;
  const settings = s.settings;

  return `
  <div class="page reminders-page">
    <div class="page-toolbar"><div class="toolbar-left">
      <button class="btn btn-primary" type="button" data-action="create-reminder">🔔 Nouveau rappel</button>
      <a class="btn btn-ghost" href="#/reminders?view=overdue">En retard ${overdue.length || ''}</a><a class="btn btn-ghost" href="#/reminders?view=upcoming">À venir</a><a class="btn btn-ghost" href="#/reminders?view=all">Tout</a>
    </div><div class="toolbar-right"><button class="btn btn-ghost btn-sm" type="button" data-action="test-notification">Tester</button><button class="btn btn-ghost btn-sm" type="button" data-action="check-reminders">Vérifier maintenant</button></div></div>

    <div class="stat-grid small">
      <div class="card stat-card"><div class="stat-body"><div class="stat-value">${unread.length}</div><div class="stat-label">Notifications non lues</div></div></div>
      <div class="card stat-card"><div class="stat-body"><div class="stat-value">${overdue.length}</div><div class="stat-label">Rappels en retard</div></div></div>
      <div class="card stat-card"><div class="stat-body"><div class="stat-value">${upcoming.length}</div><div class="stat-label">À venir</div></div></div>
      <div class="card stat-card"><div class="stat-body"><div class="stat-value">${dueToday.length}</div><div class="stat-label">Aujourd’hui</div></div></div>
      <div class="card stat-card"><div class="stat-body"><div class="stat-value">${reminders.length}</div><div class="stat-label">Total</div></div></div>
    </div>

    <section class="card notification-center">
      <div class="section-header"><div><h2>Boîte de notifications</h2><p class="muted small">Rappels déclenchés, briefing, rattrapage. ${unread.length} non lue(s).</p></div><div class="section-actions"><button class="btn btn-sm btn-ghost" data-action="mark-all-read" ${unread.length ? '' : 'disabled'}>Tout lire</button><button class="btn btn-sm btn-ghost" data-action="clear-read">Effacer lu</button></div></div>
      ${notifications.length ? `<div class="notification-list">${notifications.slice(0, 50).map(renderNotification).join('')}</div>` : `<p class="muted">Aucune notification pour le moment.</p>`}
    </section>

    <section class="card reminder-list-section">
      <div class="section-header"><div><h2>${view === 'overdue' ? 'Rappels en retard' : view === 'upcoming' ? 'Prochains rappels' : view === 'disabled' ? 'Rappels inactifs' : 'Tous les rappels'}</h2><p class="muted small">Dans ton carnet. « Reporter » décale un rappel : il revient plus tard, il n’est pas supprimé.</p></div></div>
      ${shown.length ? `<div class="reminder-grid">${shown.map(renderReminderCard).join('')}</div>` : `<p class="muted">Aucun rappel ici. Crée-en un.</p>`}
    </section>

    <section class="card reminder-limits"><h3>Ce qui fonctionne vraiment</h3><ul><li><strong>Site ouvert / application ouverte :</strong> rappels vérifiés régulièrement + son + notification du navigateur si autorisée.</li><li><strong>App fermée :</strong> rattrapage à la réouverture. Avec les notifications push activées dans les réglages, le serveur peut envoyer les rappels.</li><li><strong>Optionnel :</strong> Notification Triggers / Periodic Sync si ton navigateur les supporte ; rien n’est garanti.</li><li><strong>Données :</strong> dans ton carnet sur cet appareil, avec export/import.</li></ul></section>
  </div>`;
}

export function mountReminders(root) {
  root.addEventListener('click', async (e) => { const btn = e.target.closest('[data-action]'); if (!btn) return; const id = btn.dataset.id; const action = btn.dataset.action;
    if (action === 'create-reminder') createReminderModal();
    else if (action === 'edit-reminder') { const r = getState().reminders.find((x) => x.id === id); if (r) createReminderModal(r); }
    else if (action === 'snooze-reminder') snoozeReminder(id, Number(btn.dataset.minutes) || 10);
    else if (action === 'snooze-tomorrow') { const d = new Date(); d.setDate(d.getDate() + 1); d.setHours(9, 0, 0, 0); snoozeReminderUntil(id, d.toISOString()); }
    else if (action === 'toggle-reminder') setReminderEnabled(id, btn.dataset.enabled === '1');
    else if (action === 'delete-reminder') { if (await confirmDialog('Supprimer ce rappel ?', { title: 'Supprimer', danger: true, confirmText: 'Supprimer' })) { deleteReminder(id); cancelNativeTrigger(id).catch(() => {}); } }
    else if (action === 'dismiss-reminder') dismissReminder(id);
    else if (action === 'check-reminders') checkReminders();
    else if (action === 'mark-read') markReminderNotificationRead(id);
    else if (action === 'mark-all-read') markAllReminderNotificationsRead();
    else if (action === 'delete-notification') deleteReminderNotification(id);
    else if (action === 'clear-read') clearReadReminderNotifications();
    else if (action === 'test-notification') { playReminderSound(); showBrowserNotification({ id: 'test', title: 'Atlas', message: 'Les notifications fonctionnent.', targetType: 'custom', targetId: '' }); toast('Test envoyé', 'success'); }
  });
}

// `navigate` ré-exporté pour les pages qui veulent ouvrir le centre
export { navigate };

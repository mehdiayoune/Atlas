// store.js — état global persistant (localStorage) + CRUD + suivi d'activité
import { uid, nowIso, todayStr, addDays, pickColor, clamp, formatISODate, safeColor } from './core.js';

const KEY = 'atlas-os-v1';
const STORAGE_VERSION = 1;
const STATE_COLLECTIONS = ['projects', 'tasks', 'habits', 'journal', 'notes', 'goals', 'events', 'calendarFeeds', 'reminders', 'notifications', 'activities', 'focusSessions', 'reviews', 'trash', 'lists'];
const TRASHABLE = { projects: 'project', tasks: 'task', habits: 'habit', journal: 'journal', notes: 'note', goals: 'goal', events: 'event', reminders: 'reminder' };
const TRASH_DAYS = 30;

// ---------- état ----------
export function defaultState() {
  return {
    version: STORAGE_VERSION,
    createdAt: nowIso(),
    profile: {
      name: '',
      theme: 'dark',
      accent: '#9b7cff',
    },
    settings: {
      reduceMotion: false,
      glassEffects: false, // le verre flouté est joli mais coûteux au scroll ; désactivé par défaut
      savedViews: [], // vues de tâches gardées : [{ id, name, query }]
      textScale: 'normal', // normal | large | xlarge
      density: 'comfortable', // comfortable | compact
      highContrast: false,
      readingSpacing: false,
      sidebarCollapsed: false,
      simpleMode: true, // expérience simplifiée par défaut ; Mode avancé débloque tout
      onboarded: false, // la prise en main ne se montre qu’une fois, et reste relançable
      tourDone: false, // le tutoriel interactif reste accessible depuis Aide et Ctrl+K
      commitment: null, // { date: 'YYYY-MM-DD', taskId } - une seule chose promise pour la journée
      lastBackupAt: null,
      focusMinutes: 25,
      focusShortBreakMinutes: 5,
      focusLongBreakMinutes: 15,
      focusCustomMinutes: 30,
      focusLongBreakEvery: 4,
      focusSound: true,
      focusNotifications: false,
      focusAutoStartBreak: true,
      focusAutoStartPomodoro: false,
      // rappels & notifications
      remindersEnabled: true,
      browserNotifications: false,
      reminderSound: true,
      reminderSnoozeMinutes: 10,
      dailyDigest: false,
      dailyDigestTime: '08:30',
      lastDigestDate: '',
    },
    projects: [],
    tasks: [],
    habits: [],
    journal: [],
    notes: [],
    goals: [],
    events: [],
    calendarFeeds: [], // emplois du temps importés par lien / fichier
    reminders: [],
    notifications: [], // boîte de réception des rappels déclenchés
    activities: [],
    focusSessions: [],
    reviews: [],
    tombstones: [], // suppressions, pour que la synchronisation ne ressuscite pas un élément
    trash: [], // éléments supprimés, restaurables pendant 30 jours
    lists: [], // listes simples (courses, valise…) partageables
  };
}

function normalizeState(raw) {
  const base = defaultState();
  if (!raw || typeof raw !== 'object') return base;
  const s = { ...base, ...raw };
  s.profile = { ...base.profile, ...(raw.profile || {}) };
  s.profile.accent = safeColor(s.profile.accent, '#9b7cff');
  s.settings = { ...base.settings, ...(raw.settings || {}) };
  for (const key of STATE_COLLECTIONS) {
    if (!Array.isArray(s[key])) s[key] = [];
  }
  s.tombstones = (Array.isArray(s.tombstones) ? s.tombstones : []).filter((t) => t && t.id).map((t) => ({ id: String(t.id), at: String(t.at || '') })).slice(0, 2000);
  s.trash = (Array.isArray(s.trash) ? s.trash : []).filter((t) => t && t.id && t.item && t.type).map((t) => ({ id: String(t.id), type: String(t.type), item: t.item, at: String(t.at || '') })).slice(0, 200);
  const trashLimit = addDays(todayStr(), -TRASH_DAYS);
  s.trash = s.trash.filter((t) => String(t.at || '').slice(0, 10) >= trashLimit);
  const list = (value) => (Array.isArray(value) ? value : []);
  // réparations : un import malformé ne doit pas casser une page plus tard
  s.habits = s.habits.filter((h) => h && typeof h === 'object').map((h) => ({ target: 1, weekDays: [0, 1, 2, 3, 4, 5, 6], logs: {}, frequency: 'daily', emoji: '🔁', color: '#7c5cff', description: '', createdAt: nowIso(), archived: false, ...h, color: safeColor(h.color, '#7c5cff'), logs: (h && typeof h.logs === 'object' && h.logs) || {} }));
  s.tasks = s.tasks.filter((t) => t && typeof t === 'object').map((t) => ({ ...t, cue: String(t.cue || ''), subtasks: list(t.subtasks), comments: list(t.comments), tags: list(t.tags) }));
  s.projects = s.projects.filter((p) => p && typeof p === 'object').map((p) => ({ ...p, color: safeColor(p.color, '#9b7cff'), milestones: list(p.milestones), links: list(p.links), tags: list(p.tags) }));
  s.goals = s.goals.filter((g) => g && typeof g === 'object').map((g) => ({ ...g, milestones: list(g.milestones), linkedProjectIds: list(g.linkedProjectIds) }));
  s.events = s.events.filter((e) => e && typeof e === 'object').map((e) => ({ ...e, color: safeColor(e.color, '#9b7cff') }));
  s.notes = s.notes.filter((n) => n && typeof n === 'object').map((n) => ({ ...n, tags: list(n.tags) }));
  s.journal = s.journal.filter((j) => j && typeof j === 'object').map((j) => ({ ...j, tags: list(j.tags) }));
  s.calendarFeeds = s.calendarFeeds.filter((f) => f && typeof f === 'object');
  s.reminders = s.reminders.filter((r) => r && typeof r === 'object');
  s.lists = s.lists.filter((l) => l && typeof l === 'object').map((l) => ({ title: '', items: [], createdAt: nowIso(), updatedAt: nowIso(), ...l, items: (Array.isArray(l.items) ? l.items : []).filter((i) => i && i.id) }));
  return s;
}

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    return normalizeState(JSON.parse(raw));
  } catch (e) {
    console.error('Erreur de chargement des données', e);
    return null;
  }
}

let state = load() || defaultState();
let lastSaveError = null; let lastSavedAt = null; let persistenceGranted = null; let storageEstimate = null;

const listeners = new Set();
export function onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }
function emit() { listeners.forEach((fn) => { try { fn(state); } catch (e) { console.error(e); } }); }

export function getState() { return state; }

export function save() {
  let serialized = '';
  try { serialized = JSON.stringify(state); }
  catch (e) { lastSaveError = e; console.error('Erreur de sérialisation', e); document.dispatchEvent(new CustomEvent('atlas:save-error', { detail: { error: String(e) } })); emit(); return; }
  try {
    localStorage.setItem(KEY, serialized); lastSaveError = null; lastSavedAt = new Date().toISOString();
    document.dispatchEvent(new CustomEvent('atlas:saved', { detail: { at: lastSavedAt } }));
  } catch (e) {
    lastSaveError = e; console.error('Erreur de sauvegarde', e); document.dispatchEvent(new CustomEvent('atlas:save-error', { detail: { error: String(e) } }));
  }
  emit();
}

function snapshotItems(s) {
  const map = {};
  for (const key of STATE_COLLECTIONS) map[key] = new Map((s[key] || []).filter((item) => item?.id).map((item) => [item.id, item]));
  return map;
}

// Toute suppression passe par mutate : on en profite pour la mettre en corbeille et poser une pierre tombale.
function recordRemovals(before) {
  const existing = new Map((state.tombstones || []).map((t) => [t.id, t.at]));
  const trash = state.trash || [];
  for (const key of STATE_COLLECTIONS) {
    const remaining = new Set((state[key] || []).map((item) => item?.id));
    for (const [id, item] of before[key]) {
      if (remaining.has(id)) continue;
      existing.set(id, nowIso());
      if (TRASHABLE[key]) trash.unshift({ id: uid('trash'), type: TRASHABLE[key], item: JSON.parse(JSON.stringify(item)), at: nowIso() });
    }
  }
  state.trash = trash.slice(0, 200);
  state.tombstones = [...existing].map(([id, at]) => ({ id, at })).sort((a, b) => String(b.at).localeCompare(String(a.at))).slice(0, 2000);
}

export function mutate(fn) { const before = snapshotItems(state); const result = fn(state); recordRemovals(before); save(); return result; }

const COLLECTION_BY_TRASH_TYPE = { project: 'projects', task: 'tasks', habit: 'habits', journal: 'journal', note: 'notes', goal: 'goals', event: 'events', reminder: 'reminders' };

export function restoreTrash(id) {
  return mutate((s) => {
    const entry = (s.trash || []).find((x) => x.id === id);
    if (!entry || !entry.item) return null;
    const collection = s[COLLECTION_BY_TRASH_TYPE[entry.type] || ''];
    if (!Array.isArray(collection)) return null;
    if (!collection.some((x) => x.id === entry.item.id)) collection.push(entry.item);
    s.trash = s.trash.filter((x) => x.id !== id);
    return entry.item;
  });
}

export function deleteTrash(id) { return mutate((s) => { s.trash = (s.trash || []).filter((x) => x.id !== id); }); }
export function emptyTrash() { return mutate((s) => { s.trash = []; }); }

// ---------- listes simples ----------
export function getList(id) { return state.lists.find((l) => l.id === id) || null; }

export function createList(data = {}) {
  return mutate((s) => {
    const list = { id: uid('list'), title: '', items: [], createdAt: nowIso(), updatedAt: nowIso(), ...data };
    s.lists.push(list);
    return list;
  });
}

export function updateList(id, patch = {}) {
  return mutate((s) => {
    const list = s.lists.find((l) => l.id === id);
    if (!list) return null;
    Object.assign(list, patch, { updatedAt: nowIso() });
    return list;
  });
}

export function deleteList(id) {
  snapshotUndo('Suppression liste');
  return mutate((s) => { s.lists = s.lists.filter((l) => l.id !== id); });
}

export function addListItem(listId, text) {
  const value = String(text || '').trim();
  if (!value) return;
  return mutate((s) => {
    const list = s.lists.find((l) => l.id === listId);
    if (!list) return;
    list.items.push({ id: uid('li'), text: value, done: false, createdAt: nowIso() });
    list.updatedAt = nowIso();
  });
}

export function toggleListItem(listId, itemId) {
  return mutate((s) => {
    const list = s.lists.find((l) => l.id === listId);
    const item = list?.items.find((i) => i.id === itemId);
    if (!item) return;
    item.done = !item.done;
    list.updatedAt = nowIso();
  });
}

export function deleteListItem(listId, itemId) {
  return mutate((s) => {
    const list = s.lists.find((l) => l.id === listId);
    if (!list) return;
    list.items = list.items.filter((i) => i.id !== itemId);
    list.updatedAt = nowIso();
  });
}

export function listAsText(list) {
  return `${list?.title || 'Liste'}\n` + (list?.items || []).map((item) => `${item.done ? '[x]' : '[ ]'} ${item.text}`).join('\n');
}

// Mutation silencieuse : persiste sans déclencher un re-rendu global (édition en cours, frappe…)
export function mutateSilent(fn) {
  const result = fn(state);
  try { localStorage.setItem(KEY, JSON.stringify(state)); lastSaveError = null; lastSavedAt = new Date().toISOString(); }
  catch (e) { lastSaveError = e; console.error('Erreur de sauvegarde', e); document.dispatchEvent(new CustomEvent('atlas:save-error', { detail: { error: String(e) } })); }
  return result;
}

export function replaceState(next) { state = normalizeState(next); save(); }

export function resetAll() { state = defaultState(); save(); }

export function wipeLocalData() {
  try { for (const key of Object.keys(localStorage)) if (key.startsWith('atlas-')) localStorage.removeItem(key); } catch { /* noop */ }
}

// ---------- annuler une action (undo) ----------
let lastUndo = null;
function snapshotUndo(label) {
  try { lastUndo = { label, at: Date.now(), data: JSON.parse(JSON.stringify(state)) }; }
  catch { lastUndo = null; }
}
export function canUndo() { return !!lastUndo; }
export function lastUndoLabel() { return lastUndo?.label || ''; }
export function undoLast() {
  if (!lastUndo) return false;
  // Un snapshot trop vieux ne doit pas écraser des heures de travail.
  if (Date.now() - (lastUndo.at || 0) > 30000) { lastUndo = null; return false; }
  const snap = lastUndo; lastUndo = null;
  state = normalizeState(snap.data);
  pushActivity(state, 'system', `Action annulée : ${snap.label}`);
  save();
  return true;
}

export function getSaveStatus() { return { lastSaveError: lastSaveError ? String(lastSaveError.message || lastSaveError) : '', lastSavedAt, persistenceGranted, storageEstimate }; }

export async function requestPersistentStorage() {
  if (!navigator.storage?.persist) return false;
  try { persistenceGranted = await navigator.storage.persist(); return persistenceGranted; } catch { return false; }
}
export async function checkPersistentStorage() { try { persistenceGranted = await navigator.storage?.persisted?.(); return persistenceGranted; } catch { return null; } }
export async function refreshStorageEstimate() { try { storageEstimate = await navigator.storage?.estimate?.(); } catch { storageEstimate = null; } return storageEstimate; }

export function rawStorageSize() {
  try { return (localStorage.getItem(KEY) || '').length; } catch { return 0; }
}

// ---------- activité ----------
export const ACTIVITY_TYPES = {
  project: { label: 'Projet', emoji: '📁', color: '#60a5fa' },
  task: { label: 'Tâche', emoji: '✅', color: '#34d399' },
  habit: { label: 'Habitude', emoji: '🔥', color: '#fb923c' },
  journal: { label: 'Journal', emoji: '📓', color: '#a78bfa' },
  note: { label: 'Note', emoji: '🗒️', color: '#22d3ee' },
  goal: { label: 'Objectif', emoji: '🎯', color: '#f472b6' },
  focus: { label: 'Focus', emoji: '⏱️', color: '#fbbf24' },
  calendar: { label: 'Calendrier', emoji: '📅', color: '#38bdf8' },
  review: { label: 'Revue', emoji: '🧾', color: '#94a3b8' },
  reminder: { label: 'Rappel', emoji: '🔔', color: '#f59e0b' },
  manual: { label: 'Suivi', emoji: '📌', color: '#e879f9' },
  system: { label: 'Système', emoji: '⚙️', color: '#94a3b8' },
};

export function pushActivity(s, type, message, meta = {}) {
  s.activities.push({ id: uid('act'), type, message, at: new Date().toISOString(), meta });
  if (s.activities.length > 5000) s.activities = s.activities.slice(-5000);
}

export function addActivity(type, message, meta = {}) { mutate((s) => pushActivity(s, type, message, meta)); }

export function addManualActivity(data = {}) {
  return mutate((s) => {
    const entry = {
      id: uid('act'),
      type: 'manual',
      message: data.message || '',
      at: data.at || new Date().toISOString(),
      meta: {
        category: data.category || 'autre',
        durationMinutes: Number(data.durationMinutes) || 0,
        note: data.note || '',
        manual: true,
      },
    };
    s.activities.push(entry);
    return entry;
  });
}

// ---------- projets ----------
export function getProject(id) { return state.projects.find((p) => p.id === id) || null; }

export function createProject(data = {}) {
  return mutate((s) => {
    const p = {
      id: uid('proj'),
      name: '',
      description: '',
      color: pickColor(s.projects.length),
      emoji: '📁',
      status: 'in-progress', // idea | in-progress | paused | done | archived
      priority: 'medium',
      createdAt: nowIso(),
      updatedAt: nowIso(),
      startDate: '',
      dueDate: '',
      category: '',
      tags: [],
      milestones: [],
      notes: '',
      links: [],
      ...data,
    };
    s.projects.push(p);
    pushActivity(s, 'project', `Projet créé : ${p.name || 'sans nom'}`, { id: p.id });
    return p;
  });
}

export function updateProject(id, patch = {}) {
  return mutate((s) => {
    const p = s.projects.find((x) => x.id === id);
    if (!p) return null;
    Object.assign(p, patch, { updatedAt: nowIso() });
    pushActivity(s, 'project', `Projet mis à jour : ${p.name}`, { id });
    return p;
  });
}

export function deleteProject(id) {
  snapshotUndo('Suppression projet');
  return mutate((s) => {
    const p = s.projects.find((x) => x.id === id);
    if (!p) return;
    s.projects = s.projects.filter((x) => x.id !== id);
    for (const t of s.tasks) if (t.projectId === id) { t.projectId = ''; t.updatedAt = nowIso(); }
    for (const g of s.goals) if (Array.isArray(g.linkedProjectIds)) g.linkedProjectIds = g.linkedProjectIds.filter((pid) => pid !== id);
    pushActivity(s, 'project', `Projet supprimé : ${p.name}`, { id });
  });
}

export function projectTasks(projectId, s = state) { return s.tasks.filter((t) => t.projectId === projectId); }

export function projectProgress(p, s = state) {
  if (!p) return 0;
  if (p.status === 'done') return 100;
  const tasks = projectTasks(p.id, s);
  const milestones = p.milestones || [];
  const doneTasks = tasks.filter((t) => t.status === 'done').length;
  const total = tasks.length + milestones.length;
  if (!total) return 0;
  const done = doneTasks + milestones.filter((m) => m.done).length;
  return clamp(Math.round((done / total) * 100), 0, 100);
}

export function addMilestone(projectId, title) {
  return mutate((s) => {
    const p = s.projects.find((x) => x.id === projectId);
    if (!p || !title.trim()) return;
    p.milestones.push({ id: uid('ms'), title: title.trim(), done: false, date: '' });
    p.updatedAt = nowIso();
    pushActivity(s, 'project', `Jalon ajouté : ${title.trim()}`, { id: projectId });
  });
}

export function toggleMilestone(projectId, milestoneId) {
  return mutate((s) => {
    const p = s.projects.find((x) => x.id === projectId);
    if (!p) return;
    const m = (p.milestones || []).find((x) => x.id === milestoneId);
    if (!m) return;
    m.done = !m.done;
    p.updatedAt = nowIso();
    pushActivity(s, 'project', `Jalon ${m.done ? 'terminé' : 'rouvert'} : ${m.title}`, { id: projectId });
  });
}

export function deleteMilestone(projectId, milestoneId) {
  return mutate((s) => {
    const p = s.projects.find((x) => x.id === projectId);
    if (!p) return;
    p.milestones = (p.milestones || []).filter((x) => x.id !== milestoneId);
    p.updatedAt = nowIso();
  });
}

// ---------- tâches ----------
export const TASK_STATUSES = [
  { value: 'todo', label: 'À faire', emoji: '⬜', color: '#94a3b8' },
  { value: 'doing', label: 'En cours', emoji: '🔵', color: '#60a5fa' },
  { value: 'done', label: 'Terminé', emoji: '✅', color: '#34d399' },
];

export const PRIORITIES = [
  { value: 'low', label: 'Basse', emoji: '🔽', color: '#94a3b8', weight: 1 },
  { value: 'medium', label: 'Moyenne', emoji: '▪️', color: '#60a5fa', weight: 2 },
  { value: 'high', label: 'Haute', emoji: '🔺', color: '#fbbf24', weight: 3 },
  { value: 'urgent', label: 'Urgente', emoji: '🚨', color: '#f87171', weight: 4 },
];

export const PROJECT_STATUSES = [
  { value: 'idea', label: 'Idée', emoji: '💡', color: '#a78bfa' },
  { value: 'in-progress', label: 'En cours', emoji: '🔵', color: '#60a5fa' },
  { value: 'paused', label: 'En pause', emoji: '⏸️', color: '#fbbf24' },
  { value: 'done', label: 'Terminé', emoji: '✅', color: '#34d399' },
  { value: 'archived', label: 'Archivé', emoji: '📦', color: '#94a3b8' },
];

export function priorityOf(v) { return PRIORITIES.find((p) => p.value === v) || PRIORITIES[1]; }
export function statusOf(v) { return TASK_STATUSES.find((s) => s.value === v) || TASK_STATUSES[0]; }
export function projectStatusOf(v) { return PROJECT_STATUSES.find((s) => s.value === v) || PROJECT_STATUSES[1]; }

export function getTask(id) { return state.tasks.find((t) => t.id === id) || null; }

function nextOrder(status, s = state) {
  const inCol = s.tasks.filter((t) => t.status === status);
  return inCol.reduce((max, t) => Math.max(max, Number(t.order) || 0), 0) + 1;
}

export function createTask(data = {}) {
  return mutate((s) => {
    const t = {
      id: uid('task'),
      title: '',
      description: '',
      projectId: '',
      status: 'todo',
      priority: 'medium',
      createdAt: nowIso(),
      updatedAt: nowIso(),
      dueDate: '',
      scheduledDate: '',
      someday: false,
      repeat: 'none', // none | daily | weekdays | weekly | monthly | yearly
      repeatMode: 'schedule', // schedule ; l'occurrence suivante suit le calendrier, pas la date de clôture réelle
      blocked: false,
      blockedReason: '', // raison + qui / quoi attendu + prochaine action si besoin
      cue: '', // déclencheur contextuel : « après le café », « en arrivant au cours »…
      tags: [],
      subtasks: [],
      comments: [],
      estimatedMinutes: 0,
      spentMinutes: 0,
      order: nextOrder(data.status || 'todo', s),
      completedAt: null,
      ...data,
    };
    if (t.status === 'done' && !t.completedAt) t.completedAt = nowIso();
    s.tasks.push(t);
    pushActivity(s, 'task', `Tâche créée : ${t.title || 'sans titre'}`, { id: t.id, projectId: t.projectId });
    return t;
  });
}

export function updateTask(id, patch = {}) {
  return mutate((s) => {
    const t = s.tasks.find((x) => x.id === id);
    if (!t) return null;
    const wasDone = t.status === 'done';
    Object.assign(t, patch, { updatedAt: nowIso() });
    if (t.status === 'done' && !wasDone && !t.completedAt) t.completedAt = nowIso();
    if (t.status !== 'done' && wasDone) t.completedAt = null;
    pushActivity(s, 'task', `Tâche mise à jour : ${t.title}`, { id });
    return t;
  });
}

// ---------- tâches récurrentes ----------
export const TASK_REPEATS = [
  { value: 'none', label: 'Ne pas répéter' },
  { value: 'daily', label: 'Tous les jours' },
  { value: 'weekdays', label: 'Jours ouvrés' },
  { value: 'weekly', label: 'Toutes les semaines' },
  { value: 'monthly', label: 'Tous les mois' },
  { value: 'yearly', label: 'Tous les ans' },
];

function isoDateLocal(d) { return formatISODate(d); }
function dayOfWeekMonday(d) { return (d.getDay() + 6) % 7; }
function addMonthsClamped(dateStr, n) { const d = new Date(dateStr + 'T12:00:00'); const day = d.getDate(); d.setDate(1); d.setMonth(d.getMonth() + n); const max = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate(); d.setDate(Math.min(day, max)); return isoDateLocal(d); }

function nextRecurringDateOnce(dateStr, repeat) {
  const d = new Date(dateStr + 'T12:00:00'); if (isNaN(d.getTime())) return todayStr();
  if (repeat === 'daily') { d.setDate(d.getDate() + 1); return isoDateLocal(d); }
  if (repeat === 'weekdays') { do { d.setDate(d.getDate() + 1); } while ([5, 6].includes(dayOfWeekMonday(d))); return isoDateLocal(d); }
  if (repeat === 'weekly') { d.setDate(d.getDate() + 7); return isoDateLocal(d); }
  if (repeat === 'monthly') return addMonthsClamped(dateStr, 1);
  if (repeat === 'yearly') return addMonthsClamped(dateStr, 12);
  return addDays(dateStr, 1);
}

export function nextRecurringDate(dateStr, repeat = 'daily', from = todayStr()) {
  const source = dateStr || from;
  if (repeat === 'monthly') { let n = 1; let out = addMonthsClamped(source, n); while (out <= from && n < 1200) { n++; out = addMonthsClamped(source, n); } return out; }
  if (repeat === 'yearly') { let n = 1; let out = addMonthsClamped(source, n * 12); while (out <= from && n < 100) { n++; out = addMonthsClamped(source, n * 12); } return out; }
  if (repeat === 'weekly') { let n = 1; let out = addDays(source, n * 7); while (out <= from && n < 500) { n++; out = addDays(source, n * 7); } return out; }
  if (repeat === 'daily') { let n = 1; let out = addDays(source, n); while (out <= from && n < 500) { n++; out = addDays(source, n); } return out; }
  if (repeat === 'weekdays') { let cur = source; let guard = 0; do { cur = nextRecurringDateOnce(cur, 'weekdays'); guard++; } while (cur <= from && guard < 500); return cur; }
  let cur = source; let guard = 0; do { cur = nextRecurringDateOnce(cur, repeat); guard++; } while (cur <= from && guard < 500); return cur;
}

function createNextRecurringTask(s, t) {
  const repeat = t.repeat || 'none'; if (repeat === 'none') return null;
  // Une seule occurrence suivante par tâche source, même si on rouvre puis retermine.
  const already = s.tasks.find((x) => x.lastRecurrenceOf === t.id);
  if (already) return already;
  const today = todayStr(); const source = t.dueDate || t.scheduledDate || today; const repeatMode = t.repeatMode === 'completion' ? 'completion' : 'schedule';
  let nextDue = ''; let nextScheduled = '';
  if (t.dueDate) nextDue = repeatMode === 'completion' ? nextRecurringDateOnce(today, repeat) : nextRecurringDate(t.dueDate, repeat, today);
  if (t.scheduledDate) nextScheduled = repeatMode === 'completion' ? nextRecurringDateOnce(today, repeat) : nextRecurringDate(t.scheduledDate, repeat, today);
  if (!nextDue && !nextScheduled) nextDue = nextRecurringDate(source, repeat, today);
  const id = uid('task');
  const nextTask = {
    ...t, id, title: t.title, status: 'todo', createdAt: nowIso(), updatedAt: nowIso(), completedAt: null,
    dueDate: nextDue, scheduledDate: nextScheduled, order: nextOrder('todo', s), subtasks: (t.subtasks || []).map((x) => ({ ...x, done: false })),
    comments: [], spentMinutes: 0, lastRecurrenceOf: t.id,
  };
  s.tasks.push(nextTask);
  pushActivity(s, 'task', `Prochaine occurrence : ${t.title}`, { id, recurringFrom: t.id });
  return nextTask;
}

export function setTaskStatus(id, status, order = null) {
  return mutate((s) => {
    const t = s.tasks.find((x) => x.id === id);
    if (!t) return;
    const wasDone = t.status === 'done';
    const oldStatus = t.status;
    t.status = status;
    if (order != null) t.order = order;
    else if (oldStatus !== status) t.order = nextOrder(status, s);
    t.updatedAt = nowIso();
    if (status === 'done' && !wasDone) {
      t.completedAt = nowIso();
      pushActivity(s, 'task', `Tâche terminée : ${t.title}`, { id, projectId: t.projectId });
      createNextRecurringTask(s, t);
    } else if (status !== 'done' && wasDone) {
      t.completedAt = null;
      pushActivity(s, 'task', `Tâche rouverte : ${t.title}`, { id });
    } else {
      pushActivity(s, 'task', `Tâche déplacée : ${t.title}`, { id, status });
    }
  });
}

export function toggleTask(id) {
  const t = getTask(id);
  if (!t) return;
  setTaskStatus(id, t.status === 'done' ? 'todo' : 'done');
}

export function deleteTask(id) {
  snapshotUndo('Suppression tâche');
  return mutate((s) => {
    const t = s.tasks.find((x) => x.id === id);
    if (!t) return;
    s.tasks = s.tasks.filter((x) => x.id !== id);
    pushActivity(s, 'task', `Tâche supprimée : ${t.title}`, { id });
  });
}

export function addSubtask(taskId, title) {
  return mutate((s) => {
    const t = s.tasks.find((x) => x.id === taskId);
    if (!t || !title.trim()) return;
    t.subtasks.push({ id: uid('sub'), title: title.trim(), done: false });
    t.updatedAt = nowIso();
  });
}

export function toggleSubtask(taskId, subtaskId) {
  return mutate((s) => {
    const t = s.tasks.find((x) => x.id === taskId);
    if (!t) return;
    const sub = t.subtasks.find((x) => x.id === subtaskId);
    if (!sub) return;
    sub.done = !sub.done;
    t.updatedAt = nowIso();
  });
}

export function deleteSubtask(taskId, subtaskId) {
  return mutate((s) => {
    const t = s.tasks.find((x) => x.id === taskId);
    if (!t) return;
    t.subtasks = t.subtasks.filter((x) => x.id !== subtaskId);
    t.updatedAt = nowIso();
  });
}

export function addComment(taskId, content) {
  return mutate((s) => {
    const t = s.tasks.find((x) => x.id === taskId);
    if (!t || !content.trim()) return;
    t.comments.push({ id: uid('cmt'), at: new Date().toISOString(), content: content.trim() });
    t.updatedAt = nowIso();
    pushActivity(s, 'task', `Commentaire ajouté : ${t.title}`, { id: taskId });
  });
}

export function deleteComment(taskId, commentId) {
  return mutate((s) => {
    const t = s.tasks.find((x) => x.id === taskId);
    if (!t) return;
    t.comments = t.comments.filter((x) => x.id !== commentId);
  });
}

export function overdueTasks(s = state) {
  const today = todayStr();
  return s.tasks.filter((t) => t.status !== 'done' && t.dueDate && t.dueDate < today);
}

export function tasksDueOn(dateStr, s = state) { return s.tasks.filter((t) => t.dueDate === dateStr || t.scheduledDate === dateStr); }

// ---------- habitudes ----------
export function weekdayIndex(dateStr) { // lundi = 0 … dimanche = 6
  const d = dateStr ? new Date(dateStr + 'T12:00:00') : new Date();
  return (d.getDay() + 6) % 7;
}

export function isScheduled(habit, dateStr) {
  if (habit.frequency === 'daily' || !habit.frequency) return true;
  const days = habit.weekDays || [0, 1, 2, 3, 4, 5, 6];
  return days.includes(weekdayIndex(dateStr));
}

export function habitDayCount(habit, dateStr) { return Number((habit.logs || {})[dateStr]) || 0; }

export function isHabitDone(habit, dateStr) { return habitDayCount(habit, dateStr) >= (Number(habit.target) || 1); }
export function isHabitSkipped(habit, dateStr) { return habitDayCount(habit, dateStr) === -1; }

export function getHabit(id) { return state.habits.find((h) => h.id === id) || null; }

export function createHabit(data = {}) {
  return mutate((s) => {
    const h = {
      id: uid('habit'),
      name: '',
      description: '',
      emoji: '🔁',
      color: pickColor(s.habits.length + 3),
      createdAt: nowIso(),
      frequency: 'daily', // daily | weekly
      weekDays: [0, 1, 2, 3, 4, 5, 6],
      target: 1,
      unit: '',
      logs: {}, // { 'YYYY-MM-DD': count }
      archived: false,
      ...data,
    };
    s.habits.push(h);
    pushActivity(s, 'habit', `Habitude créée : ${h.name || 'sans nom'}`, { id: h.id });
    return h;
  });
}

export function updateHabit(id, patch = {}) {
  return mutate((s) => {
    const h = s.habits.find((x) => x.id === id);
    if (!h) return null;
    Object.assign(h, patch);
    h.updatedAt = nowIso();
    pushActivity(s, 'habit', `Habitude mise à jour : ${h.name}`, { id });
    return h;
  });
}

export function deleteHabit(id) {
  snapshotUndo('Suppression habitude');
  return mutate((s) => {
    const h = s.habits.find((x) => x.id === id);
    if (!h) return;
    s.habits = s.habits.filter((x) => x.id !== id);
    pushActivity(s, 'habit', `Habitude supprimée : ${h.name}`, { id });
  });
}

export function setHabitDay(id, dateStr, count) {
  return mutate((s) => {
    const h = s.habits.find((x) => x.id === id);
    if (!h) return;
    const raw = Math.round(Number(count) || 0); const n = raw === -1 ? -1 : Math.max(0, raw);
    if (n === 0) delete h.logs[dateStr];
    else h.logs[dateStr] = n;
    h.updatedAt = nowIso();
  });
}

export function skipHabitDay(id, dateStr = todayStr()) { return setHabitDay(id, dateStr, -1); }

export function toggleHabitDay(id, dateStr = todayStr()) {
  const h = getHabit(id);
  if (!h) return;
  const target = Number(h.target) || 1;
  const current = habitDayCount(h, dateStr);
  const next = current >= target ? 0 : Math.min(current + 1, target); // incrément si target > 1, sinon toggle
  if (target > 1 && current > 0 && current < target) {
    // incrément partiel ; un clic supplémentaire au max remet à 0
    const newVal = current + 1 > target ? 0 : current + 1;
    const wasDone = current >= target;
    const isDone = newVal >= target;
    mutate((s) => {
      const habit = s.habits.find((x) => x.id === id);
      if (!habit) return;
      if (newVal === 0) delete habit.logs[dateStr]; else habit.logs[dateStr] = newVal;
      if (isDone && !wasDone) pushActivity(s, 'habit', `Habitude accomplie : ${habit.name}`, { id, date: dateStr });
    });
    return;
  }
  const wasDone = current >= target;
  const willBeDone = next >= target;
  mutate((s) => {
    const habit = s.habits.find((x) => x.id === id);
    if (!habit) return;
    if (next === 0) delete habit.logs[dateStr]; else habit.logs[dateStr] = next;
    if (willBeDone && !wasDone) pushActivity(s, 'habit', `Habitude accomplie : ${habit.name}`, { id, date: dateStr });
    else if (!willBeDone && wasDone) pushActivity(s, 'habit', `Habitude annulée : ${habit.name}`, { id, date: dateStr });
  });
}

export function habitStreak(habit, fromDate = todayStr()) {
  let cur = fromDate;
  // si aujourd'hui est prévu mais pas fait, on repart de la veille
  if (isScheduled(habit, cur) && !isHabitDone(habit, cur) && !isHabitSkipped(habit, cur)) cur = addDays(cur, -1);
  let streak = 0;
  let guard = 0;
  while (guard < 4000) {
    if (isScheduled(habit, cur)) {
      if (isHabitSkipped(habit, cur)) { cur = addDays(cur, -1); guard++; continue; } // jours off / repos ne cassent pas la série
      if (isHabitDone(habit, cur)) streak++;
      else break;
    }
    cur = addDays(cur, -1);
    guard++;
  }
  return streak;
}

export function habitBestStreak(habit, daysBack = 365, fromDate = todayStr()) {
  let run = 0; let best = 0;
  for (let i = daysBack; i >= 0; i--) {
    const d = addDays(fromDate, -i);
    if (!isScheduled(habit, d)) continue;
    if (isHabitSkipped(habit, d)) continue; // les jours sautés ne comptent pas comme manqués
    if (isHabitDone(habit, d)) { run++; best = Math.max(best, run); }
    else run = 0;
  }
  return best;
}

export function habitRate(habit, days = 30, fromDate = todayStr()) {
  let scheduled = 0; let done = 0;
  for (let i = days - 1; i >= 0; i--) {
    const d = addDays(fromDate, -i);
    if (!isScheduled(habit, d)) continue;
    if (isHabitSkipped(habit, d)) continue; // exclu du dénominateur
    scheduled++;
    if (isHabitDone(habit, d)) done++;
  }
  return scheduled ? Math.round((done / scheduled) * 100) : 0;
}

export function habitTotalCheckIns(habit) {
  return Object.values(habit.logs || {}).reduce((a, b) => a + Math.max(0, Number(b) || 0), 0);
}

// ---------- journal ----------
export function getJournalEntry(dateStr) { return state.journal.find((j) => j.date === dateStr) || null; }

export function upsertJournal(dateStr, patch = {}) {
  return mutate((s) => {
    let entry = s.journal.find((j) => j.date === dateStr);
    const isNew = !entry;
    if (!entry) {
      entry = { id: uid('jrnl'), date: dateStr, title: '', content: '', mood: 3, energy: 3, tags: [], createdAt: nowIso(), updatedAt: nowIso() };
      s.journal.push(entry);
    }
    Object.assign(entry, patch, { updatedAt: nowIso() });
    if (isNew) pushActivity(s, 'journal', `Entrée de journal : ${dateStr}`, { date: dateStr, id: entry.id });
    return entry;
  });
}

export function upsertJournalQuiet(dateStr, patch = {}) {
  return mutateSilent((s) => {
    let entry = s.journal.find((j) => j.date === dateStr);
    if (!entry) {
      entry = { id: uid('jrnl'), date: dateStr, title: '', content: '', mood: 3, energy: 3, tags: [], createdAt: nowIso(), updatedAt: nowIso() };
      s.journal.push(entry);
    }
    Object.assign(entry, patch, { updatedAt: nowIso() });
    return entry;
  });
}

export function deleteJournal(id) {
  snapshotUndo('Suppression journal');
  return mutate((s) => {
    const j = s.journal.find((x) => x.id === id);
    if (!j) return;
    s.journal = s.journal.filter((x) => x.id !== id);
    pushActivity(s, 'journal', `Entrée de journal supprimée : ${j.date}`, { id });
  });
}

// ---------- notes ----------
export function getNote(id) { return state.notes.find((n) => n.id === id) || null; }

export function createNote(data = {}) {
  return mutate((s) => {
    const n = { id: uid('note'), title: '', content: '', folder: '', tags: [], pinned: false, createdAt: nowIso(), updatedAt: nowIso(), ...data };
    s.notes.push(n);
    pushActivity(s, 'note', `Note créée : ${n.title || 'sans titre'}`, { id: n.id });
    return n;
  });
}

export function updateNote(id, patch = {}) {
  return mutate((s) => {
    const n = s.notes.find((x) => x.id === id);
    if (!n) return null;
    Object.assign(n, patch, { updatedAt: nowIso() });
    return n;
  });
}

export function updateNoteQuiet(id, patch = {}) {
  return mutateSilent((s) => {
    const n = s.notes.find((x) => x.id === id);
    if (!n) return null;
    Object.assign(n, patch, { updatedAt: nowIso() });
    return n;
  });
}

export function deleteNote(id) {
  snapshotUndo('Suppression note');
  return mutate((s) => {
    const n = s.notes.find((x) => x.id === id);
    if (!n) return;
    s.notes = s.notes.filter((x) => x.id !== id);
    pushActivity(s, 'note', `Note supprimée : ${n.title}`, { id });
  });
}

// ---------- objectifs ----------
export const GOAL_TYPES = [
  { value: 'numeric', label: 'Numérique', emoji: '🔢' },
  { value: 'boolean', label: 'Oui / non', emoji: '☑️' },
  { value: 'milestone', label: 'Jalons', emoji: '🏁' },
];

export function getGoal(id) { return state.goals.find((g) => g.id === id) || null; }

export function createGoal(data = {}) {
  return mutate((s) => {
    const g = {
      id: uid('goal'),
      title: '',
      description: '',
      type: 'numeric', // numeric | boolean | milestone
      target: 100,
      current: 0,
      unit: '',
      startValue: 0,
      deadline: '',
      status: 'in-progress', // in-progress | done | paused
      createdAt: nowIso(),
      updatedAt: nowIso(),
      milestones: [],
      linkedProjectIds: [],
      ...data,
    };
    s.goals.push(g);
    pushActivity(s, 'goal', `Objectif créé : ${g.title || 'sans titre'}`, { id: g.id });
    return g;
  });
}

export function updateGoal(id, patch = {}) {
  return mutate((s) => {
    const g = s.goals.find((x) => x.id === id);
    if (!g) return null;
    const wasComplete = isGoalComplete(g);
    Object.assign(g, patch, { updatedAt: nowIso() });
    const nowComplete = isGoalComplete(g);
    if (nowComplete && !wasComplete) { g.status = 'done'; pushActivity(s, 'goal', `Objectif atteint : ${g.title}`, { id }); }
    return g;
  });
}

export function deleteGoal(id) {
  snapshotUndo('Suppression objectif');
  return mutate((s) => {
    const g = s.goals.find((x) => x.id === id);
    if (!g) return;
    s.goals = s.goals.filter((x) => x.id !== id);
    pushActivity(s, 'goal', `Objectif supprimé : ${g.title}`, { id });
  });
}

export function goalProgress(g) {
  if (!g) return 0;
  if (g.type === 'boolean') return Number(g.current) >= 1 ? 100 : 0;
  if (g.type === 'milestone') {
    const total = (g.milestones || []).length;
    if (!total) return 0;
    const done = (g.milestones || []).filter((m) => m.done).length;
    return clamp(Math.round((done / total) * 100), 0, 100);
  }
  const target = Number(g.target) || 0;
  if (target <= 0) return 0;
  const start = Number(g.startValue) || 0;
  const current = Number(g.current) || 0;
  // progression relative à la valeur de départ si elle existe
  if (start && target !== start) {
    return clamp(Math.round(((current - start) / (target - start)) * 100), 0, 100);
  }
  return clamp(Math.round((current / target) * 100), 0, 100);
}

export function isGoalComplete(g) { return goalProgress(g) >= 100; }

export function addGoalMilestone(goalId, title) {
  return mutate((s) => {
    const g = s.goals.find((x) => x.id === goalId);
    if (!g || !title.trim()) return;
    g.milestones.push({ id: uid('gm'), title: title.trim(), done: false });
    g.updatedAt = nowIso();
  });
}

export function toggleGoalMilestone(goalId, milestoneId) {
  return mutate((s) => {
    const g = s.goals.find((x) => x.id === goalId);
    if (!g) return;
    const m = g.milestones.find((x) => x.id === milestoneId);
    if (!m) return;
    m.done = !m.done;
    g.updatedAt = nowIso();
    if (isGoalComplete(g)) { g.status = 'done'; }
  });
}

// ---------- calendrier ----------
export function getEvent(id) { return state.events.find((e) => e.id === id) || null; }

export function createEvent(data = {}) {
  return mutate((s) => {
    const e = {
      id: uid('evt'),
      title: '',
      date: todayStr(),
      startTime: '',
      endTime: '',
      description: '',
      color: pickColor(s.events.length + 5),
      type: 'event',
      projectId: '',
      createdAt: nowIso(),
      ...data,
    };
    s.events.push(e);
    pushActivity(s, 'calendar', `Événement créé : ${e.title || 'sans titre'}`, { id: e.id, date: e.date });
    return e;
  });
}

export function updateEvent(id, patch = {}) {
  return mutate((s) => {
    const e = s.events.find((x) => x.id === id);
    if (!e) return null;
    Object.assign(e, patch);
    e.updatedAt = nowIso();
    return e;
  });
}

export function deleteEvent(id) {
  snapshotUndo('Suppression événement');
  return mutate((s) => {
    const e = s.events.find((x) => x.id === id);
    if (!e) return;
    s.events = s.events.filter((x) => x.id !== id);
    pushActivity(s, 'calendar', `Événement supprimé : ${e.title}`, { id });
  });
}

// ---------- emplois du temps importés ----------
export function getCalendarFeed(id) { return (state.calendarFeeds || []).find((f) => f.id === id) || null; }

export function importScheduleEvents(feedMeta = {}, parsedEvents = []) {
  return mutate((s) => {
    const url = String(feedMeta.url || '').trim();
    let feed = url ? s.calendarFeeds.find((f) => f.url === url) : null;
    if (!feed) {
      feed = { id: uid('feed'), url, name: feedMeta.name || '', count: 0, lastSyncAt: null, createdAt: nowIso() };
      s.calendarFeeds.push(feed);
    }
    if (feedMeta.name) feed.name = feedMeta.name;
    const existing = new Set(s.events.filter((e) => e.externalUid).map((e) => `${e.externalUid}@${e.externalStart}`));
    const incomingKeys = new Set(parsedEvents.map((e) => `${e.externalUid}@${e.externalStart}`));
    const incomingUids = new Set(parsedEvents.map((e) => e.externalUid));
    const dates = parsedEvents.map((e) => e.date).filter(Boolean).sort();
    let removed = 0;
    if (dates.length) {
      // Réconcilier : un cours déplacé (même UID ailleurs) ou annulé (disparu de la fenêtre) ne doit pas rester.
      const minDate = addDays(dates[0], -60); const maxDate = addDays(dates[dates.length - 1], 60);
      const before = s.events.length;
      s.events = s.events.filter((e) => {
        if (e.sourceId !== feed.id || incomingKeys.has(`${e.externalUid}@${e.externalStart}`)) return true;
        return !(incomingUids.has(e.externalUid) || (e.date >= minDate && e.date <= maxDate));
      });
      removed = before - s.events.length;
    }
    let added = 0; let skipped = 0;
    for (const ev of parsedEvents) {
      const dedupeKey = `${ev.externalUid}@${ev.externalStart}`;
      if (existing.has(dedupeKey)) { skipped++; continue; }
      existing.add(dedupeKey);
      s.events.push({
        id: uid('evt'), type: 'event', title: ev.title || 'Événement', date: ev.date, startTime: ev.startTime || '', endTime: ev.endTime || '',
        description: ev.description || '', color: pickColor(s.events.length + 5), projectId: '', repeat: 'none',
        sourceId: feed.id, externalUid: ev.externalUid, externalStart: ev.externalStart, createdAt: nowIso(),
      });
      added++;
    }
    feed.lastSyncAt = nowIso(); feed.count = Math.max(0, (feed.count || 0) + added - removed);
    pushActivity(s, 'calendar', `Emploi du temps importé : ${added} ajout${added > 1 ? 's' : ''}${removed ? `, ${removed} retiré${removed > 1 ? 's' : ''}` : ''}${skipped ? ` (${skipped} déjà présent${skipped > 1 ? 's' : ''})` : ''}`, { id: feed.id });
    return { added, skipped, removed, feed };
  });
}

export function deleteCalendarFeed(id) {
  snapshotUndo('Suppression emploi du temps');
  return mutate((s) => {
    const feed = s.calendarFeeds.find((f) => f.id === id);
    s.events = s.events.filter((e) => e.sourceId !== id);
    s.calendarFeeds = s.calendarFeeds.filter((f) => f.id !== id);
    if (feed) pushActivity(s, 'calendar', `Emploi du temps retiré : ${feed.name || feed.url || 'sans nom'}`, { id });
  });
}

// ---------- focus / pomodoro ----------
export function addFocusSession(data = {}) {
  return mutate((s) => {
    const f = {
      id: uid('focus'),
      taskId: '',
      projectId: '',
      startedAt: new Date().toISOString(),
      endedAt: new Date().toISOString(),
      durationMinutes: 0,
      type: 'pomodoro', // pomodoro | short-break | long-break | custom | stopwatch
      note: '',
      status: 'completed', // completed | abandoned
      intention: '',
      outcome: '',
      interruptions: [],
      intendedDurationMinutes: 0,
      actualDurationMinutes: 0,
      ...data,
    };
    f.actualDurationMinutes = Number(f.actualDurationMinutes) || Number(f.durationMinutes) || 0; f.intendedDurationMinutes = Number(f.intendedDurationMinutes) || Number(f.durationMinutes) || 0;
    s.focusSessions.push(f);
    const abandoned = f.status === 'abandoned'; pushActivity(s, 'focus', `${abandoned ? 'Session incomplète' : 'Session de focus'} : ${f.durationMinutes} min`, { id: f.id, taskId: f.taskId, projectId: f.projectId, type: f.type, status: f.status });
    // ajoute le temps réellement passé à la tâche, même pour une session incomplète honnête
    if (f.taskId && f.type !== 'short-break' && f.type !== 'long-break') {
      const t = s.tasks.find((x) => x.id === f.taskId);
      if (t) { t.spentMinutes = (Number(t.spentMinutes) || 0) + (Number(f.durationMinutes) || 0); t.updatedAt = nowIso(); }
    }
    return f;
  });
}

export function deleteFocusSession(id) {
  return mutate((s) => { s.focusSessions = s.focusSessions.filter((x) => x.id !== id); });
}

// ---------- revues hebdomadaires ----------
export function getReview(weekStart) { return state.reviews.find((r) => r.weekStart === weekStart) || null; }

export function saveReview(weekStart, patch = {}) {
  return mutate((s) => {
    let r = s.reviews.find((x) => x.weekStart === weekStart);
    if (!r) { r = { id: uid('rev'), weekStart, createdAt: nowIso(), wins: '', challenges: '', lessons: '', nextWeek: '', updatedAt: nowIso() }; s.reviews.push(r); }
    Object.assign(r, patch, { updatedAt: nowIso() });
    pushActivity(s, 'review', `Revue hebdomadaire : ${weekStart}`, { weekStart });
    return r;
  });
}

// ---------- export / import ----------
export function exportJSON() {
  return JSON.stringify({ app: 'atlas', exportedAt: new Date().toISOString(), data: state }, null, 2);
}

export function importJSON(text) {
  let parsed;
  try { parsed = JSON.parse(text); } catch { throw new Error('Ce fichier n’est pas un JSON valide.'); }
  const data = parsed && parsed.data ? parsed.data : parsed;
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('Format invalide : sauvegarde Atlas attendue.');
  // Refuser un objet quelconque plutôt que d’écraser un carnet avec un fichier vide ou étranger.
  const looksLikeAtlas = parsed.app === 'atlas' || data.profile || data.settings || Array.isArray(data.tasks) || Array.isArray(data.projects) || Array.isArray(data.notes);
  if (!looksLikeAtlas) throw new Error('Ce fichier ne ressemble pas à une sauvegarde Atlas.');
  const version = Number(data.version ?? parsed.version ?? 0);
  if (version > STORAGE_VERSION) throw new Error('Cette sauvegarde vient d’une version plus récente d’Atlas. Mets à jour l’application avant de l’importer.');
  replaceState(data);
  pushActivitySafe('system', 'Données importées');
}

function pushActivitySafe(type, message) { addActivity(type, message); }

export function setProfile(patch = {}) { mutate((s) => { s.profile = { ...s.profile, ...patch }; }); }
export function setSettings(patch = {}) { mutate((s) => { s.settings = { ...s.settings, ...patch }; }); }
export { KEY as STORAGE_KEY };

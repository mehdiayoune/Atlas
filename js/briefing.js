// briefing.js — briefing du jour : court, structuré, actionnable, généré à la demande.
// Principes : une page, 3–5 blocs stables, ce qui est fixe / ce qui change / ce qui bloque / quoi faire d'abord.
import { escapeHtml, todayStr, addDays, formatDateFr, formatDateShortFr, formatMinutes } from './core.js';
import { getState, toggleHabitDay, updateTask, isScheduled, isHabitDone, habitDayCount } from './store.js';
import { navigate } from './router.js';
import { eventOccurrencesOn } from './events.js';

const PRIORITY_WEIGHT = { urgent: 4, high: 3, medium: 2, low: 1 };
const RESURFACE_KEY = 'atlas-resurface-v1';
let justToggled = '';

function stableHash(text) { let h = 0; for (const c of String(text)) h = (h * 31 + c.charCodeAt(0)) | 0; return Math.abs(h); }
function readDismissed() { try { return JSON.parse(localStorage.getItem(RESURFACE_KEY) || '{}') || {}; } catch { return {}; } }
function writeDismissed(value) { try { localStorage.setItem(RESURFACE_KEY, JSON.stringify(value || {})); } catch { /* noop */ } }

// Une chose ancienne à redécouvrir, stable pour la journée, sans effet de bord au rendu.
function pickResurface(s, today) {
  const dismissed = readDismissed();
  const candidates = [];
  for (const n of s.notes || []) {
    if (!(n.title || '').trim() || !n.updatedAt) continue;
    if (String(n.updatedAt).slice(0, 10) > addDays(today, -7)) continue;
    candidates.push({ kind: 'note', id: n.id, title: n.title, excerpt: String(n.content || '').replace(/[#*_>`\[\]]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120), date: n.updatedAt });
  }
  for (const t of s.tasks || []) {
    if (t.status === 'done' || t.dueDate || t.scheduledDate) continue;
    if (!t.createdAt || String(t.createdAt).slice(0, 10) > addDays(today, -7)) continue;
    candidates.push({ kind: 'task', id: t.id, title: t.title || 'Sans titre', excerpt: t.someday ? 'Idée mise de côté' : 'Action sans date', date: t.createdAt });
  }
  const available = candidates.filter((c) => !dismissed[c.id] || dismissed[c.id] < today);
  if (!available.length) return null;
  available.sort((a, b) => stableHash(today + a.id) - stableHash(today + b.id));
  return available[0];
}

function activeDays(s, today) {
  const days = [];
  for (let i = 6; i >= 0; i--) {
    const day = addDays(today, -i);
    const active = (s.tasks || []).some((t) => t.completedAt && todayStr(new Date(t.completedAt)) === day)
      || (s.journal || []).some((j) => j.date === day && (((j.content || '').trim()) || ((j.title || '').trim())))
      || (s.habits || []).some((h) => Number((h.logs || {})[day]) > 0)
      || (s.focusSessions || []).some((f) => todayStr(new Date(f.startedAt)) === day);
    const rest = (s.habits || []).some((h) => Number((h.logs || {})[day]) === -1);
    days.push({ day, active, rest });
  }
  return { days, count: days.filter((d) => d.active).length };
}

function openTasks(s) { return s.tasks.filter((t) => t.status !== 'done'); }

function pickNextAction(s, today = todayStr()) {
  const open = openTasks(s);
  const overdue = open.filter((t) => t.dueDate && t.dueDate < today).sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  if (overdue.length) return overdue[0];
  const due = open.filter((t) => t.dueDate === today || t.scheduledDate === today);
  if (due.length) return due.sort((a, b) => (a.startTime || '').localeCompare(b.startTime || ''))[0];
  return [...open].sort((a, b) => (PRIORITY_WEIGHT[b.priority] || 0) - (PRIORITY_WEIGHT[a.priority] || 0))[0] || null;
}

function scheduleForDay(s, date) {
  const items = [];
  for (const e of eventOccurrencesOn(s.events, date)) items.push({ kind: 'event', id: e.id, title: e.title || 'Événement', time: e.startTime || '', endTime: e.endTime || '', color: e.color });
  for (const t of s.tasks.filter((x) => x.status !== 'done' && (x.dueDate === date || x.scheduledDate === date))) items.push({ kind: 'task', id: t.id, title: t.title || 'Tâche', time: '', endTime: '', color: t.status === 'doing' ? 'var(--info)' : 'var(--accent)' });
  return items.sort((a, b) => (a.time || '99').localeCompare(b.time || '99'));
}

export function buildBriefing(s = getState(), now = new Date()) {
  const today = todayStr(now);
  const hour = now.getHours();
  const period = hour >= 17 ? 'evening' : 'morning';
  const name = (s.profile.name || '').trim();
  const open = openTasks(s);
  const overdue = open.filter((t) => t.dueDate && t.dueDate < today);
  const blocked = open.filter((t) => t.blocked);
  const dueToday = open.filter((t) => t.dueDate === today || t.scheduledDate === today);
  const nextAction = pickNextAction(s, today);
  const priorities = [];
  for (const t of [...overdue, ...dueToday, ...[...open].sort((a, b) => (PRIORITY_WEIGHT[b.priority] || 0) - (PRIORITY_WEIGHT[a.priority] || 0))]) {
    if (priorities.length >= 3) break;
    if (!priorities.some((x) => x.id === t.id)) priorities.push(t);
  }
  const schedule = scheduleForDay(s, today);
  const habits = s.habits.filter((h) => !h.archived && isScheduled(h, today)).map((h) => ({ id: h.id, name: h.name, emoji: h.emoji || '🔁', done: isHabitDone(h, today), count: habitDayCount(h, today), target: Number(h.target) || 1 }));
  const doneToday = s.tasks.filter((t) => t.completedAt && todayStr(new Date(t.completedAt)) === today).length;
  const journalToday = s.journal.some((j) => j.date === today && (((j.content || '').trim()) || ((j.title || '').trim())));
  const tomorrow = addDays(today, 1);
  const tomorrowItems = [...eventOccurrencesOn(s.events, tomorrow).map((e) => ({ kind: 'event', title: e.title, time: e.startTime || '' })), ...s.tasks.filter((t) => t.status !== 'done' && (t.dueDate === tomorrow || t.scheduledDate === tomorrow)).map((t) => ({ kind: 'task', title: t.title, time: '' }))];
  const journalPrompt = journalToday ? 'Tu as déjà écrit aujourd’hui. Ajoute une ligne si quelque chose a changé.' : period === 'evening' ? 'Qu’est-ce qui a avancé ? Qu’est-ce que tu gardes pour demain ?' : 'Qu’est-ce que tu veux retenir de la journée ?';
  const focusToday = s.focusSessions.filter((f) => todayStr(new Date(f.startedAt)) === today && !['short-break', 'long-break'].includes(f.type)).reduce((sum, f) => sum + (Number(f.durationMinutes) || 0), 0);

  const headline = period === 'evening'
    ? `Fin de journée${name ? `, ${name}` : ''}. Tu refermes, puis tu prépares demain.`
    : `Bonjour${name ? `, ${name}` : ''}. Voici ce qui compte aujourd’hui.`;

  const oneLine = `${doneToday} terminée${doneToday > 1 ? 's' : ''}, ${open.length} en attente${nextAction ? `, prochaine : ${nextAction.title}` : ''}`;

  return {
    date: today, at: now.toISOString(), period, headline, oneLine,
    nextAction, priorities, schedule, habits, overdue, blocked, doneToday, focusToday,
    remaining: open.length, journalToday, journalPrompt, tomorrow, tomorrowItems,
    resurface: pickResurface(s, today), activeDays: activeDays(s, today),
    counts: { schedule: schedule.length, habits: habits.length, habitsDone: habits.filter((h) => h.done).length },
  };
}

export function briefingSummary(b) {
  const parts = [];
  if (b.schedule.length) parts.push(`${b.schedule.length} rendez-vous`);
  if (b.overdue.length) parts.push(`${b.overdue.length} en retard`);
  if (b.counts.habits) parts.push(`${b.counts.habitsDone}/${b.counts.habits} habitudes`);
  if (b.blocked.length) parts.push(`${b.blocked.length} bloqué${b.blocked.length > 1 ? 's' : ''}`);
  return `${parts.length ? parts.join(', ') + '. ' : ''}${b.nextAction ? `Commence par : ${b.nextAction.title}` : 'Choisis une première action.'}`;
}

function listItems(items, formatter, emptyText = 'Rien.') {
  return items.length ? `<ul class="briefing-list">${items.map(formatter).join('')}</ul>` : `<p class="muted small">${emptyText}</p>`;
}

export function renderBriefing() {
  const b = buildBriefing(getState());
  const today = b.date;
  const evening = b.period === 'evening';

  return `
  <div class="page briefing-page">
    <header class="briefing-head">
      <p class="briefing-date">${escapeHtml(formatDateFr(today, true))}</p>
      <h2>${escapeHtml(b.headline)}</h2>
      <p class="muted">${b.schedule.length} élément${b.schedule.length > 1 ? 's' : ''} au programme, ${b.remaining} tâche${b.remaining > 1 ? 's' : ''} en attente, ${b.counts.habitsDone} sur ${b.counts.habits} habitude${b.counts.habits > 1 ? 's' : ''}.</p>
    </header>

    <section class="card briefing-next" aria-labelledby="briefing-next-title">
      <p class="briefing-label">${b.nextAction ? (b.overdue.includes(b.nextAction) ? 'À décider en premier : un retard' : 'À faire en premier') : 'Pour commencer'}</p>
      ${b.nextAction ? `
        <h3 id="briefing-next-title">${escapeHtml(b.nextAction.title)}</h3>
        <div class="briefing-actions">
          <a class="btn btn-primary btn-sm" href="#/tasks/${b.nextAction.id}">Ouvrir la tâche</a>
          <button class="btn btn-ghost btn-sm" type="button" data-action="briefing-start-focus" data-id="${b.nextAction.id}">Focus 25 min</button>
          <button class="btn btn-ghost btn-sm" type="button" data-action="briefing-schedule-tomorrow" data-id="${b.nextAction.id}">Demain</button>
        </div>`
      : `<h3 id="briefing-next-title">Rien d’urgent.</h3><p class="muted small">Tu peux choisir une idée « Un jour », écrire une note, ou simplement souffler.</p><div class="briefing-actions"><a class="btn btn-sm btn-ghost" href="#/tasks">Voir les tâches</a><button class="btn btn-sm btn-ghost" type="button" data-action="briefing-write">Écrire une action</button></div>`}
    </section>

    <div class="briefing-grid">
      <section class="card" aria-labelledby="briefing-prio-title">
        <h3 id="briefing-prio-title">Ce qui passe en premier</h3>
        ${listItems(b.priorities.slice(0, 3), (t) => `<li><a href="#/tasks/${t.id}">${escapeHtml(t.title || 'Sans titre')}</a>${t.dueDate ? `<span class="muted small">échéance ${escapeHtml(formatDateShortFr(t.dueDate))}</span>` : ''}</li>`, 'Aucune priorité en attente.')}
      </section>

      <section class="card" aria-labelledby="briefing-agenda-title">
        <h3 id="briefing-agenda-title">Agenda</h3>
        ${listItems(b.schedule.slice(0, 6), (x) => `<li><span class="briefing-time">${x.time ? escapeHtml(x.time) : 'jour'}</span><span>${escapeHtml(x.title)}</span></li>`, 'Rien de prévu aujourd’hui.')}
        ${b.schedule.length > 6 ? `<a class="quiet-link" href="#/calendar">Tout voir</a>` : ''}
      </section>

      <section class="card" aria-labelledby="briefing-habits-title">
        <h3 id="briefing-habits-title">Habitudes</h3>
        ${b.habits.length ? `<ul class="briefing-list briefing-habits">${b.habits.map((h) => {
          const pips = h.target > 1 && h.target <= 12
            ? `<span class="habit-pips" aria-hidden="true">${Array.from({ length: h.target }, (_, i) => `<i class="${i < h.count ? 'on' : ''}${justToggled === h.id && i === h.count - 1 ? ' just' : ''}"></i>`).join('')}</span>`
            : '';
          return `<li><button class="briefing-habit ${h.done ? 'done' : ''} ${h.target > 1 && h.count > 0 && !h.done ? 'partial' : ''} ${justToggled === h.id ? 'just-toggled' : ''}" type="button" data-action="briefing-toggle-habit" data-id="${h.id}"><span class="briefing-habit-emoji">${escapeHtml(h.emoji)}</span><span class="briefing-habit-name">${escapeHtml(h.name)}</span>${pips}<span class="briefing-habit-state muted small">${h.target > 1 ? `${h.count}/${h.target}` : h.done ? 'validé' : 'à faire'}</span><span class="briefing-habit-check ${h.done ? 'on' : ''}" aria-hidden="true">✓</span></button></li>`;
        }).join('')}</ul>` : `<p class="muted small">Aucune habitude prévue aujourd’hui.</p>`}
      </section>

      <section class="card" aria-labelledby="briefing-attention-title">
        <h3 id="briefing-attention-title">Demande ton attention</h3>
        ${b.overdue.length || b.blocked.length ? listItems([...b.blocked.map((t) => ({ t, why: 'bloquée' })), ...b.overdue.map((t) => ({ t, why: 'en retard' }))].slice(0, 6), (x) => `<li><a href="#/tasks/${x.t.id}">${escapeHtml(x.t.title || 'Sans titre')}</a><span class="chip">${x.why}</span></li>`, '') : '<p class="muted small">Rien en retard, rien de bloqué.</p>'}
      </section>
    </div>

    <section class="card briefing-journal" aria-labelledby="briefing-journal-title">
      <div><h3 id="briefing-journal-title">${evening ? 'Refermer la journée' : 'Une ligne dans le journal'}</h3><p class="muted small">${escapeHtml(b.journalPrompt)}</p></div>
      <a class="btn btn-ghost btn-sm" href="#/journal/${today}">${b.journalToday ? 'Ouvrir le journal' : 'Écrire'}</a>
    </section>

    ${b.resurface ? `
    <section class="card briefing-resurface" aria-labelledby="briefing-resurface-title">
      <div>
        <h3 id="briefing-resurface-title">À redécouvrir</h3>
        <p class="muted small">${b.resurface.kind === 'note' ? 'Une note ancienne' : 'Une action laissée de côté'}${b.resurface.excerpt ? ` : ${escapeHtml(b.resurface.excerpt)}` : ''}</p>
        <p class="briefing-resurface-title">${escapeHtml(b.resurface.title)}</p>
      </div>
      <div class="briefing-actions">
        <a class="btn btn-ghost btn-sm" href="#/${b.resurface.kind === 'note' ? 'notes' : 'tasks'}/${b.resurface.id}">Ouvrir</a>
        <button class="btn btn-ghost btn-sm" type="button" data-action="briefing-resurface-dismiss" data-id="${b.resurface.id}">Pas maintenant</button>
      </div>
    </section>` : ''}

    ${evening ? `
    <section class="card briefing-shutdown" aria-labelledby="briefing-tomorrow-title">
      <h3 id="briefing-tomorrow-title">Demain</h3>
      ${b.tomorrowItems.length ? `<ul class="briefing-list">${b.tomorrowItems.slice(0, 6).map((x) => `<li><span class="briefing-time">${x.time ? escapeHtml(x.time) : 'jour'}</span><span>${escapeHtml(x.title)}</span></li>`).join('')}</ul>` : '<p class="muted small">Rien de prévu pour l’instant.</p>'}
      <p class="muted small">Une prochaine action suffit. Le reste peut attendre demain.</p>
    </section>` : ''}

    <div class="briefing-footer">
      <span class="muted small">${b.activeDays.count} jour${b.activeDays.count > 1 ? 's' : ''} actif${b.activeDays.count > 1 ? 's' : ''} sur 7 · ${b.counts.habitsDone}/${b.counts.habits} habitudes${b.focusToday ? ` · ${formatMinutes(b.focusToday)} de focus` : ''}</span>
      <span class="briefing-week-dots" aria-hidden="true">${b.activeDays.days.map((d) => `<i class="${d.active ? 'on' : ''} ${d.rest ? 'rest' : ''}" title="${escapeHtml(formatDateShortFr(d.day))}"></i>`).join('')}</span>
    </div>
  </div>`;
}

export function mountBriefing(root) {
  root.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-action]');
    if (!btn) return;
    const action = btn.dataset.action;
    const id = btn.dataset.id;
    if (action === 'briefing-toggle-habit') {
      const btn = e.target.closest('.briefing-habit');
      if (!btn || btn.dataset.animating === '1') return;
      const habit = getState().habits.find((h) => h.id === id);
      if (!habit) return;
      const day = todayStr();
      const done = isHabitDone(habit, day);
      const count = habitDayCount(habit, day);
      const target = Number(habit.target) || 1;
      const kind = done ? 'undo' : target > 1 && count < target - 1 ? 'piece' : 'complete';
      btn.dataset.animating = '1';
      btn.classList.add(kind === 'piece' ? 'anim-piece' : kind === 'undo' ? 'anim-undo' : 'anim-complete');
      justToggled = id;
      setTimeout(() => { toggleHabitDay(id); setTimeout(() => { justToggled = ''; }, 700); }, 240);
    }
    else if (action === 'briefing-start-focus') navigate(`/focus?task=${encodeURIComponent(id || '')}`);
    else if (action === 'briefing-schedule-tomorrow') updateTask(id, { scheduledDate: addDays(todayStr(), 1) });
    else if (action === 'briefing-write') document.dispatchEvent(new CustomEvent('atlas:quickadd', { detail: { type: 'task' } }));
    else if (action === 'briefing-resurface-dismiss') {
      // Sept jours de répit, sans re-rendu immédiat qui remontrerait une autre carte.
      const dismissed = readDismissed();
      dismissed[id] = addDays(todayStr(), 7);
      writeDismissed(dismissed);
      btn.closest('.briefing-resurface')?.remove();
    }
  });
}

// Bandeau compact pour l’accueil : une ligne + accès direct.
export function renderBriefingStrip(s = getState()) {
  const b = buildBriefing(s);
  return `
    <div class="briefing-strip">
      <div class="briefing-strip-copy"><strong>Briefing du jour</strong><span>${escapeHtml(b.oneLine)}</span></div>
      <a class="btn btn-sm btn-ghost" href="#/briefing">Ouvrir</a>
    </div>`;
}

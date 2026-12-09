// briefing.js — briefing du jour : court, structuré, actionnable, généré à la demande.
// Principes : une page, 3–5 blocs stables, ce qui est fixe / ce qui change / ce qui bloque / quoi faire d'abord.
import { escapeHtml, todayStr, addDays, formatDateFr, formatDateShortFr, formatMinutes } from './core.js';
import { getState, toggleHabitDay, updateTask, isScheduled, isHabitDone, habitDayCount } from './store.js';
import { navigate } from './router.js';

const PRIORITY_WEIGHT = { urgent: 4, high: 3, medium: 2, low: 1 };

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
  for (const e of s.events.filter((x) => x.date === date)) items.push({ kind: 'event', id: e.id, title: e.title || 'Événement', time: e.startTime || '', endTime: e.endTime || '', color: e.color });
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
  const tomorrowItems = [...s.events.filter((e) => e.date === tomorrow).map((e) => ({ kind: 'event', title: e.title, time: e.startTime || '' })), ...s.tasks.filter((t) => t.status !== 'done' && (t.dueDate === tomorrow || t.scheduledDate === tomorrow)).map((t) => ({ kind: 'task', title: t.title, time: '' }))];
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
        ${b.habits.length ? `<ul class="briefing-list briefing-habits">${b.habits.map((h) => `<li><button class="briefing-habit ${h.done ? 'done' : ''}" type="button" data-action="briefing-toggle-habit" data-id="${h.id}"><span>${escapeHtml(h.emoji)}</span><span>${escapeHtml(h.name)}</span><span class="muted small">${h.target > 1 ? `${h.count}/${h.target}` : h.done ? 'fait' : 'à faire'}</span></button></li>`).join('')}</ul>` : `<p class="muted small">Aucune habitude prévue aujourd’hui.</p>`}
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

    ${evening ? `
    <section class="card briefing-shutdown" aria-labelledby="briefing-tomorrow-title">
      <h3 id="briefing-tomorrow-title">Demain</h3>
      ${b.tomorrowItems.length ? `<ul class="briefing-list">${b.tomorrowItems.slice(0, 6).map((x) => `<li><span class="briefing-time">${x.time ? escapeHtml(x.time) : 'jour'}</span><span>${escapeHtml(x.title)}</span></li>`).join('')}</ul>` : '<p class="muted small">Rien de prévu pour l’instant.</p>'}
      <p class="muted small">Une prochaine action suffit. Le reste peut attendre demain.</p>
    </section>` : ''}

    <div class="briefing-footer">
      <span class="muted small">${b.counts.habitsDone}/${b.counts.habits} habitudes, ${b.focusToday ? `${formatMinutes(b.focusToday)} de focus` : 'pas de focus enregistré'}</span>
    </div>
  </div>`;
}

export function mountBriefing(root) {
  root.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-action]');
    if (!btn) return;
    const action = btn.dataset.action;
    const id = btn.dataset.id;
    if (action === 'briefing-toggle-habit') toggleHabitDay(id);
    else if (action === 'briefing-start-focus') navigate(`/focus?task=${encodeURIComponent(id || '')}`);
    else if (action === 'briefing-schedule-tomorrow') updateTask(id, { scheduledDate: addDays(todayStr(), 1) });
    else if (action === 'briefing-write') document.dispatchEvent(new CustomEvent('atlas:quickadd', { detail: { type: 'task' } }));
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

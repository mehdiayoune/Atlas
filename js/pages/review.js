// pages/review.js — revue hebdomadaire
import { escapeHtml, todayStr, addDays, startOfWeek, endOfWeek, formatDateFr, formatMinutes, diffDays } from '../core.js';
import { getState, saveReview, getReview, isScheduled, isHabitDone, projectProgress, updateTask } from '../store.js';
import { icon } from '../icons.js';
import { statCard, progressBar, emptyState, toast } from '../components.js';
import { barChart } from '../charts.js';
import { navigate } from '../router.js';

function inRange(dateStr, start, end) { return dateStr && dateStr >= start && dateStr <= end; }
function isoDay(iso) { return todayStr(new Date(iso)); }

export function renderReview(params = {}, query = {}) {
  const s = getState();
  const today = todayStr();
  const weekStart = query.week && /^\d{4}-\d{2}-\d{2}$/.test(query.week) ? startOfWeek(query.week) : startOfWeek(today);
  const weekEnd = addDays(weekStart, 6);
  const weekDays = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
  const isCurrentWeek = weekStart === startOfWeek(today);

  const completed = s.tasks.filter((t) => t.completedAt && inRange(isoDay(t.completedAt), weekStart, weekEnd)).sort((a, b) => (a.completedAt || '').localeCompare(b.completedAt || ''));
  const created = s.tasks.filter((t) => inRange(isoDay(t.createdAt), weekStart, weekEnd));
  const overdue = s.tasks.filter((t) => t.status !== 'done' && t.dueDate && t.dueDate < today);
  const dueThisWeek = s.tasks.filter((t) => inRange(t.dueDate, weekStart, weekEnd));
  const dueThisWeekDone = dueThisWeek.filter((t) => t.status === 'done');

  // habitudes
  let habitScheduled = 0; let habitDone = 0;
  for (const h of s.habits.filter((x) => !x.archived)) {
    for (const d of weekDays) { if (d > today) continue; if (isScheduled(h, d)) { habitScheduled++; if (isHabitDone(h, d)) habitDone++; } }
  }
  const habitRate = habitScheduled ? Math.round((habitDone / habitScheduled) * 100) : 0;

  // journal
  const journalEntries = s.journal.filter((j) => inRange(j.date, weekStart, weekEnd)).sort((a, b) => a.date.localeCompare(b.date));
  const avgMood = journalEntries.length ? (journalEntries.reduce((a, j) => a + (Number(j.mood) || 3), 0) / journalEntries.length).toFixed(1) : '—';
  const avgEnergy = journalEntries.length ? (journalEntries.reduce((a, j) => a + (Number(j.energy) || 3), 0) / journalEntries.length).toFixed(1) : '—';

  // focus
  const focusSessions = s.focusSessions.filter((f) => inRange(isoDay(f.startedAt), weekStart, weekEnd) && !['short-break', 'long-break'].includes(f.type));
  const focusMinutes = focusSessions.reduce((a, f) => a + (Number(f.durationMinutes) || 0), 0);

  // projets
  const projectsInProgress = s.projects.filter((p) => p.status === 'in-progress');
  const projectsCompletedThisWeek = s.activities.filter((a) => a.type === 'project' && a.message.includes('mis à jour') && inRange(isoDay(a.at), weekStart, weekEnd)).length;

  // objectifs
  const goalsCompletedThisWeek = s.activities.filter((a) => a.type === 'goal' && a.message.startsWith('Objectif atteint') && inRange(isoDay(a.at), weekStart, weekEnd));
  const goalsDueThisWeek = s.goals.filter((g) => inRange(g.deadline, weekStart, weekEnd));

  // par jour
  const perDay = weekDays.map((d) => ({ label: formatDateFr(d).slice(0, 6), value: s.tasks.filter((t) => t.completedAt && isoDay(t.completedAt) === d).length }));
  // libellés plus courts
  const perDayLabeled = weekDays.map((d) => ({ label: ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'][diffDays(d, weekStart)], value: s.tasks.filter((t) => t.completedAt && isoDay(t.completedAt) === d).length }));

  const review = getReview(weekStart);
  const prevWeek = addDays(weekStart, -7); const nextWeek = addDays(weekStart, 7);

  return `
  <div class="page review-page">
    <div class="page-toolbar">
      <div class="calendar-nav">
        <button class="icon-btn" data-action="prev-week" aria-label="Semaine précédente">${icon('chevron-left')}</button>
        <h2 class="calendar-title">Semaine du ${escapeHtml(formatDateFr(weekStart))}</h2>
        <button class="icon-btn" data-action="next-week" aria-label="Semaine suivante">${icon('chevron-right')}</button>
      </div>
      <div class="toolbar-right">${isCurrentWeek ? `<span class="chip">Cette semaine</span>` : `<button class="btn btn-sm btn-ghost" data-action="this-week">Cette semaine</button>`}</div>
    </div>
    <p class="muted" style="margin-bottom:16px">${escapeHtml(formatDateFr(weekStart))} → ${escapeHtml(formatDateFr(weekEnd))}</p>

    <div class="stat-grid">
      ${statCard('Tâches terminées', completed.length, `${created.length} créées`, 'check-circle', '#34d399')}
      ${statCard('Échéances tenues', `${dueThisWeekDone.length}/${dueThisWeek.length}`, dueThisWeek.length ? `${Math.round((dueThisWeekDone.length / dueThisWeek.length) * 100)} %` : '', 'calendar', '#60a5fa')}
      ${statCard('En retard', overdue.length, 'à replanifier', 'warning', '#f87171')}
      ${statCard('Habitudes', `${habitRate} %`, `${habitDone}/${habitScheduled}`, 'flame', '#fb923c')}
      ${statCard('Journal', journalEntries.length, `jours · humeur ${avgMood} · énergie ${avgEnergy}`, 'journal', '#a78bfa')}
      ${statCard('Focus', formatMinutes(focusMinutes), `${focusSessions.length} sessions`, 'focus', '#fbbf24')}
      ${statCard('Objectifs atteints', goalsCompletedThisWeek.length, `${goalsDueThisWeek.length} échéance(s)`, 'goals', '#f472b6')}
      ${statCard('Projets actifs', projectsInProgress.length, '', 'projects', 'var(--accent)')}
    </div>

    ${overdue.length ? `<section class="card reschedule-card" style="margin-top:16px"><div class="section-header"><div><h3>Retard à replanifier</h3><p class="muted small">${overdue.length} tâche${overdue.length > 1 ? 's' : ''} sans échéance future.</p></div><button class="btn btn-primary btn-sm" data-action="reschedule-overdue">Tout replanifier pour aujourd’hui</button></div></section>` : ''}

    <div class="grid-2" style="margin-top:16px">
      <section class="card"><h3>Tâches terminées par jour</h3>${barChart(perDayLabeled, { height: 220, color: '#34d399', showValues: true })}</section>
      <section class="card">
        <h3>Projets en cours</h3>
        ${projectsInProgress.length ? projectsInProgress.slice(0, 6).map((p) => `
            <div class="review-project">
              <span>${escapeHtml(p.emoji || '📁')} ${escapeHtml(p.name)}</span>
              <span class="muted small">${projectProgress(p, s)} %</span>
            </div>
            ${progressBar(projectProgress(p, s), p.color || 'var(--accent)', 6)}`).join('') : `<p class="muted">Aucun projet en cours.</p>`}
      </section>
    </div>

    ${completed.length ? `<section class="card" style="margin-top:16px"><h3>✔ Ce que j’ai accompli</h3><ul class="review-list">${completed.slice(0, 30).map((t) => `<li>${escapeHtml(t.title)}${t.projectId ? ` <span class="muted small">· ${escapeHtml(s.projects.find((p) => p.id === t.projectId)?.name || '')}</span>` : ''}</li>`).join('')}</ul></section>` : ''}

    ${journalEntries.length ? `<section class="card" style="margin-top:16px"><h3>📓 Extraits du journal</h3>${journalEntries.map((j) => `<p class="review-journal"><strong>${escapeHtml(formatDateFr(j.date))}</strong>${j.title ? ` — ${escapeHtml(j.title)}` : ''}<br><span class="muted">${escapeHtml(truncate(stripMd(j.content), 160))}</span></p>`).join('')}</section>` : ''}

    <section class="card review-form-card" style="margin-top:16px">
      <h3>Bilan & intentions</h3>
      <form id="review-form">
        <label class="field"><span class="field-label">🏆 Ce que j’ai accompli / victoires</span><textarea class="input" name="wins" rows="3" placeholder="Ce qui a bien marché…">${escapeHtml(review?.wins || '')}</textarea></label>
        <label class="field"><span class="field-label">🧱 Difficultés rencontrées</span><textarea class="input" name="challenges" rows="3" placeholder="Ce qui a coincé…">${escapeHtml(review?.challenges || '')}</textarea></label>
        <label class="field"><span class="field-label">🧠 Leçons apprises</span><textarea class="input" name="lessons" rows="3" placeholder="Ce que je retiens…">${escapeHtml(review?.lessons || '')}</textarea></label>
        <label class="field"><span class="field-label">🚀 Priorités de la semaine prochaine</span><textarea class="input" name="nextWeek" rows="3" placeholder="1. … 2. … 3. …">${escapeHtml(review?.nextWeek || '')}</textarea></label>
        <button class="btn btn-primary" type="submit">Enregistrer la revue</button>
      </form>
    </section>
  </div>`;
}

function truncate(s, n) { const str = String(s || ''); return str.length > n ? str.slice(0, n - 1) + '…' : str; }
function stripMd(s) { return String(s || '').replace(/[#*_`>-]/g, '').replace(/\[(.*?)\]\(.*?\)/g, '$1'); }

export function mountReview(root, params = {}, query = {}) {
  const today = todayStr();
  const weekStart = query.week && /^\d{4}-\d{2}-\d{2}$/.test(query.week) ? startOfWeek(query.week) : startOfWeek(today);

  root.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-action]');
    if (!btn) return;
    if (btn.dataset.action === 'prev-week') navigate('/review', { query: { week: addDays(weekStart, -7) } });
    else if (btn.dataset.action === 'next-week') navigate('/review', { query: { week: addDays(weekStart, 7) } });
    else if (btn.dataset.action === 'this-week') navigate('/review')
    else if (btn.dataset.action === 'reschedule-overdue') {
      const today = todayStr();
      const ids = getState().tasks.filter((t) => t.status !== 'done' && t.dueDate && t.dueDate < today).map((t) => t.id);
      ids.forEach((id) => updateTask(id, { dueDate: today }));
      toast(`${ids.length} tâche${ids.length > 1 ? 's' : ''} replanifiée${ids.length > 1 ? 's' : ''}`, 'success');
    }
  });

  root.querySelector('#review-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const form = e.target;
    const data = Object.fromEntries(new FormData(form).entries());
    saveReview(weekStart, { wins: data.wins || '', challenges: data.challenges || '', lessons: data.lessons || '', nextWeek: data.nextWeek || '' });
    toast('Revue enregistrée', 'success');
  });
}

// pages/stats.js — statistiques : KPIs + graphiques
import { escapeHtml, todayStr, addDays, FR_DAYS, FR_MONTHS_SHORT, formatMinutes } from '../core.js';
import { getState, PRIORITIES, TASK_STATUSES, PROJECT_STATUSES, projectStatusOf, ACTIVITY_TYPES, habitRate, isScheduled, isHabitDone, habitStreak } from '../store.js';
import { statCard, emptyState } from '../components.js';
import { barChart, lineChart, donutChart, heatmapHTML } from '../charts.js';
import { MANUAL_CATEGORIES } from './chronicle.js';

function inRange(dateStr, start, end) { return dateStr && dateStr >= start && dateStr <= end; }
function isoDay(iso) { return todayStr(new Date(iso)); }

export function renderStats(params = {}, query = {}) {
  const s = getState();
  const days = [7, 30, 90, 365].includes(Number(query.days)) ? Number(query.days) : 30;
  const today = todayStr();
  const start = addDays(today, -(days - 1));

  // ---- plages ----
  const dateRange = []; for (let i = days - 1; i >= 0; i--) dateRange.push(addDays(today, -i));
  const shortRange = []; for (let i = 13; i >= 0; i--) shortRange.push(addDays(today, -i)); // 14 jours pour les labels

  const completedInPeriod = s.tasks.filter((t) => t.completedAt && inRange(isoDay(t.completedAt), start, today));
  const createdInPeriod = s.tasks.filter((t) => inRange(isoDay(t.createdAt), start, today));
  const doneTotal = s.tasks.filter((t) => t.status === 'done').length;
  const overdue = s.tasks.filter((t) => t.status !== 'done' && t.dueDate && t.dueDate < today).length;
  const activeProjects = s.projects.filter((p) => p.status === 'in-progress').length;

  // habitudes
  const habitRates = s.habits.filter((h) => !h.archived).map((h) => ({ label: `${h.emoji || ''} ${h.name}`.trim(), value: habitRate(h, days, today) }));
  const avgHabitRate = habitRates.length ? Math.round(habitRates.reduce((a, h) => a + h.value, 0) / habitRates.length) : 0;
  const topStreak = s.habits.filter((h) => !h.archived).reduce((m, h) => Math.max(m, habitStreak(h, today)), 0);

  // journal
  const journalInPeriod = s.journal.filter((j) => inRange(j.date, start, today));
  const avgMood = journalInPeriod.length ? (journalInPeriod.reduce((a, j) => a + (Number(j.mood) || 3), 0) / journalInPeriod.length).toFixed(1) : '—';
  const avgEnergy = journalInPeriod.length ? (journalInPeriod.reduce((a, j) => a + (Number(j.energy) || 3), 0) / journalInPeriod.length).toFixed(1) : '—';

  // focus
  const focusInPeriod = s.focusSessions.filter((f) => inRange(isoDay(f.startedAt), start, today) && !['short-break', 'long-break'].includes(f.type));
  const focusMinutes = focusInPeriod.reduce((a, f) => a + (Number(f.durationMinutes) || 0), 0);
  const pomodoroCount = s.focusSessions.filter((f) => f.type === 'pomodoro' && inRange(isoDay(f.startedAt), start, today)).length;

  // chronique
  const activityInPeriod = s.activities.filter((a) => inRange(isoDay(a.at), start, today));

  // completion rate
  const createdInPeriodDone = createdInPeriod.filter((t) => t.status === 'done').length;
  const completionRate = createdInPeriod.length ? Math.round((createdInPeriodDone / createdInPeriod.length) * 100) : 0;

  // ---- séries ----
  const perDayCompleted = dateRange.map((d) => ({ label: d.slice(8, 10) + (days <= 14 ? '' : ''), value: s.tasks.filter((t) => t.completedAt && isoDay(t.completedAt) === d).length }));
  // compacter les labels pour les grandes plages
  const perDayCompletedLabeled = perDayCompleted.map((x, i) => ({ ...x, label: days > 31 ? (i % 14 === 0 ? x.label : x.label) : x.label }));

  const createdVsCompleted = shortRange.map((d) => ({ label: d.slice(8, 10), value: s.tasks.filter((t) => isoDay(t.createdAt) === d).length }));
  // séries créées vs terminées
  const createdSeries = { name: 'Créées', color: '#60a5fa', data: shortRange.map((d) => ({ label: d.slice(8, 10), value: s.tasks.filter((t) => isoDay(t.createdAt) === d).length })) };
  const completedSeries = { name: 'Terminées', color: '#34d399', data: shortRange.map((d) => ({ label: d.slice(8, 10), value: s.tasks.filter((t) => t.completedAt && isoDay(t.completedAt) === d).length })) };

  // mood / energy
  const moodSeries = { name: 'Humeur', color: '#f472b6', data: shortRange.map((d) => { const e = s.journal.find((j) => j.date === d); return { label: d.slice(8, 10), value: e ? Number(e.mood) || 0 : 0 }; }) };
  const energySeries = { name: 'Énergie', color: '#fbbf24', data: shortRange.map((d) => { const e = s.journal.find((j) => j.date === d); return { label: d.slice(8, 10), value: e ? Number(e.energy) || 0 : 0 }; }) };

  // focus par jour
  const focusPerDay = dateRange.map((d) => ({ label: d.slice(8, 10), value: s.focusSessions.filter((f) => isoDay(f.startedAt) === d && !['short-break', 'long-break'].includes(f.type)).reduce((a, f) => a + (Number(f.durationMinutes) || 0), 0) }));

  // tâches par projet
  const projectColors = s.projects.map((p) => p.color).filter(Boolean);
  const tasksByProject = {};
  for (const t of s.tasks) { const key = t.projectId ? (s.projects.find((p) => p.id === t.projectId)?.name || 'Projet') : 'Sans projet'; tasksByProject[key] = (tasksByProject[key] || 0) + 1; }
  const tasksByProjectData = Object.entries(tasksByProject).map(([label, value], i) => ({ label, value, color: projectColors[i % projectColors.length] || '#7c5cff' })).sort((a, b) => b.value - a.value).slice(0, 10);

  // tâches par statut
  const tasksByStatus = TASK_STATUSES.map((x) => ({ label: x.label, value: s.tasks.filter((t) => t.status === x.value).length, color: x.color }));

  // tâches par priorité
  const tasksByPriority = PRIORITIES.map((x) => ({ label: x.label, value: s.tasks.filter((t) => t.priority === x.value).length, color: x.color }));

  // projets par statut
  const projectsByStatus = PROJECT_STATUSES.map((x) => ({ label: x.label, value: s.projects.filter((p) => p.status === x.value).length, color: x.color }));

  // chronique par type
  const typeCounts = {};
  for (const a of activityInPeriod) typeCounts[a.type] = (typeCounts[a.type] || 0) + 1;
  const activityByType = Object.entries(typeCounts).map(([key, value]) => { const info = ACTIVITY_TYPES[key] || ACTIVITY_TYPES.system; return { label: info.label, value, color: info.color }; }).sort((a, b) => b.value - a.value);

  // temps par catégorie (manual + focus projets)
  const manualByCategory = {};
  for (const a of s.activities.filter((x) => x.type === 'manual' && inRange(isoDay(x.at), start, today))) { const c = (a.meta?.category) || 'autre'; manualByCategory[c] = (manualByCategory[c] || 0) + (Number(a.meta?.durationMinutes) || 0); }
  const manualByCategoryData = Object.entries(manualByCategory).map(([key, value]) => { const cat = MANUAL_CATEGORIES.find((x) => x.value === key); return { label: `${cat?.emoji || ''} ${cat?.label || key}`.trim(), value }; }).sort((a, b) => b.value - a.value);

  // heatmap
  const heatValues = {};
  for (const a of s.activities) { const d = isoDay(a.at); heatValues[d] = (heatValues[d] || 0) + 1; }
  for (const j of s.journal) heatValues[j.date] = (heatValues[j.date] || 0) + 1;
  for (const t of s.tasks) { if (t.completedAt) { const d = isoDay(t.completedAt); heatValues[d] = (heatValues[d] || 0) + 1; } }
  for (const h of s.habits) { for (const [d, count] of Object.entries(h.logs || {})) if (count) heatValues[d] = (heatValues[d] || 0) + 1; }

  if (!s.tasks.length && !s.projects.length && !s.journal.length && !s.habits.length) {
    return `<div class="page">${emptyState('stats', 'Pas encore de données', 'Commence à ajouter des tâches, projets, habitudes… Les statistiques apparaîtront ici.')}</div>`;
  }

  const rangeTabs = [7, 30, 90, 365].map((d) => `<button class="chip chip-btn ${days === d ? 'active' : ''}" data-action="set-days" data-days="${d}">${d === 365 ? '1 an' : `${d} j`}</button>`).join('');

  return `
  <div class="page stats-page">
    <div class="chip-row">${rangeTabs}</div>

    <div class="stat-grid">
      ${statCard('Tâches terminées', completedInPeriod.length, `sur ${createdInPeriod.length} créées`, 'check-circle', '#34d399')}
      ${statCard('Taux de complétion', `${completionRate} %`, `${doneTotal} terminées au total`, 'stats', 'var(--accent)')}
      ${statCard('En retard', overdue, '', 'warning', '#f87171')}
      ${statCard('Projets actifs', activeProjects, `${s.projects.length} au total`, 'projects', '#60a5fa')}
      ${statCard('Focus', formatMinutes(focusMinutes), `${pomodoroCount} pomodoros`, 'focus', '#fbbf24')}
      ${statCard('Habitudes', `${avgHabitRate} %`, `série max : ${topStreak} j`, 'flame', '#fb923c')}
      ${statCard('Journal', journalInPeriod.length, `jours · humeur ${avgMood}`, 'journal', '#a78bfa')}
      ${statCard('Chronique', activityInPeriod.length, 'actions tracées', 'activity', '#22d3ee')}
    </div>

    <div class="grid-2">
      <section class="card"><h3>Tâches terminées par jour</h3>${barChart(perDayCompleted, { height: 240, color: '#34d399', labelEvery: days > 31 ? 14 : days > 14 ? 3 : 1 })}</section>
      <section class="card"><h3>Créées vs terminées (14 j)</h3>${lineChart([createdSeries, completedSeries], { height: 240 })}</section>
    </div>

    <div class="grid-2">
      <section class="card"><h3>Répartition par projet</h3>${tasksByProjectData.length ? donutChart(tasksByProjectData, { centerLabel: String(s.tasks.length), centerSub: 'tâches' }) : `<p class="muted">Aucune tâche.</p>`}</section>
      <section class="card"><h3>Répartition par statut</h3>${donutChart(tasksByStatus.filter((x) => x.value > 0), {})}</section>
    </div>

    <div class="grid-2">
      <section class="card"><h3>Répartition par priorité</h3>${donutChart(tasksByPriority.filter((x) => x.value > 0), {})}</section>
      <section class="card"><h3>Projets par statut</h3>${donutChart(projectsByStatus.filter((x) => x.value > 0), {})}</section>
    </div>

    <div class="grid-2">
      <section class="card"><h3>Régularité des habitudes</h3>${habitRates.length ? barChart(habitRates.sort((a, b) => b.value - a.value).slice(0, 10), { height: 260, color: '#fb923c', valueSuffix: ' %', showValues: true }) : `<p class="muted">Aucune habitude.</p>`}</section>
      <section class="card"><h3>Humeur & énergie (14 j)</h3>${lineChart([moodSeries, energySeries], { height: 240 })}</section>
    </div>

    <div class="grid-2">
      <section class="card"><h3>Temps de focus par jour</h3>${barChart(focusPerDay, { height: 240, color: '#fbbf24', valueSuffix: ' min', labelEvery: days > 31 ? 14 : days > 14 ? 3 : 1 })}</section>
      <section class="card"><h3>Chronique par type</h3>${activityByType.length ? donutChart(activityByType, {}) : `<p class="muted">Aucune activité.</p>`}</section>
    </div>

    <div class="grid-2">
      <section class="card"><h3>Temps par catégorie (saisi)</h3>${manualByCategoryData.length ? barChart(manualByCategoryData, { height: 240, color: '#e879f9', valueSuffix: ' min', showValues: true }) : `<p class="muted">Ajoute des entrées avec durée dans la Chronique.</p>`}</section>
      <section class="card"><h3>Mois courant</h3>${renderMonthHeatmap(s)}</section>
    </div>

    <section class="card"><h3>Activité · 12 dernières semaines</h3>${heatmapHTML(heatValues, 12, today)}</section>
  </div>`;
}

function renderMonthHeatmap(s) {
  const today = todayStr();
  const values = {};
  for (const a of s.activities) { const d = isoDay(a.at); values[d] = (values[d] || 0) + 1; }
  for (const t of s.tasks) { if (t.completedAt) { const d = isoDay(t.completedAt); values[d] = (values[d] || 0) + 1; } }
  return heatmapHTML(values, 5, today);
}

export function mountStats(root, params = {}, query = {}) {
  root.addEventListener('click', (e) => { const btn = e.target.closest('[data-action="set-days"]'); if (btn) { const params2 = new URLSearchParams(); params2.set('days', btn.dataset.days); location.hash = `#/stats?${params2}`; } });
}

export { FR_DAYS, FR_MONTHS_SHORT };

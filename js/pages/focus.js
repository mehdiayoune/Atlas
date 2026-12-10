// pages/focus.js — minuteur Pomodoro + suivi du temps + historique
import { escapeHtml, formatClock, formatMinutes, todayStr, addDays, relativeTime } from '../core.js';
import { getState, addFocusSession, deleteFocusSession, getTask, getProject, setSettings } from '../store.js';
import { icon } from '../icons.js';
import { statCard, progressRing, emptyState, toast } from '../components.js';
import { navigate, refresh } from '../router.js';

const MODES = [
  { key: 'pomodoro', label: 'Pomodoro', minutes: 25, sessionType: 'pomodoro', emoji: '🍅' },
  { key: 'short', label: 'Pause courte', minutes: 5, sessionType: 'short-break', emoji: '☕' },
  { key: 'long', label: 'Pause longue', minutes: 15, sessionType: 'long-break', emoji: '🛋️' },
  { key: 'custom', label: 'Personnalisé', minutes: 30, sessionType: 'custom', emoji: '⏱️' },
];

function modeOf(key) { return MODES.find((m) => m.key === key) || MODES[0]; }

function settings() { return getState().settings || {}; }
function minutesFor(key) {
  const st = settings();
  if (key === 'pomodoro') return clampNum(Number(st.focusMinutes) || 25, 1, 180);
  if (key === 'short') return clampNum(Number(st.focusShortBreakMinutes) || 5, 1, 60);
  if (key === 'long') return clampNum(Number(st.focusLongBreakMinutes) || 15, 1, 120);
  if (key === 'custom') return clampNum(Number(st.focusCustomMinutes) || 30, 1, 180);
  return modeOf(key).minutes;
}
function longBreakEvery() { return clampNum(Number(settings().focusLongBreakEvery) || 4, 1, 12); }

const timer = {
  mode: 'pomodoro',
  total: 25 * 60,
  remaining: 25 * 60,
  running: false,
  interval: null,
  sessionStartedAt: null,
  endAt: null, // chronomètre monotone basé sur Date.now, pas sur le nombre de ticks
  intention: '',
  outcome: '',
  interruptions: [], // [{ id, at, note, kind }]
  taskId: '',
  projectId: '',
  note: '',
  completedCycles: 0,
};

let currentPageRoot = null;
let restoredExpired = null;
let visibilityWired = false;
let persistSoonTimer = null;
const TIMER_KEY = 'atlas-focus-v1';

function persistSoon() { clearTimeout(persistSoonTimer); persistSoonTimer = setTimeout(persistTimer, 400); }

function persistTimer() {
  if (timer.running && timer.endAt) timer.remaining = Math.max(0, Math.ceil((timer.endAt - Date.now()) / 1000));
  try {
    localStorage.setItem(TIMER_KEY, JSON.stringify({
      mode: timer.mode, total: timer.total, remaining: timer.remaining, running: timer.running, endAt: timer.endAt,
      sessionStartedAt: timer.sessionStartedAt?.toISOString?.() || null,
      intention: timer.intention, outcome: timer.outcome, interruptions: timer.interruptions,
      taskId: timer.taskId, projectId: timer.projectId, note: timer.note, completedCycles: timer.completedCycles,
    }));
  } catch { /* noop */ }
}

function restoreTimer() {
  let data = null;
  try { data = JSON.parse(localStorage.getItem(TIMER_KEY) || 'null'); } catch { data = null; }
  if (!data || !MODES.some((m) => m.key === data.mode)) return;
  timer.mode = data.mode;
  timer.total = clampNum(Number(data.total) || minutesFor(data.mode) * 60, 60, 240 * 60);
  timer.remaining = clampNum(Number(data.remaining) || timer.total, 0, timer.total);
  timer.intention = data.intention || '';
  timer.outcome = data.outcome || '';
  timer.interruptions = Array.isArray(data.interruptions) ? data.interruptions : [];
  timer.taskId = data.taskId || '';
  timer.projectId = data.projectId || '';
  timer.note = data.note || '';
  timer.completedCycles = Number(data.completedCycles) || 0;
  timer.sessionStartedAt = data.sessionStartedAt ? new Date(data.sessionStartedAt) : null;
  if (data.running && data.endAt) {
    const endAt = Number(data.endAt);
    const left = Math.max(0, Math.ceil((endAt - Date.now()) / 1000));
    if (left > 0) { timer.endAt = endAt; timer.running = true; timer.remaining = left; }
    else {
      // La session s’est terminée pendant l’absence : on l’enregistrera à la prochaine ouverture de Focus.
      restoredExpired = {
        mode: data.mode, total: timer.total,
        startedAt: timer.sessionStartedAt?.toISOString() || new Date(endAt - timer.total * 1000).toISOString(),
        endedAt: new Date(endAt).toISOString(),
        intention: timer.intention, outcome: timer.outcome, interruptions: [...timer.interruptions],
        taskId: timer.taskId, projectId: timer.projectId, note: timer.note,
      };
      timer.running = false; timer.endAt = null; timer.remaining = timer.total; timer.sessionStartedAt = null;
    }
  }
}

restoreTimer();

function renderTimerDisplay() {
  if (!currentPageRoot) return;
  const display = currentPageRoot.querySelector('.timer-display');
  if (display) display.textContent = formatClock(timer.remaining);
  const pct = timer.total ? ((timer.total - timer.remaining) / timer.total) * 100 : 0;
  const ringFg = currentPageRoot.querySelector('.timer-ring .ring-fg');
  if (ringFg) {
    const r = Number(ringFg.getAttribute('r')) || 90;
    const c = 2 * Math.PI * r;
    ringFg.setAttribute('stroke-dashoffset', String(c - (pct / 100) * c));
  }
  const stateEl = currentPageRoot.querySelector('.timer-state');
  if (stateEl) stateEl.textContent = timer.running ? 'En cours…' : timer.remaining === timer.total ? 'Prêt' : 'En pause';
}

function tick() {
  if (!timer.running) return;
  timer.remaining = Math.max(0, Math.ceil(((timer.endAt || Date.now()) - Date.now()) / 1000));
  if (timer.remaining === 0) { finish(); return; }
  renderTimerDisplay();
}

function start() {
  if (timer.running) return;
  if (timer.remaining === timer.total || !timer.sessionStartedAt) timer.sessionStartedAt = new Date();
  timer.endAt = Date.now() + timer.remaining * 1000;
  timer.running = true;
  clearInterval(timer.interval);
  timer.interval = setInterval(tick, 250);
  persistTimer();
  renderTimerDisplay(); renderFocusContent();
}

function pause() {
  if (timer.running && timer.endAt) timer.remaining = Math.max(0, Math.ceil((timer.endAt - Date.now()) / 1000));
  timer.running = false; timer.endAt = null; clearInterval(timer.interval); persistTimer(); renderTimerDisplay(); renderFocusContent();
}

function recordAbandonedSession() {
  if (!timer.sessionStartedAt || timer.remaining >= timer.total) return;
  const elapsedSec = Math.max(0, timer.total - timer.remaining); if (elapsedSec <= 0) return; const mode = modeOf(timer.mode); const minutes = Math.round((elapsedSec / 60) * 10) / 10;
  addFocusSession({ startedAt: timer.sessionStartedAt.toISOString(), endedAt: new Date().toISOString(), durationMinutes: minutes, actualDurationMinutes: minutes, intendedDurationMinutes: Math.round(timer.total / 60), type: mode.sessionType, status: 'abandoned', taskId: timer.taskId || '', projectId: timer.projectId || '', note: timer.note || '', intention: timer.intention || '', outcome: timer.outcome || '', interruptions: [...timer.interruptions] });
}

function resetTimer() {
  recordAbandonedSession(); timer.running = false; clearInterval(timer.interval); timer.endAt = null;
  timer.remaining = timer.total; timer.sessionStartedAt = null; timer.interruptions = []; // pas d’outcome auto-supprimé si on revient ; on le vide après capture ? non, on le vide pour la prochaine session
  timer.outcome = '';
  persistTimer();
  renderTimerDisplay(); renderFocusContent();
}

function finish(status = 'completed') {
  const wasRunning = timer.running || timer.remaining < timer.total; const abandoned = status === 'abandoned';
  timer.running = false; clearInterval(timer.interval); timer.endAt = null;
  const startedAt = timer.sessionStartedAt || new Date(Date.now() - timer.total * 1000);
  const endedAt = new Date();
  // durée réellement écoulée (si fini naturellement, = total ; si incomplet, partiel honnête)
  const elapsedSec = Math.max(0, timer.total - timer.remaining);
  const durationMinutes = abandoned ? Math.round((elapsedSec / 60) * 10) / 10 : Math.max(1, Math.round((elapsedSec || timer.total) / 60));
  let nextMode = null;
  let autoStartNext = false;
  if (wasRunning && elapsedSec > 0) {
    const mode = modeOf(timer.mode);
    addFocusSession({
      startedAt: startedAt.toISOString(), endedAt: endedAt.toISOString(), durationMinutes,
      actualDurationMinutes: durationMinutes, intendedDurationMinutes: Math.round(timer.total / 60), type: mode.sessionType, status: abandoned ? 'abandoned' : 'completed',
      taskId: timer.taskId || '', projectId: timer.projectId || '', note: timer.note || '', intention: timer.intention || '', outcome: timer.outcome || '', interruptions: [...timer.interruptions],
    });
    if (!abandoned) {
      playChime();
      if (mode.key === 'pomodoro') {
        timer.completedCycles++;
        toast(`Pomodoro terminé ! ${durationMinutes} min`, 'success');
        const next = timer.completedCycles % longBreakEvery() === 0 ? 'long' : 'short'; nextMode = next; autoStartNext = !!settings().focusAutoStartBreak;
        notify('Pomodoro terminé', next === 'long' ? 'Pause longue conseillée.' : 'Pause courte conseillée.');
      } else { toast('Pause terminée', 'success'); notify('Pause terminée', 'Prêt pour une nouvelle session ?'); nextMode = 'pomodoro'; autoStartNext = !!settings().focusAutoStartPomodoro; }
    }
  }
  timer.remaining = timer.total; timer.sessionStartedAt = null; timer.interruptions = []; timer.outcome = '';
  if (nextMode) {
    // Toujours sélectionner la suite (pause après un pomodoro, focus après une pause),
    // même si le démarrage automatique est désactivé.
    setMode(nextMode);
    if (autoStartNext) start();
  } else { renderFocusContent(); }
}

function playChime() {
  if (settings().focusSound === false) return;
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    // deux notes douces, courtes, sans alarme agressive
    [[523.25, 0], [659.25, .12]].forEach(([freq, offset]) => {
      const osc = ctx.createOscillator(); const gain = ctx.createGain();
      osc.type = 'sine'; osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, now + offset);
      gain.gain.exponentialRampToValueAtTime(0.12, now + offset + .02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + offset + .22);
      osc.connect(gain); gain.connect(ctx.destination);
      osc.start(now + offset); osc.stop(now + offset + .24);
    });
    setTimeout(() => ctx.close(), 600);
  } catch { /* audio indisponible */ }
}

function notify(title, body) {
  if (!settings().focusNotifications) return;
  try { if (window.Notification?.permission === 'granted') new Notification(title, { body, silent: !!settings().focusSound === false }); } catch { /* noop */ }
}

function skip() { // incomplète honnête, pas comptée comme Pomodoro terminé
  if (timer.remaining < timer.total && timer.remaining > 0) finish('abandoned');
  else resetTimer();
}

function setMode(key, minutes = null) {
  pause(); // stoppe proprement ; pas de session incomplète enregistrée au changement de mode
  timer.mode = key;
  const mins = minutes != null ? clampNum(minutes, 1, 240) : minutesFor(key);
  timer.total = mins * 60; timer.remaining = timer.total; timer.sessionStartedAt = null;
  persistTimer();
  renderFocusContent();
}

function renderFocusContent() { refresh(); }

function sessionStats() {
  const s = getState(); const today = todayStr();
  const focusSessions = s.focusSessions.filter((f) => !['short-break', 'long-break'].includes(f.type) && f.status !== 'abandoned');
  const todayMinutes = focusSessions.filter((f) => todayStr(new Date(f.startedAt)) === today).reduce((a, f) => a + (Number(f.durationMinutes) || 0), 0);
  const weekStart = addDays(today, -6);
  const weekMinutes = focusSessions.filter((f) => todayStr(new Date(f.startedAt)) >= weekStart).reduce((a, f) => a + (Number(f.durationMinutes) || 0), 0);
  const pomodoroCount = s.focusSessions.filter((f) => f.type === 'pomodoro' && f.status !== 'abandoned').length;
  const todayPomodoros = s.focusSessions.filter((f) => f.type === 'pomodoro' && f.status !== 'abandoned' && todayStr(new Date(f.startedAt)) === today).length;
  return { todayMinutes, weekMinutes, pomodoroCount, todayPomodoros };
}

export function renderFocus(params = {}, query = {}) {
  const s = getState();
  const projects = s.projects.filter((p) => p.status !== 'archived');
  const openTasks = s.tasks.filter((t) => t.status !== 'done');
  const mode = modeOf(timer.mode);
  const pct = timer.total ? ((timer.total - timer.remaining) / timer.total) * 100 : 0;
  const size = 240; const stroke = 12; const r = (size - stroke) / 2; const c = 2 * Math.PI * r;
  const stats = sessionStats();

  // appliquer ?task= & project=
  if (query.task && !timer.taskId) timer.taskId = query.task;
  if (query.project && !timer.projectId) timer.projectId = query.project;
  const selectedTask = timer.taskId ? getTask(timer.taskId) : null;
  if (selectedTask && !timer.projectId && selectedTask.projectId) timer.projectId = selectedTask.projectId;

  const recentSessions = [...s.focusSessions].sort((a, b) => (b.startedAt || '').localeCompare(a.startedAt || '')).slice(0, 15);

  return `
  <div class="page focus-page">
    <div class="grid-2 focus-grid">
      <section class="card focus-timer-card">
        <label class="field focus-intention"><span class="field-label">Intention de session</span><input class="input" id="focus-intention" placeholder="Par la fin, j’aurai…" value="${escapeHtml(timer.intention || '')}"></label>
        <div class="mode-tabs">
          ${MODES.map((m) => `<button class="mode-tab ${timer.mode === m.key ? 'active' : ''}" data-action="set-mode" data-mode="${m.key}">${m.emoji} ${m.label}</button>`).join('')}
        </div>

        ${timer.mode === 'custom' ? `
          <div class="custom-duration"><input class="input" type="number" id="custom-minutes" min="1" max="180" value="${Math.round(timer.total / 60)}" aria-label="Durée personnalisée en minutes"> <span>minutes</span> <button class="btn btn-sm" data-action="apply-custom">OK</button></div>` : ''}

        <details class="focus-settings">
          <summary>Réglages Pomodoro</summary>
          <div class="form-row">
            <label class="field"><span class="field-label">Focus (min)</span><input class="input" type="number" id="focus-minutes" min="1" max="180" value="${Number(s.settings.focusMinutes) || 25}"></label>
            <label class="field"><span class="field-label">Pause courte (min)</span><input class="input" type="number" id="focus-short" min="1" max="60" value="${Number(s.settings.focusShortBreakMinutes) || 5}"></label>
          </div>
          <div class="form-row">
            <label class="field"><span class="field-label">Pause longue (min)</span><input class="input" type="number" id="focus-long" min="1" max="120" value="${Number(s.settings.focusLongBreakMinutes) || 15}"></label>
            <label class="field"><span class="field-label">Pause longue tous les</span><input class="input" type="number" id="focus-long-every" min="1" max="12" value="${Number(s.settings.focusLongBreakEvery) || 4}"></label>
          </div>
          <label class="checkbox-field"><input type="checkbox" id="focus-sound" ${s.settings.focusSound !== false ? 'checked' : ''}> Son doux à la fin</label>
          <label class="checkbox-field"><input type="checkbox" id="focus-notifications" ${s.settings.focusNotifications ? 'checked' : ''}> Notifications système</label>
          <label class="checkbox-field"><input type="checkbox" id="focus-auto-break" ${s.settings.focusAutoStartBreak !== false ? 'checked' : ''}> Démarrer la pause automatiquement</label>
          <label class="checkbox-field"><input type="checkbox" id="focus-auto-pomodoro" ${s.settings.focusAutoStartPomodoro ? 'checked' : ''}> Relancer le focus automatiquement après la pause</label>
        </details>

        <div class="timer-ring" style="width:${size}px;height:${size}px;margin:24px auto">
          <svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" class="timer-svg" aria-hidden="true">
            <circle class="ring-bg" cx="${size / 2}" cy="${size / 2}" r="${r}" stroke-width="${stroke}" fill="none"/>
            <circle class="ring-fg" cx="${size / 2}" cy="${size / 2}" r="${r}" stroke-width="${stroke}" fill="none" stroke="var(--accent)" stroke-linecap="round"
              stroke-dasharray="${c}" stroke-dashoffset="${c - (pct / 100) * c}" transform="rotate(-90 ${size / 2} ${size / 2})"/>
          </svg>
          <div class="timer-center">
            <span class="timer-display" aria-label="Temps restant">${formatClock(timer.remaining)}</span>
            <span class="timer-state muted small" aria-live="polite">${timer.running ? 'En cours…' : timer.remaining === timer.total ? 'Prêt' : 'En pause'}</span>
            <span class="timer-mode-label muted small">${mode.emoji} ${mode.label}</span>
          </div>
        </div>

        <div class="timer-controls">
          <button class="btn btn-ghost" data-action="reset" title="Réinitialiser">${icon('reset')}</button>
          ${timer.running
            ? `<button class="btn btn-primary btn-lg" data-action="pause">${icon('pause')} Pause</button>`
            : `<button class="btn btn-primary btn-lg" data-action="start">${icon('play')} ${timer.remaining < timer.total ? 'Reprendre' : 'Démarrer'}</button>`}
          <button class="btn btn-ghost" data-action="skip" title="Passer">${icon('skip-forward')}</button>
        </div>

        <div class="timer-cycles">Pomodoros du jour : <strong>${stats.todayPomodoros}</strong>${timer.completedCycles ? ` · ${timer.completedCycles} cette session` : ''}</div>

        <label class="field focus-outcome"><span class="field-label">Résultat / revue (3 min)</span><input class="input" id="focus-outcome" placeholder="Qu’ai-je fini ? Quelle est la prochaine action ?" value="${escapeHtml(timer.outcome || '')}"></label>
        <div class="focus-interruptions">
          <div class="section-header"><h4>Interruptions <span class="muted">${timer.interruptions.length}</span></h4><button class="btn btn-sm btn-ghost" type="button" data-action="fullscreen">Plein écran</button></div>
          <div class="form-row"><input class="input" id="focus-interruption" placeholder="Capturer une interruption…" aria-label="Décrire l’interruption"><select class="input" id="focus-interruption-kind" aria-label="Type d’interruption"><option value="internal">Interne</option><option value="external">Externe</option></select><button class="btn btn-sm" type="button" data-action="add-interruption">Capturer</button></div>
          ${timer.interruptions.length ? `<ul class="interruption-list">${timer.interruptions.map((x) => `<li><span>${x.kind === 'external' ? '👥' : '💭'}</span> ${escapeHtml(x.note)}</li>`).join('')}</ul>` : ''}
        </div>
      </section>

      <div>
        <section class="card">
          <h3>Session</h3>
          <label class="field"><span class="field-label">Tâche liée</span>
            <select class="input" id="focus-task"><option value="">Aucune tâche</option>${openTasks.map((t) => `<option value="${t.id}" ${timer.taskId === t.id ? 'selected' : ''}>${escapeHtml(t.title)}</option>`).join('')}</select></label>
          <label class="field"><span class="field-label">Projet</span>
            <select class="input" id="focus-project"><option value="">Aucun projet</option>${projects.map((p) => `<option value="${p.id}" ${timer.projectId === p.id ? 'selected' : ''}>${escapeHtml((p.emoji || '📁') + ' ' + p.name)}</option>`).join('')}</select></label>
          <label class="field"><span class="field-label">Note</span><input class="input" id="focus-note" placeholder="Sur quoi tu te concentres ?" value="${escapeHtml(timer.note || '')}"></label>
          <p class="muted small">${selectedTask ? `Tâche : ${escapeHtml(selectedTask.title)}` : 'Choisis une tâche pour attribuer le temps.'}</p>
        </section>

        <div class="stat-grid small" style="margin-top:16px">
          ${statCard('Aujourd’hui', formatMinutes(stats.todayMinutes), 'focus', 'focus', '#fbbf24')}
          ${statCard('Cette semaine', formatMinutes(stats.weekMinutes), '', 'calendar', '#60a5fa')}
          ${statCard('Pomodoros', stats.pomodoroCount, 'au total', 'flame', '#f472b6')}
        </div>
      </div>
    </div>

    <section class="card" style="margin-top:16px">
      <div class="section-header"><h3>Historique</h3><p class="muted small">${s.focusSessions.length} session${s.focusSessions.length > 1 ? 's' : ''}</p></div>
      ${recentSessions.length ? `<ul class="session-list">${recentSessions.map((f) => {
        const task = f.taskId ? getTask(f.taskId) : null;
        const project = f.projectId ? getProject(f.projectId) : null;
        const typeLabels = { pomodoro: '🍅 Pomodoro', 'short-break': '☕ Pause courte', 'long-break': '🛋️ Pause longue', custom: '⏱️ Personnalisé', stopwatch: '⏱️ Chrono' };
        return `
          <li class="session-item">
            <span class="session-type">${typeLabels[f.type] || 'Session'}</span>
            ${f.status === 'abandoned' ? `<span class="chip">Incomplète</span>` : ''}
            <span class="session-duration">${formatMinutes(f.durationMinutes)}</span>
            ${f.intention ? `<span class="muted small">${escapeHtml(truncateStr(f.intention, 35))}</span>` : ''}
            ${f.outcome ? `<span class="muted small">→ ${escapeHtml(truncateStr(f.outcome, 35))}</span>` : ''}
            ${(f.interruptions || []).length ? `<span class="chip">${f.interruptions.length} interruption${f.interruptions.length > 1 ? 's' : ''}</span>` : ''}
            ${task ? `<a class="chip" href="#/tasks/${task.id}">${escapeHtml(truncateStr(task.title, 30))}</a>` : ''}
            ${project ? `<span class="chip chip-project" style="--chip-color:${project.color}">${escapeHtml(project.name)}</span>` : ''}
            <span class="muted small">${relativeTime(f.startedAt)}</span>
            <button class="icon-btn" data-action="delete-session" data-id="${f.id}" aria-label="Supprimer">${icon('trash')}</button>
          </li>`;
      }).join('')}</ul>` : emptyState('focus', 'Aucune session', 'Lance ton premier Pomodoro !')}
    </section>
  </div>`;
}

function truncateStr(s, n) { const str = String(s || ''); return str.length > n ? str.slice(0, n - 1) + '…' : str; }

export function mountFocus(root, params = {}, query = {}) {
  currentPageRoot = root.querySelector('.focus-page') || root;
  if (restoredExpired) {
    const expired = restoredExpired;
    restoredExpired = null;
    timer.completedCycles += 1;
    timer.mode = timer.completedCycles % longBreakEvery() === 0 ? 'long' : 'short';
    timer.total = minutesFor(timer.mode) * 60;
    timer.remaining = timer.total;
    const minutes = Math.max(1, Math.round(expired.total / 60));
    addFocusSession({
      startedAt: expired.startedAt, endedAt: expired.endedAt, durationMinutes: minutes,
      actualDurationMinutes: minutes, intendedDurationMinutes: minutes, type: modeOf(expired.mode).sessionType, status: 'completed',
      taskId: expired.taskId, projectId: expired.projectId, note: expired.note, intention: expired.intention, outcome: expired.outcome, interruptions: expired.interruptions,
    });
    persistTimer();
    setTimeout(() => toast('Session terminée pendant ton absence : enregistrée.', 'success'), 120);
    return; // addFocusSession a déjà relancé le rendu
  }
  if (timer.running && !timer.interval) timer.interval = setInterval(tick, 250);
  if (!visibilityWired) {
    visibilityWired = true;
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') persistTimer(); });
  }
  // synchroniser la durée du mode si le timer est intact
  if (!timer.running && !timer.sessionStartedAt && timer.remaining === timer.total) {
    const expected = minutesFor(timer.mode) * 60;
    if (timer.total !== expected) { timer.total = expected; timer.remaining = expected; }
  }
  // render() a re-rendu le DOM ; re-injecter les valeurs timer dans les champs session
  renderTimerDisplay();

  root.querySelector('#focus-task')?.addEventListener('change', (e) => { timer.taskId = e.target.value; const t = e.target.value ? getTask(e.target.value) : null; if (t?.projectId) { timer.projectId = t.projectId; const ps = root.querySelector('#focus-project'); if (ps) ps.value = t.projectId; } persistSoon(); });
  root.querySelector('#focus-project')?.addEventListener('change', (e) => { timer.projectId = e.target.value; persistSoon(); });
  root.querySelector('#focus-note')?.addEventListener('input', (e) => { timer.note = e.target.value; persistSoon(); });
  root.querySelector('#focus-intention')?.addEventListener('input', (e) => { timer.intention = e.target.value; persistSoon(); });
  root.querySelector('#focus-outcome')?.addEventListener('input', (e) => { timer.outcome = e.target.value; persistSoon(); });

  // Réglages Pomodoro persistants
  function bindNumber(selector, key, min, max, onChange = null) {
    root.querySelector(selector)?.addEventListener('change', (e) => {
      const v = clampNum(Number(e.target.value) || min, min, max);
      e.target.value = v;
      setSettings({ [key]: v });
      if (onChange) onChange(v);
      else if (!timer.running) setMode(timer.mode);
    });
  }
  bindNumber('#focus-minutes', 'focusMinutes', 1, 180, () => { if (timer.mode === 'pomodoro' && !timer.running) setMode('pomodoro'); });
  bindNumber('#focus-short', 'focusShortBreakMinutes', 1, 60, () => { if (timer.mode === 'short' && !timer.running) setMode('short'); });
  bindNumber('#focus-long', 'focusLongBreakMinutes', 1, 120, () => { if (timer.mode === 'long' && !timer.running) setMode('long'); });
  bindNumber('#focus-long-every', 'focusLongBreakEvery', 1, 12);
  root.querySelector('#focus-sound')?.addEventListener('change', (e) => setSettings({ focusSound: e.target.checked }));
  root.querySelector('#focus-auto-break')?.addEventListener('change', (e) => setSettings({ focusAutoStartBreak: e.target.checked }));
  root.querySelector('#focus-auto-pomodoro')?.addEventListener('change', (e) => setSettings({ focusAutoStartPomodoro: e.target.checked }));
  root.querySelector('#focus-notifications')?.addEventListener('change', async (e) => {
    if (e.target.checked && window.Notification?.permission === 'default') {
      const perm = await Notification.requestPermission();
      if (perm !== 'granted') { e.target.checked = false; toast('Notifications non autorisées', 'warning'); setSettings({ focusNotifications: false }); return; }
    }
    if (e.target.checked && window.Notification?.permission === 'denied') { e.target.checked = false; toast('Notifications bloquées par le navigateur', 'warning'); setSettings({ focusNotifications: false }); return; }
    setSettings({ focusNotifications: e.target.checked });
  });

  root.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-action]');
    if (!btn) return;
    const action = btn.dataset.action;
    if (action === 'start') start();
    else if (action === 'pause') pause();
    else if (action === 'reset') resetTimer();
    else if (action === 'skip') skip();
    else if (action === 'add-interruption') { const input = root.querySelector('#focus-interruption'); const kind = root.querySelector('#focus-interruption-kind')?.value || 'internal'; const note = (input?.value || '').trim(); if (note) { timer.interruptions.push({ id: `int_${Date.now().toString(36)}`, at: new Date().toISOString(), note, kind }); if (input) input.value = ''; persistTimer(); renderFocusContent(); } }
    else if (action === 'fullscreen') {
      // Cibler un conteneur stable : #content est remplacé à chaque rendu, ce qui annulait le plein écran.
      const target = document.querySelector('.main') || root;
      if (document.fullscreenElement) document.exitFullscreen?.();
      else target?.requestFullscreen?.();
    }
    else if (action === 'set-mode') { setMode(btn.dataset.mode); }
    else if (action === 'apply-custom') { const v = clampNum(Number(root.querySelector('#custom-minutes')?.value) || 30, 1, 180); setSettings({ focusCustomMinutes: v }); setMode('custom', v); }
    else if (action === 'delete-session') deleteFocusSession(btn.dataset.id);
  });
}

function clampNum(v, min, max) { return Math.max(min, Math.min(max, v)); }

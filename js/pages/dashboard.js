// pages/dashboard.js — accueil : tableau de bord complet
import {
  escapeHtml, todayStr, formatDateFr, formatDateShortFr, addDays, FR_DAYS, relativeTime, formatMinutes, plural, downloadFile,
} from '../core.js';
import {
  getState, habitStreak, isScheduled, isHabitDone, habitDayCount, projectProgress, overdueTasks,
  PRIORITIES, PROJECT_STATUSES, projectStatusOf, setTaskStatus, toggleHabitDay, ACTIVITY_TYPES, toggleTask, createTask, setSettings, undoLast, upsertJournal, deleteTask, exportJSON,
} from '../store.js';
import { icon } from '../icons.js';
import { statCard, progressBar, progressRing, emptyState, renderTags, toastUndo, openModal, celebrate, confirmDialog, toast } from '../components.js';
import { renderTaskCard, renderTaskLine } from '../taskCard.js';
import { barChart, heatmapHTML } from '../charts.js';
import { navigate } from '../router.js';
import { loadSampleData } from '../seed.js';
import { parseQuickTask } from '../quickParse.js';
import { renderBriefingStrip } from '../briefing.js';
import { openTour } from '../tour.js';
import { expandEventDates } from '../events.js';
import { getSession } from '../account.js';

function renderBackupNudge(s, today) {
  if (getSession()?.token) return '';
  const last = String(s.settings.lastBackupAt || '').slice(0, 10);
  if (last && last >= addDays(today, -7)) return '';
  return `<p class="backup-nudge">Sans compte, tes données restent dans ce navigateur. <a href="#/settings">Crée un compte ou exporte une sauvegarde</a>.</p>`;
}

function renderDailyCommitment(s, { top3 = [], fresh = false } = {}) {
  const today = todayStr();
  const commitment = s.settings.commitment && s.settings.commitment.date === today ? s.tasks.find((t) => t.id === s.settings.commitment.taskId) : null;
  if (commitment) {
    const done = commitment.status === 'done';
    return `<div class="simple-next-step daily-commitment ${done ? 'is-done' : ''}">
      <p class="commitment-label">${done ? 'Tenue aujourd’hui' : 'Ta chose du jour'}</p>
      <strong>${escapeHtml(commitment.title || 'Sans titre')}</strong>
      <p>${done ? 'Tu peux en choisir une autre, ou t’arrêter là.' : 'Une seule. Le reste peut attendre.'}</p>
      <div class="commitment-actions">
        ${done ? `<button class="btn btn-ghost btn-sm" type="button" data-action="commitment-clear">Choisir une autre</button>`
          : `<button class="btn btn-primary btn-sm" type="button" data-action="commitment-done" data-id="${commitment.id}">Terminer</button>
             <a class="btn btn-ghost btn-sm" href="#/focus?task=${commitment.id}">Focus 25 min</a>
             <button class="btn btn-ghost btn-sm" type="button" data-action="commitment-clear">Changer</button>`}
      </div>
    </div>`;
  }
  const candidate = top3[0];
  if (candidate) return `<div class="simple-next-step daily-commitment">
    <p class="commitment-label">Commence par une chose</p>
    <strong>${escapeHtml(candidate.title || 'Sans titre')}</strong>
    <p>Tu t’engages sur celle-ci pour aujourd’hui ?</p>
    <div class="commitment-actions">
      <button class="btn btn-primary btn-sm" type="button" data-action="commit-task" data-id="${candidate.id}">C’est parti</button>
      <a class="btn btn-ghost btn-sm" href="#/tasks">Choisir une autre</a>
    </div>
  </div>`;
  if (fresh) return `<div class="simple-next-step daily-commitment">
    <p class="commitment-label">Pour commencer</p>
    <strong>Écris une première action</strong>
    <p>Un verbe et un résultat suffisent.</p>
    <div class="commitment-actions"><button class="btn btn-primary btn-sm" type="button" data-action="open-guided-start">Parcours guidé</button></div>
  </div>`;
  return `<div class="simple-next-step daily-commitment"><strong>Rien n’est obligatoire</strong><p>Rien ne reste ? Tu peux choisir une idée « Un jour » ou souffler.</p><a class="btn btn-ghost btn-sm" href="#/tasks?view=someday">Voir les idées</a></div>`;
}

function renderCapturePreview(raw, projects = getState().projects) {
  const value = String(raw || ''); if (!value.trim()) return `<span class="muted small">Pendant la saisie, Atlas montre ici ce qu’il a compris. Rien n’est ajouté avant ton clic.</span>`;
  const p = parseQuickTask(value, projects || []); const chips = [];
  if (p.priority) { const prio = PRIORITIES.find((x) => x.value === p.priority); chips.push(`<span class="chip">${prio?.emoji || ''} ${escapeHtml(prio?.label || p.priority)}</span>`); }
  if (p.scheduledDate) chips.push(`<span class="chip">📅 ${escapeHtml(formatDateShortFr(p.scheduledDate))}</span>`); if (p.dueDate) chips.push(`<span class="chip">🏁 ${escapeHtml(formatDateShortFr(p.dueDate))}</span>`);
  if (p.someday) chips.push(`<span class="chip">Un jour</span>`); if (p.estimatedMinutes) chips.push(`<span class="chip">⏱️ ${p.estimatedMinutes} min</span>`); if (p.repeat) chips.push(`<span class="chip">🔁 ${escapeHtml(p.repeat)}</span>`);
  if (p.projectId) { const project = (projects || []).find((x) => x.id === p.projectId); if (project) chips.push(`<span class="chip chip-project">📁 ${escapeHtml(project.name)}</span>`); }
  for (const tag of (p.tags || [])) chips.push(`<span class="tag-chip">#${escapeHtml(tag)}</span>`);
  return `<strong class="capture-preview-title">${escapeHtml(p.title || '…')}</strong><span class="chip-row capture-preview-chips">${chips.join('')}</span><span class="muted small">Clique Ajouter pour créer ; tu pourras modifier ensuite.</span>`;
}

export function openGuidedStart() {
  const totalSteps = 4;
  let step = 0;
  let data = { title: '', result: '', when: '', duration: '', };
  let panel = null;

  function updateDraft() {
    if (!panel) return;
    // Les étapes ne contiennent pas tous les champs : ne jamais effacer ce qui a déjà été saisi.
    const read = (name, fallback) => { const field = panel.querySelector(`[name="${name}"]`); return field ? field.value : fallback; };
    data = { title: read('title', data.title), result: read('result', data.result), when: read('when', data.when), duration: read('duration', data.duration), };
  }

  function renderStep() {
    if (!panel) return;
    const progress = `<p class="guided-progress" aria-live="polite">Étape ${step + 1} sur ${totalSteps}</p>`;
    const nav = `
      <div class="guided-actions">
        <button type="button" class="btn btn-ghost btn-sm" data-guide="skip">Passer</button>
        <span class="guided-actions-spacer"></span>
        ${step > 0 ? `<button type="button" class="btn btn-ghost btn-sm" data-guide="prev">Retour</button>` : ''}
        ${step < totalSteps - 1 ? `<button type="button" class="btn btn-primary btn-sm" data-guide="next">Suivant</button>` : `<button type="button" class="btn btn-primary btn-sm" data-guide="create">Ajouter + commencer</button>`}
      </div>`;
    let body = '';

    if (step === 0) {
      body = `
        <section class="guided-step" aria-labelledby="guided-step-title">
          <h4 id="guided-step-title">1. Écris une action concrète</h4>
          <p class="muted small">Une action, pas un vague sujet. Mieux : <strong>verbe + résultat</strong>. Tu n’as pas besoin de remplir les autres étapes parfaitement.</p>
          <label class="field"><span class="field-label">Que faut-il faire ?</span><input class="input" name="title" required placeholder="Ex. Appeler Paul pour confirmer le rendez-vous" value="${escapeHtml(data.title)}"></label>
          <div class="guided-example"><strong>Exemples</strong><span>Réviser les cours de BD demain</span><span>Envoyer le devis à Paul p2 15m</span><span>Ranger la chambre aujourd’hui</span></div>
        </section>`;
    } else if (step === 1) {
      body = `
        <section class="guided-step" aria-labelledby="guided-step-title">
          <h4 id="guided-step-title">2. Clarifie le résultat</h4>
          <p class="muted small">Comment sais-tu que c’est terminé ? Une phrase suffit. Si c’est trop gros, choisis plutôt la <strong>prochaine action</strong> faisable.</p>
          <label class="field"><span class="field-label">Résultat attendu <span class="muted">(facultatif)</span></span><textarea class="input" name="result" rows="3" placeholder="Ex. Paul a confirmé 14 h mardi ; je peux soumettre le devis ; la chambre est rangée.">${escapeHtml(data.result)}</textarea></label>
          <p class="muted small">Tu pourras modifier, ajouter des sous-tâches ou découper après.</p>
        </section>`;
    } else if (step === 2) {
      body = `
        <section class="guided-step" aria-labelledby="guided-step-title">
          <h4 id="guided-step-title">3. Choisis quand + combien</h4>
          <p class="muted small">Tu peux laisser « Pas de date ». Ajouter une date ou une durée ne rend rien obligatoire ; ça t’aide juste à choisir.</p>
          <div class="form-row">
            <label class="field"><span class="field-label">Quand ?</span><select class="input" name="when">
              <option value="" ${data.when === '' ? 'selected' : ''}>Pas de date</option>
              <option value="today" ${data.when === 'today' ? 'selected' : ''}>Aujourd’hui</option>
              <option value="tomorrow" ${data.when === 'tomorrow' ? 'selected' : ''}>Demain</option>
              <option value="week" ${data.when === 'week' ? 'selected' : ''}>Dans une semaine</option>
              <option value="someday" ${data.when === 'someday' ? 'selected' : ''}>Un jour</option>
            </select></label>
            <label class="field"><span class="field-label">Durée</span><select class="input" name="duration">
              <option value="" ${data.duration === '' ? 'selected' : ''}>Inconnue</option>
              <option value="15" ${data.duration === '15' ? 'selected' : ''}>15 min</option>
              <option value="30" ${data.duration === '30' ? 'selected' : ''}>30 min</option>
              <option value="60" ${data.duration === '60' ? 'selected' : ''}>1 h</option>
            </select></label>
          </div>
        </section>`;
    } else {
      const whenLabels = { '': 'Pas de date', today: 'Aujourd’hui', tomorrow: 'Demain', week: 'Dans une semaine', someday: 'Un jour' };
      const parsed = parseQuickTask(data.title || '', getState().projects); const today = todayStr();
      const scheduledDate = parsed.scheduledDate || (data.when === 'today' ? today : data.when === 'tomorrow' ? addDays(today, 1) : data.when === 'week' ? addDays(today, 7) : '');
      const whenText = parsed.someday || data.when === 'someday' ? 'Un jour' : scheduledDate ? formatDateShortFr(scheduledDate) : (whenLabels[data.when] || 'Pas de date');
      const durationMinutes = parsed.estimatedMinutes || Number(data.duration) || 0; const durationText = durationMinutes ? `${durationMinutes} min` : 'Durée inconnue';
      body = `
        <section class="guided-step" aria-labelledby="guided-step-title">
          <h4 id="guided-step-title">4. Vérifie + commence par une seule</h4>
          <p class="muted small">C’est suffisant. Tu pourras revenir en arrière ou modifier.</p>
          <div class="guided-preview">${renderCapturePreview(data.title, getState().projects)}</div>
          <ul class="guided-review">
            <li><strong>Résultat</strong><span>${escapeHtml(data.result || 'À préciser plus tard')}</span></li>
            <li><strong>Quand</strong><span>${escapeHtml(whenText)}</span></li>
            <li><strong>Durée</strong><span>${escapeHtml(durationText)}</span></li>
          </ul>
          <p class="muted small">Une fois ajoutée, choisis juste cette prochaine action. Les autres peuvent attendre.</p>
        </section>`;
    }

    panel.innerHTML = `${progress}<form id="guided-start-form">${body}${nav}</form>`;
    const form = panel.querySelector('#guided-start-form');
    form?.addEventListener('submit', (e) => { e.preventDefault(); advance(); });
    panel.querySelectorAll('[data-guide]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const action = btn.dataset.guide;
        if (action === 'skip') { close(); return; }
        updateDraft();
        if (action === 'prev') { step = Math.max(0, step - 1); renderStep(); return; }
        if (action === 'next') { advance(); return; }
        if (action === 'create') { createFromGuide(); return; }
      });
    });
  }

  function advance() {
    updateDraft();
    if (step === totalSteps - 1) { createFromGuide(); return; }
    if (step === 0 && !data.title.trim()) { panel?.querySelector('[name="title"]')?.focus(); return; }
    step++; renderStep();
  }

  function createFromGuide() {
    updateDraft(); const rawTitle = data.title.trim(); if (!rawTitle) { step = 0; renderStep(); panel?.querySelector('[name="title"]')?.focus(); return; }
    const parsed = parseQuickTask(rawTitle, getState().projects); const today = todayStr();
    const scheduledDate = data.when === 'today' ? today : data.when === 'tomorrow' ? addDays(today, 1) : data.when === 'week' ? addDays(today, 7) : '';
    const created = createTask({
      ...parsed,
      title: parsed.title || rawTitle,
      description: data.result ? `Résultat attendu : ${data.result}` : '',
      scheduledDate: parsed.scheduledDate || scheduledDate,
      someday: parsed.someday || data.when === 'someday',
      estimatedMinutes: parsed.estimatedMinutes || Number(data.duration) || 0,
    });
    close(); toastUndo(`Action ajoutée : ${created.title || 'sans titre'}`, () => deleteTask(created.id), 6000); navigate(`/tasks/${created.id}`);
  }

  const { close, el } = openModal(`<div id="guided-start-panel"></div>`, { title: 'Parcours guidé', className: 'modal-md guided-start-modal' });
  panel = el.querySelector('#guided-start-panel'); renderStep(); return { close, el };
}

export function openDailyRitual() {
  const totalSteps = 3; const today = todayStr(); let step = 0; let panel = null; let close = () => {};
  const existingJournal = getState().journal.find((j) => j.date === today);
  const firstOpen = getState().tasks.filter((t) => t.status !== 'done').sort((a, b) => ((a.scheduledDate || a.dueDate || '9999').localeCompare(b.scheduledDate || b.dueDate || '9999')))[0];
  let data = { intention: existingJournal?.title || '', oneThing: firstOpen?.title || '', outcome: '', next: '', };

  function updateDraft() {
    if (!panel) return;
    const read = (name, fallback) => { const field = panel.querySelector(`[name="${name}"]`); return field ? field.value : fallback; };
    data = { intention: read('intention', data.intention), oneThing: read('oneThing', data.oneThing), outcome: read('outcome', data.outcome), next: read('next', data.next), };
  }

  function renderStep() {
    if (!panel) return;
    const progress = `<p class="guided-progress">Étape ${step + 1} sur ${totalSteps}</p>`; let body = '';
    if (step === 0) {
      body = `
        <section class="guided-step" aria-labelledby="daily-step-title"><h4 id="daily-step-title">1. Intention + une action</h4><p class="muted small">3 minutes. Choisis ce qui compte ; les autres choses peuvent attendre. Charge réaliste plutôt que liste infinie.</p>
          <label class="field"><span class="field-label">Intention du jour</span><input class="input" name="intention" placeholder="Ex. Avancer sereinement sur le projet ; protéger une pause" value="${escapeHtml(data.intention)}"></label>
          <label class="field"><span class="field-label">Une seule prochaine action</span><input class="input" name="oneThing" placeholder="Verbe + résultat" value="${escapeHtml(data.oneThing)}"></label>
        </section>`;
    } else if (step === 1) {
      body = `
        <section class="guided-step" aria-labelledby="daily-step-title"><h4 id="daily-step-title">2. Revue : ce qui avance + apprendre</h4><p class="muted small">Ce qui n’avance pas n’est pas un échec. Change l’action ou l’attente. Ne te punis pas.</p>
          <label class="field"><span class="field-label">Ce qui a avancé / appris</span><textarea class="input" name="outcome" rows="3" placeholder="Ce qui est accompli, bloqué, ou utile à retenir…">${escapeHtml(data.outcome)}</textarea></label>
        </section>`;
    } else {
      body = `
        <section class="guided-step" aria-labelledby="daily-step-title"><h4 id="daily-step-title">3. Shutdown + prochaine action</h4><p class="muted small">Finir en sachant ce qu’il reste. Préparer une prochaine action réaliste, puis arrêter. Rien n’est obligatoire.</p>
          <label class="field"><span class="field-label">Prochaine action</span><input class="input" name="next" placeholder="Demain / plus tard : une seule prochaine action" value="${escapeHtml(data.next)}"></label>
          <ul class="guided-review"><li><strong>Intention</strong><span>${escapeHtml(data.intention || 'À préciser')}</span></li><li><strong>Aujourd’hui</strong><span>${escapeHtml(data.oneThing || 'Aucune')}</span></li><li><strong>Appris</strong><span>${escapeHtml(data.outcome || 'Rien à ajouter')}</span></li></ul>
        </section>`;
    }
    const nav = `<div class="guided-actions"><button type="button" class="btn btn-ghost btn-sm" data-daily="skip">Passer</button><span class="guided-actions-spacer"></span>${step > 0 ? `<button type="button" class="btn btn-ghost btn-sm" data-daily="prev">Retour</button>` : ''}${step < totalSteps - 1 ? `<button type="button" class="btn btn-primary btn-sm" data-daily="next">Suivant</button>` : `<button type="button" class="btn btn-primary btn-sm" data-daily="create">Enregistrer le rituel</button>`}</div>`;
    panel.innerHTML = `${progress}<form id="daily-ritual-form">${body}${nav}</form>`;
    panel.querySelector('#daily-ritual-form')?.addEventListener('submit', (e) => { e.preventDefault(); advance(); });
    panel.querySelectorAll('[data-daily]').forEach((btn) => btn.addEventListener('click', () => { const action = btn.dataset.daily; if (action === 'skip') { close(); return; } updateDraft(); if (action === 'prev') { step = Math.max(0, step - 1); renderStep(); return; } if (action === 'next') { step++; renderStep(); return; } if (action === 'create') saveRitual(); }));
  }

  function advance() { updateDraft(); if (step === totalSteps - 1) { saveRitual(); return; } step++; renderStep(); }

  function saveRitual() {
    updateDraft(); const current = getState().journal.find((j) => j.date === today); const existingContent = current?.content || ''; const key = (x) => String(x || '').trim().toLowerCase();
    const section = [
      '## Rituel du jour', data.intention ? `**Intention :** ${data.intention}` : '', data.oneThing ? `**Une action :** ${data.oneThing}` : '', data.outcome ? `**Ce qui avance / apprendre :**\n${data.outcome}` : '', data.next ? `**Prochaine action :** ${data.next}` : '',
    ].filter(Boolean).join('\n\n');
    if (data.intention || data.oneThing || data.outcome || data.next) upsertJournal(today, { title: data.intention || current?.title || 'Rituel du jour', content: [existingContent, section].filter(Boolean).join('\n\n') });
    const makeTask = (title, scheduledDate) => {
      const raw = String(title || '').trim(); if (!raw) return; const parsed = parseQuickTask(raw, getState().projects); const name = parsed.title || raw; const exists = getState().tasks.some((t) => t.status !== 'done' && key(t.title) === key(name)); if (exists) return;
      createTask({ ...parsed, title: name, scheduledDate: parsed.scheduledDate || scheduledDate, });
    };
    if (data.oneThing) makeTask(data.oneThing, today); if (data.next) makeTask(data.next, addDays(today, 1)); close(); toastUndo('Rituel du jour enregistré', () => undoLast(), 6000); navigate('/journal/' + today);
  }

  const { el, close: closeModal } = openModal(`<div id="daily-ritual-panel"></div>`, { title: 'Rituel du jour', className: 'modal-md daily-ritual-modal' }); close = closeModal; panel = el.querySelector('#daily-ritual-panel'); renderStep(); return { close, el };
}

function renderDailyRitualCard(s) {
  const today = todayStr(); const journalToday = s.journal.find((j) => j.date === today); const doneToday = s.tasks.filter((t) => t.completedAt && todayStr(new Date(t.completedAt)) === today).length;
  const scheduledToday = s.tasks.filter((t) => t.status !== 'done' && (t.scheduledDate === today || t.dueDate === today)).length;
  return `
    <details class="card daily-ritual" ${journalToday ? '' : 'open'}>
      <summary>
        <span class="daily-ritual-title">Rituel du jour</span>
        <span class="daily-ritual-duration">3 min</span>
      </summary>
      <div class="daily-ritual-body">
        <p class="muted small">Choisir une intention + une seule action, puis revenir : ce qui avance, prochaine action. Pas besoin d’être parfait.</p>
        <div class="daily-ritual-status"><span>${doneToday} faite${doneToday > 1 ? 's' : ''}</span><span>${scheduledToday} prévue${scheduledToday > 1 ? 's' : ''}</span><span>${journalToday ? 'Journal entamé' : 'Journal vide'}</span></div>
        <button class="btn btn-primary btn-sm daily-ritual-action" type="button" data-action="open-daily-ritual">Faire le rituel du jour</button>
      </div>
    </details>`;
}

function renderSimpleDashboard(s) {
  const today = todayStr();
  const name = s.profile.name?.trim();
  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Bonjour' : hour < 18 ? 'Bon après-midi' : 'Bonsoir';
  const overdue = overdueTasks(s);
  const dueOrScheduled = s.tasks.filter((t) => t.status !== 'done' && (t.dueDate === today || t.scheduledDate === today));
  const remaining = s.tasks.filter((t) => t.status !== 'done');
  const priorityWeight = { urgent: 4, high: 3, medium: 2, low: 1 };

  const seen = new Set();
  const candidates = [];
  for (const t of [...overdue, ...dueOrScheduled, ...[...remaining].sort((a, b) => (priorityWeight[b.priority] || 0) - (priorityWeight[a.priority] || 0))]) {
    if (seen.has(t.id)) continue; seen.add(t.id); candidates.push(t);
  }
  const top3 = candidates.slice(0, 3);
  const projects = s.projects.filter((p) => p.status === 'in-progress').slice(0, 3);
  const doneToday = s.tasks.filter((t) => t.completedAt && todayStr(new Date(t.completedAt)) === today).length;
  const fresh = !s.tasks.length && !s.projects.length;
  const habitsToday = s.habits.filter((h) => !h.archived && isScheduled(h, today));
  const habitsDoneToday = habitsToday.filter((h) => isHabitDone(h, today)).length;
  const focusTodayMinutes = s.focusSessions.filter((f) => todayStr(new Date(f.startedAt)) === today && !['short-break', 'long-break'].includes(f.type)).reduce((sum, f) => sum + (Number(f.durationMinutes) || 0), 0);
  const journalToday = s.journal.some((j) => j.date === today && (((j.content || '').trim()) || ((j.title || '').trim())));
  const dueTodayOpen = s.tasks.filter((t) => t.status !== 'done' && (t.dueDate === today || t.scheduledDate === today)).length;
  const dayTotal = doneToday + dueTodayOpen;
  const dayPct = dayTotal ? Math.round((doneToday / dayTotal) * 100) : 0;
  const week = Array.from({ length: 7 }, (_, i) => {
    const d = addDays(today, -6 + i);
    const count = s.tasks.filter((t) => t.completedAt && todayStr(new Date(t.completedAt)) === d).length;
    const label = new Date(d + 'T12:00:00').toLocaleDateString('fr-FR', { weekday: 'narrow' });
    return { d, count, label };
  });
  const weekMax = Math.max(1, ...week.map((x) => x.count));
  const weekTotal = week.reduce((sum, x) => sum + x.count, 0);

  return `
  <div class="page simple-dashboard">
    <section class="card simple-welcome day-hero" aria-labelledby="simple-title">
      <div class="day-hero-copy">
        <p class="hero-date">${escapeHtml(formatDateFr(today, true))}</p>
        <h2 id="simple-title">${greeting}${name ? `, ${escapeHtml(name)}` : ''}.<span class="day-question">Qu’est-ce qui compte aujourd’hui ?</span></h2>
        <p class="muted simple-lead">Pose ici ce qui te reste dans la tête. Atlas propose une prochaine action ; tu gardes la décision.</p>
        <form id="simple-capture" class="simple-capture">
          <label class="simple-label" for="simple-capture-input">Que veux-tu faire ?</label>
          <div class="simple-capture-row">
            <input class="input" id="simple-capture-input" name="title" type="text" placeholder="Ex. Réviser demain p1 @{Projet} #études 30m" required autofocus>
            <button class="btn btn-primary" type="submit">Ajouter</button>
          </div>
          <div class="simple-capture-preview" id="simple-capture-preview" aria-live="polite">${renderCapturePreview('')}</div>
          <details class="simple-help">
            <summary>Comment écrire une action</summary>
            <div class="simple-help-body">
              <p>Verbe + résultat suffit. Tu peux ajouter, si utile :</p>
              <ul>
                <li><code>aujourd’hui</code>, <code>demain</code>, <code>vendredi</code>, <code>dans 3 jours</code></li>
                <li><code>p1</code> à <code>p4</code> pour la priorité</li>
                <li><code>@Projet</code> ou <code>@{Projet avec espaces}</code></li>
                <li><code>#tag</code>, <code>30m</code>, <code>1h30</code>, <code>un jour</code></li>
                <li><code>tous les jours</code>, <code>toutes les semaines</code>, <code>tous les mois</code></li>
              </ul>
              <p class="muted small">Tu pourras tout modifier ensuite. Rien ne t’oblige à remplir le reste maintenant.</p>
            </div>
          </details>
        </form>
        ${renderDailyCommitment(s, { top3, fresh })}
        ${renderBriefingStrip(s)}
        ${renderBackupNudge(s, today)}
        <details class="simple-more-options">
          <summary>Autre chose à ajouter <span>projet, rappel ou journal</span></summary>
          <div class="simple-start-grid" aria-label="Autres points d’entrée">
            <button class="simple-start-choice" type="button" data-action="create-project"><strong>Un projet</strong><span>Un résultat, puis une prochaine action</span></button>
            <button class="simple-start-choice" type="button" data-action="create-reminder"><strong>Un rappel</strong><span>Un message, une heure, une répétition</span></button>
            <button class="simple-start-choice" type="button" data-action="open-journal"><strong>Un journal</strong><span>Quelques lignes sur aujourd’hui</span></button>
          </div>
        </details>
      </div>

      <aside class="day-compass" aria-label="Repères du jour">
        <svg class="compass-rose" viewBox="-100 -100 200 200" aria-hidden="true" focusable="false">
          <circle r="92"/><circle r="74"/>
          <path d="M0-88 9-9 88 0 9 9 0 88-9 9-88 0-9-9Z"/>
          <path d="M0-66 6-6 66 0 6 6 0 66-6 6-66 0-6-6Z" transform="rotate(45)"/>
        </svg>
        <div class="compass-dial" style="--pct:${dayPct}" role="img" aria-label="${dayTotal ? `${dayPct} % du jour fait` : 'Rien de planifié aujourd’hui'}">
          <span class="compass-center"><strong>${dayTotal ? `${doneToday}/${dayTotal}` : 'libre'}</strong><small>${dayTotal ? 'du jour' : 'aujourd’hui'}</small></span>
        </div>
        <dl class="day-facts">
          <div><dt>Habitudes</dt><dd>${habitsToday.length ? `${habitsDoneToday}/${habitsToday.length}` : 'aucune'}</dd></div>
          <div><dt>Focus</dt><dd>${focusTodayMinutes ? formatMinutes(focusTodayMinutes) : 'pas encore'}</dd></div>
          <div><dt>Journal</dt><dd>${journalToday ? 'écrit' : 'à écrire'}</dd></div>
          <div><dt>Terminé</dt><dd>${doneToday}</dd></div>
        </dl>
        <div class="week-strip" aria-label="Tâches terminées ces 7 derniers jours">
          <div class="week-strip-head"><span>7 derniers jours</span><span>${weekTotal} terminée${weekTotal > 1 ? 's' : ''}</span></div>
          <div class="week-bars">${week.map((x) => `<span class="week-bar ${x.d === today ? 'today' : ''}" title="${escapeHtml(formatDateShortFr(x.d))} : ${x.count}"><i style="height:${x.count ? Math.max(5, Math.round((x.count / weekMax) * 26)) : 2}px"></i><small>${escapeHtml(x.label)}</small></span>`).join('')}</div>
        </div>
      </aside>
    </section>

    <section class="simple-priorities" aria-labelledby="priorities-title">
      <div class="section-heading">
        <div><h2 id="priorities-title">À faire maintenant</h2><p class="muted small">Une seule chose. Les autres peuvent attendre.</p></div>
        <span class="section-count">${top3.length} sur ${remaining.length}</span>
      </div>
      ${top3.length ? `<div class="task-list">${top3.map((t) => renderTaskCard(t, s, { compact: true })).join('')}</div>` : emptyState('check', 'Rien à faire pour l’instant', 'Écris une première action concrète. Ensuite, tu peux la planifier ; tu n’as pas besoin de préparer tout le système.')}
      ${remaining.length > 3 ? `<p class="muted small simple-more">${remaining.length - 3} autre${remaining.length - 3 > 1 ? 's' : ''} tâche${remaining.length - 3 > 1 ? 's' : ''} <a href="#/tasks">dans Tâches</a>.</p>` : ''}
    </section>

    <details class="simple-rest">
      <summary>Plus d’outils <span>rituel, projets, guide</span></summary>

      ${renderDailyRitualCard(s)}

      <section class="home-projects" aria-labelledby="projects-title">
        <div class="section-heading"><div><h2 id="projects-title">Projets</h2><p class="muted small">Un résultat à la fois. La prochaine action suffit.</p></div><a class="quiet-link" href="#/projects">Tous les projets</a></div>
        ${projects.length ? `<div class="simple-projects-grid">${projects.map((p) => renderProjectCardMini(p, s)).join('')}</div>` : `<div class="simple-empty-project"><p class="muted">Aucun projet. Crée un projet seulement si plusieurs actions servent le même résultat.</p><button class="btn btn-sm btn-ghost" type="button" data-action="create-project">Créer un projet</button></div>`}
      </section>

      <details class="simple-orientation">
        <summary>Comment ça marche <span>en quatre repères</span></summary>
        <ol>
          <li><strong>Capture</strong><p>Note ce qui te passe par la tête. Ne trie pas encore parfaitement.</p></li>
          <li><strong>Clarifie</strong><p>Transforme une idée en action : verbe + résultat. Ajoute une date ou un projet seulement si utile.</p></li>
          <li><strong>Fais une chose</strong><p>Prends la première de la liste. Termine-la avant de regarder le reste.</p></li>
          <li><strong>Reviens</strong><p>Ce qui est prévu ou en retard remonte. Une revue courte suffit ; rien n’est obligatoire.</p></li>
        </ol>
        <div class="simple-orientation-actions">
          <button class="btn btn-primary btn-sm" type="button" data-action="start-tour">Faire le tour</button>
          <button class="btn btn-ghost btn-sm" type="button" data-action="open-guided-start">Parcours guidé</button>
          <button class="btn btn-ghost btn-sm" type="button" data-action="open-daily-ritual">Rituel du jour</button>
        </div>
        <p class="muted small">Par défaut, tout reste sur cet appareil. Un compte facultatif permet de le retrouver ailleurs, et une sauvegarde JSON dans Paramètres reste la sécurité de base. Rien n’est perdu en changeant de mode.</p>
        ${fresh ? `<p><button class="link-btn" type="button" data-action="load-sample">Voir un exemple complet</button></p>` : ''}
      </details>
    </details>

    <div class="simple-footer">
      <span>Besoin de filtres, Kanban, notes, habitudes, focus ou calendrier ?</span>
      <button class="btn btn-ghost btn-sm" type="button" data-action="enable-advanced">Passer en Mode avancé</button>
      <button class="btn btn-ghost btn-sm" type="button" data-action="navigate" data-path="/help">Aide</button>
    </div>
  </div>`;
}

function renderOnboarding() {
  return `
    <section class="card onboarding" aria-labelledby="onboarding-title">
      <div class="onboarding-main">
        <p class="hero-date">Bienvenue dans Atlas</p>
        <h2 id="onboarding-title">Construis un système qui te ressemble.</h2>
        <p class="muted">Commence petit : <strong>une tâche</strong>, <strong>un projet</strong>, ou <strong>une entrée de journal</strong>. Atlas garde la trace, organise, mesure la progression. Rien n’est envoyé en ligne.</p>
        <div class="onboarding-steps">
          <span><strong>1</strong> Capture</span><span><strong>2</strong> Organise</span><span><strong>3</strong> Fais</span><span><strong>4</strong> Relis</span>
        </div>
        <div class="hero-actions">
          <button class="btn btn-primary" data-action="open-guided-start">Parcours guidé</button>
          <button class="btn btn-ghost" data-action="create-task">Créer une tâche</button>
          <button class="btn btn-ghost" data-action="create-project">Créer un projet</button>
          <button class="btn btn-ghost" data-action="open-journal">Écrire aujourd’hui</button>
          <button class="btn btn-ghost" data-action="load-sample">Voir un exemple complet</button>
        </div>
      </div>
      <div class="onboarding-tips">
        <div><kbd>Ctrl K</kbd><span>Palette de commandes</span></div>
        <div><kbd>N</kbd><span>Capture rapide</span></div>
        <div><kbd>G P</kbd><span>Aller aux projets</span></div>
        <div><kbd>?</kbd><span>Aide + raccourcis</span></div>
      </div>
    </section>`;
}

function completedOn(dateStr, s) {
  return s.tasks.filter((t) => t.completedAt && todayStr(new Date(t.completedAt)) === dateStr);
}

function collectActivityMap(s, days = 30) {
  const map = {};
  const today = todayStr();
  const mark = (dateStr, n = 1) => { if (!dateStr) return; const key = String(dateStr).slice(0, 10); map[key] = (map[key] || 0) + n; };
  for (let i = days - 1; i >= 0; i--) map[addDays(today, -i)] = map[addDays(today, -i)] || 0;
  for (const a of s.activities) mark(todayStr(new Date(a.at)));
  for (const j of s.journal) mark(j.date);
  for (const t of s.tasks) { if (t.completedAt) mark(todayStr(new Date(t.completedAt))); mark(todayStr(new Date(t.createdAt))); }
  for (const h of s.habits) { for (const [d, count] of Object.entries(h.logs || {})) mark(d, count ? 1 : 0); }
  for (const f of s.focusSessions) mark(todayStr(new Date(f.startedAt)));
  return map;
}

function renderProjectCardMini(p, s) {
  const pct = projectProgress(p, s);
  const tasks = s.tasks.filter((t) => t.projectId === p.id);
  const done = tasks.filter((t) => t.status === 'done').length;
  const status = projectStatusOf(p.status);
  const nextTask = tasks.filter((t) => t.status !== 'done' && !t.blocked).sort((a, b) => ((a.scheduledDate || a.dueDate || '9999').localeCompare(b.scheduledDate || b.dueDate || '9999')))[0];
  const nextMilestone = (p.milestones || []).find((m) => !m.done);
  const nextAction = nextTask?.title || nextMilestone?.title || 'Ajouter une prochaine action';
  return `
    <a class="card project-mini" href="#/projects/${p.id}" style="--project-color:${p.color || 'var(--accent)'}">
      <div class="project-mini-head">
        <span class="project-emoji">${escapeHtml(p.emoji || '📁')}</span>
        <span class="project-name">${escapeHtml(p.name)}</span>
        ${status ? `<span class="chip project-mini-status" style="--chip-color:${status.color}">${status.label}</span>` : ''}
      </div>
      <p class="project-mini-next"><strong>Prochaine</strong><span>${escapeHtml(String(nextAction).slice(0, 72))}</span></p>
      ${progressBar(pct, p.color || 'var(--accent)')}
      <div class="project-mini-foot">
        <span>${done}/${tasks.length} tâche${tasks.length > 1 ? 's' : ''}</span>
        <span>${pct} %</span>
      </div>
    </a>`;
}

export function renderDashboard() {
  const s = getState();
  if (s.settings.simpleMode !== false) return renderSimpleDashboard(s);
  const today = todayStr();
  const name = s.profile.name?.trim();
  const hour = new Date().getHours();
  const greeting = hour < 5 ? 'Bonne nuit' : hour < 12 ? 'Bonjour' : hour < 18 ? 'Bon après-midi' : 'Bonsoir';

  const activeProjects = s.projects.filter((p) => p.status === 'in-progress');
  const todayTasks = s.tasks.filter((t) => t.status !== 'done' && (t.dueDate === today || t.scheduledDate === today));
  const overdue = overdueTasks(s);
  const doneToday = completedOn(today, s);
  const createdToday = s.tasks.filter((t) => todayStr(new Date(t.createdAt)) === today);
  const upcoming = s.tasks.filter((t) => t.status !== 'done' && t.dueDate && t.dueDate > today && t.dueDate <= addDays(today, 7)).sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  const habitsToday = s.habits.filter((h) => !h.archived && isScheduled(h, today));
  const habitsDoneToday = habitsToday.filter((h) => isHabitDone(h, today));
  const scheduledHabitsPct = habitsToday.length ? Math.round((habitsDoneToday.length / habitsToday.length) * 100) : 0;
  const journalToday = s.journal.find((j) => j.date === today);
  const focusTodayMinutes = s.focusSessions.filter((f) => todayStr(new Date(f.startedAt)) === today && !['short-break', 'long-break'].includes(f.type)).reduce((a, f) => a + (Number(f.durationMinutes) || 0), 0);
  const weekStart = addDays(today, -6);
  const focusWeekMinutes = s.focusSessions.filter((f) => todayStr(new Date(f.startedAt)) >= weekStart && !['short-break', 'long-break'].includes(f.type)).reduce((a, f) => a + (Number(f.durationMinutes) || 0), 0);
  const totalStreak = s.habits.filter((h) => !h.archived).reduce((max, h) => Math.max(max, habitStreak(h, today)), 0);
  const journalStreak = (() => {
    let streak = 0; let cur = today;
    const has = (d) => s.journal.some((j) => j.date === d && ((j.content || '').trim() || (j.title || '').trim()));
    if (!has(cur)) cur = addDays(cur, -1);
    while (has(cur) && streak < 400) { streak++; cur = addDays(cur, -1); }
    return streak;
  })();
  const pendingCount = s.tasks.filter((t) => t.status !== 'done').length;
  const doneRate = s.tasks.length ? Math.round((s.tasks.filter((t) => t.status === 'done').length / s.tasks.length) * 100) : 0;

  // activité des 7 derniers jours
  const last7 = [];
  for (let i = 6; i >= 0; i--) {
    const d = addDays(today, -i);
    last7.push({ label: FR_DAYS[(new Date(d + 'T12:00:00').getDay() + 6) % 7].slice(0, 3), value: completedOn(d, s).length });
  }

  const recentActivity = [...s.activities].sort((a, b) => b.at.localeCompare(a.at)).slice(0, 12);

  const nextEvents = s.events
    .flatMap((e) => expandEventDates(e, { from: today, to: addDays(today, 30), max: 6 }).map((date) => ({ ...e, date })))
    .sort((a, b) => (a.date + (a.startTime || '')).localeCompare(b.date + (b.startTime || '')))
    .slice(0, 5);
  const isFresh = !s.projects.length && !s.tasks.length && !s.habits.length && !s.journal.length && !s.notes.length && !s.goals.length;

  return `
  <div class="page dashboard">
    ${isFresh ? renderOnboarding() : ''}
    <section class="hero card">
      <div class="hero-glow"></div>
      <div class="hero-content">
        <p class="hero-date">${escapeHtml(formatDateFr(today, true))}</p>
        <h2 class="hero-title">${greeting}${name ? `, ${escapeHtml(name)}` : ''}</h2>
        <p class="hero-sub">Tu as ${todayTasks.length} tâche${todayTasks.length > 1 ? 's' : ''} prévue${todayTasks.length > 1 ? 's' : ''} aujourd’hui${overdue.length ? `, ${overdue.length} en retard` : ''}${habitsToday.length ? ` et ${habitsToday.length - habitsDoneToday.length} habitude${habitsToday.length - habitsDoneToday.length > 1 ? 's' : ''} à accomplir` : ''}. Continue comme ça !</p>
        <div class="hero-actions">
          <button class="btn btn-primary" data-action="create-task">${icon('plus')} Nouvelle tâche</button>
          <button class="btn btn-ghost" data-action="create-project">${icon('projects')} Nouveau projet</button>
          <button class="btn btn-ghost" data-action="open-journal">${icon('journal')} Journal du jour</button>
          <button class="btn btn-ghost" data-action="navigate" data-path="/focus">${icon('focus')} Lancer un focus</button>
        </div>
      </div>
      <div class="hero-side">
        ${progressRing(scheduledHabitsPct, 96, 9, 'var(--accent)', `${habitsDoneToday.length}/${habitsToday.length}`)}
        <span class="hero-side-label">Habitudes du jour</span>
      </div>
    </section>

    ${renderBriefingStrip(s)}

    <div class="stat-grid">
      ${statCard('Tâches terminées aujourd’hui', doneToday.length, `${createdToday.length} créée${createdToday.length > 1 ? 's' : ''}`, 'check-circle', 'var(--success)')}
      ${statCard('Restantes', pendingCount, `${overdue.length} en retard`, 'tasks', 'var(--accent)')}
      ${statCard('Projets actifs', activeProjects.length, `${s.projects.length} au total`, 'projects', 'var(--accent-2)')}
      ${statCard('Série d’habitude', totalStreak, totalStreak ? `record en cours : ${totalStreak} jour${totalStreak > 1 ? 's' : ''}` : 'Commence aujourd’hui', 'flame', '#fb923c')}
      ${statCard('Focus aujourd’hui', formatMinutes(focusTodayMinutes), `${formatMinutes(focusWeekMinutes)} cette semaine`, 'focus', '#fbbf24')}
      ${statCard('Journal', journalStreak, journalToday ? 'Entrée du jour ✅' : 'Pas encore écrit aujourd’hui', 'journal', '#a78bfa')}
      ${statCard('Taux de complétion', `${doneRate} %`, `${s.tasks.filter((t) => t.status === 'done').length} / ${s.tasks.length}`, 'stats', '#22d3ee')}
      ${statCard('Objectifs', s.goals.filter((g) => g.status === 'done').length, `${s.goals.length} au total`, 'goals', '#f472b6')}
    </div>

    <div class="grid-2">
      <section class="card">
        <div class="section-header">
          <div><h2>Focus du jour</h2><p class="muted">3 priorités · tâches prévues + en retard</p></div>
          <a class="btn btn-sm btn-ghost" href="#/tasks">Toutes les tâches →</a>
        </div>
        ${(() => {
          const list = [...overdue, ...todayTasks.filter((t) => !overdue.includes(t))].slice(0, 3);
          if (!list.length) return emptyState('check', 'Rien de prévu aujourd’hui', 'Profites-en ou ajoute une tâche.', `<button class="btn btn-sm btn-primary" data-action="create-task">Ajouter</button>`);
          return `<div class="task-list">${list.map((t) => renderTaskCard(t, s, { compact: true })).join('')}</div>
                  ${doneToday.length ? `<p class="muted small" style="margin-top:12px">${doneToday.length} tâche${doneToday.length > 1 ? 's' : ''} déjà terminée${doneToday.length > 1 ? 's' : ''} aujourd’hui 🎉</p>` : ''}`;
        })()}
      </section>

      <section class="card">
        <div class="section-header"><div><h2>Habitudes du jour</h2><p class="muted">${habitsDoneToday.length}/${habitsToday.length} accomplies</p></div><a class="btn btn-sm btn-ghost" href="#/habits">Voir →</a></div>
        ${habitsToday.length ? `<div class="habit-checklist">${habitsToday.map((h) => {
          const done = isHabitDone(h, today);
          const count = habitDayCount(h, today);
          const target = Number(h.target) || 1;
          const streak = habitStreak(h, today);
          return `
            <button class="habit-row ${done ? 'done' : ''}" data-action="toggle-habit" data-id="${h.id}" type="button">
              <span class="habit-emoji">${escapeHtml(h.emoji || '🔁')}</span>
              <span class="habit-name">${escapeHtml(h.name)}</span>
              <span class="habit-count">${target > 1 ? `${count}/${target}` : ''}</span>
              ${streak ? `<span class="chip chip-flame">🔥 ${streak}</span>` : ''}
              <span class="habit-check ${done ? 'checked' : ''}">${done ? '✔' : ''}</span>
            </button>`;
        }).join('')}</div>` : emptyState('habits', 'Aucune habitude', 'Crée une habitude pour suivre ta régularité.', `<a class="btn btn-sm btn-primary" href="#/habits">Créer</a>`)}
      </section>
    </div>

    <div class="grid-2">
      <section class="card">
        <div class="section-header"><div><h2>Tâches terminées</h2><p class="muted">7 derniers jours</p></div></div>
        ${barChart(last7, { height: 220, color: 'var(--accent)', showValues: true })}
      </section>
      <section class="card">
        <div class="section-header"><div><h2>À venir</h2><p class="muted">Échéances + événements</p></div><a class="btn btn-sm btn-ghost" href="#/calendar">Calendrier →</a></div>
        ${(() => {
          const items = [];
          for (const t of upcoming.slice(0, 5)) items.push({ date: t.dueDate, title: t.title, icon: '✅', href: `#/tasks/${t.id}`, time: '' });
          for (const e of nextEvents.slice(0, 5)) items.push({ date: e.date, title: e.title, icon: '📅', href: `#/calendar?day=${e.date}`, time: e.startTime || '' });
          items.sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
          if (!items.length) return emptyState('calendar', 'Rien de prévu', 'Ajoute un événement ou une échéance.');
          return `<div class="upcoming-list">${items.slice(0, 7).map((it) => `
              <a class="upcoming-item" href="${it.href}">
                <span class="upcoming-icon">${it.icon}</span>
                <span class="upcoming-body"><span class="upcoming-title">${escapeHtml(it.title)}</span><span class="upcoming-date">${escapeHtml(formatDateFr(it.date))}${it.time ? ` · ${it.time}` : ''}</span></span>
              </a>`).join('')}</div>`;
        })()}
      </section>
    </div>

    <section class="card">
      <div class="section-header"><div><h2>Projets en cours</h2><p class="muted">Ta progression</p></div><a class="btn btn-sm btn-ghost" href="#/projects">Tous →</a></div>
      ${activeProjects.length ? `<div class="grid-3">${activeProjects.slice(0, 6).map((p) => renderProjectCardMini(p, s)).join('')}</div>` : emptyState('projects', 'Aucun projet en cours', 'Crée ton premier projet pour t’organiser.', `<button class="btn btn-sm btn-primary" data-action="create-project">Créer</button>`)}
    </section>

    <div class="grid-2">
      <section class="card">
        <div class="section-header"><div><h2>Activité</h2><p class="muted">30 derniers jours</p></div><a class="btn btn-sm btn-ghost" href="#/stats">Stats →</a></div>
        ${heatmapHTML(collectActivityMap(s, 30), 12, today)}
      </section>
      <section class="card">
        <div class="section-header"><div><h2>Chronique récente</h2><p class="muted">Tout ce que tu fais</p></div><a class="btn btn-sm btn-ghost" href="#/chronicle">Tout voir →</a></div>
        ${recentActivity.length ? `<div class="activity-list">${recentActivity.map((a) => {
          const typeInfo = ACTIVITY_TYPES[a.type] || ACTIVITY_TYPES.system;
          return `
            <div class="activity-item">
              <span class="activity-icon" style="--act-color:${typeInfo.color}">${typeInfo.emoji}</span>
              <span class="activity-msg">${escapeHtml(a.message)}</span>
              <span class="activity-time">${relativeTime(a.at)}</span>
            </div>`;
        }).join('')}</div>` : emptyState('activity', 'Aucune activité', 'Tout ce que tu fais sera tracé ici.')}
      </section>
    </div>
  </div>`;
}

export function mountDashboard(root) {
  // Mode simple : une seule action, pas de choix à faire.
  root.querySelector('#simple-capture')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const input = e.target.querySelector('[name="title"]');
    const title = (input?.value || '').trim();
    if (!title) return;
    const created = createTask(parseQuickTask(title, getState().projects));
    toastUndo(`Tâche ajoutée${created?.title ? ` : ${created.title}` : ''}`, () => deleteTask(created.id), 6000);
    // renderCurrent vient de reconstruire la page ; on repart propre + prêt pour la prochaine capture.
    const nextInput = document.querySelector('#simple-capture-input');
    if (nextInput) { nextInput.value = ''; nextInput.focus({ preventScroll: true }); }
    const preview = document.querySelector('#simple-capture-preview'); if (preview) preview.innerHTML = renderCapturePreview('');
  });
  root.querySelector('#simple-capture-input')?.addEventListener('input', (e) => {
    const preview = document.querySelector('#simple-capture-preview'); if (preview) preview.innerHTML = renderCapturePreview(e.target.value);
  });

  root.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-action]');
    if (!btn) return;
    const action = btn.dataset.action;
    const id = btn.dataset.id;
    if (action === 'focus-capture') { document.querySelector('#simple-capture-input')?.focus(); document.querySelector('#simple-capture-input')?.select(); }
    else if (action === 'commit-task') { setSettings({ commitment: { date: todayStr(), taskId: id } }); }
    else if (action === 'commitment-clear') { setSettings({ commitment: null }); }
    else if (action === 'commitment-done') { toggleTask(id); celebrate('Tenue. Une chose de faite.'); }
    else if (action === 'open-guided-start') openGuidedStart();
    else if (action === 'open-daily-ritual') openDailyRitual();
    else if (action === 'start-tour') openTour();
    else if (action === 'toggle-task') { toggleTask(id); }
    else if (action === 'toggle-habit') { toggleHabitDay(id); }
    else if (action === 'create-task') { document.dispatchEvent(new CustomEvent('atlas:quickadd', { detail: { type: 'task' } })); }
    else if (action === 'create-project') { document.dispatchEvent(new CustomEvent('atlas:quickadd', { detail: { type: 'project' } })); }
    else if (action === 'create-reminder') { document.dispatchEvent(new CustomEvent('atlas:quickadd', { detail: { type: 'reminder' } })); }
    else if (action === 'open-journal') { navigate('/journal/' + todayStr()); }
    else if (action === 'navigate') { navigate(btn.dataset.path || '/'); }
    else if (action === 'load-sample') {
      if (await confirmDialog('Remplacer TOUTES tes données par des exemples ? Une sauvegarde JSON sera téléchargée avant.', { title: 'Charger des exemples', danger: true, confirmText: 'Charger' })) {
        downloadFile(`atlas-avant-exemples-${todayStr()}.json`, exportJSON());
        loadSampleData();
        toast('Exemples chargés', 'success');
        navigate('/');
      }
    }
    else if (action === 'enable-advanced') { setSettings({ simpleMode: false }); document.dispatchEvent(new CustomEvent('atlas:rendershell')); }
    // re-render handled by caller listening onChange
  });
}

export { setTaskStatus };

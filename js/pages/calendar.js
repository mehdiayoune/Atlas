// pages/calendar.js — calendrier mensuel + agenda + événements
import { escapeHtml, todayStr, addDays, addMonths, monthMatrix, formatDateFr, formatDateShortFr, formatISODate, startOfWeek, FR_DAYS_SHORT, FR_DAYS, FR_MONTHS, pickColor, readFileAsText } from '../core.js';
import { parsePlan, describePlan, planConfidence } from '../planParse.js';
import { askAssistant } from '../assistant.js';
import { deviceIdentity } from '../push.js';
import { expandEventDates } from '../events.js';
import { makeDragSource, makeDropTarget } from '../drag.js';
import { getState, createEvent, updateEvent, deleteEvent, createTask, toggleTask, getEvent, importScheduleEvents, deleteCalendarFeed, updateTask } from '../store.js';
import { icon } from '../icons.js';
import { emptyState, openModal, field, input, textarea, select, toast, formData, confirmDialog, toastUndo } from '../components.js';
import { navigate } from '../router.js';
import { createTaskModal } from './tasks.js';
import { createReminderModal } from '../reminders.js';
import { parseICS } from '../ics.js';

// Un seul index par rendu de calendrier, au lieu de refiltrer toutes les données pour chaque jour.
let calendarItemsIndex = null;
let calendarEventIndex = null;

function eventsForDate(date) {
  if (calendarEventIndex) return calendarEventIndex.get(date) || [];
  return [];
}

function buildItemsIndex(s) {
  const map = new Map();
  const events = new Map();
  const push = (date, item) => { if (!date) return; const list = map.get(date); if (list) list.push(item); else map.set(date, [item]); };
  for (const e of s.events) {
    for (const date of expandEventDates(e)) {
      push(date, { kind: 'event', id: e.id, title: e.title || 'Sans titre', color: e.color || 'var(--accent)', time: e.startTime || '', type: 'event', ref: e });
      const list = events.get(date); const occurrence = { ...e, date, occurrence: date !== e.date };
      if (list) list.push(occurrence); else events.set(date, [occurrence]);
    }
  }
  for (const list of events.values()) list.sort((a, b) => (a.startTime || '99').localeCompare(b.startTime || '99'));
  calendarEventIndex = events;
  for (const t of s.tasks) {
    if (t.dueDate) push(t.dueDate, { kind: 'task-due', id: t.id, title: t.title, color: t.status === 'done' ? 'var(--success)' : '#fbbf24', time: '', done: t.status === 'done', type: 'task', ref: t });
    if (t.scheduledDate && t.scheduledDate !== t.dueDate) push(t.scheduledDate, { kind: 'task-scheduled', id: t.id, title: t.title, color: '#60a5fa', time: '', type: 'task', ref: t });
  }
  for (const p of s.projects) if (p.dueDate) push(p.dueDate, { kind: 'project', id: p.id, title: p.name, color: p.color || 'var(--accent)', time: '', type: 'project', ref: p });
  for (const j of s.journal) push(j.date, { kind: 'journal', id: j.date, title: 'Journal', color: '#a78bfa', time: '', type: 'journal', ref: null });
  for (const list of map.values()) list.sort((a, b) => (a.time || '99').localeCompare(b.time || '99'));
  return map;
}

function itemsForDate(date, s) {
  const map = calendarItemsIndex || buildItemsIndex(s);
  return map.get(date) || [];
}

function renderDayPanel(date, s) {
  const items = itemsForDate(date, s);
  const events = eventsForDate(date);
  const tasksDue = s.tasks.filter((t) => t.dueDate === date);
  const tasksScheduled = s.tasks.filter((t) => t.scheduledDate === date && t.scheduledDate !== t.dueDate);
  const journal = s.journal.find((j) => j.date === date);
  const projectsDue = s.projects.filter((p) => p.dueDate === date);

  return `
  <section class="card day-panel" data-date="${date}">
    <div class="section-header">
      <div><h2>${escapeHtml(formatDateFr(date, true))}</h2><p class="muted small">${items.length ? `${items.length} élément${items.length > 1 ? 's' : ''}` : 'Rien de prévu'}</p></div>
      <div class="section-actions">
        <button class="btn btn-sm btn-primary" data-action="add-event" data-date="${date}">${icon('plus')} Événement</button>
        <button class="btn btn-sm btn-ghost" data-action="add-task" data-date="${date}">${icon('plus')} Tâche</button>
      </div>
    </div>

    ${events.length ? `<h3 class="day-subtitle">Événements</h3><ul class="event-list">${events.map((e) => `
        <li class="event-item" style="--event-color:${e.color || 'var(--accent)'}">
          <div class="event-time">${e.startTime || ''}${e.endTime ? '–' + e.endTime : ''}</div>
          <div class="event-body"><strong>${escapeHtml(e.title || 'Sans titre')}</strong>${e.repeat && e.repeat !== 'none' ? `<span class="chip">série</span>` : ''}${e.description ? `<p class="muted small">${escapeHtml(e.description)}</p>` : ''}</div>
          <div class="event-actions"><button class="icon-btn" data-action="event-reminder" data-id="${e.id}" aria-label="Ajouter un rappel">${icon('bell')}</button><button class="icon-btn" data-action="edit-event" data-id="${e.id}" aria-label="Modifier">${icon('edit')}</button><button class="icon-btn" data-action="delete-event" data-id="${e.id}" aria-label="Supprimer">${icon('trash')}</button></div>
        </li>`).join('')}</ul>` : ''}

    ${tasksDue.length ? `<h3 class="day-subtitle">Échéances</h3><div class="task-list">${tasksDue.map((t) => `
        <div class="task-line ${t.status === 'done' ? 'is-done' : ''}">
          <button class="task-check ${t.status === 'done' ? 'checked' : ''}" data-action="toggle-task" data-id="${t.id}" aria-label="${t.status === 'done' ? 'Rouvrir' : 'Terminer'} « ${escapeHtml(t.title)} »">${t.status === 'done' ? '✔' : ''}</button>
          <a class="task-title" href="#/tasks/${t.id}">${escapeHtml(t.title)}</a>
        </div>`).join('')}</div>` : ''}

    ${tasksScheduled.length ? `<h3 class="day-subtitle">Planifiées</h3><div class="task-list">${tasksScheduled.map((t) => `
        <div class="task-line ${t.status === 'done' ? 'is-done' : ''}"><button class="task-check ${t.status === 'done' ? 'checked' : ''}" data-action="toggle-task" data-id="${t.id}" aria-label="${t.status === 'done' ? 'Rouvrir' : 'Terminer'} « ${escapeHtml(t.title)} »">${t.status === 'done' ? '✔' : ''}</button><a class="task-title" href="#/tasks/${t.id}">${escapeHtml(t.title)}</a></div>`).join('')}</div>` : ''}

    ${projectsDue.length ? `<h3 class="day-subtitle">Projets qui échéancent</h3>${projectsDue.map((p) => `<a class="chip chip-project" href="#/projects/${p.id}" style="--chip-color:${p.color}">${escapeHtml(p.emoji || '📁')} ${escapeHtml(p.name)}</a>`).join(' ')}` : ''}

    ${!items.length ? `<p class="muted">Journée libre. Ajoute un événement ou une tâche !</p>` : ''}

    <div class="day-panel-footer">
      <a class="btn btn-sm btn-ghost" href="#/journal/${date}">${icon('journal')} ${journal ? 'Ouvrir le journal' : 'Écrire le journal'}</a>
    </div>
  </section>`;
}

// Demande d’ouverture de l’assistant depuis la palette (sans écouteur global qui s’accumule).
let planAssistantRequested = false;
export function requestPlanAssistant() { planAssistantRequested = true; }

// ============ formulaire événement ============
export function eventFormModal(event = null, presetDate = '', options = {}) {
  const { focusPhrase = false } = options;
  const isEdit = !!event;
  const e = event || {};
  const projects = getState().projects.filter((p) => p.status !== 'archived');
  const body = `
    <form id="event-form">
      <label class="field plan-assistant"><span class="field-label">Planifier en une phrase <span class="muted">(facultatif)</span></span>
        <input class="input" id="plan-phrase" placeholder="Ex. cours de maths mardi 14h pendant 1h toutes les semaines" autocomplete="off">
        <span class="field-hint" id="plan-preview">Titre, date, heure et fréquence se remplissent tout seuls.</span>
      </label>
      <div class="chip-row plan-examples" aria-label="Exemples de phrases">
        <button class="chip chip-btn" type="button" data-plan-example="cours de maths mardi 14h pendant 1h toutes les semaines">Cours mardi 14h</button>
        <button class="chip chip-btn" type="button" data-plan-example="dentiste demain 9h30">Dentiste demain 9h30</button>
        <button class="chip chip-btn" type="button" data-plan-example="réunion 12 décembre 10h à 11h">Réunion 12 déc. 10h–11h</button>
      </div>
      <div class="plan-assistant-actions"><button class="btn btn-ghost btn-sm" type="button" id="plan-ai">Interpréter avec l’IA</button></div>
      <p class="muted small plan-ai-note">L’IA envoie ta phrase à un fournisseur externe. Sans IA, la compréhension locale reste disponible.</p>
      ${field('Titre', input('title', e.title || '', { required: true, placeholder: 'Nom de l’événement' }))}
      <div class="form-row">
        ${field('Date', input('date', e.date || presetDate || todayStr(), { type: 'date', required: true }))}
        ${field('Couleur', `<input class="input input-color" type="color" name="color" value="${e.color || pickColor(getState().events.length + 5)}">`)}
      </div>
      <div class="form-row">
        ${field('Début', input('startTime', e.startTime || '', { type: 'time' }))}
        ${field('Fin', input('endTime', e.endTime || '', { type: 'time' }))}
      </div>
      <div class="form-row">
        ${field('Projet lié', select('projectId', projects.map((p) => ({ value: p.id, label: p.name })), e.projectId || '', { placeholder: 'Aucun' }))}
        ${field('Répéter', select('repeat', [{ value: 'none', label: 'Jamais' }, { value: 'daily', label: 'Tous les jours' }, { value: 'weekdays', label: 'Jours ouvrés' }, { value: 'weekly', label: 'Toutes les semaines' }, { value: 'monthly', label: 'Tous les mois' }, { value: 'yearly', label: 'Tous les ans' }], e.repeat || 'none'))}
      </div>
      ${field('Description', textarea('description', e.description || '', { rows: 3 }))}
      <div class="modal-footer-inline"><button type="submit" class="btn btn-primary">${isEdit ? 'Enregistrer' : 'Ajouter'}</button></div>
    </form>`;
  return openModal(body, {
    title: isEdit ? 'Modifier l’événement' : 'Nouvel événement',
    className: 'modal-md',
    onMount: (overlay, close) => {
      const form = overlay.querySelector('#event-form');
      const phrase = overlay.querySelector('#plan-phrase');
      let repeatDays = Array.isArray(event?.repeatDays) ? event.repeatDays : [];
      const setField = (name, value) => { const el = form.querySelector(`[name="${name}"]`); if (el && value) el.value = value; };
      const applyPlan = (plan) => {
        if (plan.title) setField('title', plan.title);
        setField('date', plan.date);
        setField('startTime', plan.startTime);
        setField('repeat', plan.repeat);
        repeatDays = Array.isArray(plan.repeatDays) ? plan.repeatDays : [];
        if (plan.note) setField('description', plan.note);
        form.querySelector('[name="endTime"]').value = plan.endTime || '';
        const preview = overlay.querySelector('#plan-preview');
        if (preview) preview.textContent = describePlan(plan);
      };
      phrase?.addEventListener('input', () => {
        const raw = phrase.value.trim();
        const preview = overlay.querySelector('#plan-preview');
        if (!raw) { if (preview) preview.textContent = 'Titre, date, heure et fréquence se remplissent tout seuls.'; return; }
        applyPlan(parsePlan(raw));
      });
      overlay.querySelectorAll('[data-plan-example]').forEach((chip) => chip.addEventListener('click', () => {
        if (!phrase) return;
        phrase.value = chip.dataset.planExample || '';
        phrase.dispatchEvent(new Event('input', { bubbles: true }));
        phrase.focus();
      }));
      if (focusPhrase) setTimeout(() => phrase?.focus(), 60);
      if (options.phrase && phrase) { phrase.value = options.phrase; phrase.dispatchEvent(new Event('input', { bubbles: true })); setTimeout(() => phrase.focus(), 60); }
      const aiButton = overlay.querySelector('#plan-ai');
      let cooldownUntil = Number(localStorage.getItem('atlas-ai-cooldown-v1') || 0);
      const applyCooldown = () => {
        if (!aiButton) return;
        const left = Math.ceil((cooldownUntil - Date.now()) / 1000);
        if (left > 0) { aiButton.disabled = true; aiButton.textContent = `Réessaie dans ${left} s`; setTimeout(applyCooldown, 1000); }
        else { aiButton.disabled = false; aiButton.textContent = 'Interpréter avec l’IA'; }
      };
      applyCooldown();
      aiButton?.addEventListener('click', async () => {
        const raw = (phrase?.value || '').trim(); if (!raw) return;
        const button = aiButton;
        button.disabled = true; const label = button.textContent; button.textContent = 'Je réfléchis…';
        try {
          const context = getState().events.filter((event) => event.date >= todayStr()).slice(0, 10).map((event) => ({ title: event.title, date: event.date, time: event.startTime || '' }));
          const plan = await askAssistant(raw, context);
          if (plan.action === 'add_event') {
            const localPlan = parsePlan(raw);
            applyPlan(plan);
            const preview = overlay.querySelector('#plan-preview');
            if (preview && describePlan(localPlan) !== describePlan(plan)) preview.textContent = `IA : ${describePlan(plan)} · local : ${describePlan(localPlan)}`;
          } else toast('Je n’ai pas compris. Reformule ou remplis les champs.', 'info');
        } catch (error) {
          if (/quota/i.test(error.message)) { cooldownUntil = Date.now() + 60000; localStorage.setItem('atlas-ai-cooldown-v1', String(cooldownUntil)); }
          toast(`${error.message} J’utilise la compréhension locale.`, 'warning', 6000);
        }
        finally { button.disabled = false; button.textContent = label; applyCooldown(); }
      });
      form.addEventListener('submit', (ev) => {
        ev.preventDefault();
        const data = formData(form);
        const payload = {
          title: (data.title || '').trim() || 'Sans titre',
          date: data.date || todayStr(),
          startTime: data.startTime || '',
          endTime: data.endTime || '',
          color: data.color || pickColor(0),
          projectId: data.projectId || '',
          repeat: data.repeat || 'none',
          repeatDays,
          description: data.description || '',
        };
        if (isEdit) { updateEvent(event.id, payload); toast('Événement enregistré', 'success'); }
        else { createEvent(payload); toast('Événement ajouté', 'success'); }
        close();
      });
    },
  });
}

// ============ import d’emploi du temps ============
function normalizeFeedUrl(raw) {
  let url = String(raw || '').trim(); if (!url) return '';
  if (/^webcal:\/\//i.test(url)) url = 'https://' + url.replace(/^webcal:\/\//i, '');
  if (/^\/\//.test(url)) url = 'https:' + url;
  if (!/^https?:\/\//i.test(url)) url = 'https://' + url;
  return url;
}

export function importScheduleModal(presetUrl = '') {
  const s = getState(); const feeds = s.calendarFeeds || [];
  let parsed = null; let sourceMeta = { url: '', name: '' }; let loading = false;

  const body = `
    <form id="schedule-form">
      <p class="muted small">Colle un lien de calendrier <strong>ICS</strong> (Google Agenda public, emploi du temps d’école, Pronote…), un fichier <code>.ics</code>, ou son contenu. Atlas ne l’envoie à aucun serveur : il lit seulement le lien que tu donnes.</p>
      <label class="field"><span class="field-label">Lien de l’emploi du temps</span><input class="input" name="url" id="schedule-url" type="text" placeholder="https://…/calendar.ics ou webcal://…" value="${escapeHtml(presetUrl)}"></label>
      <div class="form-row">
        <label class="field"><span class="field-label">… ou un fichier .ics</span><input class="input" type="file" id="schedule-file" accept=".ics,text/calendar,text/plain"></label>
        <label class="field"><span class="field-label">Période à importer</span><select class="input" name="months" id="schedule-months"><option value="3">3 mois</option><option value="6" selected>6 mois</option><option value="12">12 mois</option><option value="24">24 mois</option></select></label>
      </div>
      <label class="field"><span class="field-label">… ou colle le contenu ICS</span><textarea class="input" id="schedule-text" rows="3" placeholder="BEGIN:VCALENDAR…"></textarea></label>
      <div class="settings-actions">
        <button class="btn btn-ghost btn-sm" type="button" id="schedule-load">Aperçu</button>
        <button class="btn btn-ghost btn-sm" type="button" id="schedule-clear">Effacer l’aperçu</button>
        <span id="schedule-status" class="muted small" aria-live="polite"></span>
      </div>
      <div id="schedule-preview" class="schedule-preview"></div>
      <div class="modal-footer-inline"><button type="submit" class="btn btn-primary" id="schedule-import" disabled>Importer</button></div>
    </form>
    ${feeds.length ? `<div class="schedule-feeds"><h4>Liens enregistrés</h4><ul class="schedule-feed-list">${feeds.map((f) => `<li><div><strong>${escapeHtml(f.name || 'Emploi du temps')}</strong><span class="muted small">${escapeHtml(f.url || 'fichier importé')} · ${f.count || 0} événement${(f.count || 0) > 1 ? 's' : ''}${f.lastSyncAt ? ` · ${relativeFeedDate(f.lastSyncAt)}` : ''}</span></div><div class="schedule-feed-actions"><button class="btn btn-sm btn-ghost" type="button" data-feed-refresh="${f.id}">Actualiser</button><button class="btn btn-sm btn-ghost" type="button" data-feed-remove="${f.id}">Retirer</button></div></li>`).join('')}</ul></div>` : ''}`;

  return openModal(body, {
    title: 'Importer un emploi du temps', className: 'modal-md',
    onMount: (overlay, close) => {
      const status = overlay.querySelector('#schedule-status'); const preview = overlay.querySelector('#schedule-preview'); const importBtn = overlay.querySelector('#schedule-import');
      const setStatus = (text, tone = '') => { status.textContent = text; status.className = `small ${tone}`; };
      const existingKeys = new Set(getState().events.filter((e) => e.externalUid).map((e) => `${e.externalUid}@${e.externalStart}`));

      async function loadSource() {
        if (loading) return; loading = true; setStatus('Lecture…');
        try {
          const textarea = overlay.querySelector('#schedule-text'); const urlInput = overlay.querySelector('#schedule-url'); const fileInput = overlay.querySelector('#schedule-file'); const months = Number(overlay.querySelector('#schedule-months')?.value) || 6;
          let text = ''; let url = ''; let name = ''; let contentType = '';
          const fetchText = async (target) => {
            const response = await fetch(target, { headers: { Accept: 'text/calendar, text/plain, text/html, application/json, */*' } });
            if (!response.ok) throw new Error(`Le lien répond ${response.status}`);
            return { text: await response.text(), contentType: String(response.headers.get('content-type') || '') };
          };
          if ((textarea.value || '').trim()) { text = textarea.value; name = 'Contenu collé'; }
          else if (fileInput.files?.[0]) { text = await readFileAsText(fileInput.files[0]); name = fileInput.files[0].name; }
          else {
            url = normalizeFeedUrl(urlInput.value);
            if (!url) { setStatus('Donne un lien, un fichier ou du texte ICS.', 'overdue-text'); return; }
            let fetched;
            try { fetched = await fetchText(url); }
            catch {
              // CORS : le navigateur ne peut pas lire le lien, on demande au serveur Atlas de le faire.
              try {
                const identity = deviceIdentity();
                const response = await fetch('/api/atlas?action=fetch-feed', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${identity.deviceId}.${identity.secret}` },
                  body: JSON.stringify({ url }),
                });
                const data = await response.json().catch(() => ({}));
                if (!response.ok) throw new Error(data.error || `Le serveur répond ${response.status}`);
                fetched = { text: data.text, contentType: 'text/calendar' };
                url = data.url || url;
              } catch {
                setStatus('Le site refuse la lecture directe (CORS ou hors ligne) et le serveur n’a pas pu le lire. Télécharge le fichier, puis importe-le ici, ou colle son contenu.', 'overdue-text');
                return;
              }
            }
            text = fetched.text; contentType = fetched.contentType; name = url;
          }
          if (!/BEGIN:VCALENDAR/i.test(text)) {
            // Beaucoup de liens d’emploi du temps sont des pages web qui contiennent le vrai lien ICS.
            const looksHtml = /<html|<!doctype html|<body|<a\s/i.test(text) || contentType.includes('html');
            if (looksHtml && url) {
              setStatus('Page web détectée : je cherche un calendrier dedans…');
              const hrefs = [...text.matchAll(/href=["']([^"']+)["']/gi)].map((m) => m[1]).filter((href) => /\.ics(\?|$)|webcal:\/\//i.test(href));
              for (const href of hrefs.slice(0, 3)) {
                try {
                  const candidate = new URL(href.replace(/^webcal:/i, 'https:'), url).href;
                  const second = await fetchText(candidate);
                  if (/BEGIN:VCALENDAR/i.test(second.text)) { text = second.text; url = candidate; name = candidate; break; }
                } catch { /* essaie le suivant */ }
              }
            }
          }
          if (!/BEGIN:VCALENDAR/i.test(text)) { setStatus('Ce lien ne contient pas de calendrier lisible. Accepté : lien ICS ou webcal, page contenant un lien ICS, fichier ICS, ou texte ICS collé.', 'overdue-text'); return; }
          const rangeStart = todayStr(); const rangeEnd = addMonths(rangeStart, months);
          const result = parseICS(text, { rangeStart, rangeEnd });
          parsed = result; sourceMeta = { url, name: result.name || name };
          const already = result.events.filter((e) => existingKeys.has(`${e.externalUid}@${e.externalStart}`)).length;
          setStatus(`${result.events.length} événement${result.events.length > 1 ? 's' : ''} sur ${months} mois${already ? `, dont ${already} déjà présent${already > 1 ? 's' : ''}` : ''}.`, '');
          preview.innerHTML = result.events.length ? `
            <div class="schedule-preview-head"><strong>${escapeHtml(result.name || name || 'Emploi du temps')}</strong><span>${escapeHtml(formatDateShortFr(rangeStart))} → ${escapeHtml(formatDateShortFr(rangeEnd))}</span></div>
            <ul class="schedule-preview-list">${result.events.slice(0, 8).map((e) => `<li><span class="muted small">${escapeHtml(formatDateShortFr(e.date))}</span>${e.startTime ? `<span class="chip">${escapeHtml(e.startTime)}${e.endTime ? '–' + escapeHtml(e.endTime) : ''}</span>` : ''}<span>${escapeHtml(e.title)}</span></li>`).join('')}</ul>
            ${result.events.length > 8 ? `<p class="muted small">+ ${result.events.length - 8} autres</p>` : ''}
            ${result.warnings.length ? `<p class="muted small">${result.warnings.length} avertissement${result.warnings.length > 1 ? 's' : ''} : ${escapeHtml(result.warnings.slice(0, 2).join(' '))}</p>` : ''}
            <p class="muted small">L’import ajoute les événements manquants sans dupliquer les autres. Tu peux retirer un lien plus tard.</p>`
            : `<p class="muted">Aucun événement dans cette période. Essaie une période plus longue ou vérifie le lien.</p>`;
          importBtn.disabled = !result.events.length;
        } catch (err) { setStatus(`Erreur : ${err.message || err}`, 'overdue-text'); }
        finally { loading = false; }
      }

      overlay.querySelector('#schedule-load')?.addEventListener('click', loadSource);
      overlay.querySelector('#schedule-clear')?.addEventListener('click', () => { parsed = null; preview.innerHTML = ''; importBtn.disabled = true; setStatus(''); });
      // Aperçu automatique : plus besoin de cliquer « Aperçu » avant d'importer.
      overlay.querySelector('#schedule-file')?.addEventListener('change', () => {
        if (overlay.querySelector('#schedule-file')?.files?.[0]) loadSource();
      });
      let textTimer = null;
      overlay.querySelector('#schedule-text')?.addEventListener('input', () => {
        clearTimeout(textTimer);
        textTimer = setTimeout(() => { if ((overlay.querySelector('#schedule-text')?.value || '').trim()) loadSource(); }, 700);
      });
      overlay.querySelector('#schedule-url')?.addEventListener('keydown', (event) => {
        if (event.key === 'Enter') { event.preventDefault(); loadSource(); }
      });
      overlay.querySelector('#schedule-form')?.addEventListener('submit', (e) => {
        e.preventDefault(); if (!parsed?.events?.length) return;
        const result = importScheduleEvents(sourceMeta, parsed.events);
        toast(`${result.added} ajout${result.added > 1 ? 's' : ''}${result.removed ? `, ${result.removed} retiré${result.removed > 1 ? 's' : ''}` : ''}${result.skipped ? `, ${result.skipped} déjà là` : ''}`, 'success');
        close(); navigate('/calendar');
      });
      overlay.querySelectorAll('[data-feed-remove]').forEach((btn) => btn.addEventListener('click', async () => {
        const feed = (getState().calendarFeeds || []).find((f) => f.id === btn.dataset.feedRemove); if (!feed) return;
        if (await confirmDialog(`Retirer « ${feed.name || feed.url} » et ses ${feed.count || 0} événements importés ?`, { title: 'Retirer l’emploi du temps', danger: true, confirmText: 'Retirer' })) { deleteCalendarFeed(feed.id); close(); toast('Emploi du temps retiré', 'success'); }
      }));
      overlay.querySelectorAll('[data-feed-refresh]').forEach((btn) => btn.addEventListener('click', () => {
        const feed = (getState().calendarFeeds || []).find((f) => f.id === btn.dataset.feedRefresh); if (!feed?.url) { setStatus('Ce lien n’a pas d’URL : réimporte le fichier.', 'overdue-text'); return; }
        overlay.querySelector('#schedule-url').value = feed.url; overlay.querySelector('#schedule-text').value = ''; loadSource();
      }));
    },
  });
}

function relativeFeedDate(iso) { const d = new Date(iso); if (isNaN(d.getTime())) return ''; const days = Math.floor((Date.now() - d.getTime()) / 86400000); return days <= 0 ? 'aujourd’hui' : days === 1 ? 'hier' : `il y a ${days} jours`; }

// ============ page ============
export function renderCalendar(params = {}, query = {}) {
  const s = getState();
  calendarItemsIndex = buildItemsIndex(s);
  const today = todayStr();
  const selectedDay = query.day && /^\d{4}-\d{2}-\d{2}$/.test(query.day) ? query.day : today;
  const monthKey = query.month && /^\d{4}-\d{2}$/.test(query.month) ? query.month : selectedDay.slice(0, 7);
  const [year, month] = monthKey.split('-').map(Number);
  const monthIndex = month - 1;
  const matrix = monthMatrix(year, monthIndex);
  const monthLabel = `${FR_MONTHS[monthIndex]} ${year}`;

  const prevKey = (() => { const d = new Date(year, monthIndex - 1, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; })();
  const nextKey = (() => { const d = new Date(year, monthIndex + 1, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; })();

  const planTasks = (s.tasks || [])
    .filter((t) => t.status !== 'done' && !t.scheduledDate && !t.dueDate)
    .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')))
    .slice(0, 12);

  const gridHtml = `
    <div class="calendar-grid">
      <div class="calendar-weekdays">${FR_DAYS_SHORT.map((d) => `<div class="calendar-weekday">${d}</div>`).join('')}</div>
      <div class="calendar-days">
        ${matrix.flat().map((date) => {
          const inMonth = date.slice(0, 7) === monthKey;
          const items = itemsForDate(date, s);
          const isToday = date === today;
          const isSelected = date === selectedDay;
          const shown = items.slice(0, 3);
          const rest = items.length - shown.length;
          return `
            <button class="calendar-day ${inMonth ? '' : 'outside'} ${isToday ? 'today' : ''} ${isSelected ? 'selected' : ''} ${items.length ? 'has-items' : ''}" data-action="select-day" data-date="${date}"
              aria-label="${escapeHtml(formatDateFr(date, true))} — ${items.length} élément${items.length > 1 ? 's' : ''}" aria-current="${isToday ? 'date' : 'false'}" aria-selected="${isSelected}">
              <span class="calendar-day-num">${Number(date.slice(8, 10))}</span>
              <span class="calendar-day-items">
                ${shown.map((it) => `<span class="calendar-chip" style="--chip-color:${it.color}" title="${escapeHtml(it.title)}">${it.type === 'event' ? '' : it.type === 'task' ? '✓' : it.type === 'project' ? '📁' : '📓'}${escapeHtml(truncateChip(it.title))}</span>`).join('')}
                ${rest > 0 ? `<span class="calendar-more">+${rest}</span>` : ''}
              </span>
            </button>`;
        }).join('')}
      </div>
    </div>`;

  // Une seule vraie vue calendrier dans les deux modes : mois, semaine, agenda.
  const view = query.view || 'month';
  const weekStart = startOfWeek(selectedDay);
  const weekEnd = addDays(weekStart, 6);
  const titleLabel = view === 'week'
    ? `${formatDateShortFr(weekStart)} → ${formatDateShortFr(weekEnd)}`
    : view === 'agenda'
      ? `${formatDateShortFr(selectedDay)} → ${formatDateShortFr(addDays(selectedDay, 20))}`
      : monthLabel;

  let viewHtml = '';
  if (view === 'agenda') viewHtml = renderAgenda(s, selectedDay);
  else if (view === 'week') viewHtml = renderWeek(selectedDay, s);
  else viewHtml = `<div class="grid-calendar"><div class="card calendar-card">${gridHtml}</div><div class="calendar-side">${renderDayPanel(selectedDay, s)}</div></div>`;

  const output = `
  <div class="page calendar-page">
    ${planTasks.length ? `<section class="plan-rail" aria-label="Tâches à planifier">
      <div class="plan-rail-head"><h3>À planifier</h3><span class="muted small">Glisse une tâche sur un jour</span></div>
      <ul class="plan-rail-list">${planTasks.map((t) => `<li class="plan-chip" data-task-id="${t.id}" tabindex="0" title="${escapeHtml(t.title || 'Sans titre')}"><span class="plan-chip-dot" aria-hidden="true"></span>${escapeHtml(t.title || 'Sans titre')}</li>`).join('')}</ul>
    </section>` : ''}
    <form class="calendar-express" id="calendar-express">
      <input class="input" id="calendar-express-input" placeholder="En une phrase : « cours mardi 14h toutes les semaines »" aria-label="Décrire un événement en une phrase" autocomplete="off">
      <button class="btn btn-primary btn-sm" type="submit">Ajouter</button>
    </form>
    <p class="muted small calendar-express-preview" id="calendar-express-preview" aria-live="polite"></p>
    <div class="page-toolbar">
      <div class="toolbar-left">
        <div class="calendar-nav">
          <button class="icon-btn" data-action="prev-month" aria-label="${view === 'week' ? 'Semaine précédente' : view === 'agenda' ? '21 jours précédents' : 'Mois précédent'}">${icon('chevron-left')}</button>
          <h2 class="calendar-title" aria-live="polite">${escapeHtml(titleLabel)}</h2>
          <button class="icon-btn" data-action="next-month" aria-label="${view === 'week' ? 'Semaine suivante' : view === 'agenda' ? '21 jours suivants' : 'Mois suivant'}">${icon('chevron-right')}</button>
        </div>
        <button class="btn btn-sm btn-ghost" data-action="go-today">Aujourd’hui</button>
      </div>
      <div class="toolbar-right">
        <div class="view-toggle" aria-label="Vue calendrier">
          <button class="${view === 'month' ? 'active' : ''}" data-action="set-view" data-view="month">Mois</button>
          <button class="${view === 'week' ? 'active' : ''}" data-action="set-view" data-view="week">Semaine</button>
          <button class="${view === 'agenda' ? 'active' : ''}" data-action="set-view" data-view="agenda">Agenda</button>
        </div>
        <button class="btn btn-ghost btn-sm" data-action="plan-assistant">${icon('sunrise')} Assistant</button>
        <button class="btn btn-ghost btn-sm" data-action="import-schedule">${icon('upload')} Emploi du temps</button>
        <button class="btn btn-primary btn-sm" data-action="add-event" data-date="${selectedDay}">${icon('plus')} Événement</button>
      </div>
    </div>

    ${viewHtml}
  </div>`;
  calendarItemsIndex = null;
  return output;
}

function renderWeek(selectedDay, s) {
  const start = startOfWeek(selectedDay);
  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i));
  return `<div class="week-grid">${days.map((d) => renderDayPanel(d, s)).join('')}</div>`;
}

function truncateChip(s, n = 14) { const str = String(s || ''); return str.length > n ? str.slice(0, n - 1) + '…' : str; }

function renderAgenda(s, startDate = todayStr()) {
  const today = todayStr();
  const days = [];
  for (let i = 0; i < 21; i++) days.push(addDays(startDate, i));
  const blocks = days.map((d) => ({ date: d, items: itemsForDate(d, s) })).filter((x) => x.items.length);
  if (!blocks.length) return `<div class="card">${emptyState('calendar', 'Rien de prévu', `Du ${formatDateShortFr(startDate)} au ${formatDateShortFr(addDays(startDate, 20))} : rien pour l’instant.`)}</div>`;
  return `<div class="agenda-list">${blocks.map((b) => `
      <section class="card agenda-day" data-date="${b.date}">
        <h3>${escapeHtml(formatDateFr(b.date, true))} ${b.date === today ? '<span class="chip">Aujourd’hui</span>' : ''}</h3>
        <ul class="event-list">${b.items.map((it) => `
            <li class="event-item" style="--event-color:${it.color}">
              <div class="event-time">${it.time || ''}</div>
              <div class="event-body"><strong>${it.type === 'event' ? '' : it.type === 'task' ? '✅ ' : ''}${escapeHtml(it.title)}</strong></div>
            </li>`).join('')}</ul>
      </section>`).join('')}</div>`;
}

export function mountCalendar(root, params = {}, query = {}) {
  const view = query.view || 'month';
  const selectedDay = query.day && /^\d{4}-\d{2}-\d{2}$/.test(query.day) ? query.day : todayStr();
  if (planAssistantRequested) { planAssistantRequested = false; setTimeout(() => eventFormModal(null, selectedDay, { focusPhrase: true }), 0); }

  function goDate(date, viewOverride = view) { navigate('/calendar', { query: { day: date, month: date.slice(0, 7), view: viewOverride || '' } }); }
  function shiftMonth(delta) {
    if (view === 'week') { goDate(addDays(selectedDay, delta * 7)); return; }
    if (view === 'agenda') { goDate(addDays(selectedDay, delta * 21)); return; }
    const monthKey = query.month || selectedDay.slice(0, 7);
    const [year, month] = monthKey.split('-').map(Number);
    const d = new Date(year, month - 1 + delta, 1);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    navigate('/calendar', { query: { month: key, day: `${key}-01`, view } });
  }

  root.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-action]');
    if (!btn) return;
    const action = btn.dataset.action;
    if (action === 'select-day') { goDate(btn.dataset.date); }
    else if (action === 'prev-month') { shiftMonth(-1); }
    else if (action === 'next-month') { shiftMonth(1); }
    else if (action === 'go-today') { const t = todayStr(); goDate(t); }
    else if (action === 'set-view') navigate('/calendar', { query: { ...query, view: btn.dataset.view } });
    else if (action === 'add-event') eventFormModal(null, btn.dataset.date || query.day || todayStr());
    else if (action === 'plan-assistant') eventFormModal(null, query.day || selectedDay, { focusPhrase: true });
    else if (action === 'event-reminder') { const ev = getEvent(btn.dataset.id); if (ev) { let at = new Date(Date.now() + 3600000); if (ev.date) { at = new Date(`${ev.date}T${ev.startTime || '09:00'}:00`); at.setMinutes(at.getMinutes() - 15); } createReminderModal({ targetType: 'event', targetId: ev.id, title: `Rappel : ${ev.title}`, message: ev.description || '', at: at.toISOString() }); } }
    else if (action === 'edit-event') { const ev = getEvent(btn.dataset.id); if (ev) eventFormModal(ev); }
    else if (action === 'delete-event') { if (await confirmDialog('Supprimer cet événement ?', { title: 'Supprimer', danger: true, confirmText: 'Supprimer' })) { deleteEvent(btn.dataset.id); toast('Événement supprimé', 'success'); } }
    else if (action === 'add-task') createTaskModal({ dueDate: btn.dataset.date || query.day || todayStr() });
    else if (action === 'toggle-task') toggleTask(btn.dataset.id);
    else if (action === 'import-schedule') importScheduleModal();
  });

  // Ajout express : une phrase, Entrée, l’événement est créé. L’IA n’est appelée que si la phrase est incomplète.
  const expressForm = root.querySelector('#calendar-express');
  const expressInput = root.querySelector('#calendar-express-input');
  const expressPreview = root.querySelector('#calendar-express-preview');
  expressInput?.addEventListener('input', () => {
    const raw = expressInput.value.trim();
    if (expressPreview) expressPreview.textContent = raw ? describePlan(parsePlan(raw)) : '';
  });
  expressForm?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const raw = (expressInput?.value || '').trim();
    if (!raw) return;
    const submit = expressForm.querySelector('button[type="submit"]');
    if (submit) submit.disabled = true;
    let plan = parsePlan(raw);
    let usedAi = false;
    try {
      if (!planConfidence(plan)) {
        if (expressPreview) expressPreview.textContent = 'Je réfléchis…';
        try {
          const context = getState().events.filter((item) => item.date >= todayStr()).slice(0, 10).map((item) => ({ title: item.title, date: item.date, time: item.startTime || '' }));
          const aiPlan = await askAssistant(raw, context);
          if (aiPlan.action === 'add_event') { plan = { ...aiPlan, note: plan.note || '' }; usedAi = true; }
        } catch { /* on garde la compréhension locale */ }
      }
      const hasWhen = usedAi || plan.explicit?.date || plan.explicit?.time || plan.explicit?.repeat;
      if (!plan.title || !hasWhen) {
        eventFormModal(null, todayStr(), { focusPhrase: true, phrase: raw });
        return;
      }
      const created = createEvent({ title: plan.title, date: plan.date || todayStr(), startTime: plan.startTime || '', endTime: plan.endTime || '', repeat: plan.repeat || 'none', repeatDays: plan.repeatDays || [], description: plan.note || '' });
      if (expressInput) expressInput.value = '';
      if (expressPreview) expressPreview.textContent = '';
      toastUndo(`Ajouté : ${created.title}`, () => deleteEvent(created.id), 6000);
    } finally { if (submit) submit.disabled = false; }
  });

  // Time blocking : glisser une tâche non planifiée sur un jour (souris ou doigt).
  const DROP_SELECTOR = '.calendar-day[data-date], .day-panel[data-date], .agenda-day[data-date]';
  const planDrop = (taskId, target) => {
    const date = target?.dataset?.date;
    if (!date) return;
    updateTask(taskId, { scheduledDate: date });
    toastUndo(`Planifiée le ${formatDateShortFr(date)}`, () => updateTask(taskId, { scheduledDate: '' }), 5000);
  };
  root.querySelectorAll('.plan-chip').forEach((chip) => makeDragSource(chip, chip.dataset.taskId, { targetSelector: DROP_SELECTOR, onDrop: planDrop }));
  root.querySelectorAll(DROP_SELECTOR).forEach((zone) => makeDropTarget(zone, { onDrop: planDrop }));

  // clavier calendrier : flèches, Home/End, PageUp/PageDown, Entrée
  root.querySelector('.calendar-days')?.addEventListener('keydown', (e) => {
    const cell = e.target.closest('.calendar-day'); if (!cell) return;
    const date = cell.dataset.date;
    let target = null;
    if (e.key === 'ArrowLeft') target = addDays(date, -1);
    else if (e.key === 'ArrowRight') target = addDays(date, 1);
    else if (e.key === 'ArrowUp') target = addDays(date, -7);
    else if (e.key === 'ArrowDown') target = addDays(date, 7);
    else if (e.key === 'Home') target = startOfWeek(date);
    else if (e.key === 'End') target = addDays(startOfWeek(date), 6);
    else if (e.key === 'PageUp') target = addMonths(date, -1);
    else if (e.key === 'PageDown') target = addMonths(date, 1);
    else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); cell.click(); return; }
    if (!target) return;
    e.preventDefault();
    goDate(target);
    setTimeout(() => { document.querySelector(`.calendar-day[data-date="${CSS.escape(target)}"]`)?.focus(); }, 0);
  });
}

export { FR_DAYS };

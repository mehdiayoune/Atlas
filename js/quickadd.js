// quickadd.js — capture rapide : tâche, projet, note, journal, événement, habitude, objectif
import { todayStr, escapeAttr, escapeHtml } from './core.js';
import { openModal, field, input, select, textarea, toast, formData } from './components.js';
import { createTask, createProject, createNote, upsertJournal, createEvent, createHabit, createGoal, getState } from './store.js';
import { createReminder, REMINDER_REPEATS } from './reminders.js';
import { navigate } from './router.js';
import { PROJECT_EMOJIS, HABIT_EMOJIS } from './icons.js';
import { parseQuickTask } from './quickParse.js';

const TYPES = [
  { value: 'task', label: 'Tâche', emoji: '✅' },
  { value: 'project', label: 'Projet', emoji: '📁' },
  { value: 'note', label: 'Note', emoji: '🗒️' },
  { value: 'journal', label: 'Journal', emoji: '📓' },
  { value: 'event', label: 'Événement', emoji: '📅' },
  { value: 'habit', label: 'Habitude', emoji: '🔥' },
  { value: 'goal', label: 'Objectif', emoji: '🎯' },
  { value: 'reminder', label: 'Rappel', emoji: '🔔' },
];

export function openQuickAdd(defaultType = 'task', prefill = {}) {
  const s = getState();
  const projects = s.projects.filter((p) => p.status !== 'archived');
  let currentType = TYPES.some((t) => t.value === defaultType) ? defaultType : 'task';

  const body = `
    <form id="quick-add-form">
      ${field('Type', select('type', TYPES.map((t) => ({ value: t.value, label: `${t.emoji} ${t.label}` })), currentType))}
      ${field('Titre / contenu', input('title', prefill.title || prefill.content || '', { placeholder: 'Qu’est-ce qu’il faut capturer ?', required: true }))}
      <div class="quickadd-extra" id="quickadd-extra"></div>
      <div class="modal-footer-inline">
        <button type="submit" class="btn btn-primary">Ajouter</button>
      </div>
    </form>`;

  const { el, close } = openModal(body, {
    title: 'Capture rapide',
    className: 'modal-md',
    onMount: (overlay) => {
      const form = overlay.querySelector('#quick-add-form');
      const typeSel = form.querySelector('[name="type"]');
      const extra = overlay.querySelector('#quickadd-extra');

      function renderExtra() {
        const type = typeSel.value;
        if (type === 'task') {
          extra.innerHTML = `
            <div class="form-row">
              ${field('Projet', select('projectId', projects.map((p) => ({ value: p.id, label: p.name })), '', { placeholder: 'Aucun projet' }))}
              ${field('Échéance', input('dueDate', '', { type: 'date' }))}
            </div>
            <div class="form-row">
              ${field('Priorité', select('priority', [
                { value: 'low', label: 'Basse' }, { value: 'medium', label: 'Moyenne' }, { value: 'high', label: 'Haute' }, { value: 'urgent', label: 'Urgente' },
              ], 'medium'))}
              ${field('Détails', textarea('description', '', { rows: 3, placeholder: 'Détails, contexte, critères…' }))}
            </div>`;
        } else if (type === 'project') {
          extra.innerHTML = `
            ${field('Description', textarea('description', '', { rows: 3, placeholder: 'Objectif du projet…' }))}
            ${field('Échéance', input('dueDate', '', { type: 'date' }))}`;
        } else if (type === 'note') {
          extra.innerHTML = field('Contenu', textarea('content', '', { rows: 4, placeholder: 'Contenu (markdown)…' }));
        } else if (type === 'journal') {
          extra.innerHTML = `
            <p class="muted small">Le contenu sera ajouté à l’entrée du jour.</p>
            <input type="hidden" name="date" value="${todayStr()}">`;
        } else if (type === 'event') {
          extra.innerHTML = `
            <div class="form-row">
              ${field('Date', input('date', todayStr(), { type: 'date', required: true }))}
              ${field('Heure', input('startTime', '', { type: 'time' }))}
            </div>`;
        } else if (type === 'habit') {
          extra.innerHTML = `${field('Emoji', input('emoji', HABIT_EMOJIS[0] || '🔁'))}`;
        } else if (type === 'goal') {
          extra.innerHTML = `
            <div class="form-row">
              ${field('Objectif numérique', input('target', '100', { type: 'number', min: 1 }))}
              ${field('Unité', input('unit', '', { placeholder: 'km, livres, kg…' }))}
            </div>
            ${field('Échéance', input('deadline', '', { type: 'date' }))}`;
        } else if (type === 'reminder') {
          extra.innerHTML = `
            ${field('Quand', input('at', '', { type: 'datetime-local', required: true }))}
            ${field('Répéter', select('repeat', REMINDER_REPEATS, 'none'))}
            ${field('Message', textarea('content', '', { rows: 3, placeholder: 'Ce qu’il faut faire…' }))}`;
        } else extra.innerHTML = '';

        const typeHelp = {
          task: 'Une action concrète : verbe + résultat. Seul le titre est obligatoire ; tu peux mettre demain, p1, @projet, #tag, 30m dans le titre.',
          project: 'Un projet regroupe plusieurs actions servant un même résultat. Nom + résultat ; description et échéance sont facultatifs.',
          note: 'Une idée ou une connaissance, pas forcément une action. Titre + contenu ; Markdown et checklists sont facultatifs.',
          journal: 'Quelques lignes sont suffisantes. Ce contenu sera ajouté au journal du jour ; humeur/énergie peuvent attendre.',
          event: 'Un événement prend une place à une date. Date obligatoire ; heure facultative.',
          habit: 'Une petite action répétée. Nom + emoji maintenant ; fréquence et objectif peuvent être réglés après.',
          goal: 'Un objectif est un résultat mesurable. Cible + unité + échéance facultatives ; prochaine action à ajouter ensuite.',
          reminder: 'Un rappel dit quoi faire et quand. Titre + heure obligatoires ; répétition et message facultatifs.',
        }[type];
        if (typeHelp) extra.insertAdjacentHTML('beforeend', `<p class="muted small quick-add-type-help">${typeHelp}</p>`);
      }
      renderExtra();
      typeSel.addEventListener('change', renderExtra);

      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const data = formData(form);
        const title = (data.title || '').trim();
        if (!title) return;
        const type = data.type;

        if (type === 'task') {
          const parsed = parseQuickTask(title, getState().projects);
          const t = createTask({
            ...parsed,
            title: parsed.title,
            description: data.description || '',
            projectId: data.projectId || parsed.projectId || '',
            dueDate: data.dueDate || parsed.dueDate || '',
            scheduledDate: parsed.scheduledDate || '',
            priority: parsed.priority || data.priority || 'medium',
            estimatedMinutes: parsed.estimatedMinutes || 0,
          });
          toast('Tâche ajoutée', 'success');
          close(); navigate(`/tasks/${t.id}`); return;
        }
        if (type === 'project') {
          const p = createProject({ name: title, description: data.description || '', dueDate: data.dueDate || '', emoji: PROJECT_EMOJIS[Math.floor(Math.random() * PROJECT_EMOJIS.length)] });
          toast('Projet créé', 'success'); close(); navigate(`/projects/${p.id}`); return;
        }
        if (type === 'note') {
          const n = createNote({ title, content: data.content || '' });
          toast('Note créée', 'success'); close(); navigate(`/notes/${n.id}`); return;
        }
        if (type === 'journal') {
          const date = todayStr();
          const existing = getState().journal.find((j) => j.date === date);
          const content = existing?.content ? `${existing.content}\n\n${title}` : title;
          upsertJournal(date, { content });
          toast('Ajouté au journal', 'success'); close(); navigate(`/journal/${date}`); return;
        }
        if (type === 'event') {
          createEvent({ title, date: data.date || todayStr(), startTime: data.startTime || '' });
          toast('Événement ajouté', 'success'); close(); navigate(`/calendar?day=${data.date || todayStr()}`); return;
        }
        if (type === 'habit') {
          createHabit({ name: title, emoji: data.emoji || '🔁' });
          toast('Habitude créée', 'success'); close(); navigate('/habits'); return;
        }
        if (type === 'goal') {
          const g = createGoal({ title, target: Number(data.target) || 100, unit: data.unit || '', deadline: data.deadline || '' });
          toast('Objectif créé', 'success'); close(); navigate(`/goals/${g.id}`); return;
        }
        if (type === 'reminder') {
          const at = data.at ? new Date(data.at).toISOString() : new Date(Date.now() + 3600000).toISOString();
          createReminder({ title, message: data.content || '', at, repeat: data.repeat || 'none' });
          toast('Rappel créé', 'success'); close(); navigate('/reminders'); return;
        }
      });
    },
  });
  return { close, el };
}

export { escapeAttr, escapeHtml };

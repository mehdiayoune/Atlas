// seed.js — données d'exemple pour découvrir l'app (chargeables depuis Paramètres, remplace tout)
import { uid, nowIso, todayStr, addDays, pickColor } from './core.js';
import { defaultState, replaceState, pushActivity, getState } from './store.js';

const SAMPLE_PROJECTS = [
  { name: 'BUT Informatique', emoji: '🎓', color: '#60a5fa', status: 'in-progress', priority: 'high', category: 'Études', description: 'Année BUT1 : SAE, cours, examens. Objectif : valider l’année avec les meilleures notes possibles.', dueDate: addDays(todayStr(), 60), tags: ['études', 'université'] },
  { name: 'BacMentor', emoji: '🧠', color: '#a78bfa', status: 'in-progress', priority: 'high', category: 'Projet perso', description: 'Application web éducative pour réviser le Bac, avec agent IA personnalisé.', dueDate: addDays(todayStr(), 30), tags: ['code', 'ia'] },
  { name: 'Site personnel', emoji: '🚀', color: '#22d3ee', status: 'in-progress', priority: 'medium', category: 'Projet perso', description: 'Portfolio + hub de suivi. Ce que tu es en train de faire !', tags: ['web'] },
  { name: 'Organisation de vie', emoji: '🌱', color: '#34d399', status: 'in-progress', priority: 'medium', category: 'Perso', description: 'Routines, habitudes, objectifs, revues hebdo.', tags: ['perso'] },
  { name: 'Voyage en Italie', emoji: '🇮🇹', color: '#fbbf24', status: 'idea', priority: 'low', category: 'Perso', description: 'Préparer un voyage : budget, dates, itinéraire, réservations.', dueDate: addDays(todayStr(), 120), tags: ['voyage'] },
];

const SAMPLE_TASK_TITLES = {
  'BUT Informatique': ['Rendre le TP Java', 'Réviser les cours de BD', 'Lire le chapitre réseau', 'S’inscrire aux examens', 'Revoir les SAE'],
  'BacMentor': ['Corriger le bug de connexion', 'Écrire les tests unitaires', 'Améliorer le prompt IA', 'Faire la landing page', 'Déployer la nouvelle version'],
  'Site personnel': ['Choisir les sections', 'Écrire la page projets', 'Ajouter les animations', 'Publier en ligne'],
  'Organisation de vie': ['Faire la revue hebdo', 'Préparer les repas', 'Ranger le bureau', 'Mettre à jour le budget'],
  'Voyage en Italie': ['Comparer les vols', 'Lister les villes à voir', 'Réserver l’hôtel'],
};

const SAMPLE_HABITS = [
  { name: 'Sport', emoji: '🏃', color: '#f87171', description: 'Au moins 30 minutes de sport.', target: 1 },
  { name: 'Lecture', emoji: '📚', color: '#a78bfa', description: '20 pages par jour.', target: 1 },
  { name: 'Coder', emoji: '💻', color: '#60a5fa', description: 'Avancer sur un projet.', target: 1 },
  { name: 'Boire de l’eau', emoji: '💧', color: '#22d3ee', description: '8 verres par jour.', target: 8, unit: 'verres' },
  { name: 'Dormir tôt', emoji: '😴', color: '#818cf8', description: 'Être au lit avant 23 h.', target: 1 },
  { name: 'Méditation', emoji: '🧘', color: '#34d399', description: '10 minutes de calme.', target: 1 },
];

const MOOD_SAMPLES = [3, 4, 4, 3, 5, 4, 3];

export function buildSampleState() {
  const s = defaultState();
  const today = todayStr();

  // Projets
  const projectIds = {};
  SAMPLE_PROJECTS.forEach((p, i) => {
    const id = uid('proj');
    projectIds[p.name] = id;
    s.projects.push({
      id, name: p.name, emoji: p.emoji, color: p.color, status: p.status, priority: p.priority,
      description: p.description, category: p.category || '', tags: p.tags || [],
      createdAt: addDays(today, -30 + i) + 'T09:00:00.000Z', updatedAt: nowIso(),
      startDate: addDays(today, -14), dueDate: p.dueDate || '', milestones: [], links: [], notes: '',
    });
  });

  // Jalons pour les projets clés
  const bm = s.projects.find((p) => p.name === 'BacMentor');
  if (bm) bm.milestones = [
    { id: uid('ms'), title: 'Maquette des pages', done: true, date: '' },
    { id: uid('ms'), title: 'Connexion + comptes', done: true, date: '' },
    { id: uid('ms'), title: 'Agent IA', done: false, date: '' },
    { id: uid('ms'), title: 'Paiement / quotas', done: false, date: '' },
    { id: uid('ms'), title: 'Lancement', done: false, date: '' },
  ];
  const bi = s.projects.find((p) => p.name === 'BUT Informatique');
  if (bi) bi.milestones = [
    { id: uid('ms'), title: 'S1 validé', done: true, date: '' },
    { id: uid('ms'), title: 'S2 validé', done: false, date: '' },
  ];

  // Liens
  if (bm) bm.links = [{ title: 'Dépôt GitHub', url: 'https://github.com' }, { title: 'Maquette', url: 'https://example.com' }];

  // Tâches
  let order = 0;
  for (const [projName, titles] of Object.entries(SAMPLE_TASK_TITLES)) {
    const projectId = projectIds[projName] || '';
    titles.forEach((title, i) => {
      const status = i % 4 === 0 ? 'done' : i % 4 === 1 ? 'doing' : 'todo';
      const dueOffset = i % 3 === 0 ? 0 : i % 3 === 1 ? -1 : i + 2;
      s.tasks.push({
        id: uid('task'), title, description: '', projectId, status,
        priority: i % 4 === 0 ? 'high' : i % 3 === 0 ? 'urgent' : 'medium',
        createdAt: addDays(today, -7) + 'T10:00:00.000Z', updatedAt: nowIso(),
        dueDate: addDays(today, dueOffset), scheduledDate: '',
        tags: i % 2 ? ['exemple'] : [], subtasks: i === 1 ? [{ id: uid('sub'), title: 'Étape 1', done: true }, { id: uid('sub'), title: 'Étape 2', done: false }] : [],
        comments: [], estimatedMinutes: 30 + 15 * (i % 3), spentMinutes: status === 'done' ? 30 : 0,
        order: order++, completedAt: status === 'done' ? addDays(today, -1) + 'T18:00:00.000Z' : null,
      });
    });
  }
  // Tâches du jour sans projet
  s.tasks.push({
    id: uid('task'), title: 'Acheter du pain', description: '', projectId: '', status: 'todo', priority: 'low',
    createdAt: today + 'T08:00:00.000Z', updatedAt: nowIso(), dueDate: today, scheduledDate: '', tags: [], subtasks: [], comments: [],
    estimatedMinutes: 15, spentMinutes: 0, order: order++, completedAt: null,
  });

  // Habitudes
  for (const h of SAMPLE_HABITS) {
    const logs = {};
    for (let i = 13; i >= 0; i--) {
      const d = addDays(today, -i);
      const p = h.name === 'Boire de l’eau' ? 0.7 : 0.75;
      if (Math.random() < p) logs[d] = h.target || 1;
    }
    logs[today] = h.name === 'Boire de l’eau' ? Math.floor((h.target || 8) / 2) : (logs[today] || 0);
    if (logs[today] === 0) delete logs[today];
    s.habits.push({
      id: uid('habit'), name: h.name, emoji: h.emoji, color: h.color, description: h.description || '',
      createdAt: addDays(today, -30) + 'T08:00:00.000Z', frequency: 'daily', weekDays: [0, 1, 2, 3, 4, 5, 6],
      target: h.target || 1, unit: h.unit || '', logs, archived: false,
    });
  }

  // Journal
  const journalNotes = [
    'Bonne journée. J’ai avancé sur mes projets.',
    'Un peu fatigué mais content d’avoir sporté.',
    'Révisions productives. Nouvelle idée pour BacMentor !',
    'Journée calme. Lu un bon chapitre.',
    'Productif : bug corrigé, pages écrites.',
  ];
  for (let i = 4; i >= 0; i--) {
    const date = addDays(today, -i);
    const mood = MOOD_SAMPLES[4 - i] || 4;
    s.journal.push({
      id: uid('jrnl'), date, title: '', content: journalNotes[4 - i] || '', mood, energy: clampSafe(mood + (i % 2 ? -1 : 0), 1, 5),
      tags: i % 2 ? ['travail'] : ['perso'], createdAt: date + 'T21:00:00.000Z', updatedAt: date + 'T21:30:00.000Z',
    });
  }

  // Notes
  s.notes.push(
    { id: uid('note'), title: 'Idées pour Atlas', content: '# Idées\n\n- [ ] Palette de commandes\n- [ ] Revue hebdo automatique\n- [x] Thème sombre\n\n**Ressources** : inspiration, moodboard.', folder: 'Projets', tags: ['idées', 'atlas'], pinned: true, createdAt: addDays(today, -5) + 'T12:00:00.000Z', updatedAt: nowIso() },
    { id: uid('note'), title: 'Courses', content: '- Pain\n- Légumes\n- Fromage\n- Café', folder: 'Perso', tags: [], pinned: false, createdAt: addDays(today, -2) + 'T17:00:00.000Z', updatedAt: nowIso() },
    { id: uid('note'), title: 'Citations', content: '> La discipline est le pont entre les objectifs et l’accomplissement.\n\nNoter ici les phrases qui résonnent.', folder: 'Perso', tags: ['inspiration'], pinned: false, createdAt: addDays(today, -9) + 'T19:00:00.000Z', updatedAt: nowIso() },
    { id: uid('note'), title: 'Commandes utiles', content: '```bash\npython -m http.server 8000\n```\n\nSnippets, commandes, mémos techniques.', folder: 'Tech', tags: ['code'], pinned: false, createdAt: addDays(today, -4) + 'T14:00:00.000Z', updatedAt: nowIso() },
  );

  // Objectifs
  s.goals.push(
    { id: uid('goal'), title: 'Valider le semestre', description: 'Moyenne générale au-dessus de 12.', type: 'boolean', target: 1, current: 0, unit: '', startValue: 0, deadline: addDays(today, 45), status: 'in-progress', createdAt: addDays(today, -20) + 'T09:00:00.000Z', updatedAt: nowIso(), milestones: [], linkedProjectIds: [projectIds['BUT Informatique']].filter(Boolean) },
    { id: uid('goal'), title: 'Lire 24 livres cette année', description: 'Deux livres par mois.', type: 'numeric', target: 24, current: 7, unit: 'livres', startValue: 0, deadline: `${new Date().getFullYear()}-12-31`, status: 'in-progress', createdAt: `${new Date().getFullYear()}-01-05T09:00:00.000Z`, updatedAt: nowIso(), milestones: [], linkedProjectIds: [] },
    { id: uid('goal'), title: 'Courir 100 km ce mois', description: '', type: 'numeric', target: 100, current: 34, unit: 'km', startValue: 0, deadline: addDays(today, 15), status: 'in-progress', createdAt: addDays(today, -45) + 'T09:00:00.000Z', updatedAt: nowIso(), milestones: [], linkedProjectIds: [] },
    { id: uid('goal'), title: 'Lancer BacMentor', description: 'Première version publique.', type: 'milestone', target: 0, current: 0, unit: '', startValue: 0, deadline: addDays(today, 30), status: 'in-progress', createdAt: addDays(today, -25) + 'T09:00:00.000Z', updatedAt: nowIso(), milestones: [
      { id: uid('gm'), title: 'Finir les fonctionnalités', done: false },
      { id: uid('gm'), title: 'Tester avec des élèves', done: false },
      { id: uid('gm'), title: 'Déployer', done: false },
      { id: uid('gm'), title: 'Communiquer', done: true },
    ], linkedProjectIds: [projectIds['BacMentor']].filter(Boolean) },
  );

  // Événements
  s.events.push(
    { id: uid('evt'), title: 'Cours / TP', date: today, startTime: '09:00', endTime: '12:00', description: '', color: '#60a5fa', type: 'event', projectId: '', createdAt: nowIso() },
    { id: uid('evt'), title: 'Rendu BacMentor', date: addDays(today, 3), startTime: '18:00', endTime: '', description: 'Version à tester.', color: '#a78bfa', type: 'event', projectId: projectIds['BacMentor'] || '', createdAt: nowIso() },
    { id: uid('evt'), title: 'Sport', date: today, startTime: '18:30', endTime: '19:30', description: '', color: '#f87171', type: 'event', projectId: '', createdAt: nowIso() },
    { id: uid('evt'), title: 'Revue hebdo', date: addDays(today, (8 - (new Date(today + 'T12:00:00').getDay() || 7)) % 7 || 7), startTime: '19:00', endTime: '19:30', description: '', color: '#34d399', type: 'event', projectId: '', createdAt: nowIso() },
  );

  // Sessions de focus de la semaine
  for (let i = 6; i >= 0; i--) {
    const d = addDays(today, -i);
    const count = i % 2 ? 2 : 4;
    for (let k = 0; k < count; k++) {
      s.focusSessions.push({
        id: uid('focus'), taskId: '', projectId: Object.values(projectIds)[k % Object.values(projectIds).length] || '',
        startedAt: d + `T${String(9 + k * 2).padStart(2, '0')}:00:00.000Z`, endedAt: d + `T${String(9 + k * 2).padStart(2, '0')}:25:00.000Z`,
        durationMinutes: 25, type: 'pomodoro', note: '',
      });
    }
  }

  // Chronique manuelle
  s.activities.push(
    { id: uid('act'), type: 'manual', message: 'Réunion projet BacMentor', at: today + 'T10:30:00.000Z', meta: { category: 'travail', durationMinutes: 45, note: '', manual: true } },
    { id: uid('act'), type: 'manual', message: 'Boxe anglaise', at: addDays(today, -1) + 'T18:00:00.000Z', meta: { category: 'sport', durationMinutes: 60, note: '', manual: true } },
  );

  // Reconstituer quelques entrées de chronique automatiques
  for (const p of s.projects.slice(0, 4)) pushActivity(s, 'project', `Projet créé : ${p.name}`, { id: p.id });
  for (const t of s.tasks.filter((x) => x.status === 'done').slice(0, 5)) pushActivity(s, 'task', `Tâche terminée : ${t.title}`, { id: t.id });

  return s;
}

function clampSafe(v, min, max) { return Math.max(min, Math.min(max, v)); }

export function loadSampleData() {
  const current = getState();
  const sample = buildSampleState();
  // Les exemples remplacent le contenu, pas l’identité ni les préférences de la personne.
  sample.profile = { ...sample.profile, ...(current.profile || {}) };
  sample.settings = { ...sample.settings, ...(current.settings || {}) };
  sample.settings.sampleData = true; // pour ne jamais envoyer les exemples sur un vrai compte
  replaceState(sample);
}
export { pickColor };

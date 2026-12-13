// main.js — démarrage Atlas : routage, rendu, thème, raccourcis, commandes
import { renderDashboard, mountDashboard, openGuidedStart, openDailyRitual } from './pages/dashboard.js';
import { renderProjects, mountProjects, renderProject, mountProject } from './pages/projects.js';
import { renderTasks, mountTasks, renderTaskDetail, mountTaskDetail } from './pages/tasks.js';
import { renderKanban, mountKanban } from './pages/kanban.js';
import { renderCalendar, mountCalendar, requestPlanAssistant } from './pages/calendar.js';
import { renderHabits, mountHabits, renderHabit, mountHabit } from './pages/habits.js';
import { renderJournal, mountJournalList, renderJournalDay, mountJournalDay } from './pages/journal.js';
import { renderNotes, mountNotes, renderNote, mountNote } from './pages/notes.js';
import { renderGoals, mountGoals, renderGoal, mountGoal } from './pages/goals.js';
import { renderFocus, mountFocus } from './pages/focus.js';
import { renderLists, mountLists } from './pages/lists.js';
import { renderPrivacy, mountPrivacy, renderLegal, mountLegal } from './pages/legal.js';
import { renderChronicle, mountChronicle } from './pages/chronicle.js';
import { renderStats, mountStats } from './pages/stats.js';
import { renderReview, mountReview } from './pages/review.js';
import { renderSearch, mountSearch } from './pages/searchPage.js';
import { renderReminders, mountReminders, checkReminders, createReminderModal, registerPeriodicSync, applyQueuedNotificationActions } from './reminders.js';
import { renderSettings, mountSettings } from './pages/settings.js';
import { renderHelp, mountHelp } from './pages/help.js';

import { renderShell, setPageTitle, setActiveNav, titleForPath, updateSidebarProfile, updateThemeToggle, updateNotificationBadge } from './layout.js';
import { parseRoute, matchPath, navigate, setRenderer, redirectLegacyHash, renderWithTransition } from './router.js';
import { getState, setProfile, setSettings, onChange, undoLast, replaceState, STORAGE_KEY, getTask, toggleTask } from './store.js';
import { escapeHtml, todayStr } from './core.js';
import { closeAllModals, toast } from './components.js';
import { installErrorCapture, logError } from './errorLog.js';
import { slugifyHeading } from './markdown.js';
import { openPalette, closePalette, togglePalette, isPaletteOpen, registerCommands } from './palette.js';
import { openQuickAdd } from './quickadd.js';
import { openOnboarding } from './onboarding.js';
import { renderBriefing, mountBriefing } from './briefing.js';
import { openTour, maybeStartTour } from './tour.js';
import './install.js'; // capture l’invite d’installation PWA
import { wirePushSync, pullFeed } from './push.js';
import { wireAccountSync } from './account.js';
import { emptyState } from './components.js';
import { icon } from './icons.js';

// ---------- routes ----------
const ROUTES = [
  { path: '/', title: 'Accueil', render: renderDashboard, mount: mountDashboard },
  { path: '/briefing', title: 'Briefing', render: renderBriefing, mount: mountBriefing },
  { path: '/projects', title: 'Projets', render: renderProjects, mount: mountProjects },
  { path: '/projects/:id', title: 'Projet', render: renderProject, mount: mountProject },
  { path: '/tasks', title: 'Tâches', render: renderTasks, mount: mountTasks },
  { path: '/tasks/:id', title: 'Tâche', render: renderTaskDetail, mount: mountTaskDetail },
  { path: '/kanban', title: 'Tableau', render: renderKanban, mount: mountKanban },
  { path: '/lists', title: 'Listes', render: renderLists, mount: mountLists },
  { path: '/calendar', title: 'Calendrier', render: renderCalendar, mount: mountCalendar },
  { path: '/reminders', title: 'Rappels', render: renderReminders, mount: mountReminders },
  { path: '/habits', title: 'Habitudes', render: renderHabits, mount: mountHabits },
  { path: '/habits/:id', title: 'Habitude', render: renderHabit, mount: mountHabit },
  { path: '/journal', title: 'Journal', render: renderJournal, mount: mountJournalList },
  { path: '/journal/:date', title: 'Journal', render: renderJournalDay, mount: mountJournalDay },
  { path: '/notes', title: 'Notes', render: renderNotes, mount: mountNotes },
  { path: '/notes/:id', title: 'Note', render: renderNote, mount: mountNote },
  { path: '/goals', title: 'Objectifs', render: renderGoals, mount: mountGoals },
  { path: '/goals/:id', title: 'Objectif', render: renderGoal, mount: mountGoal },
  { path: '/focus', title: 'Focus', render: renderFocus, mount: mountFocus },
  { path: '/chronicle', title: 'Chronique', render: renderChronicle, mount: mountChronicle },
  { path: '/stats', title: 'Statistiques', render: renderStats, mount: mountStats },
  { path: '/review', title: 'Revue hebdo', render: renderReview, mount: mountReview },
  { path: '/search', title: 'Recherche', render: renderSearch, mount: mountSearch },
  { path: '/settings', title: 'Paramètres', render: renderSettings, mount: mountSettings },
  { path: '/help', title: 'Aide', render: renderHelp, mount: mountHelp },
  { path: '/confidentialite', title: 'Confidentialité', render: renderPrivacy, mount: mountPrivacy },
  { path: '/mentions-legales', title: 'Mentions légales', render: renderLegal, mount: mountLegal },
];

// ---------- rendu ----------
let rendering = false;
let renderScheduled = false;
let lastRenderedRoute = null;
let lastRenderedPath = null;
let lastContentMarkup = null;
let lastRenderedContentNode = null;

const SIMPLE_PAGE_META = {
  '/briefing': { subtitle: 'Une page, quelques secondes : ce qui est prévu, ce qui demande ton attention, et la seule chose à commencer.' },
  '/projects': { subtitle: 'Un projet = un résultat. Regarde la prochaine action et ce qui bloque ; ignore le reste pour l’instant.' },
  '/projects/:id': { subtitle: 'Clarifie le résultat recherché, puis choisis une prochaine action. Les jalons, notes et liens sont facultatifs.' },
  '/tasks': { subtitle: 'Capture, choisis une action concrète, termine. Commence par Aujourd’hui ou Boîte de réception.' },
  '/tasks/:id': { subtitle: 'Une action concrète. Titre + projet + échéance suffisent ; sous-tâches, rappels et détails peuvent attendre.' },
  '/kanban': { subtitle: 'Fais avancer une tâche : À faire → En cours → Terminé. Si tu hésites, reviens à Tâches.' },
  '/lists': { subtitle: 'Une liste = des choses à cocher. Tu peux la partager par message ou la copier.' },
  '/calendar': { subtitle: 'Ici, tu vois quand c’est prévu, pas tout ce qui reste. Choisis un jour pour voir les détails.' },
  '/reminders': { subtitle: 'Un rappel ne remplace pas une tâche. Dis quoi, quand, et si ça se répète.' },
  '/habits': { subtitle: 'Une petite habitude. Marque aujourd’hui. Un jour sauté ou incomplet ne demande pas de punition.' },
  '/habits/:id': { subtitle: 'Regarde le résultat réel. Ajuste si c’est trop difficile ; marque fait ou sauté sans te punir.' },
  '/journal': { subtitle: 'Quelques lignes suffisent. Ce qui s’est passé, ce que tu ressens, ce qui reste.' },
  '/journal/:date': { subtitle: 'Écris librement. Choisis humeur, énergie, tags et prompts seulement si cela t’aide.' },
  '/notes': { subtitle: 'Notes = connaissance. Tâches = actions. Capture maintenant, relie ou classe plus tard.' },
  '/notes/:id': { subtitle: 'Écris une idée claire. Titre + contenu suffisent. Utilise [[Une note]] ou checklists si utile.' },
  '/goals': { subtitle: 'Un objectif = résultat mesurable. Ajoute une prochaine action ; les jalons sont facultatifs.' },
  '/goals/:id': { subtitle: 'Regarde la progression réelle. Corrige la prochaine action ou l’objectif si la cible ne convient plus.' },
  '/focus': { subtitle: 'Choisis une intention. Travaille. Note le résultat. Les interruptions peuvent attendre.' },
  '/chronicle': { subtitle: 'Retrouve ce qui s’est passé. Filtre ou ajoute une activité ; rien n’est obligatoire à remplir.' },
  '/stats': { subtitle: 'Regarde les tendances, sans en tirer de punition. Ajuste une seule chose à la fois.' },
  '/review': { subtitle: 'Une revue courte : ce qui a avancé, ce qui coince, une prochaine action. Pas besoin de perfection.' },
  '/search': { subtitle: 'Cherche une tâche, projet, note, journal, habitude ou objectif. Si rien ne sort, essaie un mot plus court.' },
  '/settings': { subtitle: 'Reste ici en Mode simple. Change thème, simplicité, rappels et sauvegarde. Exporte régulièrement.' },
  '/help': { subtitle: 'Trois choses suffisent : capture, clarifie, fais une prochaine action. Le reste peut attendre.' },
  '/confidentialite': { subtitle: 'Ce qui est stocké sur ton appareil ou ton serveur, et comment tout supprimer.' },
  '/mentions-legales': { subtitle: 'Qui édite Atlas, où il est hébergé, et ce que tu peux attendre.' },
};

const PAGE_META = {
  '/': { icon: 'home', subtitle: 'Ta journée, ta progression, tes prochaines actions.' },
  '/briefing': { icon: 'sunrise', subtitle: 'Le point court du jour : ce qui est fixe, ce qui change, ce qui bloque, et quoi faire d’abord.' },
  '/projects': { icon: 'projects', subtitle: 'Cadre, avance, termine. Chaque projet a sa progression.' },
  '/projects/:id': { icon: 'project', subtitle: 'Fiche projet complète.' },
  '/tasks': { icon: 'tasks', subtitle: 'Capture, priorise, planifie, termine.' },
  '/tasks/:id': { icon: 'task', subtitle: 'Détails, sous-tâches, commentaires, activité.' },
  '/kanban': { icon: 'kanban', subtitle: 'Visualise le flux. Glisse, ou déplace sans souris.' },
  '/lists': { icon: 'check', subtitle: 'Courses, valise, ménage : des listes à cocher, partageables en un clic.' },
  '/calendar': { icon: 'calendar', subtitle: 'Mois, semaine, agenda. Ce qui est prévu, ce qui reste.' },
  '/reminders': { icon: 'bell', subtitle: 'Rappels, notifications, récurrence, report et briefing.' },
  '/habits': { icon: 'habits', subtitle: 'Une action répétée. Une série qui se construit.' },
  '/habits/:id': { icon: 'habit', subtitle: 'Série, records, régularité, historique.' },
  '/journal': { icon: 'journal', subtitle: 'Ton récit, ta clarté, ta progression intérieure.' },
  '/journal/:date': { icon: 'journal', subtitle: 'Une journée à la fois.' },
  '/notes': { icon: 'notes', subtitle: 'Idées, brouillons, connaissances. Markdown.' },
  '/notes/:id': { icon: 'note', subtitle: 'Note markdown.' },
  '/goals': { icon: 'goals', subtitle: 'Objectifs mesurables, échéances, jalons.' },
  '/goals/:id': { icon: 'goal', subtitle: 'Progression détaillée.' },
  '/focus': { icon: 'focus', subtitle: 'Une session. Un résultat. Une pause.' },
  '/chronicle': { icon: 'chronicle', subtitle: 'Tout ce que tu fais, tracé. Filtre, retrouve, analyse.' },
  '/stats': { icon: 'stats', subtitle: 'Ce qui se passe vraiment.' },
  '/review': { icon: 'review', subtitle: 'Bilan de la semaine + intentions pour la suivante.' },
  '/search': { icon: 'search', subtitle: 'Cherche dans tout.' },
  '/settings': { icon: 'settings', subtitle: 'Thème, données, sauvegarde, préférences.' },
  '/help': { icon: 'help', subtitle: 'Guide + raccourcis.' },
  '/confidentialite': { icon: 'shield', subtitle: 'Ce qui est stocké, où, combien de temps, et comment tout supprimer.' },
  '/mentions-legales': { icon: 'info', subtitle: 'Éditeur, hébergement, responsabilité.' },
};

function metaForRoute(path) {
  if (PAGE_META[path]) return PAGE_META[path];
  for (const key of Object.keys(PAGE_META)) { const p = matchPath(key, path); if (p) return PAGE_META[key]; }
  return { icon: 'sparkles', subtitle: '' };
}

function simpleMetaForRoute(path) {
  if (SIMPLE_PAGE_META[path]) return SIMPLE_PAGE_META[path];
  for (const key of Object.keys(SIMPLE_PAGE_META)) { const p = matchPath(key, path); if (p) return SIMPLE_PAGE_META[key]; }
  return null;
}

export function announce(message) { const el = document.getElementById('sr-announcer'); if (el) el.textContent = message; }

function captureContentRenderSnapshot() {
  const active = document.activeElement;
  const insideContent = !!active?.closest?.('#content');
  if (!insideContent) return null;
  let value; let checked; let selectionStart; let selectionEnd;
  try { if (active.type !== 'file') value = active.value; } catch { /* noop */ }
  try { checked = typeof active.checked === 'boolean' ? active.checked : undefined; } catch { /* noop */ }
  try { selectionStart = active.selectionStart; selectionEnd = active.selectionEnd; } catch { /* noop */ }
  return { id: active.id || '', name: active.getAttribute('name') || '', type: active.type || '', value, checked, selectionStart, selectionEnd, scrollLeft: active.scrollLeft || 0, scrollTop: active.scrollTop || 0 };
}

function detailsKey(el) { return el.id || el.dataset.openKey || `${el.className}|${(el.querySelector('summary')?.textContent || '').trim().slice(0, 40)}`; }
function captureOpenDetails() { const keys = new Set(); document.querySelectorAll('#content details[open]').forEach((el) => keys.add(detailsKey(el))); return keys; }
function restoreOpenDetails(content, keys) {
  if (!keys || !keys.size) return;
  content.querySelectorAll('details').forEach((el) => { if (keys.has(detailsKey(el))) el.open = true; });
}

function restoreContentRenderSnapshot(snapshot) {
  if (!snapshot) return;
  const content = document.getElementById('content'); if (!content) return;
  let target = null;
  if (snapshot.id) target = document.getElementById(snapshot.id);
  if (!target && snapshot.name) target = content.querySelector(`[name="${CSS.escape(snapshot.name)}"]`);
  if (!target) return;
  if (snapshot.value !== undefined && snapshot.type !== 'file') { try { target.value = snapshot.value; } catch { /* noop */ } }
  if (snapshot.checked !== undefined) { try { target.checked = snapshot.checked; } catch { /* noop */ } }
  try { target.scrollLeft = snapshot.scrollLeft; target.scrollTop = snapshot.scrollTop; } catch { /* noop */ }
  try { target.focus({ preventScroll: true }); } catch { try { target.focus(); } catch { /* noop */ } }
  if (typeof snapshot.selectionStart === 'number' && typeof snapshot.selectionEnd === 'number' && target.setSelectionRange) {
    try { target.setSelectionRange(snapshot.selectionStart, snapshot.selectionEnd); } catch { /* noop */ }
  }
}

function scrollToRenderedSection(sectionName) {
  const root = document.getElementById('note-preview'); if (!root || !sectionName) return;
  const wantedSlug = slugifyHeading(sectionName); const wantedText = String(sectionName).trim().toLowerCase();
  const headings = [...root.querySelectorAll('h1, h2, h3, h4')];
  const target = headings.find((h) => h.id === wantedSlug || (h.textContent || '').trim().toLowerCase() === wantedText || slugifyHeading(h.textContent || '') === wantedSlug);
  if (target) target.scrollIntoView({ block: 'start', behavior: 'auto' });
}

export function renderCurrent() {
  if (rendering) return;
  rendering = true;
  try {
    const app = document.getElementById('app');
    const oldContent = document.getElementById('content');
    if (!app || !oldContent) return;

    const savedScrollX = window.scrollX || 0; const savedScrollY = window.scrollY || 0;
    const renderSnapshot = captureContentRenderSnapshot();
    const route = parseRoute();
    const queryKey = new URLSearchParams(route.query).toString();
    const routeKey = `${route.path}?${queryKey}#${route.section || ''}`;
    const pathKey = `${route.path}#${route.section || ''}`;
    const routeChanged = lastRenderedRoute !== routeKey;
    // Changer seulement la query (recherche, filtre) ne doit ni remonter la page ni perdre le focus.
    const pathChanged = lastRenderedPath !== pathKey;
    const inPlaceUpdate = lastRenderedRoute !== null && !pathChanged;

    applyTheme();

    let matchedRoute = null; let params = {};
    for (const r of ROUTES) {
      const p = matchPath(r.path, route.path);
      if (p) { matchedRoute = r; params = p; if (route.section) params.section = route.section; break; }
    }

    let title = 'Introuvable';
    let markup = `<div class="page">${emptyState('search', 'Page introuvable', `La page « ${route.path} » n’existe pas.`, `<a class="btn btn-sm" href="#/">Retour à l’accueil</a>`)}</div>`;
    if (matchedRoute) {
      let html = '';
      try { html = matchedRoute.render(params, route.query) || ''; }
      catch (e) { console.error(e); logError(e, `render ${route.path}`); html = errorState(e); }
      title = titleForPath(route.path) || matchedRoute.title;
      const meta = metaForRoute(route.path);
      const simpleMode = getState().settings.simpleMode !== false;
      app.classList.toggle('simple-mode', simpleMode);
      const introSubtitle = simpleMode ? (simpleMetaForRoute(route.path)?.subtitle || meta.subtitle) : meta.subtitle;
      const intro = route.path === '/' || !introSubtitle ? '' : `
        <header class="page-intro ${simpleMode ? 'page-intro-simple' : ''}">
          <p>${escapeHtml(introSubtitle)}</p>
        </header>`;
      markup = intro + html;
    }

    // Rien de visible n’a changé : ne pas reconstruire le DOM, ne pas perdre focus/scroll, ne pas rejouer l’animation.
    // On ne saute que si c’est le même nœud de contenu (renderShell a pu recréer une coquille vide).
    if (!routeChanged && oldContent === lastRenderedContentNode && markup === lastContentMarkup) {
      setPageTitle(title); setActiveNav(route.path); updateNotificationBadge();
      return;
    }

    // Sur une mise à jour sur place, ne pas refermer les <details> que l’utilisateur avait ouverts.
    const openDetails = inPlaceUpdate ? captureOpenDetails() : null;

    // Remplacer le <main> quand le contenu change : les écouteurs attachés à l’ancien contenu sont jetés (pas de doublons).
    const content = document.createElement('main');
    content.id = 'content'; content.className = `content ${pathChanged ? 'content-enter' : 'content-update'}`;
    content.setAttribute('aria-busy', 'true');
    oldContent.replaceWith(content);
    app.classList.remove('sidebar-open');

    content.innerHTML = markup;
    restoreOpenDetails(content, openDetails);
    content.tabIndex = -1;
    setPageTitle(title);
    setActiveNav(route.path);
    updateNotificationBadge();
    announce(routeChanged ? `${title}. Page chargée.` : `${title}. Contenu mis à jour.`);
    if (matchedRoute) {
      try { matchedRoute.mount?.(content, params, route.query); }
      catch (e) { console.error('Erreur de montage', e); logError(e, `mount ${route.path}`); }
      if (matchedRoute.path === '/notes/:id' && route.section) scrollToRenderedSection(route.section);
      else if (pathChanged) window.scrollTo(0, 0);
      else if (inPlaceUpdate) window.scrollTo(savedScrollX, savedScrollY);
      if (inPlaceUpdate) restoreContentRenderSnapshot(renderSnapshot);
    }
    lastRenderedRoute = routeKey; lastRenderedPath = pathKey; lastContentMarkup = markup; lastRenderedContentNode = content;
    content.setAttribute('aria-busy', 'false'); content.classList.add('content-rendered');
  } finally { rendering = false; }
}

function scheduleRender() { renderCurrent(); }

function errorState(e) {
  return `<div class="card error-card"><h3>Oups, une erreur s’est produite</h3><p class="muted">${escapeHtml(String((e && e.message) || e || 'Erreur inconnue'))}</p><button class="btn btn-sm" id="error-reload">Recharger</button></div>`;
}

// ---------- thème ----------
function contrastTextOn(color) {
  let h = String(color || '').trim(); if (!h.startsWith('#')) return '#ffffff'; h = h.slice(1);
  if (h.length === 3 || h.length === 4) h = [...h.slice(0, 3)].map((c) => c + c).join('');
  if (h.length === 8) h = h.slice(0, 6); if (h.length !== 6 || !/^[0-9a-f]{6}$/i.test(h)) return '#ffffff';
  const nums = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)); const luminanceChannel = (v) => { const x = v / 255; return x <= .03928 ? x / 12.92 : Math.pow((x + .055) / 1.055, 2.4); };
  const r = luminanceChannel(nums[0]); const g = luminanceChannel(nums[1]); const b = luminanceChannel(nums[2]); const luminance = .2126 * r + .7152 * g + .0722 * b;
  const contrastOnBlack = (luminance + .05) / .05; const contrastOnWhite = 1.05 / (luminance + .05); return contrastOnBlack > contrastOnWhite ? '#000000' : '#ffffff';
}

let themeSwitchTimer = null;

export function applyTheme() {
  const s = getState();
  const root = document.documentElement;
  const nextTheme = s.profile.theme === 'light' ? 'light' : 'dark';
  // Pendant un changement de thème, on coupe les transitions de couleur :
  // sinon le texte transite encore de l’ancien thème (fond déjà clair, texte sombre).
  if (root.dataset.theme && root.dataset.theme !== nextTheme) {
    root.classList.add('theme-switching');
    clearTimeout(themeSwitchTimer);
    themeSwitchTimer = setTimeout(() => root.classList.remove('theme-switching'), 220);
  }
  root.dataset.theme = nextTheme;
  root.style.setProperty('--accent', s.profile.accent || '#9b7cff');
  root.style.setProperty('--accent-contrast', contrastTextOn(s.profile.accent || '#9b7cff'));
  root.classList.toggle('reduce-motion', !!s.settings.reduceMotion);
  root.classList.toggle('glass-effects', !!s.settings.glassEffects);
  // Confort de lecture : taille, densité, contraste, espacement des lignes.
  root.dataset.textScale = s.settings.textScale || 'normal';
  root.classList.toggle('density-compact', s.settings.density === 'compact');
  root.classList.toggle('high-contrast', !!s.settings.highContrast);
  root.classList.toggle('reading-spacing', !!s.settings.readingSpacing);
  const themeColor = document.querySelector('meta[name="theme-color"]');
  if (themeColor) themeColor.setAttribute('content', root.dataset.theme === 'light' ? '#efeade' : '#0b1618');
  updateThemeToggle();
  updateSidebarProfile();
  updateNotificationBadge();
}

function toggleTheme() { const s = getState(); setProfile({ theme: s.profile.theme === 'light' ? 'dark' : 'light' }); applyTheme(); }

// ---------- commandes palette ----------
function registerAtlasCommands() {
  registerCommands([
    { id: 'guided-start', label: 'Parcours guidé pas à pas', hint: 'Commencer', icon: 'check-circle', keywords: 'guide aide commencer premiere action clarifier', run: openGuidedStart },
    { id: 'daily-ritual', label: 'Rituel du jour', hint: 'Intention + revue', icon: 'calendar', keywords: 'daily sunsama matin soir shutdown review intention resultat prochaine action', run: openDailyRitual },
    { id: 'briefing', label: 'Briefing du jour', hint: 'Aujourd’hui', icon: 'sunrise', keywords: 'briefing resume matin soir digest aujourdhui point', run: () => navigate('/briefing') },
    { id: 'onboarding', label: 'Premiers pas', hint: 'Prise en main', icon: 'help', keywords: 'onboarding guide tutoriel commencer debutant', run: () => openOnboarding() },
    { id: 'tour', label: 'Faire le tour d’Atlas', hint: 'Tutoriel', icon: 'help', keywords: 'tour tutoriel guide apprendre utiliser', run: () => openTour() },
    { id: 'toggle-mode', label: 'Changer de mode (simple / avancé)', hint: 'Interface', icon: 'settings', keywords: 'simple advanced avance basculer mode', run: () => { setSettings({ simpleMode: getState().settings.simpleMode === false }); document.dispatchEvent(new CustomEvent('atlas:rendershell')); } },
    { id: 'add-task', label: 'Nouvelle tâche', hint: 'Capture', icon: 'tasks', keywords: 'ajouter task tache', run: () => openQuickAdd('task') },
    { id: 'add-project', label: 'Nouveau projet', hint: 'Capture', icon: 'projects', keywords: 'ajouter project projet', run: () => openQuickAdd('project') },
    { id: 'add-note', label: 'Nouvelle note', hint: 'Capture', icon: 'note', keywords: 'ajouter note', run: () => openQuickAdd('note') },
    { id: 'add-journal', label: 'Écrire le journal', hint: 'Journal', icon: 'journal', keywords: 'journal aujourdhui', run: () => navigate('/journal/' + todayStr()) },
    { id: 'add-habit', label: 'Nouvelle habitude', hint: 'Habitudes', icon: 'habits', keywords: 'ajouter habitude', run: () => openQuickAdd('habit') },
    { id: 'add-event', label: 'Nouvel événement', hint: 'Calendrier', icon: 'calendar', keywords: 'ajouter event evenement', run: () => openQuickAdd('event') },
    { id: 'new-list', label: 'Nouvelle liste', hint: 'Courses, valise…', icon: 'check', keywords: 'liste courses valise menage partager', run: () => navigate('/lists') },
    { id: 'plan-assistant', label: 'Planifier en une phrase', hint: 'Assistant', icon: 'sunrise', keywords: 'assistant ia phrase planifier evenement calendrier naturel', run: () => { requestPlanAssistant(); navigate('/calendar'); } },
    { id: 'add-goal', label: 'Nouvel objectif', hint: 'Objectifs', icon: 'goals', keywords: 'ajouter objectif', run: () => openQuickAdd('goal') },
    { id: 'add-reminder', label: 'Nouveau rappel', hint: 'Notifications', icon: 'bell', keywords: 'rappel notification snooze digest', run: () => createReminderModal() },
    { id: 'reminders', label: 'Rappels & notifications', hint: 'Suivi', icon: 'bell', keywords: 'rappel notification digest snooze', run: () => navigate('/reminders') },
    { id: 'start-focus', label: 'Démarrer un focus', hint: 'Pomodoro', icon: 'focus', keywords: 'pomodoro timer focus', run: () => navigate('/focus') },
    { id: 'chronicle-add', label: 'Ajouter à la chronique', hint: 'Suivi', icon: 'chronicle', keywords: 'activite log', run: () => navigate('/chronicle') },
    { id: 'toggle-theme', label: 'Changer de thème', hint: 'Sombre / clair', icon: 'moon', keywords: 'theme dark light sombre clair', run: toggleTheme },
    { id: 'export', label: 'Exporter une sauvegarde', hint: 'Données', icon: 'download', keywords: 'backup export json sauvegarde', run: () => navigate('/settings') },
    { id: 'review', label: 'Revue de la semaine', hint: 'Analyse', icon: 'review', keywords: 'weekly bilan', run: () => navigate('/review') },
  ]);
}

// ---------- clavier ----------
let gPending = false; let gTimer = null;
const G_MAP = { p: '/projects', t: '/tasks', k: '/kanban', c: '/calendar', h: '/habits', j: '/journal', n: '/notes', g: '/goals', s: '/stats', f: '/focus', r: '/review', ',': '/settings', '?': '/help', ' ': '/' };

function isTyping(target) {
  if (!target) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
}

function onGlobalKeydown(e) {
  // Palette
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); togglePalette(); return; }
  if ((e.ctrlKey || e.metaKey) && e.key === '/') { e.preventDefault(); navigate('/help'); return; }

  if (e.key === 'Escape') { if (isPaletteOpen()) closePalette(); else closeAllModals(); return; }
  // Annuler (hors champ de saisie pour laisser le navigateur annuler le texte)
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !isTyping(e.target)) { e.preventDefault(); undoLast(); return; }
  if (isPaletteOpen()) return;
  if (document.querySelector('.modal-overlay')) return;
  if (isTyping(e.target)) return;
  if (e.ctrlKey || e.metaKey || e.altKey) return;

  const key = e.key;

  if (gPending) {
    gPending = false; clearTimeout(gTimer);
    const target = G_MAP[key.toLowerCase()];
    if (target) { e.preventDefault(); navigate(target); }
    return;
  }

  if (key === 'g' || key === 'G') { gPending = true; clearTimeout(gTimer); gTimer = setTimeout(() => { gPending = false; }, 900); return; }

  switch (key) {
    case 'n': case 'N': e.preventDefault(); openQuickAdd('task'); break;
    case 'p': case 'P': e.preventDefault(); openQuickAdd('project'); break;
    case 'j': case 'J': e.preventDefault(); navigate('/journal/' + todayStr()); break;
    case 'h': case 'H': e.preventDefault(); navigate('/habits'); break;
    case 'f': case 'F': e.preventDefault(); navigate('/focus'); break;
    case '/': e.preventDefault(); navigate('/search'); break;
    case '?': e.preventDefault(); navigate('/help'); break;
    case 't': case 'T': e.preventDefault(); toggleTheme(); break;
    case 'k': case 'K': e.preventDefault(); togglePalette(); break;
    default: break;
  }
}

// ---------- démarrage ----------
function motionDisabled() { return document.documentElement.classList.contains('reduce-motion') || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches; }

function onInteractionFeedback(e) {
  if (motionDisabled()) return;
  const target = e.target?.closest?.('button:not(:disabled), a[href], summary, [role="checkbox"], input[type="checkbox"], select'); if (!target) return;
  const rect = target.getBoundingClientRect(); const x = Number.isFinite(e.clientX) && e.clientX ? e.clientX : rect.left + rect.width / 2; const y = Number.isFinite(e.clientY) && e.clientY ? e.clientY : rect.top + rect.height / 2;
  const ripple = document.createElement('span'); ripple.className = 'click-ripple'; ripple.setAttribute('aria-hidden', 'true'); ripple.style.left = `${x}px`; ripple.style.top = `${y}px`; document.body.appendChild(ripple); setTimeout(() => ripple.remove(), 520);
  target.classList.add('atlas-press'); setTimeout(() => target.classList.remove('atlas-press'), 180);
}

function boot() {
  installErrorCapture();
  const app = document.getElementById('app');
  renderShell(app);
  applyTheme();

  setRenderer(renderCurrent);
  redirectLegacyHash();
  window.addEventListener('popstate', () => renderWithTransition());
  // Compatibilité : un ancien lien (ou du code qui pose location.hash) est converti en URL propre.
  window.addEventListener('hashchange', () => {
    if (!location.hash.startsWith('#/')) return;
    history.replaceState({}, '', location.hash.slice(1));
    renderWithTransition();
  });
  document.addEventListener('keydown', onGlobalKeydown);
  document.addEventListener('pointerdown', onInteractionFeedback);
  document.addEventListener('click', (event) => { if (event.target.closest('#error-reload')) location.reload(); });

  // Une seule animation de validation pour toutes les tâches de l’app.
  document.addEventListener('click', (event) => {
    const btn = event.target.closest('[data-action="toggle-task"]');
    if (!btn) return;
    const card = btn.closest('.task-card, .task-line, .kanban-card, .habit-row, tr');
    const task = getTask(btn.dataset.id);
    if (!card || !task || task.status === 'done') return; // rouvrir : comportement normal
    event.stopPropagation();
    event.preventDefault();
    if (card.classList.contains('leaving')) return; // double clic : on ignore
    card.classList.add('leaving');
    btn.classList.add('check-anim');
    setTimeout(() => toggleTask(btn.dataset.id), 260);
  }, true);

  document.addEventListener('atlas:palette', () => openPalette());
  document.addEventListener('atlas:quickadd', (e) => openQuickAdd(e.detail?.type || 'task', { title: e.detail?.title || '' }));
  document.addEventListener('atlas:toggletheme', () => toggleTheme());
  document.addEventListener('atlas:applytheme', () => applyTheme());
  document.addEventListener('atlas:save-error', (e) => { try { toast(`Sauvegarde impossible : ${e.detail?.error || 'espace insuffisant ?'}`, 'error', 6000); } catch { /* noop */ } });
  document.addEventListener('atlas:rendershell', () => { const el = document.getElementById('app'); if (el) { renderShell(el); renderCurrent(); } });
  document.addEventListener('atlas:tourdone', () => {
    const s = getState();
    const fresh = !s.tasks.length && !s.projects.length && !s.notes.length && !s.habits.length && !s.journal.length && !s.goals.length;
    if (fresh && !s.settings.onboarded) setTimeout(() => openOnboarding(), 300);
  });

  // Mise à jour PWA : le bouton est dans la coquille, donc délégation stable.
  document.addEventListener('click', async (e) => {
    if (!e.target.closest('#update-reload')) return;
    const registration = await navigator.serviceWorker.getRegistration();
    const worker = registration?.waiting || registration?.installing;
    if (worker) worker.postMessage({ type: 'SKIP_WAITING' });
    else location.reload();
  });

  // re-render global quand les données changent (sauf mutations silencieuses qui n'émettent pas)
  onChange(() => { if (!rendering) scheduleRender(); });

  // synchronisation entre onglets (même appareil)
  window.addEventListener('storage', (e) => {
    if (e.key !== STORAGE_KEY || !e.newValue) return;
    try { replaceState(JSON.parse(e.newValue)); } catch (err) { console.warn('Sync onglets impossible', err); }
  });

  registerAtlasCommands();
  wirePushSync();
  wireAccountSync();

  renderCurrent();
  // Actions « Reporter / Fait » cliquées sur une notification pendant que l’app était fermée.
  applyQueuedNotificationActions().catch(() => {});
  // Si les notifications sont déjà activées, récupère l’emploi du temps rafraîchi par le serveur.
  setTimeout(() => { pullFeed().catch(() => {}); }, 1200);

  // Première visite : une prise en main courte, jamais bloquante, mémorisée.
  {
    const s = getState();
    const fresh = !s.tasks.length && !s.projects.length && !s.notes.length && !s.habits.length && !s.journal.length && !s.goals.length;
    // Premier lancement : tutoriel d’abord, puis la question du compte sur un carnet vide.
    if (fresh && !s.settings.tourDone) maybeStartTour();
    else if (fresh && !s.settings.onboarded) setTimeout(() => openOnboarding(), 450);
    else maybeStartTour();
  }

  // Rappels : vérification périodique + rattrapage + digest
  checkReminders();
  setInterval(checkReminders, 15000);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { applyQueuedNotificationActions().catch(() => {}); checkReminders(); } });
  window.addEventListener('focus', checkReminders);
  window.addEventListener('online', checkReminders);

  // Actions depuis notifications navigateur / service worker
  if (navigator.serviceWorker) {
    navigator.serviceWorker.addEventListener('message', async (e) => {
      const data = e.data || {}; const reminders = await import('./reminders.js');
      if (data.type === 'snooze-reminder' && data.reminderId) reminders.snoozeReminder(data.reminderId, Number(data.minutes) || 10);
      if (data.type === 'dismiss-reminder' && data.reminderId) reminders.dismissReminder(data.reminderId);
      if (data.type === 'reminder-clicked' && data.reminderId) reminders.markReminderNotificationReadByReminder?.(data.reminderId);
      if (data.type === 'navigate' && data.url) location.hash = data.url.startsWith('#') ? data.url : '#' + data.url;
      if (data.type === 'check-reminders') checkReminders();
    });
  }

  // PWA : service worker + offline app shell + mise à jour visible
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    window.addEventListener('load', async () => {
      try {
        const registration = await navigator.serviceWorker.register('/sw.js');
        setupServiceWorkerUpdates(registration);
        await registerPeriodicSync();
      } catch (e) { console.warn('Service worker indisponible', e); }
    });
  }
}

function showUpdateBanner() { const el = document.getElementById('update-banner'); if (el) el.hidden = false; }

function setupServiceWorkerUpdates(registration) {
  if (!registration) return;
  const hadController = !!navigator.serviceWorker.controller;
  if (registration.waiting && hadController) showUpdateBanner();
  registration.addEventListener('updatefound', () => {
    const worker = registration.installing;
    worker?.addEventListener('statechange', () => {
      if (worker.state === 'installed' && navigator.serviceWorker.controller) showUpdateBanner();
    });
  });
  let reloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    // clients.claim() au premier install ne doit pas recharger la page en plein onboarding.
    if (!hadController || reloading) return; reloading = true; location.reload();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') { registration.update().catch(() => {}); return; }
    // En arrière-plan : activer la version en attente pour que la prochaine ouverture soit à jour.
    (registration.waiting || registration.installing)?.postMessage({ type: 'SKIP_WAITING' });
  });
  // Vérifier maintenant, puis régulièrement : une PWA laissée ouverte ne doit pas rester périmée.
  registration.update().catch(() => {});
  setInterval(() => registration.update().catch(() => {}), 30 * 60 * 1000);
}

boot();

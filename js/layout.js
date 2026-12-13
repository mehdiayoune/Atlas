// layout.js — squelette de l'application : sidebar, topbar, navigation
import { escapeHtml } from './core.js';
import { icon } from './icons.js';
import { getState } from './store.js';
import { navigate } from './router.js';
import { todayStr, formatDateFr } from './core.js';

export const NAV = [
  {
    group: 'Principal',
    items: [
      { path: '/', label: 'Accueil', icon: 'home', title: 'Accueil' },
      { path: '/briefing', label: 'Résumé', icon: 'sunrise', title: 'Résumé du jour' },
      { path: '/projects', label: 'Projets', icon: 'projects', title: 'Projets' },
      { path: '/tasks', label: 'Tâches', icon: 'tasks', title: 'Tâches' },
      { path: '/lists', label: 'Listes', icon: 'check', title: 'Listes' },
      { path: '/kanban', label: 'Tableau', icon: 'kanban', title: 'Tableau' },
      { path: '/calendar', label: 'Calendrier', icon: 'calendar', title: 'Calendrier' },
    ],
  },
  {
    group: 'Suivi',
    items: [
      { path: '/reminders', label: 'Rappels', icon: 'bell', title: 'Rappels & notifications' },
      { path: '/habits', label: 'Habitudes', icon: 'habits', title: 'Habitudes' },
      { path: '/journal', label: 'Journal', icon: 'journal', title: 'Journal' },
      { path: '/notes', label: 'Notes', icon: 'notes', title: 'Notes' },
      { path: '/goals', label: 'Objectifs', icon: 'goals', title: 'Objectifs' },
      { path: '/focus', label: 'Concentration', icon: 'focus', title: 'Concentration' },
      { path: '/chronicle', label: 'Historique', icon: 'chronicle', title: 'Historique' },
    ],
  },
  {
    group: 'Analyse',
    items: [
      { path: '/stats', label: 'Statistiques', icon: 'stats', title: 'Statistiques' },
      { path: '/review', label: 'Bilan', icon: 'review', title: 'Bilan de la semaine' },
      { path: '/search', label: 'Recherche', icon: 'search', title: 'Recherche' },
    ],
  },
  {
    group: 'Système',
    items: [
      { path: '/settings', label: 'Paramètres', icon: 'settings', title: 'Paramètres' },
      { path: '/help', label: 'Aide', icon: 'help', title: 'Aide & raccourcis' },
    ],
  },
];

const EXTRA_TITLES = {
  '/projects/:id': 'Projet',
  '/tasks/:id': 'Tâche',
  '/habits/:id': 'Habitude',
  '/notes/:id': 'Note',
  '/goals/:id': 'Objectif',
  '/journal/:date': 'Journal',
};

export function allNavItems() { return NAV.flatMap((g) => g.items); }

// Marque Atlas animée : un « A » tenu dans un cercle de boussole, avec un point en orbite.
function brandMark() {
  return `<svg class="brand-mark" viewBox="0 0 32 32" width="22" height="22" aria-hidden="true" focusable="false">
    <circle class="brand-ring" cx="16" cy="16" r="13.2"/>
    <path class="brand-tick" d="M16 1.4v3M16 27.6v3M1.4 16h3M27.6 16h3"/>
    <g class="brand-needle">
      <path class="needle-main" d="M16 6.8 19.1 16h-6.2z"/>
      <path class="needle-tail" d="M16 25.2 12.9 16h6.2z"/>
    </g>
    <circle class="brand-hub" cx="16" cy="16" r="1.7"/>
  </svg>`;
}

export const SIMPLE_NAV = [
  {
    group: '',
    items: [
      allNavItems().find((x) => x.path === '/') || { path: '/', label: 'Accueil', icon: 'home' },
      allNavItems().find((x) => x.path === '/briefing') || { path: '/briefing', label: 'Briefing', icon: 'sunrise' },
      allNavItems().find((x) => x.path === '/tasks') || { path: '/tasks', label: 'Tâches', icon: 'tasks' },
      allNavItems().find((x) => x.path === '/lists') || { path: '/lists', label: 'Listes', icon: 'check' },
      allNavItems().find((x) => x.path === '/projects') || { path: '/projects', label: 'Projets', icon: 'projects' },
      allNavItems().find((x) => x.path === '/calendar') || { path: '/calendar', label: 'Calendrier', icon: 'calendar' },
      allNavItems().find((x) => x.path === '/reminders') || { path: '/reminders', label: 'Rappels', icon: 'bell' },
      allNavItems().find((x) => x.path === '/settings') || { path: '/settings', label: 'Paramètres', icon: 'settings' },
    ],
  },
];

export function isSimpleMode() { return getState().settings.simpleMode !== false; }

export function titleForPath(path) {
  if (path === '/briefing') return 'Résumé du jour';
  if (path === '/confidentialite') return 'Confidentialité';
  if (path === '/mentions-legales') return 'Mentions légales';
  const item = allNavItems().find((i) => i.path === path);
  if (item) return item.title || item.label;
  if (path.startsWith('/projects/')) return 'Projet';
  if (path.startsWith('/tasks/')) return 'Tâche';
  if (path.startsWith('/habits/')) return 'Habitude';
  if (path.startsWith('/notes/')) return 'Note';
  if (path.startsWith('/goals/')) return 'Objectif';
  if (path.startsWith('/journal/')) return 'Journal';
  return 'Atlas';
}

export function renderShell(appEl) {
  const simpleMode = isSimpleMode();
  const navSource = simpleMode ? SIMPLE_NAV : NAV;
  const navHtml = navSource.map((group) => `
    <div class="nav-group">
      ${group.group ? `<div class="nav-group-label">${escapeHtml(group.group)}</div>` : ''}
      ${group.items.map((item) => `
        <a class="nav-item" href="#${item.path}" data-nav-path="${item.path}">
          <span class="nav-icon">${icon(item.icon)}</span>
          <span class="nav-label">${escapeHtml(item.label)}</span>
        </a>`).join('')}
    </div>`).join('');

  appEl.classList.toggle('simple-mode', simpleMode);
  appEl.innerHTML = `
    <a class="skip-link" id="skip-link" href="#content">Aller au contenu</a>
    <aside class="sidebar" id="sidebar">
      <div class="sidebar-brand">
        <a class="brand" href="#/" aria-label="Atlas Azimut, retour à l’accueil">
          <span class="brand-logo" aria-hidden="true">${brandMark()}</span>
          <span class="brand-name">Atlas</span>
          <span class="brand-suite">Azimut</span>
        </a>
        <button class="icon-btn sidebar-close" id="sidebar-close" aria-label="Fermer le menu">${icon('x')}</button>
      </div>
      <button class="quick-add-btn" id="quick-add" type="button">${icon('plus')} <span>Ajouter</span> <kbd>N</kbd></button>
      <nav class="sidebar-nav" id="sidebar-nav">${navHtml}</nav>
      <div class="sidebar-footer">
        <svg class="sidebar-compass" viewBox="-100 -100 200 200" aria-hidden="true" focusable="false">
          <circle r="92"/><circle r="70"/>
          <path d="M0-88 9-9 88 0 9 9 0 88-9 9-88 0-9-9Z"/>
          <path d="M0-62 6-6 62 0 6 6 0 62-6 6-62 0-6-6Z" transform="rotate(45)"/>
        </svg>
        <button class="user-chip" id="open-settings" type="button">
          <span class="avatar" id="sidebar-avatar">?</span>
          <span class="user-info">
            <span class="user-name" id="sidebar-name">Profil</span>
            <span class="user-sub">Local par défaut</span>
          </span>
        </button>
      </div>
    </aside>
    <div class="sidebar-backdrop" id="sidebar-backdrop"></div>
    <div class="main">
      <div class="update-banner" id="update-banner" role="status" hidden>
        <span>Une nouvelle version d’Atlas est prête.</span>
        <button class="btn btn-sm btn-primary" id="update-reload" type="button">Mettre à jour</button>
      </div>
      <header class="topbar" id="topbar">
        <div class="topbar-left">
          <button class="icon-btn" id="sidebar-toggle" aria-label="Menu">${icon('menu')}</button>
          <h1 class="page-title" id="page-title">Accueil</h1>
        </div>
        <div class="topbar-right">
          <button class="icon-btn briefing-topbar-btn" id="open-briefing" type="button" aria-label="Briefing du jour" title="Briefing du jour">${icon('sunrise')}</button>
          <button class="icon-btn notif-bell" id="notifications-toggle" type="button" aria-label="Rappels & notifications"><span aria-hidden="true">${icon('bell')}</span><span class="notif-badge" id="notif-badge" hidden>0</span></button>
          <button class="search-trigger" id="open-palette" type="button" aria-label="Rechercher Ctrl K">
            ${icon('search')} <span class="search-trigger-label">Rechercher</span> <kbd>Ctrl K</kbd>
          </button>
          <button class="icon-btn" id="theme-toggle" type="button" aria-label="Changer de thème">${icon('moon')}</button>
          <button class="btn btn-primary btn-sm" id="topbar-add" type="button" aria-label="Nouveau">${icon('plus')} <span class="hide-sm">Nouveau</span></button>
        </div>
      </header>
      <main class="content" id="content"></main>
    </div>`;

  // bindings
  const app = document.getElementById('app');
  document.getElementById('skip-link')?.addEventListener('click', (e) => { e.preventDefault(); document.getElementById('content')?.focus(); });
  document.getElementById('sidebar-toggle')?.addEventListener('click', () => app.classList.toggle('sidebar-open'));
  document.getElementById('sidebar-close')?.addEventListener('click', () => app.classList.remove('sidebar-open'));
  document.getElementById('notifications-toggle')?.addEventListener('click', () => navigate('/reminders'));
  document.getElementById('open-briefing')?.addEventListener('click', () => navigate('/briefing'));
  document.getElementById('sidebar-backdrop')?.addEventListener('click', () => app.classList.remove('sidebar-open'));
  document.getElementById('open-settings')?.addEventListener('click', () => navigate('/settings'));
  document.getElementById('open-palette')?.addEventListener('click', () => document.dispatchEvent(new CustomEvent('atlas:palette')));
  document.getElementById('quick-add')?.addEventListener('click', () => document.dispatchEvent(new CustomEvent('atlas:quickadd')));
  document.getElementById('topbar-add')?.addEventListener('click', () => document.dispatchEvent(new CustomEvent('atlas:quickadd')));
  document.getElementById('theme-toggle')?.addEventListener('click', () => document.dispatchEvent(new CustomEvent('atlas:toggletheme')));

  document.querySelectorAll('.nav-item').forEach((a) => a.addEventListener('click', () => app.classList.remove('sidebar-open')));

  // Navigation mobile + capture rapide (3–5 destinations + FAB)
  const mobileNav = document.createElement('nav');
  mobileNav.className = 'mobile-bottom-nav'; mobileNav.setAttribute('aria-label', 'Navigation mobile');
  mobileNav.innerHTML = `
    <a class="mobile-nav-item" href="#/" data-nav-path="/" aria-label="Accueil"><span>${icon('home')}</span><small>Accueil</small></a>
    <a class="mobile-nav-item" href="#/tasks" data-nav-path="/tasks" aria-label="Tâches"><span>${icon('tasks')}</span><small>Tâches</small></a>
    <button class="mobile-add" id="mobile-add" type="button" aria-label="Ajouter">${icon('plus')}</button>
    <a class="mobile-nav-item" href="#/projects" data-nav-path="/projects" aria-label="Projets"><span>${icon('projects')}</span><small>Projets</small></a>
    <a class="mobile-nav-item" href="#/calendar" data-nav-path="/calendar" aria-label="Calendrier"><span>${icon('calendar')}</span><small>Cal.</small></a>`;
  appEl.appendChild(mobileNav);
  document.getElementById('mobile-add')?.addEventListener('click', () => document.dispatchEvent(new CustomEvent('atlas:quickadd')));
  mobileNav.querySelectorAll('.mobile-nav-item').forEach((a) => a.addEventListener('click', () => app.classList.remove('sidebar-open')));

  const announcer = document.createElement('div');
  announcer.id = 'sr-announcer'; announcer.className = 'sr-only'; announcer.setAttribute('aria-live', 'polite');
  appEl.appendChild(announcer);
  updateSidebarProfile();
  updateThemeToggle();
}

export function setPageTitle(title, subtitle = '') {
  const el = document.getElementById('page-title');
  if (el) el.textContent = title;
  document.title = `${title} — Atlas`;
}

export function setActiveNav(path) {
  const matches = [];
  let bestLen = -1;
  const links = document.querySelectorAll('.nav-item, .mobile-nav-item');
  for (const a of links) {
    const p = a.getAttribute('data-nav-path');
    const isMatch = p === '/' ? path === '/' : path === p || path.startsWith(p + '/');
    if (isMatch && p.length > bestLen) { bestLen = p.length; }
    a.classList.remove('active');
    a.removeAttribute('aria-current');
    if (isMatch) matches.push({ a, p, isMatch });
  }
  // choisir le préfixe le plus long parmi tous les liens
  for (const { a, p } of matches) { if (p.length === bestLen) { a.classList.add('active'); a.setAttribute('aria-current', 'page'); } }
}

export function updateSidebarProfile() {
  const s = getState();
  const nameEl = document.getElementById('sidebar-name');
  const avatarEl = document.getElementById('sidebar-avatar');
  if (nameEl) nameEl.textContent = s.profile.name || 'Profil';
  if (avatarEl) avatarEl.textContent = (s.profile.name || '?').trim().charAt(0).toUpperCase() || '?';
}

export function updateNotificationBadge() {
  const badge = document.getElementById('notif-badge'); if (!badge) return;
  const s = getState(); const unread = (s.notifications || []).filter((n) => !n.read).length; const overdue = (s.reminders || []).filter((r) => r.enabled && new Date(r.snoozeUntil || r.at).getTime() <= Date.now()).length;
  const count = unread + overdue;
  const displayCount = count > 99 ? '99+' : String(count); badge.textContent = displayCount; badge.hidden = count === 0;
  document.getElementById('notifications-toggle')?.setAttribute('aria-label', count ? `Rappels & notifications (${displayCount})` : 'Rappels & notifications');
}

export function updateThemeToggle() {
  const btn = document.getElementById('theme-toggle');
  if (!btn) return;
  const theme = document.documentElement.dataset.theme || 'dark';
  btn.innerHTML = icon(theme === 'dark' ? 'sun' : 'moon');
  btn.title = theme === 'dark' ? 'Thème clair' : 'Thème sombre';
}

export function todayBadge() { return formatDateFr(todayStr(), true); }

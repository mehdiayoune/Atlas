// tour.js — tutoriel interactif : montre l’interface réelle, une idée à la fois.
// Positionnement mesuré APRÈS le scroll (pas pendant), toujours contenu dans l’écran.
import { setSettings, getState } from './store.js';
import { navigate } from './router.js';
import { openAccountModal } from './account.js';
import { openInstallGuide } from './install.js';
import { todayStr } from './core.js';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const STEPS = [
  { route: '/', target: null, title: 'Bienvenue ! On fait le tour ?', text: 'Deux minutes pour voir où tout se trouve. Si tu veux arrêter, appuie sur Échap.', intro: true },
  { route: '/', target: ['#simple-title', '.hero-title'], title: 'Voici ton carnet', text: 'Atlas garde tes idées, tes devoirs et tes projets au même endroit.' },
  { route: '/', target: ['#simple-capture-input', '[data-action="create-task"]'], title: 'Écris ce que tu dois faire', text: 'Une phrase suffit. Tu n’as pas besoin de remplir des cases.', example: 'Appeler Paul demain' },
  { route: '/', target: ['.simple-capture-preview', '.hero-sub'], title: 'Atlas a compris', text: 'Il montre la date ou le projet qu’il a reconnus. Tu vérifies, puis tu cliques sur Ajouter.', example: 'demain → la date de demain' },
  { route: '/', target: ['.simple-priorities .task-card', '.task-card', '.grid-2 .card'], title: 'Une seule chose à la fois', text: 'Trois idées maximum. Fais la première, puis reviens.', example: 'La première ligne est celle à faire maintenant.' },
  { route: '/', target: ['.briefing-strip'], title: 'Ton résumé du jour', text: 'Un petit point : ce qui est prévu, ce qui est en retard, et par quoi commencer.', example: 'Clique sur Ouvrir pour le voir en entier.' },
  { route: '/briefing', target: ['.briefing-next'], title: 'Le résumé complet', text: 'Tout ce qui compte aujourd’hui, en une page. Ouvre-le quand tu ne sais plus quoi faire.', example: 'Le matin pour t’organiser, le soir pour finir.' },
  { route: '/tasks', target: ['#quick-add-task', '.page-toolbar'], title: 'Toutes tes tâches', text: 'Elles sont rangées ici : aujourd’hui, en retard, plus tard, terminées. Tu peux même t’engager sur une seule chose du jour.', example: 'Tu peux en ajouter une en haut.' },
  { route: '/lists', target: ['#list-create', '.lists-grid .list-card', '.page'], title: 'Tes listes', text: 'Courses, valise, choses à faire : une liste se coche, et se partage en un clic.', example: 'Coche ce que tu as déjà pris.' },
  { route: '/kanban', target: ['.kanban-card', '.kanban-col-head', '.kanban'], title: 'Le tableau', text: 'Trois colonnes : à faire, en cours, terminé. Glisse une carte pour la faire avancer.', example: 'Une seule carte « en cours » à la fois.' },
  { route: '/projects', target: ['.page-toolbar', '.simple-projects .card', '.projects-grid .card', '.page'], title: 'Tes projets', text: 'Un projet, c’est un grand but avec plusieurs choses à faire. Exemple : « Faire mon site ».', example: 'Atlas te dit quoi faire ensuite.' },
  { route: '/calendar', target: ['.view-toggle'], title: 'Ton calendrier', text: 'Ce qui se passe aujourd’hui ou plus tard. Tu peux écrire une phrase, glisser une tâche sur un jour, ou importer ton emploi du temps.', example: 'Mois pour voir loin, agenda pour voir proche.' },
  { route: '/notes', target: ['[data-action="create-note"]', '.page-toolbar'], title: 'Tes notes', text: 'Pour écrire librement : une idée, un cours, une recette. Pour relier deux notes, écris [[le nom de l’autre]].', example: 'Une note peut parler d’une autre note.' },
  { route: '/habits', target: ['.habit-card', '[data-action="create-habit"]', '.page-toolbar'], title: 'Tes habitudes', text: 'Les choses à refaire souvent : boire de l’eau, lire, bouger. Tu coches chaque jour.', example: 'Un jour raté n’est pas une punition.' },
  { route: '/journal', target: ['.journal-card', '.page-toolbar', '.page'], title: 'Ton journal', text: 'Quelques lignes sur ta journée : ce que tu as aimé, ce qui t’a embêté, ce que tu retiens.', example: 'Une phrase suffit.' },
  { route: '/goals', target: ['.goal-card', '.page-toolbar', '.page'], title: 'Tes objectifs', text: 'Un but plus grand : lire 12 livres, courir 10 km. Atlas montre où tu en es.', example: 'Un objectif peut avoir des étapes.' },
  { route: '/focus', target: ['.timer-display', '.timer-ring', '.focus-timer-card'], title: 'Le minuteur', text: 'Travaille 25 minutes, puis repose-toi 5. Un peu à la fois, sans te disperser.', example: 'Choisis une tâche et lance le minuteur.' },
  { route: '/search', target: ['#search-input', '#open-palette'], title: 'Tout retrouver', text: 'Écris un mot : Atlas cherche dans tes tâches, tes notes et tes projets. Ctrl+K fait la même chose partout.', example: 'Tape « cours » pour retrouver tes cours.' },
  { route: '/settings', target: ['[data-action="enable-push"]', '#settings-reminders h2', '#settings-reminders'], title: 'Être prévenu même fermé', text: 'Autorise les notifications pour recevoir tes rappels quand Atlas est fermé. Sur iPhone, installe d’abord l’app sur l’écran d’accueil. Le bouton Diagnostic dit ce qui manque.', example: 'Paramètres → Rappels → Activer.' },
  { route: '/settings', target: ['#settings-account h2', '#settings-account'], title: 'Tes réglages', text: 'Couleurs, taille du texte, sauvegarde, notifications : tout se règle ici.', example: 'Tu peux changer le mode simple ou avancé.' },
  { route: '/', target: null, title: 'À toi de jouer !', text: 'Choisis par quoi commencer. Tu peux revoir ce tour dans Aide, ou avec Ctrl+K.', final: true },
];

const PAD = 6;
const MARGIN = 12;
let overlay = null;
let stepIndex = 0;
let previouslyFocused = null;
let restWasOpen = null;
let rafPending = false;

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const prefersReduced = () => document.documentElement.classList.contains('reduce-motion') || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

function mascot() {
  return `<svg class="tour-mascot-svg" viewBox="0 0 96 110" aria-hidden="true" focusable="false">
    <ellipse class="mascot-ground" cx="48" cy="104" rx="18" ry="4"/>
    <g class="mascot-figure">
      <g class="mascot-leg mascot-leg-left"><path d="M40 84v15"/><path d="M35 100h9"/></g>
      <g class="mascot-leg mascot-leg-right"><path d="M56 84v15"/><path d="M52 100h9"/></g>
      <path class="mascot-arm mascot-arm-rest" d="M27 58 17 68"/>
      <path class="mascot-arm mascot-arm-point" d="M69 55 86 43"/>
      <circle class="mascot-body" cx="48" cy="58" r="26"/>
      <circle class="mascot-cheek" cx="32" cy="64" r="4"/>
      <circle class="mascot-cheek" cx="64" cy="64" r="4"/>
      <g class="mascot-eyes">
        <ellipse class="mascot-eye" cx="39" cy="53" rx="4.2" ry="5.2"/>
        <ellipse class="mascot-eye" cx="57" cy="53" rx="4.2" ry="5.2"/>
        <circle class="mascot-pupil" cx="39" cy="54" r="1.9"/>
        <circle class="mascot-pupil" cx="57" cy="54" r="1.9"/>
      </g>
      <path class="mascot-mouth" d="M42 66c3 3.2 9 3.2 12 0"/>
      <g class="mascot-badge"><circle cx="48" cy="78" r="6.5"/><path d="M48 74v3.4l2.4 1.6"/></g>
      <path class="mascot-antenna" d="M48 32V25"/>
      <circle class="mascot-tip" cx="48" cy="22" r="4"/>
    </g>
  </svg>`;
}

function ensureHome() {
  const path = location.hash.replace(/^#/, '').split('?')[0] || '/';
  if (path !== '/') navigate('/');
}

function stepTarget(step) {
  if (!step.target) return null;
  const selectors = Array.isArray(step.target) ? step.target : [step.target];
  for (const selector of selectors) { const el = document.querySelector(selector); if (el) return el; }
  return null;
}

function renderCard() {
  const step = STEPS[stepIndex];
  const dots = STEPS.map((_, i) => `<span class="tour-dot ${i === stepIndex ? 'active' : ''}"></span>`).join('');
  const card = overlay.querySelector('.tour-card');
  card.innerHTML = `
    <div class="tour-progressbar" aria-hidden="true"><i style="width:${((stepIndex + 1) / STEPS.length) * 100}%"></i></div>
    <p class="tour-progress" aria-live="polite">Étape ${stepIndex + 1} sur ${STEPS.length}</p>
    <h2 id="tour-title" tabindex="-1">${step.title}</h2>
    <p class="tour-text">${step.text}</p>
    ${step.example ? `<p class="tour-example"><span>Exemple</span><code>${step.example}</code></p>` : ''}
    ${step.final ? `<div class="tour-final-actions">
      <button class="btn btn-primary btn-sm" type="button" data-tour-action="capture">Essayer : ajouter une action</button>
      <button class="btn btn-ghost btn-sm" type="button" data-tour-action="project">Créer un projet</button>
      <button class="btn btn-ghost btn-sm" type="button" data-tour-action="journal">Écrire le journal</button>
      <button class="btn btn-ghost btn-sm" type="button" data-tour-action="focus">Lancer un focus</button>
      <button class="btn btn-ghost btn-sm" type="button" data-tour-action="account">Créer un compte</button>
      <button class="btn btn-ghost btn-sm" type="button" data-tour-action="list">Créer une liste</button>
      <button class="btn btn-ghost btn-sm" type="button" data-tour-action="install">Installer l’application</button>
    </div>` : ''}
    <div class="tour-actions">
      <span class="tour-dots" aria-hidden="true">${dots}</span>
      ${stepIndex > 0 ? `<button class="btn btn-ghost btn-sm" type="button" data-tour="prev">Précédent</button>` : ''}
      <button class="btn btn-primary" type="button" data-tour="next">${stepIndex === STEPS.length - 1 ? 'Terminer' : step.intro ? 'Commencer' : 'Suivant'}</button>
    </div>`;
  card.setAttribute('aria-labelledby', 'tour-title');
  card.classList.remove('tour-card-in');
  void card.offsetWidth;
  card.classList.add('tour-card-in');
}

function cardPosition(rect, cardWidth, cardHeight, viewportWidth, viewportHeight) {
  const centeredLeft = rect.left + rect.width / 2 - cardWidth / 2;
  const sideTop = rect.top;
  const options = [
    { top: rect.bottom + 12, left: centeredLeft },              // dessous
    { top: rect.top - cardHeight - 12, left: centeredLeft },    // dessus
    { top: sideTop, left: rect.right + 12 },                    // droite
    { top: sideTop, left: rect.left - cardWidth - 12 },         // gauche
  ].map((position) => {
    const left = clamp(position.left, MARGIN, viewportWidth - cardWidth - MARGIN);
    const top = clamp(position.top, MARGIN, viewportHeight - cardHeight - MARGIN);
    const overlapWidth = Math.max(0, Math.min(left + cardWidth, rect.right) - Math.max(left, rect.left));
    const overlapHeight = Math.max(0, Math.min(top + cardHeight, rect.bottom) - Math.max(top, rect.top));
    return { left, top, overlap: overlapWidth * overlapHeight };
  });
  // Le moins de chevauchement possible ; à égalité, plutôt en dessous.
  options.sort((a, b) => a.overlap - b.overlap || b.top - a.top);
  return options[0];
}

function place() {
  if (!overlay) return;
  const step = STEPS[stepIndex];
  const target = stepTarget(step);
  const spot = overlay.querySelector('.tour-spotlight');
  const card = overlay.querySelector('.tour-card');
  const vw = window.innerWidth;
  const vh = window.innerHeight;

  card.style.maxHeight = `${vh < 640 ? Math.round(vh * 0.44) : vh - MARGIN * 2}px`;

  if (!target) {
    spot.hidden = true;
    card.classList.remove('centered', 'centered-bottom');
    // Positionnement explicite : plus fiable que de compter sur une transform CSS.
    const centeredWidth = Math.min(370, vw - 24);
    card.style.width = `${centeredWidth}px`;
    const centeredHeight = card.offsetHeight;
    card.style.left = `${Math.round((vw - centeredWidth) / 2)}px`;
    card.style.top = `${Math.max(MARGIN, Math.round((vh - centeredHeight) / 2))}px`;
    card.style.right = 'auto';
    card.style.bottom = 'auto';
    const cr = card.getBoundingClientRect();
    placeMascot(cr.left, cr.top, cr.width, cr.height, null, vw, vh);
    return;
  }

  // Scroll instantané PUIS mesure : c’était le bug du tutoriel qui sortait de l’écran.
  // On place la cible vers le haut pour laisser la carte respirer en dessous,
  // au lieu de la centrer (la carte chevauchait alors l’élément visé).
  const before = target.getBoundingClientRect();
  const cardHeightNow = card.offsetHeight;
  // Place la cible pour que la carte tienne dessous si possible, sinon dessus.
  const maxTopForBelow = vh - cardHeightNow - before.height - MARGIN - 14;
  let desiredTop;
  if (maxTopForBelow >= MARGIN) desiredTop = Math.max(MARGIN, Math.min(140, vh * 0.2, maxTopForBelow));
  else desiredTop = Math.max(MARGIN, Math.min(vh - MARGIN - before.height, cardHeightNow + MARGIN + 14));
  if (Math.abs(before.top - desiredTop) > 4) window.scrollBy(0, before.top - desiredTop);
  const rawRect = target.getBoundingClientRect();
  // Une section plus haute que l’écran : on en montre une portion, sinon la carte n’a jamais de place.
  const maxSpot = vh * 0.42;
  const rect = rawRect.height > maxSpot
    ? { left: rawRect.left, right: rawRect.right, top: rawRect.top, width: rawRect.width, height: maxSpot, bottom: rawRect.top + maxSpot }
    : rawRect;
  spot.hidden = false;
  const spotLeft = clamp(rect.left - PAD, 4, vw - 8);
  const spotTop = clamp(rect.top - PAD, 4, vh - 8);
  spot.style.left = `${spotLeft}px`;
  spot.style.top = `${spotTop}px`;
  spot.style.width = `${Math.max(24, Math.min(rect.width + PAD * 2, vw - spotLeft - 4))}px`;
  spot.style.height = `${Math.max(24, Math.min(rect.height + PAD * 2, vh - spotTop - 4))}px`;

  card.classList.remove('centered', 'centered-bottom');
  const cardWidth = Math.min(370, vw - MARGIN * 2);
  card.style.width = `${cardWidth}px`;
  const cardHeight = card.offsetHeight;
  const position = cardPosition(rect, cardWidth, cardHeight, vw, vh);
  const cardLeft = clamp(position.left, MARGIN, vw - cardWidth - MARGIN);
  const cardTop = clamp(position.top, MARGIN, vh - cardHeight - MARGIN);
  card.style.left = `${cardLeft}px`;
  card.style.top = `${cardTop}px`;
  card.style.right = 'auto';
  card.style.bottom = 'auto';
  placeMascot(cardLeft, cardTop, cardWidth, cardHeight, rect, vw, vh);
}

function placeMascot(cardLeft, cardTop, cardWidth, cardHeight, rect, vw, vh) {
  const el = overlay?.querySelector('.tour-mascot');
  if (!el) return;
  const mw = 92;
  const mh = 106;
  let left = clamp(cardLeft + cardWidth - mw + 16, 8, vw - mw - 8);
  let top = cardTop - mh + 8;
  if (top < 8) {
    top = clamp(cardTop + cardHeight - 8, 8, vh - mh - 8);
    left = clamp(cardLeft - 18, 8, vw - mw - 8);
  }
  el.style.left = `${left}px`;
  el.style.top = `${top}px`;

  // Les pupilles suivent la cible, la main pointe vers elle.
  const centerX = left + mw / 2;
  const targetCenterX = rect ? rect.left + rect.width / 2 : centerX;
  el.style.setProperty('--look-x', `${clamp((targetCenterX - centerX) / 34, -2, 2)}px`);
  el.classList.toggle('pointing', !!rect);

  const previousLeft = Number(el.dataset.left || -999);
  const previousTop = Number(el.dataset.top || -999);
  if (Math.hypot(left - previousLeft, top - previousTop) > 12) {
    el.classList.add('walking');
    clearTimeout(el._walkTimer);
    el._walkTimer = setTimeout(() => el.classList.remove('walking'), 700);
  }
  el.dataset.left = left;
  el.dataset.top = top;

  el.classList.remove('talking');
  void el.offsetWidth;
  el.classList.add('talking');
  clearTimeout(el._talkTimer);
  el._talkTimer = setTimeout(() => el.classList.remove('talking'), 1100);
}

function schedulePlace() {
  if (rafPending) return;
  rafPending = true;
  requestAnimationFrame(() => { rafPending = false; place(); });
}

let updateToken = 0;

async function waitForTarget(step, timeout = 700) {
  const started = Date.now();
  let target = stepTarget(step);
  while (!target && Date.now() - started < timeout) { await sleep(60); target = stepTarget(step); }
  return target;
}

async function update() {
  const token = ++updateToken;
  const step = STEPS[stepIndex];
  if (step.route) { navigate(step.route); await sleep(40); if (step.target) await waitForTarget(step); }
  if (token !== updateToken) return; // un clic plus récent a pris la main
  renderCard();
  const mascotEl = overlay?.querySelector('.tour-mascot');
  mascotEl?.classList.toggle('waving', !!step.intro);
  mascotEl?.classList.toggle('celebrating', !!step.final);
  const target = stepTarget(step);
  if (target && step.prepare) {
    const details = target.closest?.('details') || (target.tagName === 'DETAILS' ? target : null);
    if (details && restWasOpen === null) restWasOpen = details.open;
    try { step.prepare(target); } catch { /* noop */ }
  }
  requestAnimationFrame(() => {
    place();
    overlay?.querySelector('#tour-title')?.focus({ preventScroll: true });
    setTimeout(schedulePlace, 450); // les pages qui se re-rendent après montage
  });
}

function next() {
  if (stepIndex >= STEPS.length - 1) { finish(); return; }
  stepIndex++;
  update();
}

function prev() {
  if (stepIndex > 0) { stepIndex--; update(); }
}

function runFinalAction(action) {
  setSettings({ tourDone: true });
  closeTour();
  if (action === 'capture') document.dispatchEvent(new CustomEvent('atlas:quickadd', { detail: { type: 'task' } }));
  else if (action === 'project') document.dispatchEvent(new CustomEvent('atlas:quickadd', { detail: { type: 'project' } }));
  else if (action === 'journal') navigate(`/journal/${todayStr()}`);
  else if (action === 'focus') navigate('/focus');
  else if (action === 'account') openAccountModal();
  else if (action === 'install') openInstallGuide();
  else if (action === 'list') navigate('/lists');
}

function finish() {
  setSettings({ tourDone: true });
  closeTour();
  document.dispatchEvent(new CustomEvent('atlas:tourdone'));
}

function onKeydown(event) {
  if (!overlay) return;
  if (event.key === 'Escape') { event.preventDefault(); finish(); return; }
  if (event.key === 'ArrowRight') { event.preventDefault(); next(); return; }
  if (event.key === 'ArrowLeft') { event.preventDefault(); prev(); return; }
  if (event.key === 'Enter') {
    if (event.target?.closest?.('button')) return; // laisse le bouton faire son travail
    event.preventDefault(); next(); return;
  }
  if (event.key === 'Tab') {
    const focusables = [...overlay.querySelectorAll('.tour-card button')];
    if (!focusables.length) return;
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
  }
}

export function closeTour() {
  if (!overlay) return;
  overlay._cleanup?.();
  overlay.remove();
  overlay = null;
  if (restWasOpen !== null) {
    const rest = document.querySelector('.simple-rest');
    if (rest) rest.open = restWasOpen;
    restWasOpen = null;
  }
  try { previouslyFocused?.focus?.(); } catch { /* noop */ }
}

export async function openTour() {
  ensureHome();
  await new Promise((resolve) => setTimeout(resolve, 180)); // laisse le routeur rendre l’accueil
  closeTour();
  stepIndex = 0;
  previouslyFocused = document.activeElement;

  overlay = document.createElement('div');
  overlay.className = 'tour-overlay';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.setAttribute('aria-label', 'Tutoriel Atlas');
  overlay.innerHTML = `<div class="tour-spotlight" aria-hidden="true"></div><div class="tour-mascot" aria-hidden="true">${mascot()}</div><div class="tour-card" tabindex="-1"></div>`;
  document.body.appendChild(overlay);

  overlay.addEventListener('click', (event) => {
    const finalAction = event.target.closest('[data-tour-action]');
    if (finalAction) { runFinalAction(finalAction.dataset.tourAction); return; }
    const btn = event.target.closest('[data-tour]');
    if (!btn) return;
    if (btn.dataset.tour === 'next') next();
    else if (btn.dataset.tour === 'prev') prev();
  });
  document.addEventListener('keydown', onKeydown, true);
  window.addEventListener('resize', schedulePlace);
  document.addEventListener('scroll', schedulePlace, true);
  overlay._cleanup = () => {
    document.removeEventListener('keydown', onKeydown, true);
    window.removeEventListener('resize', schedulePlace);
    document.removeEventListener('scroll', schedulePlace, true);
  };

  update();
  return { close: closeTour };
}

// À appeler au démarrage : le tutoriel est obligatoire une fois par appareil.
export function maybeStartTour() {
  if (getState().settings.tourDone) return false;
  // Ne pas détourner un lien profond (notification, partage) vers l’accueil.
  if (location.pathname !== '/' && location.pathname !== '/index.html') return false;
  setTimeout(() => { if (!overlay) openTour(); }, 700);
  return true;
}

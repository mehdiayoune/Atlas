// tour.js — tutoriel interactif : montre l’interface réelle, une idée à la fois.
import { setSettings } from './store.js';
import { navigate } from './router.js';

const STEPS = [
  { target: '.simple-welcome', title: 'Bienvenue dans Atlas', text: 'Atlas est ton carnet personnel : ce que tu dois faire, ce que tu suis, ce que tu apprends. Tout reste sur cet appareil, sauf si tu crées un compte.' },
  { target: '#simple-capture-input', title: 'Écris une action', text: 'Un verbe et un résultat suffisent. Tu peux aussi ajouter « demain », « p1 », « @Projet », « #tag » ou « 30m » dans la même phrase.' },
  { target: '.simple-capture-preview', title: 'Atlas montre ce qu’il a compris', text: 'Avant d’ajouter, cet aperçu t’explique comment la phrase sera interprétée. Rien n’est créé tant que tu n’as pas cliqué « Ajouter ».' },
  { target: '.simple-priorities', title: 'Une seule chose à la fois', text: 'Trois priorités maximum. Commence par la première, termine-la, puis reviens. Le reste peut attendre.' },
  { target: '.briefing-strip', title: 'Le point du jour', text: 'Quand tu veux un résumé : ce qui est prévu, ce qui bloque, et par quoi commencer. Le briefing s’ouvre en un clic.' },
  { target: '.simple-rest', title: 'Le reste ne te saute pas dessus', text: 'Rituel du jour, projets et guide sont repliés ici. Ouvre-les seulement quand tu en as besoin.', prepare: (el) => { el.open = true; } },
  { target: '.sidebar-nav', title: 'Tout est là, mais hiérarchisé', text: 'Mode simple montre l’essentiel. Le Mode avancé débloque les filtres, le Kanban, les habitudes, le focus, les statistiques et la revue.' },
  { target: null, title: 'Tu connais l’essentiel', text: 'Capture, choisis une chose, termine. Tu peux revoir ce tour depuis Aide ou Ctrl+K. Rien n’est perdu en explorant.' },
];

const prefersReduced = () => document.documentElement.classList.contains('reduce-motion') || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

let overlay = null;
let stepIndex = 0;
let previouslyFocused = null;

function ensureHome() {
  const path = location.hash.replace(/^#/, '').split('?')[0] || '/';
  if (path !== '/') navigate('/');
}

function stepTarget(step) {
  if (!step.target) return null;
  const small = window.matchMedia?.('(max-width: 900px), (pointer: coarse)')?.matches;
  const selector = step.target === '.sidebar-nav' && small ? '.mobile-bottom-nav' : step.target;
  return document.querySelector(selector);
}

function renderCard() {
  const step = STEPS[stepIndex];
  const dots = STEPS.map((_, i) => `<span class="tour-dot ${i === stepIndex ? 'active' : ''}"></span>`).join('');
  const card = overlay.querySelector('.tour-card');
  card.innerHTML = `
    <p class="tour-progress">Étape ${stepIndex + 1} sur ${STEPS.length}</p>
    <h3 id="tour-title">${step.title}</h3>
    <p>${step.text}</p>
    <div class="tour-actions">
      <span class="tour-dots" aria-hidden="true">${dots}</span>
      <button class="btn btn-ghost btn-sm" type="button" data-tour="skip">Passer</button>
      ${stepIndex > 0 ? `<button class="btn btn-ghost btn-sm" type="button" data-tour="prev">Précédent</button>` : ''}
      <button class="btn btn-primary btn-sm" type="button" data-tour="next">${stepIndex === STEPS.length - 1 ? 'Terminer' : 'Suivant'}</button>
    </div>`;
  card.setAttribute('aria-labelledby', 'tour-title');
}

function place() {
  if (!overlay) return;
  const step = STEPS[stepIndex];
  const target = stepTarget(step);
  const spot = overlay.querySelector('.tour-spotlight');
  const card = overlay.querySelector('.tour-card');
  const isSmall = window.innerWidth < 600;

  if (target) {
    target.scrollIntoView({ block: 'center', behavior: prefersReduced() ? 'auto' : 'smooth' });
    const rect = target.getBoundingClientRect();
    const pad = 6;
    spot.hidden = false;
    spot.style.left = `${Math.max(4, rect.left - pad)}px`;
    spot.style.top = `${Math.max(4, rect.top - pad)}px`;
    spot.style.width = `${Math.min(window.innerWidth - 8, rect.width + pad * 2)}px`;
    spot.style.height = `${Math.min(window.innerHeight - 8, rect.height + pad * 2)}px`;

    if (!isSmall) {
      const cardWidth = Math.min(370, window.innerWidth - 24);
      card.style.width = `${cardWidth}px`;
      const cardHeight = card.offsetHeight;
      let left = rect.left + rect.width / 2 - cardWidth / 2;
      left = Math.max(12, Math.min(left, window.innerWidth - cardWidth - 12));
      let top = rect.bottom + 14;
      if (top + cardHeight > window.innerHeight - 12) top = rect.top - cardHeight - 14;
      if (top < 12) top = Math.max(12, Math.min(window.innerHeight - cardHeight - 12, rect.bottom + 14));
      card.style.left = `${left}px`;
      card.style.top = `${top}px`;
      card.style.bottom = 'auto';
    }
  } else {
    spot.hidden = true;
  }
  card.classList.toggle('centered', !target || isSmall);
}

function update() {
  renderCard();
  const step = STEPS[stepIndex];
  const target = stepTarget(step);
  if (target && step.prepare) { try { step.prepare(target); } catch { /* noop */ } }
  requestAnimationFrame(place);
  overlay.querySelector('[data-tour="next"]')?.focus({ preventScroll: true });
}

function next() {
  if (stepIndex >= STEPS.length - 1) { finish(); return; }
  stepIndex++;
  update();
}
function prev() { if (stepIndex > 0) { stepIndex--; update(); } }

function finish() {
  setSettings({ tourDone: true });
  closeTour();
}

export function closeTour() {
  if (!overlay) return;
  overlay._cleanup?.();
  overlay.remove();
  overlay = null;
  try { previouslyFocused?.focus?.(); } catch { /* noop */ }
}

function onKeydown(event) {
  if (!overlay) return;
  if (event.key === 'Escape') { event.preventDefault(); finish(); return; }
  if (event.key === 'ArrowRight' || event.key === 'Enter') { const inButton = event.target?.closest?.('button'); if (event.key === 'Enter' && inButton) return; event.preventDefault(); next(); return; }
  if (event.key === 'ArrowLeft') { event.preventDefault(); prev(); return; }
  if (event.key === 'Tab') {
    const focusables = [...overlay.querySelectorAll('.tour-card button')];
    if (!focusables.length) return;
    const first = focusables[0]; const last = focusables[focusables.length - 1];
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
  }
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
  overlay.innerHTML = `<div class="tour-spotlight" aria-hidden="true"></div><div class="tour-card" tabindex="-1"></div>`;
  document.body.appendChild(overlay);

  overlay.addEventListener('click', (event) => {
    const btn = event.target.closest('[data-tour]');
    if (!btn) return;
    if (btn.dataset.tour === 'next') next();
    else if (btn.dataset.tour === 'prev') prev();
    else if (btn.dataset.tour === 'skip') finish();
  });
  document.addEventListener('keydown', onKeydown, true);
  window.addEventListener('resize', place);
  overlay._cleanup = () => { document.removeEventListener('keydown', onKeydown, true); window.removeEventListener('resize', place); };

  update();
  return { close: closeTour };
}

// onboarding.js — prise en main : trois étapes, tout facultatif.
// Par défaut tout reste sur l’appareil ; le compte (synchronisation) est proposé, jamais imposé.
import { escapeHtml } from './core.js';
import { openModal, toast } from './components.js';
import { getState, setProfile, setSettings, createProject, createTask } from './store.js';
import { navigate } from './router.js';
import { openAccountModal } from './account.js';
import { maybeStartTour } from './tour.js';

export function openOnboarding() {
  let step = 1;
  let name = (getState().profile.name || '').trim();
  let projectName = '';
  let action = '';
  let panel = null;
  let close = () => {};

  function finish() {
    setSettings({ onboarded: true });
    close();
    navigate('/');
    maybeStartTour();
  }

  function createEverything(thenAccount = false) {
    if (name) setProfile({ name });
    let projectId = '';
    if (projectName.trim()) projectId = createProject({ name: projectName.trim() })?.id || '';
    if (action.trim()) createTask({ title: action.trim(), projectId, scheduledDate: new Date().toISOString().slice(0, 10) });
    setSettings({ onboarded: true });
    close();
    navigate('/');
    toast('Ton carnet est prêt', 'success');
    if (thenAccount) setTimeout(() => openAccountModal(), 300);
    else maybeStartTour();
  }

  function render() {
    if (!panel) return;
    if (step === 1) {
      panel.innerHTML = `
        <div class="onboarding-step">
          <p class="onboarding-count">Étape 1 sur 3</p>
          <h4>Bienvenue dans Atlas.</h4>
          <p class="muted small">Par défaut, tout reste sur cet appareil. Tu pourras créer un compte plus tard si tu veux retrouver ton carnet ailleurs.</p>
          <label class="field"><span class="field-label">Comment tu t’appelles ? <span class="muted">(facultatif)</span></span>
            <input class="input" id="onboarding-name" value="${escapeHtml(name)}" placeholder="Prénom"></label>
          <p class="muted small">Sert juste à te saluer. Tu peux passer cette étape.</p>
          <div class="guided-actions"><button type="button" class="btn btn-ghost btn-sm" data-onboard="skip">Plus tard</button><span class="guided-actions-spacer"></span><button type="button" class="btn btn-primary btn-sm" data-onboard="next">Continuer</button></div>
        </div>`;
    } else if (step === 2) {
      panel.innerHTML = `
        <div class="onboarding-step">
          <p class="onboarding-count">Étape 2 sur 3</p>
          <h4>Un projet et une action, pour commencer.</h4>
          <p class="muted small">Un projet regroupe plusieurs actions qui servent le même résultat. Une seule action suffit pour démarrer.</p>
          <label class="field"><span class="field-label">Un projet <span class="muted">(facultatif)</span></span>
            <input class="input" id="onboarding-project" value="${escapeHtml(projectName)}" placeholder="Ex. BUT Informatique, Site personnel"></label>
          <label class="field"><span class="field-label">Une première action <span class="muted">(facultatif)</span></span>
            <input class="input" id="onboarding-action" value="${escapeHtml(action)}" placeholder="Ex. Lister mes cours de la semaine"></label>
          <p class="muted small">Tu pourras tout renommer, déplacer ou supprimer ensuite.</p>
          <div class="guided-actions"><button type="button" class="btn btn-ghost btn-sm" data-onboard="back">Retour</button><span class="guided-actions-spacer"></span><button type="button" class="btn btn-ghost btn-sm" data-onboard="skip">Plus tard</button><button type="button" class="btn btn-primary btn-sm" data-onboard="next">Continuer</button></div>
        </div>`;
    } else {
      panel.innerHTML = `
        <div class="onboarding-step">
          <p class="onboarding-count">Étape 3 sur 3</p>
          <h4>Garder ton carnet.</h4>
          <p class="muted small">Sur un seul appareil, tu n’as rien à faire. Si tu veux le retrouver sur ton téléphone et ton ordinateur, un compte facultatif synchronise tes données.</p>
          <ul class="onboarding-choices">
            <li><strong>Sans compte</strong><span>Tout reste dans ce navigateur. Pense à exporter une sauvegarde.</span></li>
            <li><strong>Avec un compte</strong><span>Ton carnet est copié sur ton serveur et retrouvable ailleurs. Le serveur peut lire ces données.</span></li>
          </ul>
          <div class="guided-actions"><button type="button" class="btn btn-ghost btn-sm" data-onboard="back">Retour</button><span class="guided-actions-spacer"></span><button type="button" class="btn btn-ghost btn-sm" data-onboard="local">Rester local</button><button type="button" class="btn btn-primary btn-sm" data-onboard="account">Créer un compte</button></div>
        </div>`;
    }
    panel.querySelector('[data-onboard="skip"]')?.addEventListener('click', finish);
    panel.querySelector('[data-onboard="next"]')?.addEventListener('click', () => {
      if (step === 1) { name = (panel.querySelector('#onboarding-name')?.value || '').trim(); step = 2; }
      else if (step === 2) { projectName = panel.querySelector('#onboarding-project')?.value || ''; action = panel.querySelector('#onboarding-action')?.value || ''; step = 3; }
      render();
    });
    panel.querySelector('[data-onboard="back"]')?.addEventListener('click', () => {
      if (step === 2) projectName = panel.querySelector('#onboarding-project')?.value || '';
      if (step === 2) action = panel.querySelector('#onboarding-action')?.value || '';
      step = Math.max(1, step - 1); render();
    });
    panel.querySelector('[data-onboard="local"]')?.addEventListener('click', () => createEverything(false));
    panel.querySelector('[data-onboard="account"]')?.addEventListener('click', () => createEverything(true));
    panel.querySelector('#onboarding-name')?.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); name = e.target.value.trim(); step = 2; render(); } });
    panel.querySelector('#onboarding-action')?.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); projectName = panel.querySelector('#onboarding-project')?.value || ''; action = e.target.value || ''; step = 3; render(); } });
    panel.querySelector('input')?.focus();
  }

  const { el, close: closeModal } = openModal(`<div id="onboarding-panel"></div>`, { title: 'Premiers pas', className: 'modal-md onboarding-modal' });
  close = closeModal;
  panel = el.querySelector('#onboarding-panel');
  render();
  return { close, el };
}

// onboarding.js — prise en main réelle : deux étapes, tout facultatif, rien d’envoyé en ligne.
import { escapeHtml } from './core.js';
import { openModal, toast } from './components.js';
import { getState, setProfile, setSettings, createProject, createTask } from './store.js';
import { navigate } from './router.js';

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
  }

  function createEverything() {
    if (name) setProfile({ name });
    let projectId = '';
    if (projectName.trim()) projectId = createProject({ name: projectName.trim() })?.id || '';
    if (action.trim()) createTask({ title: action.trim(), projectId, scheduledDate: new Date().toISOString().slice(0, 10) });
    setSettings({ onboarded: true });
    close();
    navigate('/');
    toast('Ton carnet est prêt', 'success');
  }

  function render() {
    if (!panel) return;
    if (step === 1) {
      panel.innerHTML = `
        <div class="onboarding-step">
          <p class="onboarding-count">Étape 1 sur 2</p>
          <h4>Bienvenue dans Atlas.</h4>
          <p class="muted small">Atlas garde tout sur cet appareil. Pas de compte, pas de cloud, pas de synchronisation obligatoire.</p>
          <label class="field"><span class="field-label">Comment tu t’appelles ? <span class="muted">(facultatif)</span></span>
            <input class="input" id="onboarding-name" value="${escapeHtml(name)}" placeholder="Prénom"></label>
          <p class="muted small">Sert juste à te saluer. Tu peux passer cette étape.</p>
          <div class="guided-actions"><button type="button" class="btn btn-ghost btn-sm" data-onboard="skip">Plus tard</button><span class="guided-actions-spacer"></span><button type="button" class="btn btn-primary btn-sm" data-onboard="next">Continuer</button></div>
        </div>`;
    } else {
      panel.innerHTML = `
        <div class="onboarding-step">
          <p class="onboarding-count">Étape 2 sur 2</p>
          <h4>Un projet et une action, pour commencer.</h4>
          <p class="muted small">Un projet regroupe plusieurs actions qui servent le même résultat. Une seule action suffit pour démarrer.</p>
          <label class="field"><span class="field-label">Un projet <span class="muted">(facultatif)</span></span>
            <input class="input" id="onboarding-project" value="${escapeHtml(projectName)}" placeholder="Ex. BUT Informatique, Site personnel"></label>
          <label class="field"><span class="field-label">Une première action <span class="muted">(facultatif)</span></span>
            <input class="input" id="onboarding-action" value="${escapeHtml(action)}" placeholder="Ex. Lister mes cours de la semaine"></label>
          <p class="muted small">Tu pourras tout renommer, déplacer ou supprimer ensuite.</p>
          <div class="guided-actions"><button type="button" class="btn btn-ghost btn-sm" data-onboard="back">Retour</button><span class="guided-actions-spacer"></span><button type="button" class="btn btn-ghost btn-sm" data-onboard="skip">Plus tard</button><button type="button" class="btn btn-primary btn-sm" data-onboard="create">Ouvrir mon carnet</button></div>
        </div>`;
    }
    panel.querySelector('[data-onboard="skip"]')?.addEventListener('click', finish);
    panel.querySelector('[data-onboard="next"]')?.addEventListener('click', () => { name = (panel.querySelector('#onboarding-name')?.value || '').trim(); step = 2; render(); });
    panel.querySelector('[data-onboard="back"]')?.addEventListener('click', () => { projectName = panel.querySelector('#onboarding-project')?.value || ''; action = panel.querySelector('#onboarding-action')?.value || ''; step = 1; render(); });
    panel.querySelector('[data-onboard="create"]')?.addEventListener('click', () => { projectName = panel.querySelector('#onboarding-project')?.value || ''; action = panel.querySelector('#onboarding-action')?.value || ''; createEverything(); });
    panel.querySelector('#onboarding-name')?.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); name = e.target.value.trim(); step = 2; render(); } });
    panel.querySelector('#onboarding-action')?.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); projectName = panel.querySelector('#onboarding-project')?.value || ''; action = e.target.value || ''; createEverything(); } });
    panel.querySelector('input')?.focus();
  }

  const { el, close: closeModal } = openModal(`<div id="onboarding-panel"></div>`, { title: 'Premiers pas', className: 'modal-md onboarding-modal' });
  close = closeModal;
  panel = el.querySelector('#onboarding-panel');
  render();
  return { close, el };
}

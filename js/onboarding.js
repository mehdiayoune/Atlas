// onboarding.js — deux étapes : qui tu es, puis comment garder ton carnet.
// Aucune donnée inventée : on ne connaît rien de l’utilisateur au premier lancement.
import { escapeHtml } from './core.js';
import { openModal } from './components.js';
import { getState, setProfile, setSettings } from './store.js';
import { navigate } from './router.js';
import { openAccountModal } from './account.js';

export function openOnboarding() {
  let step = 1;
  let name = (getState().profile.name || '').trim();
  let panel = null;
  let close = () => {};

  function finish(thenAccount = false) {
    if (name) setProfile({ name });
    setSettings({ onboarded: true });
    close();
    navigate('/');
    if (thenAccount) setTimeout(() => openAccountModal(), 250);
  }

  function render() {
    if (!panel) return;
    if (step === 1) {
      panel.innerHTML = `
        <div class="onboarding-step">
          <p class="onboarding-count">Étape 1 sur 2</p>
          <h4>Bienvenue dans Atlas.</h4>
          <p class="muted small">Ton carnet est vide : rien n’est inventé sur toi. Tu commences avec ce que tu écris.</p>
          <label class="field"><span class="field-label">Comment tu t’appelles ? <span class="muted">(facultatif)</span></span>
            <input class="input" id="onboarding-name" value="${escapeHtml(name)}" placeholder="Prénom"></label>
          <p class="muted small">Sert juste à te saluer. Tu peux passer cette étape.</p>
          <div class="guided-actions"><button type="button" class="btn btn-ghost btn-sm" data-onboard="skip">Plus tard</button><span class="guided-actions-spacer"></span><button type="button" class="btn btn-primary btn-sm" data-onboard="next">Continuer</button></div>
        </div>`;
    } else {
      panel.innerHTML = `
        <div class="onboarding-step">
          <p class="onboarding-count">Étape 2 sur 2</p>
          <h4>Où garder ton carnet ?</h4>
          <p class="muted small">Sur cet appareil, ou sur ton compte pour le retrouver ailleurs.</p>
          <ul class="onboarding-choices">
            <li><strong>Sans compte</strong><span>Dans ce navigateur. Pense à exporter une sauvegarde.</span></li>
            <li><strong>Avec un compte</strong><span>Retrouvable sur un autre appareil. Le serveur peut lire ces données.</span></li>
          </ul>
          <div class="guided-actions"><button type="button" class="btn btn-ghost btn-sm" data-onboard="back">Retour</button><span class="guided-actions-spacer"></span><button type="button" class="btn btn-ghost btn-sm" data-onboard="local">Rester local</button><button type="button" class="btn btn-primary btn-sm" data-onboard="account">Créer un compte ou me connecter</button></div>
        </div>`;
    }
    panel.querySelector('[data-onboard="skip"]')?.addEventListener('click', () => finish(false));
    panel.querySelector('[data-onboard="next"]')?.addEventListener('click', () => { name = (panel.querySelector('#onboarding-name')?.value || '').trim(); step = 2; render(); });
    panel.querySelector('[data-onboard="back"]')?.addEventListener('click', () => { step = 1; render(); });
    panel.querySelector('[data-onboard="local"]')?.addEventListener('click', () => finish(false));
    panel.querySelector('[data-onboard="account"]')?.addEventListener('click', () => finish(true));
    panel.querySelector('#onboarding-name')?.addEventListener('keydown', (event) => { if (event.key === 'Enter') { event.preventDefault(); name = event.target.value.trim(); step = 2; render(); } });
    panel.querySelector('input')?.focus();
  }

  const { el, close: closeModal } = openModal(`<div id="onboarding-panel"></div>`, { title: 'Premiers pas', className: 'modal-md onboarding-modal' });
  close = closeModal;
  panel = el.querySelector('#onboarding-panel');
  render();
  return { close, el };
}

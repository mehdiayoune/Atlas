// account.js — compte e-mail + synchronisation du carnet entre appareils.
// Le serveur peut lire les données synchronisées : elles quittent l’appareil.
// Le code de secours est la seule récupération si le mot de passe est oublié.
import { getState, replaceState, onChange, exportJSON, defaultState } from './store.js';
import { openModal, toast, confirmDialog } from './components.js';
import { downloadFile, todayStr } from './core.js';
import { renderCurrent } from './router.js';
import { mergeStates } from './syncMerge.js';
import { icon } from './icons.js';

const SESSION_KEY = 'atlas-session-v1';
const SYNC_KEY = 'atlas-sync-v1';
let syncTimer = null;

export function getSession() { try { return JSON.parse(localStorage.getItem(SESSION_KEY) || 'null'); } catch { return null; } }
function setSession(value) { if (value) localStorage.setItem(SESSION_KEY, JSON.stringify(value)); else localStorage.removeItem(SESSION_KEY); }
export function syncMeta() { try { return JSON.parse(localStorage.getItem(SYNC_KEY) || '{}'); } catch { return {}; } }
function setSyncMeta(value) { localStorage.setItem(SYNC_KEY, JSON.stringify(value || {})); }
export function accountStatus() { const session = getSession(); return { signedIn: !!session?.token, email: session?.email || '' }; }

async function api(action, { method = 'GET', body = null, auth = true } = {}) {
  const headers = {};
  if (body) headers['Content-Type'] = 'application/json';
  const session = getSession();
  if (auth && session?.token) headers.Authorization = `Bearer ${session.token}`;
  const response = await fetch(`/api/atlas?action=${encodeURIComponent(action)}`, { method, headers, body: body ? JSON.stringify(body) : undefined, cache: 'no-store' });
  const text = await response.text();
  let data = {};
  try { data = JSON.parse(text || '{}'); } catch { data = {}; }
  if (!response.ok) { const error = new Error(data.error || `Le serveur répond ${response.status}`); error.data = data; throw error; }
  return data;
}

export async function registerAccount(email, password, website = '') {
  const result = await api('register', { method: 'POST', body: { email, password, website } });
  if (result.needsVerification) return result;
  setSession({ token: result.token, email: result.email });
  setSyncMeta({ revision: 0 });
  return result;
}
export async function loginAccount(email, password) {
  try {
    const result = await api('login', { method: 'POST', body: { email, password } });
    if (result.needs2fa) { const error = new Error('Code de vérification requis'); error.needs2fa = true; error.challenge = result.challenge; throw error; }
    setSession({ token: result.token, email: result.email, twoFactor: !!result.twoFactor });
    return result;
  } catch (error) { if (error.data?.needsVerification) error.needsVerification = true; throw error; }
}
export async function verifyAccount(email, code) {
  const result = await api('verify', { method: 'POST', body: { email, code } });
  setSession({ token: result.token, email: result.email, twoFactor: !!result.twoFactor });
  setSyncMeta({ revision: 0 });
  return result;
}
export async function verifyTwoFactor(challenge, code) {
  const result = await api('verify-2fa', { method: 'POST', body: { challenge, code } });
  setSession({ token: result.token, email: result.email, twoFactor: true });
  return result;
}
export async function resendVerification(email) { return api('resend', { method: 'POST', body: { email } }); }
export async function logoutAccount() { try { await api('logout', { method: 'POST' }); } catch { /* noop */ } setSession(null); setSyncMeta({}); }
export async function resetPassword(email, recoveryCode, password) { return api('reset', { method: 'POST', body: { email, recoveryCode, password } }); }
export async function requestPasswordReset(email) { return api('request-reset', { method: 'POST', body: { email } }); }
export async function resetPasswordByEmail(email, code, password) { return api('reset-email', { method: 'POST', body: { email, code, password } }); }
export async function deleteAccount(email, password) { return api('delete-account', { method: 'POST', body: { email, password } }); }

// Ne jamais envoyer les données d’exemple sur un compte neuf.
export function hasSampleData() { return !!getState().settings?.sampleData; }
export function discardSampleData() {
  const current = getState();
  if (!current.settings?.sampleData) return false;
  replaceState({ ...defaultState(), profile: current.profile, settings: { ...current.settings, sampleData: false } });
  return true;
}

export async function fetchRemote() { return api('state'); }
export async function pushState() {
  const meta = syncMeta();
  const result = await api('sync-state', { method: 'POST', body: { state: getState(), baseRevision: meta.revision || 0 } });
  setSyncMeta({ ...meta, revision: result.revision, lastSyncAt: new Date().toISOString(), dirty: false });
  return result;
}
export async function applyRemote(remote) {
  if (!remote?.state) return false;
  replaceState(remote.state);
  setSyncMeta({ revision: remote.revision || 0, lastSyncAt: new Date().toISOString() });
  return true;
}

// Fusionne les deux versions (jamais « tout remplacer »), puis pousse le résultat.
export async function syncNow() {
  if (!getSession()?.token) return { skipped: true };
  const remote = await fetchRemote();
  if (!remote.state) { const pushed = await pushState(); return { pushed: true, revision: pushed.revision }; }

  const remoteText = JSON.stringify(remote.state);
  const localText = JSON.stringify(getState());
  const merged = mergeStates(getState(), remote.state);
  const mergedText = JSON.stringify(merged);

  if (mergedText === remoteText) {
    if (localText !== remoteText) { replaceState(remote.state); }
    setSyncMeta({ ...syncMeta(), revision: remote.revision || 0, lastSyncAt: new Date().toISOString(), dirty: false });
    return { pulled: localText !== remoteText, revision: remote.revision };
  }

  replaceState(merged);
  setSyncMeta({ ...syncMeta(), revision: remote.revision || 0 });
  try {
    const pushed = await pushState();
    return { merged: true, revision: pushed.revision };
  } catch (error) {
    if (String(error.message).includes('autre appareil')) return { conflict: true };
    throw error;
  }
}

export function scheduleAccountSync() {
  if (!getSession()?.token) return;
  setSyncMeta({ ...syncMeta(), dirty: true });
  clearTimeout(syncTimer);
  syncTimer = setTimeout(async () => {
    try {
      const remote = await fetchRemote();
      // Ne pas pousser par-dessus une version distante plus récente : on fusionnera au retour.
      if ((remote.revision || 0) > (syncMeta().revision || 0)) { toast('Des changements t’attendent sur ton compte : synchronise depuis Compte.', 'info', 6000); return; }
      await pushState();
    } catch { /* hors ligne : on réessaiera */ }
  }, 30000);
}

// Récupère les changements d’un autre appareil en fusionnant, sans écraser.
export async function pullRemoteIfNewer() {
  if (!getSession()?.token) return { skipped: true };
  const remote = await fetchRemote();
  const meta = syncMeta();
  if (!remote.state || (remote.revision || 0) <= (meta.revision || 0)) return { upToDate: true };
  const result = await syncNow();
  if (result.merged || result.pulled) toast('Carnet fusionné avec ton compte', 'success');
  return result;
}

export function wireAccountSync() {
  onChange(() => scheduleAccountSync());
  let lastPull = 0;
  const maybePull = () => {
    if (!getSession()?.token || Date.now() - lastPull < 60000) return;
    lastPull = Date.now();
    pullRemoteIfNewer().catch(() => {});
  };
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') { if (getSession()?.token) pushState().catch(() => {}); }
    else maybePull();
  });
  setTimeout(maybePull, 1500);
}

// ---------- interface ----------
function hasLocalData() {
  const s = getState();
  return ['tasks', 'projects', 'notes', 'habits', 'journal', 'goals', 'events', 'reminders'].some((key) => (s[key] || []).length);
}
function countsLine(state) {
  const s = state || {};
  return `${(s.tasks || []).length} tâches, ${(s.projects || []).length} projets, ${(s.notes || []).length} notes, ${(s.habits || []).length} habitudes`;
}

export function openAccountModal() {
  let panel = null; let close = () => {}; let mode = 'main'; let recoveryCode = ''; let pendingEmail = ''; let pendingChallenge = '';
  let emailVerification = null; // null = on ne sait pas encore
  api('config', { auth: false }).then((config) => { emailVerification = !!config.emailVerification; render(); }).catch(() => {});

  function render() {
    if (!panel) return;
    if (mode === 'reset') { panel.innerHTML = resetView(); bindReset(); return; }
    if (mode === 'delete') { panel.innerHTML = deleteView(); bindDelete(); return; }
    if (mode === 'twofa') { panel.innerHTML = twofaView(); bindTwofa(); return; }
    if (mode === 'verify') { panel.innerHTML = verifyView(); bindVerify(); return; }
    if (recoveryCode) { panel.innerHTML = recoveryView(); bindRecovery(); return; }
    const session = getSession();
    if (!session?.token) { panel.innerHTML = authView(); bindAuth(); return; }
    panel.innerHTML = signedInView(session); bindSignedIn();
  }

  function authView() {
    return `
      <form id="account-auth" class="account-form">
        <p class="muted small">Un compte garde une copie de ton carnet sur le serveur et te permet de le retrouver sur un autre appareil. Les données synchronisées quittent cet appareil et le serveur peut les lire.</p>
        <label class="field"><span class="field-label">E-mail</span><input class="input" name="email" type="email" autocomplete="email" required></label>
        <label class="field"><span class="field-label">Mot de passe</span>
          <span class="password-wrap"><input class="input" name="password" type="password" autocomplete="current-password" minlength="10" required><button class="password-toggle" type="button" data-password-toggle="password" aria-label="Afficher le mot de passe" aria-pressed="false">${icon('eye')}</button></span>
          <span class="field-hint">10 caractères minimum.</span></label>
        <input class="hp-field" name="website" type="text" tabindex="-1" autocomplete="off" aria-hidden="true">
        ${emailVerification === false ? `<p class="muted small">L’envoi d’e-mail n’est pas configuré sur ce serveur : le compte sera créé directement, sans code de confirmation.</p>` : ''}
        <div class="guided-actions">
          <button class="btn btn-ghost btn-sm" type="button" data-account="reset">Mot de passe oublié</button>
          <span class="guided-actions-spacer"></span>
          <button class="btn btn-ghost btn-sm" type="button" data-account="register">Créer un compte</button>
          <button class="btn btn-primary btn-sm" type="submit">Se connecter</button>
        </div>
      </form>`;
  }

  function signedInView(session) {
    const meta = syncMeta();
    const at = meta.lastSyncAt ? new Date(meta.lastSyncAt).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' }) : 'jamais';
    return `
      <div class="account-box">
        <p class="account-email">${escapeHtml(session.email || '')}</p>
        <p class="muted small">Dernière synchro : ${escapeHtml(at)} · version ${Number(meta.revision) || 0}</p>
        <div class="settings-actions">
          <button class="btn btn-primary btn-sm" type="button" data-account="sync">Synchroniser</button>
          <button class="btn btn-ghost btn-sm" type="button" data-account="push">Envoyer cet appareil</button>
          <button class="btn btn-ghost btn-sm" type="button" data-account="pull">Récupérer le compte</button>
          <button class="btn btn-ghost btn-sm" type="button" data-account="logout">Se déconnecter</button>
        </div>
        <details class="simple-help"><summary>Sécurité et récupération</summary>
          <p class="muted small">Le code de secours affiché à la création du compte permet de changer un mot de passe oublié. Sans lui, un mot de passe perdu = compte inaccessible.</p>
          <button class="btn btn-ghost btn-sm" type="button" data-account="reset">Changer le mot de passe avec mon code de secours</button>
          <button class="btn btn-ghost btn-sm" type="button" data-account="twofa">Double authentification : ${session.twoFactor ? 'activée' : 'désactivée'}</button>
          <button class="btn btn-ghost btn-sm" type="button" data-account="sessions">Appareils connectés</button>
          <button class="btn btn-ghost btn-sm" type="button" data-account="restore">Restaurer la version précédente du compte</button>
          <button class="btn btn-danger btn-sm" type="button" data-account="delete" style="margin-top:8px">Supprimer mon compte et mes données</button>
        </details>
      </div>`;
  }

  function resetView() {
    return `
      ${emailVerification === true ? `
      <form id="account-reset-email" class="account-form" style="margin-bottom:16px">
        <p class="muted small">Par e-mail : reçois un code, puis choisis un nouveau mot de passe.</p>
        <label class="field"><span class="field-label">E-mail</span><input class="input" name="email" type="email" autocomplete="email" required></label>
        <div class="settings-actions"><button class="btn btn-ghost btn-sm" type="button" data-account="send-reset">Recevoir un code</button></div>
        <label class="field"><span class="field-label">Code reçu</span><input class="input" name="code" inputmode="numeric" maxlength="6" autocomplete="one-time-code"></label>
        <label class="field"><span class="field-label">Nouveau mot de passe</span><span class="password-wrap"><input class="input" name="password" type="password" minlength="10" required><button class="password-toggle" type="button" data-password-toggle="password" aria-label="Afficher le mot de passe" aria-pressed="false">${icon('eye')}</button></span></label>
        <div class="guided-actions"><button class="btn btn-primary btn-sm" type="submit">Changer par e-mail</button></div>
      </form>
      <hr style="border:none;border-top:1px solid var(--border);margin:14px 0">
      ` : ''}
      <form id="account-reset" class="account-form">
        <p class="muted small">Ou avec ton code de secours, affiché à la création du compte.</p>
        <label class="field"><span class="field-label">E-mail</span><input class="input" name="email" type="email" required></label>
        <label class="field"><span class="field-label">Code de secours</span><input class="input" name="recoveryCode" required placeholder="xxxxxx-xxxxxx-xxxxxx-xxxxxx"></label>
        <label class="field"><span class="field-label">Nouveau mot de passe</span><span class="password-wrap"><input class="input" name="password" type="password" minlength="10" required><button class="password-toggle" type="button" data-password-toggle="password" aria-label="Afficher le mot de passe" aria-pressed="false">${icon('eye')}</button></span></label>
        <div class="guided-actions"><button class="btn btn-ghost btn-sm" type="button" data-account="back">Retour</button><span class="guided-actions-spacer"></span><button class="btn btn-primary btn-sm" type="submit">Changer le mot de passe</button></div>
      </form>`;
  }

  function verifyView() {
    return `
      <form id="account-verify" class="account-form">
        <p class="muted small">Un code à 6 chiffres a été envoyé à <strong>${escapeHtml(pendingEmail)}</strong>. Il expire dans 24 heures.</p>
        <fieldset class="otp">
          <legend class="field-label">Code reçu</legend>
          <div class="otp-boxes" data-otp>
            ${[0, 1, 2, 3, 4, 5].map((i) => `<input class="otp-box" inputmode="numeric" pattern="[0-9]" maxlength="1" autocomplete="${i === 0 ? 'one-time-code' : 'off'}" aria-label="Chiffre ${i + 1} du code" data-otp-index="${i}" ${i === 0 ? 'autofocus' : ''}>`).join('')}
          </div>
          <input type="hidden" name="code" id="otp-value">
        </fieldset>
        <p class="muted small">Rien reçu ? Vérifie les spams, ou <button class="link-btn" type="button" data-account="resend">renvoie le code</button>.</p>
        <div class="guided-actions"><button class="btn btn-ghost btn-sm" type="button" data-account="back">Retour</button><span class="guided-actions-spacer"></span><button class="btn btn-primary btn-sm" type="submit">Confirmer</button></div>
      </form>`;
  }

  function twofaView() {
    return `
      <form id="account-twofa" class="account-form">
        <p class="muted small">Entre le code à 6 chiffres de ton application d’authentification.</p>
        <fieldset class="otp">
          <legend class="field-label">Code de vérification</legend>
          <div class="otp-boxes" data-otp>${[0, 1, 2, 3, 4, 5].map((i) => `<input class="otp-box" inputmode="numeric" pattern="[0-9]" maxlength="1" autocomplete="${i === 0 ? 'one-time-code' : 'off'}" aria-label="Chiffre ${i + 1} du code" data-otp-index="${i}">`).join('')}</div>
          <input type="hidden" name="code" id="otp-value">
        </fieldset>
        <div class="guided-actions"><button class="btn btn-ghost btn-sm" type="button" data-account="back">Retour</button><span class="guided-actions-spacer"></span><button class="btn btn-primary btn-sm" type="submit">Vérifier</button></div>
      </form>`;
  }

  function bindTwofa() {
    setupOtpBoxes();
    panel.querySelector('[data-account="back"]')?.addEventListener('click', () => { mode = 'main'; render(); });
    panel.querySelector('#account-twofa')?.addEventListener('submit', async (event) => {
      event.preventDefault();
      const code = event.target.querySelector('[name="code"]')?.value || '';
      if (!/^\d{6}$/.test(code)) { toast('Entre les 6 chiffres.', 'warning'); return; }
      try { await verifyTwoFactor(pendingChallenge, code); toast('Connexion confirmée', 'success'); await afterLogin(); }
      catch (error) { toast(error.message, 'warning', 6000); }
    });
  }

  async function showTwoFactor() {
    const session = getSession();
    if (session?.twoFactor) {
      openModal(`<form id="twofa-disable" class="account-form">
        <p class="muted small">La double authentification est activée sur ce compte.</p>
        <label class="field"><span class="field-label">Mot de passe</span><input class="input" name="password" type="password" autocomplete="current-password" required></label>
        <div class="guided-actions"><button class="btn btn-danger btn-sm" type="submit">Désactiver</button></div>
      </form>`, {
        title: 'Double authentification', className: 'modal-md',
        onMount: (overlay, close) => {
          overlay.querySelector('#twofa-disable')?.addEventListener('submit', async (event) => {
            event.preventDefault();
            try { await api('disable-2fa', { method: 'POST', body: { password: event.target.querySelector('[name="password"]').value } }); setSession({ ...getSession(), twoFactor: false }); toast('Double authentification désactivée', 'success'); close(); render(); }
            catch (error) { toast(error.message, 'warning', 6000); }
          });
        },
      });
      return;
    }
    try {
      const data = await api('enable-2fa', { method: 'POST' });
      openModal(`<div class="account-form">
        <p class="muted small">Ajoute ce compte dans Google Authenticator, Microsoft Authenticator, 1Password… puis entre le code affiché.</p>
        <p class="field-label">Clé à saisir</p>
        <pre class="recovery-code">${escapeHtml(data.secret)}</pre>
        <details class="simple-help"><summary>Lien pour l’application</summary><code style="overflow-wrap:anywhere">${escapeHtml(data.otpauth)}</code></details>
        <form id="twofa-confirm">
          <label class="field"><span class="field-label">Code à 6 chiffres</span><input class="input" name="code" inputmode="numeric" maxlength="6" autocomplete="one-time-code" required></label>
          <div class="guided-actions"><button class="btn btn-primary btn-sm" type="submit">Activer</button></div>
        </form>
      </div>`, {
        title: 'Activer la double authentification', className: 'modal-md',
        onMount: (overlay, close) => {
          overlay.querySelector('#twofa-confirm')?.addEventListener('submit', async (event) => {
            event.preventDefault();
            try { await api('confirm-2fa', { method: 'POST', body: { code: event.target.querySelector('[name="code"]').value.trim() } }); setSession({ ...getSession(), twoFactor: true }); toast('Double authentification activée', 'success'); close(); render(); }
            catch (error) { toast(error.message, 'warning', 6000); }
          });
        },
      });
    } catch (error) { toast(error.message, 'warning', 6000); }
  }

  function recoveryView() {
    return `
      <div class="account-recovery">
        <p><strong>Garde ce code de secours.</strong> Il ne sera plus affiché. C’est la seule façon de récupérer ton compte si tu oublies ton mot de passe.</p>
        <pre class="recovery-code" id="recovery-code">${escapeHtml(recoveryCode)}</pre>
        <div class="settings-actions"><button class="btn btn-ghost btn-sm" type="button" data-account="copy">Copier</button><button class="btn btn-primary btn-sm" type="button" data-account="done">Je l’ai noté</button></div>
      </div>`;
  }

  function choiceView(remote) {
    return `
      <div class="account-choice">
        <p><strong>Cet appareil et le compte contiennent tous les deux des données.</strong> Le plus sûr est de fusionner. Sinon, choisis quoi garder : l’autre version sera remplacée (une sauvegarde JSON est téléchargée avant).</p>
        <div class="settings-actions"><button class="btn btn-primary btn-sm" type="button" data-account="merge">Fusionner les deux (recommandé)</button></div>
        <div class="account-choice-grid">
          <div><span class="field-label">Cet appareil</span><p class="muted small">${escapeHtml(countsLine(getState()))}</p><button class="btn btn-ghost btn-sm" type="button" data-account="keep-local">Garder cet appareil</button></div>
          <div><span class="field-label">Le compte</span><p class="muted small">${escapeHtml(countsLine(remote.state))}</p><button class="btn btn-primary btn-sm" type="button" data-account="keep-remote">Récupérer le compte</button></div>
        </div>
      </div>`;
  }

  function bindAuth() {
    const form = panel.querySelector('#account-auth');
    const read = () => ({ email: form.querySelector('[name="email"]').value.trim(), password: form.querySelector('[name="password"]').value });
    form.addEventListener('submit', async (e) => {
      e.preventDefault(); const { email, password } = read();
      try { await loginAccount(email, password); await afterLogin(); }
      catch (error) {
        if (error.needs2fa) { pendingChallenge = error.challenge || ''; mode = 'twofa'; render(); }
        else if (error.needsVerification) { pendingEmail = email; mode = 'verify'; render(); }
        else toast(error.message, 'warning', 6000);
      }
    });
    panel.querySelector('[data-account="register"]')?.addEventListener('click', async () => {
      const { email, password } = read();
      if (!email || password.length < 10) { toast('E-mail valide et mot de passe de 10 caractères minimum.', 'warning'); return; }
      try {
        const website = form.querySelector('[name="website"]')?.value || '';
        const result = await registerAccount(email, password, website); recoveryCode = result.recoveryCode || '';
        if (result.needsVerification) { pendingEmail = email; mode = 'verify'; render(); return; }
        await pushState(); render();
      } catch (error) { toast(error.message, 'warning', 6000); }
    });
    panel.querySelector('[data-account="reset"]')?.addEventListener('click', () => { mode = 'reset'; render(); });
  }

  async function afterLogin() {
    const remote = await fetchRemote();
    if (!remote.state) {
      if (hasSampleData()) downloadFile(`atlas-donnees-exemple-${todayStr()}.json`, exportJSON());
      const discarded = discardSampleData();
      await pushState();
      toast(discarded ? 'Compte connecté. Les données d’exemple n’ont pas été envoyées.' : 'Compte connecté, données envoyées', 'success', 6000);
      render(); return;
    }
    if (!hasLocalData()) { await applyRemote(remote); toast('Données du compte récupérées', 'success'); close(); renderCurrent(); return; }
    panel.innerHTML = choiceView(remote); bindChoice(remote);
  }

  function bindChoice(remote) {
    panel.querySelector('[data-account="merge"]')?.addEventListener('click', async () => {
      downloadFile(`atlas-avant-synchro-${todayStr()}.json`, exportJSON());
      replaceState(mergeStates(getState(), remote.state));
      setSyncMeta({ ...syncMeta(), revision: remote.revision || 0 });
      try { await pushState(); toast('Les deux versions ont été fusionnées', 'success'); close(); renderCurrent(); }
      catch (error) { toast(error.message, 'warning', 6000); }
    });
    panel.querySelector('[data-account="keep-local"]')?.addEventListener('click', async () => {
      downloadFile(`atlas-avant-synchro-${todayStr()}.json`, exportJSON());
      setSyncMeta({ ...syncMeta(), revision: remote.revision || 0 });
      try { await pushState(); toast('Cet appareil a remplacé le compte', 'success'); render(); } catch (error) { toast(error.message, 'warning', 6000); }
    });
    panel.querySelector('[data-account="keep-remote"]')?.addEventListener('click', async () => {
      downloadFile(`atlas-avant-synchro-${todayStr()}.json`, exportJSON());
      await applyRemote(remote); toast('Données du compte récupérées', 'success'); close(); renderCurrent();
    });
  }

  function bindSignedIn() {
    panel.querySelector('[data-account="sync"]')?.addEventListener('click', async () => {
      try { const result = await syncNow(); if (result.pulled) { toast('Données du compte récupérées', 'success'); close(); renderCurrent(); } else if (result.merged) { toast('Fusionné avec le compte', 'success'); render(); } else if (result.conflict) { toast('Modifié ailleurs : relance la synchronisation.', 'warning', 6000); } else { toast('Synchronisé', 'success'); render(); } }
      catch (error) { toast(error.message, 'warning', 6000); }
    });
    panel.querySelector('[data-account="push"]')?.addEventListener('click', async () => {
      if (!(await confirmDialog('Remplacer les données du compte par celles de cet appareil ?', { title: 'Envoyer cet appareil', danger: true, confirmText: 'Envoyer' }))) return;
      try { const remote = await fetchRemote(); setSyncMeta({ ...syncMeta(), revision: remote.revision || 0 }); await pushState(); toast('Appareil envoyé', 'success'); render(); } catch (error) { toast(error.message, 'warning', 6000); }
    });
    panel.querySelector('[data-account="pull"]')?.addEventListener('click', async () => {
      if (!(await confirmDialog('Remplacer les données de cet appareil par celles du compte ?', { title: 'Récupérer le compte', danger: true, confirmText: 'Récupérer' }))) return;
      downloadFile(`atlas-avant-synchro-${todayStr()}.json`, exportJSON());
      try { await applyRemote(await fetchRemote()); toast('Données du compte récupérées', 'success'); close(); renderCurrent(); } catch (error) { toast(error.message, 'warning', 6000); }
    });
    panel.querySelector('[data-account="logout"]')?.addEventListener('click', async () => { if (await confirmDialog('Se déconnecter de ce compte sur cet appareil ? Les données locales restent.', { title: 'Déconnexion', confirmText: 'Se déconnecter' })) { await logoutAccount(); render(); } });
    panel.querySelector('[data-account="reset"]')?.addEventListener('click', () => { mode = 'reset'; render(); });
    panel.querySelector('[data-account="delete"]')?.addEventListener('click', () => { mode = 'delete'; render(); });
    panel.querySelector('[data-account="sessions"]')?.addEventListener('click', () => { showSessions(); });
    panel.querySelector('[data-account="twofa"]')?.addEventListener('click', () => { showTwoFactor(); });
    panel.querySelector('[data-account="restore"]')?.addEventListener('click', async () => {
      if (!(await confirmDialog('Restaurer la version précédente du compte ? La version actuelle sera gardée dans l’historique.', { title: 'Restaurer', danger: true, confirmText: 'Restaurer' }))) return;
      try {
        await api('restore', { method: 'POST', body: { index: 0 } });
        await applyRemote(await fetchRemote());
        toast('Version précédente restaurée', 'success');
        close(); renderCurrent();
      } catch (error) { toast(error.message, 'warning', 6000); }
    });
  }

  function setupOtpBoxes() {
    const boxes = [...panel.querySelectorAll('.otp-box')];
    const otpValue = panel.querySelector('#otp-value');
    const syncOtp = () => { if (otpValue) otpValue.value = boxes.map((box) => box.value.replace(/\D/g, '')).join(''); };
    boxes.forEach((box, index) => {
      box.addEventListener('input', () => {
        box.value = box.value.replace(/\D/g, '').slice(-1);
        syncOtp();
        if (box.value && boxes[index + 1]) boxes[index + 1].focus();
      });
      box.addEventListener('keydown', (event) => {
        if (event.key === 'Backspace' && !box.value && boxes[index - 1]) { boxes[index - 1].focus(); boxes[index - 1].value = ''; syncOtp(); event.preventDefault(); }
      });
      box.addEventListener('paste', (event) => {
        event.preventDefault();
        const digits = (event.clipboardData?.getData('text') || '').replace(/\D/g, '').slice(0, 6).split('');
        digits.forEach((digit, i) => { if (boxes[i]) boxes[i].value = digit; });
        syncOtp();
        boxes[Math.min(digits.length, 5)]?.focus();
      });
    });
    boxes[0]?.focus();
  }

  function bindVerify() {
    setupOtpBoxes();
    panel.querySelector('[data-account="back"]')?.addEventListener('click', () => { mode = 'main'; render(); });
    panel.querySelector('[data-account="resend"]')?.addEventListener('click', async () => {
      try { await resendVerification(pendingEmail); toast('Nouveau code envoyé', 'success'); }
      catch (error) { toast(error.message, 'warning', 6000); }
    });
    panel.querySelector('#account-verify')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const code = (e.target.querySelector('[name="code"]')?.value || '').trim();
      if (!/^\d{6}$/.test(code)) { toast('Entre les 6 chiffres du code.', 'warning'); return; }
      try { await verifyAccount(pendingEmail, code); mode = 'main'; toast('Adresse confirmée', 'success'); await afterLogin(); }
      catch (error) { toast(error.message, 'warning', 6000); }
    });
  }

  async function showSessions() {
    try {
      const data = await api('sessions');
      const sessions = data.sessions || [];
      openModal(`<ul class="session-devices">
        ${sessions.map((s) => `<li><div><strong>${s.current ? 'Cet appareil' : 'Autre appareil'}</strong><span class="muted small">${escapeHtml(s.ua || 'Navigateur inconnu')} · ${escapeHtml(String(s.at || '').slice(0, 16).replace('T', ' '))}</span></div>${s.current ? '<span class="chip">actuel</span>' : `<button class="btn btn-sm btn-ghost" type="button" data-revoke="${s.id}">Déconnecter</button>`}</li>`).join('')}
      </ul>
      <div class="settings-actions"><button class="btn btn-danger btn-sm" type="button" data-revoke-others>Déconnecter les autres appareils</button></div>`, {
        title: 'Appareils connectés',
        className: 'modal-md',
        onMount: (overlay, close) => {
          overlay.querySelectorAll('[data-revoke]').forEach((button) => button.addEventListener('click', async () => {
            try { await api('revoke-session', { method: 'POST', body: { id: button.dataset.revoke } }); button.closest('li')?.remove(); toast('Appareil déconnecté', 'success'); }
            catch (error) { toast(error.message, 'warning', 6000); }
          }));
          overlay.querySelector('[data-revoke-others]')?.addEventListener('click', async () => {
            try { await api('revoke-others', { method: 'POST' }); toast('Autres appareils déconnectés', 'success'); close(); }
            catch (error) { toast(error.message, 'warning', 6000); }
          });
        },
      });
    } catch (error) { toast(error.message, 'warning', 6000); }
  }

  function deleteView() {
    return `
      <form id="account-delete" class="account-form">
        <p><strong>Supprimer le compte et les données du serveur ?</strong></p>
        <p class="muted small">Les données synchronisées, l’historique et les sessions seront effacés. Les données de cet appareil resteront dans le navigateur.</p>
        <label class="field"><span class="field-label">Mot de passe</span><input class="input" name="password" type="password" autocomplete="current-password" required></label>
        <div class="guided-actions"><button class="btn btn-ghost btn-sm" type="button" data-account="back">Retour</button><span class="guided-actions-spacer"></span><button class="btn btn-danger btn-sm" type="submit">Supprimer définitivement</button></div>
      </form>`;
  }

  function bindDelete() {
    panel.querySelector('[data-account="back"]')?.addEventListener('click', () => { mode = 'main'; render(); });
    panel.querySelector('#account-delete')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const password = e.target.querySelector('[name="password"]')?.value || '';
      try {
        await deleteAccount(getSession()?.email || '', password);
        await logoutAccount();
        toast('Compte et données du serveur supprimés', 'success');
        close(); renderCurrent();
      } catch (error) { toast(error.message, 'warning', 6000); }
    });
  }

  function bindReset() {
    panel.querySelector('[data-account="back"]')?.addEventListener('click', () => { mode = 'main'; render(); });
    panel.querySelector('[data-account="send-reset"]')?.addEventListener('click', async () => {
      const email = panel.querySelector('#account-reset-email [name="email"]')?.value || '';
      if (!email) return;
      try { await requestPasswordReset(email); toast('Si un compte existe, un code a été envoyé.', 'success'); }
      catch (error) { toast(error.message, 'warning', 6000); }
    });
    panel.querySelector('#account-reset-email')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const data = Object.fromEntries(new FormData(e.target).entries());
      try { await resetPasswordByEmail(data.email, data.code, data.password); toast('Mot de passe changé. Connecte-toi.', 'success'); mode = 'main'; render(); }
      catch (error) { toast(error.message, 'warning', 6000); }
    });
    panel.querySelector('#account-reset')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const data = Object.fromEntries(new FormData(e.target).entries());
      try { await resetPassword(data.email, data.recoveryCode, data.password); toast('Mot de passe changé. Connecte-toi.', 'success'); mode = 'main'; render(); }
      catch (error) { toast(error.message, 'warning', 6000); }
    });
  }

  function bindRecovery() {
    panel.querySelector('[data-account="copy"]')?.addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(recoveryCode); toast('Code copié', 'success'); }
      catch { document.querySelector('#recovery-code')?.select?.(); toast('Sélectionne et copie le code', 'info'); }
    });
    panel.querySelector('[data-account="done"]')?.addEventListener('click', () => { recoveryCode = ''; render(); });
  }

  const { el, close: closeModal } = openModal(`<div id="account-panel"></div>`, { title: 'Compte et synchronisation', className: 'modal-md account-modal' });
  close = closeModal;
  panel = el.querySelector('#account-panel');
  // Œil : afficher / masquer le mot de passe, dans le formulaire concerné.
  panel.addEventListener('click', (event) => {
    const toggle = event.target.closest('[data-password-toggle]');
    if (!toggle) return;
    const scope = toggle.closest('form') || panel;
    const input = scope.querySelector(`input[name="${toggle.dataset.passwordToggle}"]`);
    if (!input) return;
    const show = input.type === 'password';
    input.type = show ? 'text' : 'password';
    toggle.setAttribute('aria-pressed', String(show));
    toggle.setAttribute('aria-label', show ? 'Masquer le mot de passe' : 'Afficher le mot de passe');
    toggle.innerHTML = icon(show ? 'eye-off' : 'eye');
  });
  render();
  return { close, el };
}

function escapeHtml(value) { return String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }

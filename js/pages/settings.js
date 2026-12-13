// pages/settings.js — paramètres : profil, thème, accent, export/import, reset, exemples
import { escapeHtml, downloadFile, readFileAsText, formatDateFr, todayStr, addDays, normalizeTimeInput } from '../core.js';
import { getState, setProfile, setSettings, exportJSON, importJSON, resetAll, rawStorageSize, mutate, getSaveStatus, requestPersistentStorage, checkPersistentStorage, refreshStorageEstimate, restoreTrash, deleteTrash, emptyTrash, wipeLocalData } from '../store.js';
import { loadSampleData } from '../seed.js';
import { toast, confirmDialog, openModal } from '../components.js';
import { icon } from '../icons.js';
import { kbd } from '../components.js';
import { navigate, renderCurrent } from '../router.js';
import { requestNotificationPermission } from '../reminders.js';
import { buildICS } from '../ics.js';
import { openOnboarding } from '../onboarding.js';
import { canInstall, promptInstall, installHint, openInstallGuide } from '../install.js';
import { pushStatus, enablePushNotifications, disablePushNotifications, testPushNotification, diagnosePush, scheduleClosedTest } from '../push.js';
import { accountStatus, openAccountModal } from '../account.js';
import { forceUpdate } from '../update.js';
import { openTour } from '../tour.js';
import { readErrors, clearErrors, formatErrorsForCopy, reportErrors } from '../errorLog.js';

const ACCENTS = [
  { name: 'Violet', value: '#9b7cff' },
  { name: 'Cyan', value: '#22d3ee' },
  { name: 'Vert', value: '#34d399' },
  { name: 'Orange', value: '#fb923c' },
  { name: 'Rose', value: '#f472b6' },
  { name: 'Bleu', value: '#60a5fa' },
  { name: 'Jaune', value: '#facc15' },
  { name: 'Rouge', value: '#f87171' },
];

let storageInfoPromise = null;

function loadStorageInfoOnce() {
  if (!storageInfoPromise) {
    storageInfoPromise = Promise.allSettled([checkPersistentStorage(), refreshStorageEstimate()]).then(() => { renderCurrent(); });
  }
  return storageInfoPromise;
}

export function renderSettings() {
  const s = getState();
  const profile = s.profile;
  const settings = s.settings;
  const theme = profile.theme || 'dark';
  const accent = profile.accent || '#9b7cff';
  const size = rawStorageSize(); const saveStatus = getSaveStatus(); const quota = saveStatus.storageEstimate;
  const reminderPermission = !('Notification' in window) ? 'unsupported' : Notification.permission;
  const pushState = pushStatus();
  const account = accountStatus();
  const errors = readErrors();
  const lastBackup = settings.lastBackupAt ? String(settings.lastBackupAt).slice(0, 10) : '';
  const backupOld = !lastBackup || lastBackup < addDays(todayStr(), -7);
  const trash = s.trash || [];
  const trashLabels = { project: 'Projet', task: 'Tâche', habit: 'Habitude', journal: 'Journal', note: 'Note', goal: 'Objectif', event: 'Événement', reminder: 'Rappel' };

  const sections = [
    ['settings-profile', 'Profil'], ['settings-simple', 'Simplicité'], ['settings-appearance', 'Apparence'],
    ['settings-reminders', 'Rappels'], ['settings-account', 'Compte'], ['settings-data', 'Données'], ['settings-trash', 'Corbeille'], ['settings-start', 'Démarrer'], ['settings-shortcuts', 'Raccourcis'],
  ];

  return `
  <div class="page settings-page">
    <nav class="settings-index" aria-label="Sections des paramètres">
      ${sections.map(([id, label]) => `<button class="chip chip-btn" type="button" data-scroll-to="${id}">${label}</button>`).join('')}
    </nav>

    <section class="card" id="settings-profile">
      <h2>Profil</h2>
      <label class="field"><span class="field-label">Prénom / nom</span><input class="input" id="profile-name" value="${escapeHtml(profile.name || '')}" placeholder="Comment tu t’appelles ?"></label>
      <p class="muted small">Utilisé pour te saluer. Par défaut, tout est enregistré <strong>sur cet appareil, dans ce navigateur</strong>. Si tu crées un compte, ton carnet est synchronisé sur ton serveur.</p>
    </section>

    <section class="card simple-mode-setting" id="settings-simple" style="margin-top:16px">
      <h2>Simplicité</h2>
      <label class="checkbox-field simple-toggle"><input type="checkbox" id="simple-mode" ${settings.simpleMode !== false ? 'checked' : ''}> <strong>Mode simple</strong></label>
      <p class="muted small">Moins de pages, moins de filtres, moins de décisions. Accueil : 3 priorités + un champ. Tout reste accessible en Mode avancé.</p>
      <button class="btn btn-ghost btn-sm" type="button" data-action="enable-advanced" ${settings.simpleMode === false ? 'disabled' : ''}>Passer en Mode avancé</button>
    </section>

    <section class="card" id="settings-appearance" style="margin-top:16px">
      <h2>Apparence</h2>
      <div class="form-row">
        <label class="field"><span class="field-label">Thème</span>
          <select class="input" id="theme-select"><option value="dark" ${theme === 'dark' ? 'selected' : ''}>🌙 Sombre</option><option value="light" ${theme === 'light' ? 'selected' : ''}>☀️ Clair</option></select></label>
        <label class="field"><span class="field-label">Couleur d’accent</span><input class="input input-color" type="color" id="accent-color" value="${accent}"></label>
      </div>
      <div class="chip-row">${ACCENTS.map((a) => `<button class="color-swatch ${a.value === accent ? 'active' : ''}" data-action="set-accent" data-color="${a.value}" style="background:${a.value}" title="${a.name}" aria-label="${a.name}"></button>`).join('')}</div>
      <label class="checkbox-field" style="margin-top:12px"><input type="checkbox" id="reduce-motion" ${settings.reduceMotion ? 'checked' : ''}> Réduire les animations</label>
      <label class="checkbox-field" style="margin-top:8px"><input type="checkbox" id="glass-effects" ${settings.glassEffects ? 'checked' : ''}> Effets de verre <span class="muted small">(peut ralentir le défilement)</span></label>

      <h3 style="margin-top:18px">Confort</h3>
      <div class="form-row">
        <label class="field"><span class="field-label">Taille du texte</span>
          <select class="input" id="text-scale"><option value="normal" ${(settings.textScale || 'normal') === 'normal' ? 'selected' : ''}>Normale</option><option value="large" ${settings.textScale === 'large' ? 'selected' : ''}>Grande</option><option value="xlarge" ${settings.textScale === 'xlarge' ? 'selected' : ''}>Très grande</option></select></label>
        <label class="field"><span class="field-label">Densité</span>
          <select class="input" id="density"><option value="comfortable" ${(settings.density || 'comfortable') === 'comfortable' ? 'selected' : ''}>Confortable</option><option value="compact" ${settings.density === 'compact' ? 'selected' : ''}>Compacte</option></select></label>
      </div>
      <label class="checkbox-field"><input type="checkbox" id="high-contrast" ${settings.highContrast ? 'checked' : ''}> Contraste renforcé</label>
      <label class="checkbox-field" style="margin-top:6px"><input type="checkbox" id="reading-spacing" ${settings.readingSpacing ? 'checked' : ''}> Plus d’espace entre les lignes</label>
      <p class="muted small" style="margin-top:8px">Pensé pour la fatigue visuelle, la dyslexie ou l’attention. Ajuste selon ton confort, ça ne change aucune donnée.</p>
    </section>

    <section class="card reminder-settings" id="settings-reminders" style="margin-top:16px">
      <h2>Rappels & notifications</h2>
      <label class="checkbox-field"><input type="checkbox" id="reminders-enabled" ${settings.remindersEnabled !== false ? 'checked' : ''}> <strong>Rappels activés</strong></label>
      <label class="checkbox-field"><input type="checkbox" id="browser-notifications" ${settings.browserNotifications ? 'checked' : ''}> Notifications du navigateur</label>
      <label class="checkbox-field"><input type="checkbox" id="reminder-sound" ${settings.reminderSound !== false ? 'checked' : ''}> Son</label>
      <div class="form-row" style="margin-top:12px">
        <label class="field"><span class="field-label">Report par défaut (minutes)</span><input class="input" type="number" id="reminder-snooze" min="1" max="1440" value="${Number(settings.reminderSnoozeMinutes) || 10}"><span class="field-hint">Quand tu reportes un rappel, combien de temps avant qu’il revienne.</span></label>
        <label class="field"><span class="field-label">Permission navigateur</span><input class="input" value="${reminderPermission}" disabled></label>
      </div>
      <div class="settings-actions"><button class="btn btn-ghost btn-sm" type="button" data-action="request-notifications" ${reminderPermission === 'unsupported' || reminderPermission === 'denied' ? 'disabled' : ''}>Autoriser les notifications</button><a class="btn btn-ghost btn-sm" href="#/reminders">Centre des rappels</a></div>
      <hr style="border:none;border-top:1px solid var(--border);margin:16px 0">
      <label class="checkbox-field"><input type="checkbox" id="daily-digest" ${settings.dailyDigest ? 'checked' : ''}> Résumé du jour</label>
      <label class="field"><span class="field-label">Heure du résumé</span><input class="input" type="text" inputmode="numeric" id="daily-digest-time" placeholder="08:30" maxlength="5" aria-label="Heure du briefing, format heures:minutes" value="${escapeHtml(settings.dailyDigestTime || '08:30')}"><span class="field-hint">Format 08:30 (heures:minutes).</span></label>
      <div class="settings-actions"><a class="btn btn-ghost btn-sm" href="#/briefing">Ouvrir le résumé</a></div>
      <p class="muted small">À l’heure choisie, Atlas crée une notification et un briefing prêt à lire. Si Atlas est fermé, il apparaît à la prochaine ouverture tant que le push n’est pas activé.</p>

      <hr style="border:none;border-top:1px solid var(--border);margin:16px 0">
      <h3>Notifications même fermées</h3>
      <p class="muted small">Un petit serveur sans compte peut envoyer les rappels et rafraîchir l’emploi du temps 2×/jour, même quand Atlas est fermé. Sur iPhone, installe d’abord Atlas sur l’écran d’accueil.</p>
      <p class="save-status ${pushState.level === 'on' ? 'ok' : ''}" id="push-status">${escapeHtml(pushState.text)}</p>
      <div class="settings-actions">
        <button class="btn btn-ghost btn-sm" type="button" data-action="enable-push">Activer</button>
        <button class="btn btn-ghost btn-sm" type="button" data-action="test-push">Tester</button>
        <button class="btn btn-ghost btn-sm" type="button" data-action="test-closed">Tester fermé</button>
        <button class="btn btn-ghost btn-sm" type="button" data-action="disable-push">Désactiver</button>
        <button class="btn btn-ghost btn-sm" type="button" data-action="install-guide">Écran d’accueil</button>
        <button class="btn btn-ghost btn-sm" type="button" data-action="push-diagnostic">Diagnostic</button>
      </div>
    </section>

    <section class="card" id="settings-account" style="margin-top:16px">
      <h2>Compte et synchronisation</h2>
      <p class="muted small">Retrouve ton carnet sur un autre appareil. Les données synchronisées quittent cet appareil et le serveur peut les lire. Sans compte, tout reste local.</p>
      <p class="save-status ${account.signedIn ? 'ok' : ''}">${account.signedIn ? `Connecté : ${escapeHtml(account.email)}` : 'Pas de compte : tout reste sur cet appareil.'}</p>
      <div class="settings-actions"><button class="btn btn-ghost btn-sm" type="button" data-action="open-account">${account.signedIn ? 'Gérer mon compte' : 'Se connecter ou créer un compte'}</button></div>
    </section>

    <section class="card" id="settings-data" style="margin-top:16px">
      <h2>Données</h2>
      <p class="muted small">Sauvegarde, restauration, export. Taille actuelle : <strong>${(size / 1024).toFixed(1)} Ko</strong>${quota?.usage ? ` · ${(quota.usage / 1024 / 1024).toFixed(1)} Mo utilisés` : ''}${quota?.quota ? ` / ${(quota.quota / 1024 / 1024).toFixed(0)} Mo disponibles` : ''}.</p>
      <p class="save-status ${saveStatus.lastSaveError ? 'error' : 'ok'}" id="save-status">${saveStatus.lastSaveError ? `⚠️ Sauvegarde impossible : ${escapeHtml(saveStatus.lastSaveError)}` : `✓ Enregistré localement${saveStatus.lastSavedAt ? ` · ${escapeHtml(saveStatus.lastSavedAt.slice(11, 19))}` : ''}`}</p>
      <p class="save-status ${backupOld ? 'error' : 'ok'}">${lastBackup ? `Dernière sauvegarde exportée : ${escapeHtml(formatDateFr(lastBackup))}` : 'Aucune sauvegarde exportée pour l’instant'}</p>
      <div class="settings-actions">
        <button class="btn btn-ghost btn-sm" type="button" data-action="request-persistence">Protéger contre l’éviction</button>
        <button class="btn btn-primary" data-action="export-json">${icon('download')} Exporter (JSON)</button>
        <button class="btn btn-ghost" data-action="import-json">${icon('upload')} Importer (JSON)</button>
        <button class="btn btn-ghost" data-action="export-csv">${icon('download')} Exporter les tâches (CSV)</button>
        <button class="btn btn-ghost" data-action="export-md">${icon('download')} Exporter le journal (Markdown)</button>
        <button class="btn btn-ghost" data-action="export-ics">${icon('download')} Exporter calendrier + tâches + rappels (ICS)</button>
        <input type="file" id="import-file" accept="application/json,.json" aria-label="Fichier de sauvegarde à importer" hidden>
        <button class="btn btn-danger btn-sm" type="button" data-action="wipe-local">Supprimer les données de cet appareil</button>
      </div>
      <p class="muted small" style="margin-top:10px"><a href="/confidentialite">Confidentialité</a> · <a href="/mentions-legales">Mentions légales</a></p>
      ${settings.lastBackupAt ? `<p class="muted small">Dernière sauvegarde : ${formatDateFr(settings.lastBackupAt.slice(0, 10))}</p>` : ''}
    </section>

    ${errors.length ? `<section class="card" id="settings-errors" style="margin-top:16px">
      <h2>Journal d’erreurs</h2>
      <p class="muted small">${errors.length} erreur${errors.length > 1 ? 's' : ''} enregistrée${errors.length > 1 ? 's' : ''} sur cet appareil. Rien n’est envoyé en ligne.</p>
      <ul class="error-log-list">${errors.slice(0, 8).map((e) => `<li><strong>${escapeHtml(e.message)}</strong><span class="muted small">${escapeHtml(e.route)} · ${escapeHtml(String(e.at || '').slice(0, 16).replace('T', ' '))}</span></li>`).join('')}</ul>
      <div class="settings-actions"><button class="btn btn-ghost btn-sm" type="button" data-action="copy-errors">Copier</button><button class="btn btn-ghost btn-sm" type="button" data-action="email-errors">Envoyer par e-mail</button><button class="btn btn-ghost btn-sm" type="button" data-action="clear-errors">Effacer</button></div>
    </section>` : ''}

    <section class="card" id="settings-trash" style="margin-top:16px">
      <h2>Corbeille <span class="muted small">${trash.length}</span></h2>
      <p class="muted small">Ce qui est supprimé reste ${30} jours ici, puis disparaît. Tu peux le restaurer avant.</p>
      ${trash.length ? `<ul class="trash-list">${trash.slice(0, 30).map((entry) => `<li><div><strong>${escapeHtml(entry.item.title || entry.item.name || 'Sans titre')}</strong><span class="muted small">${escapeHtml(trashLabels[entry.type] || entry.type)} · ${escapeHtml(formatDateFr(String(entry.at).slice(0, 10)))}</span></div><div class="trash-actions"><button class="btn btn-sm btn-ghost" type="button" data-action="restore-trash" data-id="${entry.id}">Restaurer</button><button class="icon-btn" type="button" data-action="delete-trash" data-id="${entry.id}" aria-label="Supprimer définitivement">${icon('trash')}</button></div></li>`).join('')}</ul><div class="settings-actions"><button class="btn btn-sm btn-danger" type="button" data-action="empty-trash">Vider la corbeille</button></div>` : '<p class="muted">Vide.</p>'}
    </section>

    <section class="card" id="settings-start" style="margin-top:16px">
      <h2>Démarrer</h2>
      <p class="muted small">Refaire la prise en main, charger un exemple (ça remplace tout), ou repartir de zéro.</p>
      <div class="settings-actions">
        <button class="btn btn-ghost" type="button" data-action="open-onboarding">Refaire la prise en main</button>
        <button class="btn btn-ghost" type="button" data-action="start-tour">Revoir le tutoriel</button>
        <button class="btn btn-ghost" type="button" data-action="force-update">Forcer la mise à jour</button>
        <button class="btn btn-ghost" type="button" data-action="install-pwa">${icon('download')} Installer Atlas</button>
        <button class="btn btn-ghost" data-action="load-sample">Charger des données d’exemple</button>
        <button class="btn btn-danger" data-action="reset-all">${icon('trash')} Tout effacer</button>
      </div>
      <p class="muted small" style="margin-top:8px">${canInstall() ? 'Installation disponible dans ce navigateur.' : escapeHtml(installHint())}</p>
    </section>

    <section class="card" id="settings-shortcuts" style="margin-top:16px">
      <h2>Raccourcis clavier</h2>
      <div class="shortcuts-grid">
        <div>${kbd('Ctrl', 'K')} <span>Palette de commandes</span></div>
        <div>${kbd('N')} <span>Nouvelle tâche</span></div>
        <div>${kbd('P')} <span>Nouveau projet</span></div>
        <div>${kbd('J')} <span>Journal du jour</span></div>
        <div>${kbd('/')} <span>Recherche</span></div>
        <div>${kbd('?')} <span>Aide</span></div>
        <div>${kbd('T')} <span>Changer de thème</span></div>
        <div>${kbd('G')} <span>+ lettre : navigation (G P, G T…)</span></div>
        <div>${kbd('Esc')} <span>Fermer</span></div>
      </div>
      <p><a class="btn btn-sm btn-ghost" href="#/help">Page d’aide complète →</a></p>
    </section>
  </div>`;
}

export function mountSettings(root) {
  loadStorageInfoOnce();
  root.querySelectorAll('[data-scroll-to]').forEach((btn) => btn.addEventListener('click', () => {
    document.getElementById(btn.dataset.scrollTo)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }));
  root.querySelector('#profile-name')?.addEventListener('change', (e) => { setProfile({ name: e.target.value.trim() }); toast('Profil enregistré', 'success'); });

  root.querySelector('#simple-mode')?.addEventListener('change', (e) => { setSettings({ simpleMode: e.target.checked }); document.dispatchEvent(new CustomEvent('atlas:rendershell')); });

  root.querySelector('#theme-select')?.addEventListener('change', (e) => { setProfile({ theme: e.target.value }); applyTheme(); });
  root.querySelector('#accent-color')?.addEventListener('input', (e) => { setProfile({ accent: e.target.value }); applyTheme(); });
  root.querySelector('#reduce-motion')?.addEventListener('change', (e) => setSettings({ reduceMotion: e.target.checked }));
  root.querySelector('#glass-effects')?.addEventListener('change', (e) => setSettings({ glassEffects: e.target.checked }));
  root.querySelector('#text-scale')?.addEventListener('change', (e) => setSettings({ textScale: e.target.value }));
  root.querySelector('#density')?.addEventListener('change', (e) => setSettings({ density: e.target.value }));
  root.querySelector('#high-contrast')?.addEventListener('change', (e) => setSettings({ highContrast: e.target.checked }));
  root.querySelector('#reading-spacing')?.addEventListener('change', (e) => setSettings({ readingSpacing: e.target.checked }));

  // Rappels
  root.querySelector('#reminders-enabled')?.addEventListener('change', (e) => setSettings({ remindersEnabled: e.target.checked }));
  root.querySelector('#browser-notifications')?.addEventListener('change', async (e) => { if (e.target.checked) await requestNotificationPermission(); else setSettings({ browserNotifications: false }); });
  root.querySelector('#reminder-sound')?.addEventListener('change', (e) => setSettings({ reminderSound: e.target.checked }));
  root.querySelector('#reminder-snooze')?.addEventListener('change', (e) => setSettings({ reminderSnoozeMinutes: Math.max(1, Number(e.target.value) || 10) }));
  root.querySelector('#daily-digest')?.addEventListener('change', (e) => setSettings({ dailyDigest: e.target.checked }));
  root.querySelector('#daily-digest-time')?.addEventListener('change', (e) => {
    const normalized = normalizeTimeInput(e.target.value);
    if (!normalized) { toast('Heure invalide. Format attendu : 08:30', 'warning'); e.target.value = getState().settings.dailyDigestTime || '08:30'; return; }
    e.target.value = normalized;
    setSettings({ dailyDigestTime: normalized });
  });

  root.querySelectorAll('[data-action="set-accent"]').forEach((btn) => btn.addEventListener('click', () => { setProfile({ accent: btn.dataset.color }); applyTheme(); }));

  root.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-action]');
    if (!btn) return;
    const action = btn.dataset.action;
    if (btn.dataset.action === 'set-accent') return;
    if (action === 'enable-advanced') { setSettings({ simpleMode: false }); document.dispatchEvent(new CustomEvent('atlas:rendershell')); return; }
    if (action === 'request-notifications') { await requestNotificationPermission(); return; }
    if (action === 'open-onboarding') { openOnboarding(); return; }
    if (action === 'install-guide') { openInstallGuide(); return; }
    if (action === 'push-diagnostic') {
      const lines = await diagnosePush();
      openModal(`<ul class="push-diagnostic">${lines.map(([label, ok, hint]) => `<li class="${ok ? 'ok' : 'ko'}"><span aria-hidden="true">${ok ? '✓' : '✗'}</span><div><strong>${escapeHtml(label)}</strong>${!ok && hint ? `<p class="muted small">${escapeHtml(hint)}</p>` : ''}</div></li>`).join('')}</ul><p class="muted small">Sur iPhone, installe Atlas sur l’écran d’accueil avant d’activer les notifications.</p>`, { title: 'Diagnostic des notifications' });
      return;
    }
    if (action === 'force-update') {
      if (await confirmDialog('Forcer la mise à jour ? Le cache de l’application sera vidé et la page rechargée. Tes données sont conservées.', { title: 'Forcer la mise à jour', confirmText: 'Forcer' })) await forceUpdate();
      return;
    }
    if (action === 'open-account') { openAccountModal(); return; }
    if (action === 'start-tour') { openTour(); return; }
    if (action === 'wipe-local') {
      if (await confirmDialog('Supprimer toutes les données Atlas de cet appareil ? Une sauvegarde JSON sera téléchargée avant.', { title: 'Supprimer les données locales', danger: true, confirmText: 'Supprimer' })) {
        downloadFile(`atlas-avant-suppression-${todayStr()}.json`, exportJSON());
        wipeLocalData();
        location.reload();
      }
      return;
    }
    if (action === 'restore-trash') { const item = restoreTrash(btn.dataset.id); toast(item ? 'Élément restauré' : 'Restauration impossible', item ? 'success' : 'warning'); return; }
    if (action === 'delete-trash') { if (await confirmDialog('Supprimer définitivement cet élément ?', { title: 'Supprimer', danger: true, confirmText: 'Supprimer' })) { deleteTrash(btn.dataset.id); toast('Supprimé', 'success'); } return; }
    if (action === 'empty-trash') { if (await confirmDialog('Vider la corbeille ? Tout sera supprimé définitivement.', { title: 'Vider la corbeille', danger: true, confirmText: 'Vider' })) { emptyTrash(); toast('Corbeille vidée', 'success'); } return; }
    if (action === 'copy-errors') { try { await navigator.clipboard.writeText(formatErrorsForCopy()); toast('Journal copié', 'success'); } catch { toast('Copie impossible', 'warning'); } return; }
    if (action === 'email-errors') { try { await reportErrors(); toast('Rapport envoyé sur ton adresse', 'success'); } catch (err) { toast(err.message || 'Envoi impossible', 'warning', 6000); } return; }
    if (action === 'clear-errors') { if (await confirmDialog('Effacer le journal d’erreurs ?', { title: 'Effacer', confirmText: 'Effacer' })) { clearErrors(); toast('Journal effacé', 'success'); renderCurrent(); } return; }
    if (action === 'enable-push') { try { await enablePushNotifications(); toast('Notifications activées', 'success'); } catch (err) { toast(err.message || 'Activation impossible', 'warning', 6000); } renderCurrent(); return; }
    if (action === 'disable-push') { await disablePushNotifications(); toast('Notifications désactivées', 'success'); renderCurrent(); return; }
    if (action === 'test-push') { if (pushStatus().level !== 'on') { toast('Active d’abord les notifications sur cet appareil.', 'warning'); return; } try { const res = await testPushNotification(); toast(res.ok ? 'Notification de test envoyée' : 'Le serveur n’a pas confirmé l’envoi', res.ok ? 'success' : 'warning'); } catch (err) { toast(err.message || 'Envoi impossible', 'warning', 6000); } return; }
    if (action === 'test-closed') { try { await scheduleClosedTest(); toast('Notification programmée dans 30 s. Ferme Atlas maintenant.', 'success', 8000); } catch (err) { toast(err.message || 'Programmation impossible', 'warning', 6000); } return; }
    if (action === 'install-pwa') {
      if (!canInstall()) { toast(installHint(), 'info', 6000); return; }
      const choice = await promptInstall();
      toast(choice.outcome === 'accepted' ? 'Atlas installé' : 'Installation annulée', choice.outcome === 'accepted' ? 'success' : 'info');
      renderCurrent();
      return;
    }
    if (action === 'request-persistence') { const granted = await requestPersistentStorage(); await refreshStorageEstimate(); toast(granted ? 'Stockage persistant accordé' : 'Stockage persistant non accordé (sauvegarde JSON recommandée)', granted ? 'success' : 'warning'); renderCurrent(); return; }
    if (action === 'export-json') {
      const stamp = todayStr();
      downloadFile(`atlas-backup-${stamp}.json`, exportJSON());
      mutate((s) => { s.settings.lastBackupAt = new Date().toISOString(); });
      toast('Sauvegarde téléchargée', 'success');
    } else if (action === 'import-json') { root.querySelector('#import-file')?.click(); }
    else if (action === 'export-csv') { downloadFile(`atlas-taches-${todayStr()}.csv`, tasksToCsv(), 'text/csv'); toast('CSV exporté', 'success'); }
    else if (action === 'export-md') { downloadFile(`atlas-journal-${todayStr()}.md`, journalToMarkdown(), 'text/markdown'); toast('Journal exporté', 'success'); }
    else if (action === 'export-ics') { downloadFile(`atlas-calendar-${todayStr()}.ics`, buildICS(getState()), 'text/calendar'); toast('Calendrier ICS exporté', 'success'); }
    else if (action === 'load-sample') { if (await confirmDialog('Remplacer TOUTES tes données par des données d’exemple ?', { title: 'Charger des exemples', danger: true, confirmText: 'Charger' })) { loadSampleData(); toast('Données d’exemple chargées', 'success'); navigate('/'); } }
    else if (action === 'reset-all') { if (await confirmDialog('Effacer définitivement toutes tes données ? Une sauvegarde JSON sera téléchargée avant.', { title: 'Tout effacer', danger: true, confirmText: 'Tout effacer' })) { downloadFile(`atlas-avant-effacement-${todayStr()}.json`, exportJSON()); resetAll(); toast('Données effacées ; sauvegarde téléchargée', 'success'); navigate('/'); } }
  });

  root.querySelector('#import-file')?.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      if (await confirmDialog('Remplacer tes données actuelles par le contenu de cette sauvegarde ? Une sauvegarde de l’état actuel sera téléchargée.', { title: 'Importer', danger: true, confirmText: 'Importer' })) {
        downloadFile(`atlas-avant-import-${todayStr()}.json`, exportJSON());
        const text = await readFileAsText(file);
        importJSON(text);
        toast('Données importées', 'success');
      }
    } catch (err) { toast('Fichier invalide : ' + err.message, 'error'); }
    e.target.value = '';
  });
}

function applyTheme() { document.dispatchEvent(new CustomEvent('atlas:applytheme')); }

function csvEscape(v) { const s = String(v ?? ''); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; }

function tasksToCsv() {
  const s = getState();
  const header = ['Titre', 'Statut', 'Priorité', 'Projet', 'Échéance', 'Créée', 'Terminée', 'Tags', 'Temps estimé (min)', 'Temps passé (min)', 'Sous-tâches', 'Description'];
  const rows = s.tasks.map((t) => [
    t.title, t.status, t.priority, s.projects.find((p) => p.id === t.projectId)?.name || '', t.dueDate || '',
    (t.createdAt || '').slice(0, 10), (t.completedAt || '').slice(0, 10), (t.tags || []).join(';'), t.estimatedMinutes || 0, t.spentMinutes || 0,
    `${(t.subtasks || []).filter((x) => x.done).length}/${(t.subtasks || []).length}`, (t.description || '').replace(/\n/g, ' '),
  ]);
  return [header, ...rows].map((row) => row.map(csvEscape).join(',')).join('\n');
}

function journalToMarkdown() {
  const s = getState();
  const entries = [...s.journal].sort((a, b) => a.date.localeCompare(b.date));
  let md = `# Journal — export Atlas\n\n`;
  for (const j of entries) {
    md += `## ${j.date}${j.title ? ` — ${j.title}` : ''}\n\n`;
    md += `*Humeur : ${j.mood}/5 · Énergie : ${j.energy}/5${(j.tags || []).length ? ` · Tags : ${j.tags.join(', ')}` : ''}*\n\n`;
    md += `${j.content || ''}\n\n---\n\n`;
  }
  return md;
}

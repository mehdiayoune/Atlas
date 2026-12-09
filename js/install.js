// install.js — installation PWA : capture l’invite du navigateur, sans harceler.
let deferredPrompt = null;

window.addEventListener('beforeinstallprompt', (event) => {
  event.preventDefault();
  deferredPrompt = event;
  document.dispatchEvent(new CustomEvent('atlas:installable'));
});
window.addEventListener('appinstalled', () => { deferredPrompt = null; });

export function canInstall() { return !!deferredPrompt; }

export async function promptInstall() {
  if (!deferredPrompt) return { outcome: 'unavailable' };
  deferredPrompt.prompt();
  let choice = null;
  try { choice = await deferredPrompt.userChoice; } catch { /* noop */ }
  deferredPrompt = null;
  return choice || { outcome: 'dismissed' };
}

export function installHint() {
  const ua = navigator.userAgent || '';
  if (/iphone|ipad|ipod/i.test(ua)) return 'Sur iPhone/iPad : bouton Partager, puis « Sur l’écran d’accueil ».';
  if (/firefox/i.test(ua)) return 'Dans Firefox : menu du navigateur, puis « Installer » ou « Ajouter à l’écran d’accueil » si proposé.';
  return 'Dans le menu du navigateur : « Installer Atlas » ou « Ajouter à l’écran d’accueil ».';
}

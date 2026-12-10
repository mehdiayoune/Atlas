// update.js — mise à jour de l’application : vérifier, activer, forcer.
export async function checkForUpdate() {
  if (!('serviceWorker' in navigator)) return { supported: false };
  const registration = await navigator.serviceWorker.getRegistration();
  if (!registration) return { supported: true, registered: false };
  try { await registration.update(); } catch { /* hors ligne */ }
  return { supported: true, registered: true, waiting: !!registration.waiting, installing: !!registration.installing };
}

export async function activateWaiting() {
  if (!('serviceWorker' in navigator)) return false;
  const registration = await navigator.serviceWorker.getRegistration();
  const worker = registration?.waiting || registration?.installing;
  if (!worker) return false;
  worker.postMessage({ type: 'SKIP_WAITING' });
  return true;
}

// Vide le service worker et le cache de l’app. Ne touche jamais à localStorage.
export async function forceUpdate({ reload = true } = {}) {
  try {
    const registrations = await navigator.serviceWorker.getRegistrations();
    await Promise.all(registrations.map((registration) => registration.unregister()));
  } catch { /* noop */ }
  try {
    const keys = await caches.keys();
    await Promise.all(keys.filter((key) => key.startsWith('atlas-shell-')).map((key) => caches.delete(key)));
  } catch { /* noop */ }
  if (reload) location.reload();
}

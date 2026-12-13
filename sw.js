// sw.js — Atlas service worker : app shell offline + cache versionné
const CACHE = 'atlas-shell-v168';
const SHELL = [
  './',
  './index.html',
  './css/styles.css',
  './css/atlas-unique.css',
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-512-maskable.png',
  './icons/apple-touch-icon.png',
  // core
  './js/main.js',
  './js/onboarding.js',
  './js/briefing.js',
  './js/install.js',
  './js/push.js',
  './js/account.js',
  './js/tour.js',
  './js/update.js',
  './js/errorLog.js',
  './js/planParse.js',
  './js/assistant.js',
  './js/core.js',
  './js/store.js',
  './js/seed.js',
  './js/markdown.js',
  './js/components.js',
  './js/charts.js',
  './js/icons.js',
  './js/svgIcons.js',
  './js/ics.js',
  './js/events.js',
  './js/drag.js',
  './js/syncMerge.js',
  './js/layout.js',
  './js/router.js',
  './js/palette.js',
  './js/quickadd.js',
  './js/quickParse.js',
  './js/reminders.js',
  './js/search.js',
  './js/taskCard.js',
  // pages
  './js/pages/dashboard.js',
  './js/pages/projects.js',
  './js/pages/tasks.js',
  './js/pages/kanban.js',
  './js/pages/calendar.js',
  './js/pages/habits.js',
  './js/pages/journal.js',
  './js/pages/notes.js',
  './js/pages/goals.js',
  './js/pages/focus.js',
  './js/pages/chronicle.js',
  './js/pages/stats.js',
  './js/pages/review.js',
  './js/pages/searchPage.js',
  './js/pages/settings.js',
  './js/pages/help.js',
  './js/pages/lists.js',
  './js/pages/legal.js',
];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => { const cache = await caches.open(CACHE); await cache.addAll(SHELL); })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => { const keys = await caches.keys(); await Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))); await self.clients.claim(); })());
});

// File d’attente des actions de notification quand aucun onglet Atlas n’est ouvert.
function queueAction(entry) {
  return new Promise((resolve) => {
    const request = indexedDB.open('atlas-sw-actions', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('actions', { autoIncrement: true });
    request.onerror = () => resolve(false);
    request.onsuccess = () => {
      const db = request.result;
      const tx = db.transaction('actions', 'readwrite');
      tx.objectStore('actions').add(entry);
      tx.oncomplete = () => { db.close(); resolve(true); };
      tx.onerror = () => { db.close(); resolve(false); };
    };
  });
}

// Notifications : ouvrir / snooze / dismiss + actions système
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const data = event.notification.data || {};
  const reminderId = data.reminderId || data.id || '';
  // URL propre ; les anciennes notifications « #/reminders » restent acceptées par le routeur.
  const url = data.url || '/reminders';
  const action = event.action || 'open';

  event.waitUntil((async () => {
    const clientsList = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const client = clientsList.find((c) => 'focus' in c) || clientsList[0];

    if (client) {
      if (action === 'snooze-10' || action === 'snooze') { client.postMessage({ type: 'snooze-reminder', reminderId, minutes: 10 }); return client.focus(); }
      if (action === 'done' || action === 'dismiss') { client.postMessage({ type: 'dismiss-reminder', reminderId }); return client.focus(); }
      if (reminderId) client.postMessage({ type: 'reminder-clicked', reminderId });
      const targetUrl = url.startsWith('http') ? url : new URL(url, self.registration.scope).href;
      if ('navigate' in client) await client.navigate(targetUrl);
      else if ('postMessage' in client) client.postMessage({ type: 'navigate', url });
      return client.focus();
    }
    // Aucun onglet : mémoriser l’action, Atlas l’appliquera à la réouverture.
    if (action === 'snooze-10' || action === 'snooze' || action === 'done' || action === 'dismiss') {
      await queueAction({ type: action === 'done' || action === 'dismiss' ? 'dismiss-reminder' : 'snooze-reminder', reminderId, minutes: 10, at: Date.now() });
      return;
    }
    return self.clients.openWindow(url.startsWith('http') ? url : new URL(url, self.registration.scope).href);
  })());
});

// Web Push (fonctionne si un backend envoie un push ; non utilisé par la version locale)
self.addEventListener('push', (event) => {
  let data = {}; try { data = event.data?.json?.() || { title: event.data?.text?.() || 'Rappel Atlas' }; } catch { data = { title: event.data?.text?.() || 'Rappel Atlas' }; }
  const title = data.title || 'Rappel Atlas'; const options = { body: data.message || data.body || '', icon: './icons/icon-192.png', badge: './icons/icon-192.png', tag: data.tag || `atlas-push-${Date.now()}`, data: { url: data.url || '/reminders', reminderId: data.reminderId || '' }, actions: [{ action: 'open', title: 'Ouvrir' }, { action: 'snooze-10', title: 'Reporter 10 min' }] };
  event.waitUntil(self.registration.showNotification(title, options));
});

// Mise à jour demandée depuis l’interface : prendre la main au prochain reload.
self.addEventListener('message', (event) => { if (event.data?.type === 'SKIP_WAITING') self.skipWaiting(); });

self.addEventListener('periodicSync', (event) => {
  if (event.tag !== 'atlas-reminders') return;
  event.waitUntil((async () => { const clientsList = await self.clients.matchAll({ type: 'window', includeUncontrolled: true }); for (const c of clientsList) c.postMessage({ type: 'check-reminders' }); })());
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Navigation : app shell (SPA hash routing ; query ignorée)
  if (req.mode === 'navigate') {
    event.respondWith((async () => {
      try { return await fetch(req); }
      catch { const cached = await caches.match('./index.html', { ignoreSearch: true }); return cached || Response.error(); }
    })());
    return;
  }

  event.respondWith((async () => {
    const cached = await caches.match(req, { ignoreSearch: true });
    if (cached) return cached;
    try {
      const response = await fetch(req);
      if (response.ok && !url.pathname.endsWith('/js/tests.js') && (req.destination === 'script' || req.destination === 'style' || req.destination === 'image' || req.destination === 'font' || req.destination === 'manifest' || url.pathname.endsWith('.js') || url.pathname.endsWith('.css'))) {
        const cache = await caches.open(CACHE); cache.put(req, response.clone());
      }
      return response;
    } catch { return cached || Response.error(); }
  })());
});

// push.js — notifications push et synchro du carnet avec un petit serveur sans compte.
// Le secret de l’appareil reste dans localStorage séparément de atlas-os-v1 : il n’est jamais exporté.
import { getState, onChange, importScheduleEvents } from './store.js';
import { parseICS } from './ics.js';

const IDENTITY_KEY = 'atlas-push-v1';
let syncTimer = null;

function readIdentity() { try { return JSON.parse(localStorage.getItem(IDENTITY_KEY) || 'null'); } catch { return null; } }
function writeIdentity(value) { localStorage.setItem(IDENTITY_KEY, JSON.stringify(value)); }
function randomHex(bytes) { const arr = new Uint8Array(bytes); crypto.getRandomValues(arr); return [...arr].map((b) => b.toString(16).padStart(2, '0')).join(''); }

export function deviceIdentity() {
  let value = readIdentity();
  if (!value?.deviceId || !value?.secret) {
    value = { deviceId: 'dev_' + randomHex(12), secret: randomHex(32), enabled: false, lastSyncAt: '' };
    writeIdentity(value);
  }
  return value;
}
function updateIdentity(patch) { const value = { ...deviceIdentity(), ...patch }; writeIdentity(value); return value; }

function urlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(base64);
  return Uint8Array.from([...raw].map((c) => c.charCodeAt(0)));
}

async function api(action, { method = 'GET', body = null, auth = true } = {}) {
  const headers = {};
  if (body) headers['Content-Type'] = 'application/json';
  if (auth) { const identity = deviceIdentity(); headers.Authorization = `Bearer ${identity.deviceId}.${identity.secret}`; }
  const response = await fetch(`/api/atlas?action=${encodeURIComponent(action)}`, {
    method, headers, body: body ? JSON.stringify(body) : undefined, cache: 'no-store',
  });
  const text = await response.text();
  let data = {};
  try { data = JSON.parse(text || '{}'); } catch { data = {}; }
  if (!response.ok) throw new Error(data.error || `Le serveur répond ${response.status}`);
  return data;
}

export function pushSupported() {
  return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
}

export function pushStatus() {
  const identity = readIdentity(); // lecture seule : rendre une page ne doit rien créer
  if (!pushSupported()) return { level: 'unsupported', text: 'Ce navigateur ne gère pas les notifications push.' };
  if (Notification.permission === 'denied') return { level: 'denied', text: 'Notifications bloquées dans les réglages du navigateur.' };
  if (identity?.enabled && Notification.permission === 'granted') {
    const at = identity.lastSyncAt ? new Date(identity.lastSyncAt).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) : '';
    return { level: 'on', text: `Notifications activées sur cet appareil${at ? `, dernière synchro à ${at}` : ''}.` };
  }
  return { level: 'off', text: 'Notifications désactivées.' };
}

export async function enablePushNotifications() {
  if (!pushSupported()) throw new Error('Notifications push non prises en charge par ce navigateur.');
  let config;
  try { config = await api('config', { auth: false }); }
  catch { throw new Error('Le serveur de notifications n’est pas joignable. Vérifie que le backend est déployé sur Vercel.'); }
  if (!config.vapidPublicKey) throw new Error('Le serveur répond, mais les clés VAPID ne sont pas configurées sur Vercel.');
  if (config.storage === false) throw new Error('Le stockage (Upstash) n’est pas configuré sur Vercel.');
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') throw new Error('Permission refusée. Autorise les notifications dans le navigateur.');
  const registration = await navigator.serviceWorker.ready;
  let subscription = await registration.pushManager.getSubscription();
  if (!subscription) subscription = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(config.vapidPublicKey) });
  // N’afficher « activé » qu’après la confirmation du serveur, pas avant.
  updateIdentity({ enabled: true });
  try { await syncDevice(subscription.toJSON()); }
  catch (error) { updateIdentity({ enabled: false }); throw error; }
  return true;
}

export async function disablePushNotifications() {
  try { const registration = await navigator.serviceWorker.ready; const subscription = await registration.pushManager.getSubscription(); await subscription?.unsubscribe(); } catch { /* noop */ }
  updateIdentity({ enabled: false });
  try { await api('disable', { method: 'POST' }); } catch { /* le serveur peut être absent */ }
}

// Diagnostic lisible : chaque condition nécessaire aux notifications fermées.
export async function diagnosePush() {
  const config = await api('config', { auth: false }).catch(() => ({}));
  const registration = 'serviceWorker' in navigator ? await navigator.serviceWorker.getRegistration() : null;
  const subscription = registration?.pushManager ? await registration.pushManager.getSubscription().catch(() => null) : null;
  const status = await api('device-status').catch(() => null);
  const lines = [
    ['HTTPS ou localhost', location.protocol === 'https:' || ['localhost', '127.0.0.1'].includes(location.hostname), 'Ouvre Atlas sur son adresse https (Vercel).'],
    ['Notifications gérées par ce navigateur', pushSupported(), 'Firefox iOS ou un vieux navigateur peut ne pas les gérer.'],
    ['Permission accordée', 'Notification' in window && Notification.permission === 'granted', 'Autorise les notifications quand le navigateur le demande.'],
    ['Application installée ou service worker actif', !!registration?.active, 'Installe Atlas sur l’écran d’accueil.'],
    ['Abonnement push sur cet appareil', !!subscription, 'Appuie sur « Activer » dans les réglages.'],
    ['Serveur : clés VAPID', !!config.vapidPublicKey, 'ATLAS_VAPID_PUBLIC / PRIVATE manquent sur Vercel.'],
    ['Serveur : stockage', config.storage === true, 'ATLAS_REDIS_URL / TOKEN manquent sur Vercel.'],
    ['Serveur : planificateur (QStash)', config.scheduler === true, 'QSTASH_TOKEN manque : les rappels ne partiront pas à l’heure exacte.'],
    ['Serveur : secret du cron', config.cronSecret === true, 'ATLAS_CRON_SECRET ou CRON_SECRET manque : aucun job ne peut être signé.'],
    ['Jobs programmés sur le serveur', !!status && status.jobs > 0, 'Aucun job en attente : active les notifications, puis vérifie QSTASH_TOKEN.'],
  ];
  return lines;
}

export async function deviceStatus() { return api('device-status'); }
export async function scheduleClosedTest() { return api('schedule-test', { method: 'POST' }); }

export async function testPushNotification() {
  try { return await api('test', { method: 'POST' }); }
  catch (error) {
    if (!String(error.message).includes('non reconnu')) throw error;
    await syncDevice(); // l’appareil n’est plus connu du serveur : on le réenregistre
    return api('test', { method: 'POST' });
  }
}

export function schedulePushSync() {
  if (!deviceIdentity().enabled) return;
  clearTimeout(syncTimer);
  syncTimer = setTimeout(() => { syncDevice().catch(() => {}); }, 1500);
}

export async function syncDevice(subscriptionOverride = null) {
  const identity = deviceIdentity();
  if (!identity.enabled) return { skipped: true };
  const s = getState();
  const feedUrl = (s.calendarFeeds || []).find((f) => f.url)?.url || '';
  const reminders = (s.reminders || []).filter((r) => r.enabled && r.at).slice(0, 200).map((r) => ({ id: r.id, title: r.title, message: r.message, at: r.at, snoozeUntil: r.snoozeUntil || '', repeat: r.repeat, insistence: r.insistence || 'normal', enabled: true }));
  let subscription = subscriptionOverride;
  if (subscription === null) { const registration = await navigator.serviceWorker.ready; subscription = (await registration.pushManager.getSubscription())?.toJSON() || null; }
  const digestNext = (() => { const [h, m] = String(s.settings.dailyDigestTime || '08:30').split(':').map(Number); const d = new Date(); d.setHours(h || 8, m || 30, 0, 0); if (d.getTime() <= Date.now()) d.setDate(d.getDate() + 1); return d; })();
  const atKey = `${digestNext.getFullYear()}-${String(digestNext.getMonth() + 1).padStart(2, '0')}-${String(digestNext.getDate()).padStart(2, '0')}T${String(digestNext.getHours()).padStart(2, '0')}:${String(digestNext.getMinutes()).padStart(2, '0')}`;
  const digest = { enabled: !!s.settings.dailyDigest, time: s.settings.dailyDigestTime || '08:30', at: atKey, nextAt: digestNext.toISOString() };
  const result = await api('sync', { method: 'POST', body: { reminders, feedUrl, push: subscription, digest } });
  updateIdentity({ lastSyncAt: new Date().toISOString() });
  return result;
}

// Récupère l’emploi du temps rafraîchi par le serveur (2×/jour) et importe les nouveautés.
export async function pullFeed() {
  const identity = deviceIdentity();
  if (!identity.enabled) return 0;
  const data = await api('feed');
  if (!data.text || !data.updatedAt) return 0;
  const local = (getState().calendarFeeds || []).find((f) => f.url === data.url);
  if (local?.lastSyncAt && local.lastSyncAt >= data.updatedAt) return 0;
  const start = new Date(); const end = new Date(); end.setMonth(end.getMonth() + 6);
  const fmt = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const parsed = parseICS(data.text, { rangeStart: fmt(start), rangeEnd: fmt(end) });
  const result = importScheduleEvents({ url: data.url, name: '' }, parsed.events);
  return result?.added || 0;
}

export function wirePushSync() { onChange(() => schedulePushSync()); }

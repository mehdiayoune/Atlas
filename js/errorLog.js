// errorLog.js — journal local des erreurs, sans envoi vers un tiers.
import { deviceIdentity } from './push.js';

const KEY = 'atlas-errors-v1';
const MAX = 50;

export function readErrors() {
  try { const value = JSON.parse(localStorage.getItem(KEY) || '[]'); return Array.isArray(value) ? value : []; } catch { return []; }
}
function writeErrors(list) { try { localStorage.setItem(KEY, JSON.stringify((list || []).slice(0, MAX))); } catch { /* noop */ } }

export function logError(error, context = '') {
  try {
    const entry = {
      id: `err_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
      at: new Date().toISOString(),
      message: String(error?.message || error || 'Erreur inconnue').slice(0, 500),
      stack: String(error?.stack || '').slice(0, 2000),
      context: String(context).slice(0, 200),
      route: (location.pathname || '/') + (location.search || ''),
      ua: String(navigator.userAgent || '').slice(0, 200),
    };
    const list = readErrors();
    list.unshift(entry);
    writeErrors(list);
    return entry;
  } catch { return null; }
}

export function clearErrors() { writeErrors([]); }

export function formatErrorsForCopy() {
  return readErrors().map((e) => `[${e.at}] ${e.route} ${e.context}\n${e.message}\n${e.stack || ''}`).join('\n\n---\n\n');
}

// Envoi manuel vers l’adresse fixée côté serveur (ATLAS_REPORT_EMAIL), jamais vers une adresse saisie.
export async function reportErrors() {
  const errors = readErrors().slice(0, 10).map((e) => ({ message: e.message, stack: e.stack, route: e.route, at: e.at }));
  if (!errors.length) throw new Error('Aucune erreur à envoyer');
  const identity = deviceIdentity();
  const response = await fetch('/api/atlas?action=report-error', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${identity.deviceId}.${identity.secret}` },
    body: JSON.stringify({ errors }),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || `Le serveur répond ${response.status}`);
  return data;
}

export function installErrorCapture() {
  window.addEventListener('error', (event) => { logError(event.error || event.message, 'window.error'); });
  window.addEventListener('unhandledrejection', (event) => { logError(event.reason, 'unhandledrejection'); });
}

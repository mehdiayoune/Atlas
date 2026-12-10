// assistant.js — demande optionnelle au serveur. La clé du fournisseur reste côté serveur.
import { deviceIdentity } from './push.js';

const CACHE_KEY = 'atlas-ai-cache-v1';
const WEEK = 7 * 86400000;

function readCache() { try { return JSON.parse(localStorage.getItem(CACHE_KEY) || '{}') || {}; } catch { return {}; } }
function writeCache(map) {
  try {
    const kept = Object.entries(map).sort((a, b) => (b[1].at || 0) - (a[1].at || 0)).slice(0, 50);
    localStorage.setItem(CACHE_KEY, JSON.stringify(Object.fromEntries(kept)));
  } catch { /* noop */ }
}
function cacheKey(text, context) { return text.trim().toLowerCase().slice(0, 500) + '|' + JSON.stringify(context || []).slice(0, 800); }

export async function askAssistant(text, context = []) {
  // Cliquer plusieurs fois sur la même phrase ne doit pas brûler le quota gratuit.
  const cache = readCache();
  const key = cacheKey(text, context);
  const hit = cache[key];
  if (hit?.plan && Date.now() - (hit.at || 0) < WEEK) return hit.plan;

  const identity = deviceIdentity();
  const response = await fetch('/api/atlas?action=assistant', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${identity.deviceId}.${identity.secret}` },
    body: JSON.stringify({ text, context }),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || `Le serveur répond ${response.status}`);
  if (data.action === 'add_event') { cache[key] = { at: Date.now(), plan: data }; writeCache(cache); }
  return data;
}

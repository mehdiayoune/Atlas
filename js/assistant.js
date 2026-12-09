// assistant.js — demande optionnelle au serveur. La clé du fournisseur reste côté serveur.
import { deviceIdentity } from './push.js';

export async function askAssistant(text, context = []) {
  const identity = deviceIdentity();
  const response = await fetch('/api/atlas?action=assistant', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${identity.deviceId}.${identity.secret}` },
    body: JSON.stringify({ text, context }),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || `Le serveur répond ${response.status}`);
  return data;
}

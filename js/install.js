// install.js — installation PWA : capture l’invite du navigateur, sans harceler.
import { openModal } from './components.js';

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

export function openInstallGuide() {
  openModal(`
    <div class="install-guide">
      <p class="muted small">Installer Atlas donne une icône, une fenêtre dédiée, et débloque les notifications sur iPhone. Rien n’est obligatoire pour utiliser Atlas dans le navigateur.</p>
      <section><h4>iPhone / iPad (Safari)</h4><ol><li>Ouvre Atlas dans Safari.</li><li>Touche le bouton Partager (le carré avec une flèche).</li><li>Choisis « Sur l’écran d’accueil », puis Ajouter.</li></ol></section>
      <section><h4>Android (Chrome)</h4><ol><li>Ouvre le menu ⋮ en haut à droite.</li><li>Choisis « Installer l’application » ou « Ajouter à l’écran d’accueil ».</li></ol></section>
      <section><h4>Ordinateur (Chrome / Edge)</h4><ol><li>Clique l’icône d’installation dans la barre d’adresse.</li><li>Ou menu du navigateur, puis « Installer Atlas ».</li></ol></section>
      <section><h4>Firefox</h4><p>Firefox propose rarement l’installation : garde Atlas en onglet épinglé, ou ouvre-le dans Chrome/Edge pour l’installer. Les notifications fonctionnent quand Atlas est ouvert.</p></section>
      <p class="muted small">L’installation demande HTTPS (c’est le cas sur Vercel) ou localhost.</p>
    </div>`, { title: 'Mettre Atlas sur l’écran d’accueil', className: 'modal-md' });
}

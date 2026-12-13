// pages/legal.js — confidentialité et mentions légales.
import { todayStr } from '../core.js';

const updated = () => todayStr();

export function renderPrivacy() {
  return `
  <div class="page legal-page">
    <p class="muted small">Dernière mise à jour : ${updated()}</p>

    <h2>Ce qu’Atlas garde, et où</h2>
    <p>Atlas est un carnet personnel. Sans compte, tout reste dans ton navigateur. Avec un compte, une copie est synchronisée sur ton serveur pour être retrouvée sur un autre appareil.</p>

    <h3>Sur ton appareil (localStorage)</h3>
    <ul>
      <li>ton carnet : tâches, projets, habitudes, journal, notes, objectifs, événements, rappels, revue ;</li>
      <li>tes réglages et préférences ;</li>
      <li>l’identité de notification de cet appareil (un identifiant et un secret aléatoires) ;</li>
      <li>le jeton de session si tu es connecté, et le dernier état de synchronisation ;</li>
      <li>le cache de l’assistant IA, le journal d’erreurs local et l’état du minuteur Focus.</li>
    </ul>

    <h3>Sur le serveur, si tu crées un compte</h3>
    <ul>
      <li>ton adresse e-mail et le hash de ton mot de passe (jamais le mot de passe en clair) ;</li>
      <li>une copie synchronisée de ton carnet, avec les 3 dernières versions conservées ;</li>
      <li>les jetons de session (stockés hachés, expiration 30 jours) ;</li>
      <li>le hash de ton code de secours ;</li>
      <li>la corbeille de synchronisation et les marqueurs de suppression, pour ne pas ressusciter un élément.</li>
    </ul>

    <h3>Notifications et emploi du temps</h3>
    <ul>
      <li>l’abonnement push de ton appareil, fourni par ton navigateur ;</li>
      <li>les rappels et l’heure du briefing que tu as programmés ;</li>
      <li>l’URL de ton emploi du temps ICS et son dernier contenu téléchargé, pour le rafraîchir 2×/jour.</li>
    </ul>

    <h3>Assistant IA (facultatif)</h3>
    <p>Quand tu cliques « Interpréter avec l’IA », la phrase saisie et au plus 10 titres/dates d’événements à venir sont envoyés au fournisseur configuré (par exemple Groq ou OpenRouter). Rien d’autre n’est envoyé, et jamais automatiquement.</p>

    <h3>Rapport d’erreurs</h3>
    <p>Le journal d’erreurs reste sur ton appareil. Il n’est envoyé par e-mail que si tu cliques « Envoyer par e-mail », vers l’adresse fixée par le responsable du service.</p>

    <h2>Ce qu’Atlas ne fait pas</h2>
    <ul>
      <li>Pas de publicité, pas de vente de données, pas de traçage analytique.</li>
      <li>Pas de cookies de suivi.</li>
      <li>Pas de lecture de tes données par un tiers en dehors du serveur qui les héberge.</li>
    </ul>

    <h2>Combien de temps</h2>
    <ul>
      <li>Sur l’appareil : jusqu’à ce que tu les supprimes.</li>
      <li>Compte et carnet synchronisé : jusqu’à la suppression du compte.</li>
      <li>Corbeille : 30 jours.</li>
      <li>Historique serveur : 3 dernières versions.</li>
      <li>Sessions : 30 jours. Appareils de notification inactifs : 180 jours.</li>
      <li>Codes de vérification : 24 h. Codes de réinitialisation : 30 min.</li>
    </ul>

    <h2>Qui héberge</h2>
    <p>Le site et les fonctions : Vercel. Le stockage synchronisé et la planification : Upstash (Redis et QStash). Les e-mails : le service SMTP configuré. L’IA, si tu l’actives : le fournisseur choisi dans les réglages du serveur.</p>

    <h2>Tes droits</h2>
    <ul>
      <li><strong>Accès et portabilité</strong> : Paramètres → Données → Exporter (JSON).</li>
      <li><strong>Suppression du compte et des données serveur</strong> : Paramètres → Compte → Supprimer mon compte et mes données.</li>
      <li><strong>Suppression locale</strong> : Paramètres → Données → Supprimer les données de cet appareil.</li>
      <li><strong>Contact</strong> : <a href="mailto:carnet.atlas@gmail.com">carnet.atlas@gmail.com</a>, ou le dépôt du projet, github.com/mehdiayoune/Atlas.</li>
    </ul>

    <h2>Sécurité, sans promesse excessive</h2>
    <p>Mot de passe haché avec scrypt, connexions HTTPS, contenu échappé, protection contre les injections, limites de débit. Il n’y a <strong>pas</strong> de chiffrement de bout en bout : le serveur peut lire les données synchronisées. Protège ton appareil et ton mot de passe, et garde ton code de secours hors de l’appareil.</p>

    <p class="muted small">Un mineur doit utiliser Atlas avec l’accord et l’accompagnement d’un adulte.</p>
  </div>`;
}

export function renderLegal() {
  return `
  <div class="page legal-page">
    <p class="muted small">Dernière mise à jour : ${updated()}</p>

    <h2>Éditeur</h2>
    <p>Atlas est un <strong>projet personnel</strong> édité par <strong>Mehdi Ayoune</strong>. Ce n’est pas une société. Contact : <a href="mailto:carnet.atlas@gmail.com">carnet.atlas@gmail.com</a>, ou le dépôt <a href="https://github.com/mehdiayoune/Atlas" target="_blank" rel="noopener noreferrer">github.com/mehdiayoune/Atlas</a>.</p>

    <h2>Hébergement</h2>
    <p>Le site et les fonctions serveur sont hébergés par <strong>Vercel Inc.</strong> (États-Unis, <a href="https://vercel.com" target="_blank" rel="noopener noreferrer">vercel.com</a>). Le stockage synchronisé et la planification des notifications utilisent <strong>Upstash</strong>. Les e-mails passent par le service SMTP configuré.</p>

    <h2>Propriété</h2>
    <p>Le code et l’identité d’Atlas appartiennent à leur auteur. <strong>Tes contenus t’appartiennent</strong> : tâches, notes, journal, projets restent ta propriété. L’éditeur ne les utilise pas à d’autres fins que te les rendre.</p>

    <h2>Responsabilité</h2>
    <p>Atlas est fourni « en l’état », sans garantie de disponibilité ni d’absence d’erreur. Les notifications push dépendent de ton navigateur, de ton système et de ton opérateur : leur livraison ne peut pas être garantie à 100 %. <strong>Exporte régulièrement une sauvegarde</strong> : c’est la seule protection contre une perte de navigateur ou d’appareil.</p>

    <h2>Données personnelles</h2>
    <p>Voir la <a href="/confidentialite">politique de confidentialité</a> : ce qui est stocké, où, combien de temps, et comment tout supprimer.</p>

    <h2>Signalement</h2>
    <p>Un bug ou une faille : écris-le via le dépôt GitHub, sans publier de données personnelles ni de secret. En cas de faille de sécurité, évite la divulgation publique avant correction.</p>
  </div>`;
}

export function mountPrivacy() {}
export function mountLegal() {}

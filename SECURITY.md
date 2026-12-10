# Sécurité d’Atlas

Aucun système n’est infaillible. Ce document décrit ce qui est protégé, comment, et ce qui ne l’est pas.

## Modèle

- Application statique dans le navigateur + backend facultatif (fonction Vercel Python, stockage Upstash).
- Pas de secret de fournisseur dans le navigateur : clé IA, token Redis, clé VAPID et secret du cron restent en variables d’environnement serveur.
- Les comptes sont facultatifs ; sans compte, les données restent dans `localStorage`.

## Ce qui est protégé

| Risque | Mesure |
|---|---|
| Injection HTML | `escapeHtml` / `escapeAttr` systématiques, Markdown échappé, couleurs stockées assainies, liens utilisateur filtrés par `safeUrl` |
| XSS par script externe | CSP `script-src 'self'`, aucun script tiers, aucun `unsafe-eval` |
| Clickjacking | `frame-ancestors 'none'` + `X-Frame-Options: DENY` |
| Reniflage de type | `X-Content-Type-Options: nosniff` |
| Fuite de référent | `Referrer-Policy: no-referrer` |
| Mots de passe | `scrypt` avec sel aléatoire, jamais stockés en clair, longueur bornée, coût constant si le compte n’existe pas |
| Vol de session | jetons 256 bits, seul le hash est stocké, expiration 30 jours, révocation au changement de mot de passe |
| Force brute | limitation par IP sur inscription/connexion/réinitialisation/vérification |
| Code de vérification | hashé, expire en 24 h, invalidé après 5 essais |
| Code de secours | hashé, 96 bits, jamais réaffiché |
| Injection dans les rappels planifiés | jetons HMAC signés avec `ATLAS_CRON_SECRET` |
| SSRF sur l’import ICS | `https` uniquement, résolution DNS, refus des adresses non publiques, redirections revalidées, taille limitée |
| Abus de l’IA | limite par appareil, clé côté serveur, réponse validée avant utilisation |

## Ce qui n’est pas protégé

- **Compromission du navigateur/appareil** : un malware ou une extension peut lire `localStorage` (données, jeton de session). Pas de chiffrement local.
- **Chiffrement de bout en bout** : les données synchronisées peuvent être lues par le serveur.
- **Perte d’appareil** : sans code de secours, un mot de passe oublié rend le compte inaccessible.
- **Énumération des comptes** : l’inscription indique qu’un e-mail existe déjà (403/409) ; c’est un compromis d’usage.
- **Fournisseurs** : Vercel, Upstash, le fournisseur d’IA et le service push voient passer certaines données selon leur configuration et leurs conditions.
- **Disponibilité** : quotas gratuits, pannes, expiration des caches.
- **Phishing** : Atlas ne peut pas protéger quelqu’un qui donne son mot de passe ailleurs.
- **Sauvegardes** : `localStorage` n’est pas une sauvegarde durable ; exporte le JSON ou utilise un compte.

## Pratiques recommandées

1. Mot de passe long et unique (gestionnaire de mots de passe).
2. Garder le code de secours hors de l’appareil.
3. Exporter une sauvegarde JSON régulièrement.
4. Ne pas coller de clés API dans le site ou dans un dépôt.
5. Garder le navigateur et le système à jour.
6. Installer la PWA sur mobile pour les notifications sur iPhone.

## Signaler un problème

Ce projet est personnel. En cas de faille : ne la publie pas, décris-la à la personne qui maintient le dépôt avec les étapes de reproduction.

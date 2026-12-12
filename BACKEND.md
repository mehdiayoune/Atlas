# Backend Atlas (0 €, sans compte)

Notifications même fermé + rafraîchissement de l’emploi du temps 2×/jour, sans système de comptes.

## Ce que ça fait

- Envoie une **notification push** quand un rappel arrive, même si Atlas est fermé (selon navigateur/système).
- Rafraîchit l’**emploi du temps ICS** deux fois par jour (cron 8 h et 18 h UTC par défaut) et garde la dernière version côté serveur.
- Quand tu réouvres Atlas, l’app récupère l’emploi du temps rafraîchi et importe les nouveautés (sans doublons).
- Envoie une notification de test.
- **Le push ne demande aucun compte.** Un compte séparé et facultatif existe pour la synchronisation (voir plus bas).

## Architecture

```text
Navigateur                      Vercel                      Upstash Redis (gratuit)
├─ identity (localStorage)  →   api/atlas.py            →   atlas:dev:<id> (JSON)
├─ push subscription        →     auth par secret           rappels, push, ICS
└─ rappels + URL ICS        →     Web Push (VAPID)      →   service push du navigateur
                                 ↑
                           Vercel Cron 8 h / 18 h
```

- Une seule fonction Python : `api/atlas.py`.
- Aucune dépendance front. Côté serveur : `cryptography` (déclarée dans `requirements.txt`).
- Stockage via l’API REST d’Upstash : aucun client à installer.

## Ce qui est stocké

Par appareil, sous `atlas:dev:<deviceId>` :

- le hash du secret de l’appareil (jamais le secret en clair) ;
- l’abonnement push (endpoint + clés publiques) ;
- les rappels validés : titre, message, heure, répétition ;
- l’URL ICS et la dernière version téléchargée de l’emploi du temps ;
- les marqueurs d’envoi (pour ne jamais envoyer deux fois le même rappel).

**Ne sont pas stockés** : ton nom, tes tâches, tes notes, ton journal, tes projets, tes habitudes.

L’URL ICS et le contenu de l’emploi du temps sont quand même des données personnelles : c’est le compromis de l’option B.

## Sécurité

- Chaque appareil génère un `deviceId` et un **secret de 256 bits**. Le secret est gardé dans `localStorage` sous `atlas-push-v1`, **séparé de `atlas-os-v1`** : il n’est jamais inclus dans l’export JSON.
- Le serveur ne garde que `SHA-256(secret)` et compare en temps constant.
- Aucun endpoint ne liste les appareils. Sans le secret d’un appareil, on ne peut pas lire ses données.
- L’URL ICS est validée : `https` uniquement, résolution DNS, refus des adresses privées/loopback, redirections revalidées, taille limitée (2 Mo), timeout.
- Le cron exige `ATLAS_CRON_SECRET` en `Authorization: Bearer`.
- Aucune clé privée VAPID ni aucun token Redis côté client.
- Le serveur ne renvoie jamais de détail d’exception interne.
- Limite de corps : 256 Ko ; 200 rappels maximum.

Ce n’est pas un système multi-utilisateur : c’est un carnet personnel. Un appareil volé avec son navigateur non verrouillé peut être utilisé, comme n’importe quelle session locale.

## Mise en place (une fois)

### 1. Base Redis gratuite

Crée une base sur <https://upstash.com> (offre gratuite), puis récupère :

```text
ATLAS_REDIS_URL      = https://…upstash.io
ATLAS_REDIS_TOKEN    = …
```

### 2. Clés VAPID

```powershell
python -m pip install cryptography
cd C:\Users\mehdi\OneDrive\Documents\mon_site\app
python scripts/vapid_keys.py
```

Ça affiche :

```text
ATLAS_VAPID_PRIVATE=…
ATLAS_VAPID_PUBLIC=…
ATLAS_VAPID_SUBJECT=mailto:ton-email@example.com
ATLAS_CRON_SECRET=…
```

Garde ces valeurs en lieu sûr. Si tu perds la clé privée VAPID, les abonnements push existants ne fonctionnent plus : il faut réactiver les notifications.

### 3. Variables d’environnement Vercel

Dans **Project → Settings → Environment Variables** (Production, Preview et Development) :

```text
ATLAS_REDIS_URL
ATLAS_REDIS_TOKEN
ATLAS_VAPID_PRIVATE
ATLAS_VAPID_PUBLIC
ATLAS_VAPID_SUBJECT   (mailto:… ou https://…)
ATLAS_CRON_SECRET
```

Aucune de ces valeurs ne doit être commitée.

### 4. Redéployer

```powershell
cd C:\Users\mehdi\OneDrive\Documents\mon_site
.\publish.ps1 "Backend push + emploi du temps"
```

Puis redéploie Vercel si le déploiement automatique n’est pas connecté.

### 5. Activer dans Atlas

```text
Paramètres → Rappels & notifications → Notifications même fermées → Activer
```

Autorise les notifications quand le navigateur le demande. Sur iPhone, installe d’abord Atlas sur l’écran d’accueil (bouton **Écran d’accueil**).

## Comptes et synchronisation (optionnels)

Un compte e-mail + mot de passe permet de retrouver son carnet sur un autre appareil.

- **Inscription / connexion** : e-mail + mot de passe (10 caractères minimum).
- **Vérification d’e-mail (optionnelle)** : si SMTP est configuré, un code à 6 chiffres est envoyé et la connexion reste bloquée tant qu’il n’est pas confirmé. Le code est stocké haché, avec expiration 24 h. On ne peut pas prouver qu’une boîte existe sans y envoyer quelque chose : la vérification prouve que la personne contrôle l’adresse, pas plus.
- **Rapport d’erreurs par e-mail** : `ATLAS_REPORT_EMAIL` reçoit, depuis Paramètres → Journal d’erreurs → « Envoyer par e-mail », les erreurs enregistrées sur l’appareil. Sans cette variable, l’adresse d’envoi (`ATLAS_SMTP_FROM`) est utilisée. Le destinataire n’est jamais choisi par le navigateur, pour éviter un outil à spam.
- **SMTP** : `ATLAS_SMTP_HOST`, `ATLAS_SMTP_PORT` (587 par défaut), `ATLAS_SMTP_USER`, `ATLAS_SMTP_PASSWORD`, `ATLAS_SMTP_FROM`. Exemple Gmail gratuit : `smtp.gmail.com`, port `587`, ton adresse Gmail comme user/from, et un **mot de passe d’application** Gmail (pas ton mot de passe normal). Sans SMTP, les comptes sont créés sans vérification, comme avant.
- **Mots de passe** : hachés avec `scrypt` (sel aléatoire), jamais stockés en clair.
- **Sessions** : jeton aléatoire de 256 bits, seul son hash est stocké, expiration 30 jours.
- **Code de secours** : affiché une seule fois à la création. Il permet de changer un mot de passe oublié. Sans lui, pas de récupération.
- **Synchronisation** : le carnet complet est stocké par utilisateur sous `atlas:state:<id>`, avec un numéro de révision. Une écriture basée sur une ancienne révision est refusée (`409`) pour éviter d’écraser un autre appareil.
- **Conflits** : pas de fusion automatique. L’interface propose « Garder cet appareil » ou « Récupérer le compte », et télécharge une sauvegarde JSON avant de remplacer.
- **Confidentialité** : les données synchronisées quittent l’appareil et le serveur peut les lire. Ce n’est pas du chiffrement de bout en bout.
- **Limites** : le dernier écrivain gagne si deux appareils modifient en même temps ; la récupération par e-mail n’est pas incluse (elle demanderait un service d’envoi d’e-mails).

Les comptes sont indépendants du push : on peut utiliser l’un, l’autre, ou les deux.

## Rappels insistants (optionnel, QStash)

Pour envoyer une relance **à l’heure exacte même app fermée**, le serveur programme des appels avec QStash (même compte Upstash, offre gratuite).

```text
QSTASH_TOKEN        token QStash
ATLAS_PUBLIC_URL    https://ton-domaine.vercel.app
ATLAS_CRON_SECRET   déjà utilisé pour signer les jobs
```

- Insistance **normale** : 1 notification à l’heure.
- **Importante** : à l’heure, puis +10 min.
- **Maximale** : à l’heure, +10 min, +20 min.
- Changer ou désactiver un rappel annule les jobs en attente.
- Le jeton de chaque job est un HMAC signé avec `ATLAS_CRON_SECRET` : un tiers ne peut pas déclencher un envoi.
- Sans `QSTASH_TOKEN`, tout continue de fonctionner : une seule notification au moment du cron, ou quand l’app est ouverte.
- Les quotas gratuits QStash s’appliquent ; un échec de planification ne bloque jamais l’app.

## Assistant IA (optionnel)

La clé du fournisseur ne va **jamais** dans le navigateur : l’app appelle `/api/atlas?action=assistant`, qui appelle le fournisseur.

Fournisseurs gratuits (compatibles OpenAI, vérifiés en décembre 2026).

**OpenRouter** (connexion GitHub, liste de modèles `:free` changeante) :

```text
ATLAS_AI_URL   https://openrouter.ai/api/v1/chat/completions
ATLAS_AI_MODEL google/gemma-4-31b-it:free   (ou un autre id terminé par :free, visible sur openrouter.ai/models)
ATLAS_AI_KEY   ta clé OpenRouter (openrouter.ai/keys)
```

Limites du gratuit OpenRouter : environ 20 requêtes/minute, 50/jour.

**Groq** (si console.groq.com fonctionne chez toi) :

```text
ATLAS_AI_URL   https://api.groq.com/openai/v1/chat/completions
ATLAS_AI_MODEL openai/gpt-oss-20b   (ou openai/gpt-oss-120b ; copie l’id exact depuis console.groq.com/models)
ATLAS_AI_KEY   ta clé Groq (console.groq.com/keys)
```

Le plan gratuit Groq est plafonné (de l’ordre de 30 requêtes/minute, 1 000/jour et 200 000 tokens/jour selon le modèle). C’est largement suffisant pour une phrase de temps en temps, pas pour un usage intensif.

Alternatives compatibles : Gemini (`https://generativelanguage.googleapis.com/v1beta/openai/`), OpenRouter (`https://openrouter.ai/api/v1`). Les quotas et les conditions de données changent selon le fournisseur : à vérifier avant d’envoyer quoi que ce soit de personnel.

- Sans ces variables, l’app utilise la **compréhension locale** des phrases (`planParse.js`) : aucun appel réseau.
- Ce qui est envoyé au fournisseur : la phrase de l’utilisateur et au plus 10 titres/dates d’événements à venir. **Pas le reste du carnet.**
- La réponse du modèle est validée côté serveur (date, heure, fréquence, longueur) avant d’être proposée.
- Rien n’est appliqué sans confirmation dans le formulaire.

## Limites honnêtes

- **0 €** repose sur les offres gratuites de Vercel et Upstash : les quotas peuvent évoluer.
- Vercel Cron : selon ton plan, le nombre de crons ou leur fréquence peut être limité. Les deux horaires 8 h / 18 h sont dans `vercel.json`, en **UTC**. Ajuste-les à ton fuseau si nécessaire.
- Le rafraîchissement n’a lieu qu’à ces deux passages : entre-temps, la copie serveur peut avoir jusqu’à ~12 h de retard.
- Un seul lien d’emploi du temps est suivi à la fois.
- Les notifications push dépendent du navigateur, du système et de la permission. Sur iPhone, elles exigent la PWA installée. La livraison n’est jamais garantie à 100 %.
- Le cron tourne sur Vercel : si le projet est en pause ou le quota atteint, rien ne part.
- Les fuseaux `TZID` de l’ICS sont approximés en heure locale.
- Pas de synchronisation des tâches/notes : seulement les rappels et l’emploi du temps.

## Tester

Crypto et validation côté serveur (dans un environnement Python avec `cryptography`) :

```powershell
python -m venv $env:TEMP\atlas-venv
& "$env:TEMP\atlas-venv\Scripts\python.exe" -m pip install cryptography
& "$env:TEMP\atlas-venv\Scripts\python.exe" <script de test>
```

Le handler peut être testé localement sans Redis :

```python
GET /api/atlas?action=health  -> 200 {"ok": true}
GET /api/atlas?action=config  -> 200 {"vapidPublicKey": "…", "push": true}
POST /api/atlas?action=sync   -> 401 sans secret d’appareil
GET /api/atlas?action=cron    -> 401 sans ATLAS_CRON_SECRET
```

## Dépannage

| Symptôme | Cause probable |
|---|---|
| « Le serveur de notifications n’est pas encore configuré » | `ATLAS_VAPID_PRIVATE` / `ATLAS_VAPID_PUBLIC` absents sur Vercel |
| « Appareil non reconnu » | secret local perdu ou base Redis vidée : désactive puis réactive |
| Aucun push | permission refusée, PWA non installée sur iPhone, ou cron non passé |
| Emploi du temps pas à jour | cron désactivé/quota, ou lien ICS protégé par mot de passe |
| « Adresse non publique refusée » | le lien ICS pointe vers localhost ou un réseau privé |
| `Push refuse` | clé VAPID régénérée : réactive les notifications |

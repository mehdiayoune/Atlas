# Atlas — audit et documentation

Dernière passe : décembre 2026. Document vivant : il décrit ce qui est vérifié dans le code, pas une promesse.

## 1. Ce qu’est Atlas

Carnet personnel français, local-first par défaut, pour suivre son activité, organiser ses projets et ne rien perdre. Sans compte, les données restent dans le navigateur de l’appareil. Un backend Vercel facultatif apporte les notifications push, l’import d’emploi du temps et une synchronisation par compte e-mail (voir `BACKEND.md`).

- Démarrage local : `cd app` puis `python -m http.server 8000`, ouvrir `http://localhost:8000`.
- Rechargement : `Ctrl + Shift + R`.
- Données : `localStorage`, clé `atlas-os-v1`.
- Sauvegarde : Paramètres → Données → Exporter (JSON). Import disponible.
- PWA : manifeste, icônes, service worker, cache `atlas-shell-*`.
- Thème sombre/clair + accent personnel.
- Mode simple par défaut ; Mode avancé disponible.

## 2. Stack et contraintes

- HTML statique + CSS + modules ES natifs.
- Aucune dépendance externe, aucun build, aucun npm/Node requis.
- Aucune police ou asset téléchargé : polices système, emoji, icônes maison.
- Rendu client, routage par hash (`#/...`) : `app/js/router.js`.
- Un serveur statique suffit (Vercel, GitHub Pages, `python -m http.server`).

## 3. Fichiers

```text
app/
├── index.html                 coquille, CSP, manifeste
├── manifest.webmanifest      PWA
├── sw.js                     service worker + cache shell
├── tests.html                page de tests
├── DESIGN.md                 DA/UX, références, checklist anti-générique
├── AUDIT.md                  ce document
├── icons/                    icônes PWA + générateur
├── css/
│   ├── styles.css            base + composants
│   └── atlas-unique.css      identité Atlas (chargée après)
└── js/
    ├── main.js               boot, routes, rendu, thème, commandes
    ├── router.js             hash routing + sections
    ├── layout.js             coquille, navigation, profil, badge
    ├── store.js              état, persistance, CRUD, activités
    ├── core.js               dates, formats, échappement, utilitaires
    ├── components.js         modales, toasts, composants HTML
    ├── markdown.js           Markdown sûr + checklists
    ├── palette.js            palette de commandes
    ├── quickParse.js         saisie naturelle FR
    ├── quickadd.js           capture rapide
    ├── reminders.js          rappels, notifications, récurrence
    ├── search.js             recherche globale
    ├── charts.js             graphiques CSS/SVG
    ├── icons.js              icônes
    ├── seed.js               données d’exemple
    ├── install.js            invite d’installation PWA
    ├── onboarding.js         prise en main 2 étapes
    ├── tests.js              tests internes
    ├── taskCard.js           carte de tâche partagée
    └── pages/                une page par domaine
```

## 4. Routes

| Route | Page |
|---|---|
| `/` | Accueil |
| `/projects`, `/projects/:id` | Projets, fiche projet |
| `/tasks`, `/tasks/:id` | Tâches, fiche tâche |
| `/kanban` | Kanban |
| `/calendar` | Calendrier (mois, semaine, agenda) |
| `/reminders` | Rappels et notifications |
| `/habits`, `/habits/:id` | Habitudes, fiche habitude |
| `/journal`, `/journal/:date` | Journal |
| `/notes`, `/notes/:id` | Notes, fiche note |
| `/goals`, `/goals/:id` | Objectifs |
| `/focus` | Focus/Pomodoro |
| `/chronicle` | Chronique |
| `/stats` | Statistiques |
| `/review` | Revue hebdomadaire |
| `/search` | Recherche |
| `/settings` | Paramètres |
| `/help` | Aide |

Une route inconnue affiche « Page introuvable » avec retour à l’accueil.

## 5. Modèle de données (`atlas-os-v1`)

```text
version, createdAt
profile   { name, theme, accent }
settings  { simpleMode, onboarded, reduceMotion, focusMinutes, focusShortBreakMinutes,
            focusLongBreakMinutes, focusCustomMinutes, focusLongBreakEvery, focusSound,
            focusNotifications, focusAutoStartBreak, focusAutoStartPomodoro,
            remindersEnabled, browserNotifications, reminderSound, reminderSnoozeMinutes,
            dailyDigest, dailyDigestTime, lastDigestDate, lastBackupAt, sidebarCollapsed }
projects  [{ id, name, emoji, color, status, priority, category, description, tags,
             startDate, dueDate, milestones, links, createdAt, updatedAt }]
tasks     [{ id, title, description, projectId, status, priority, dueDate, scheduledDate,
             someday, repeat, repeatMode, blocked, blockedReason, tags, subtasks, comments,
             estimatedMinutes, spentMinutes, order, completedAt, createdAt, updatedAt }]
habits    [{ id, name, emoji, color, description, frequency, weekDays, target, logs,
             archived, createdAt }]
journal   [{ id, date, title, content, mood, energy, tags, createdAt, updatedAt }]
notes     [{ id, title, content, folder, tags, pinned, createdAt, updatedAt }]
goals     [{ id, title, description, type, target, current, unit, deadline, status,
             milestones, linkedProjectIds, createdAt, updatedAt }]
events    [{ id, title, date, startTime, endTime, description, color, repeat, projectId,
             sourceId?, externalUid?, externalStart?, createdAt }]
calendarFeeds [{ id, url, name, count, lastSyncAt, createdAt }]
reminders [{ id, title, message, at, repeat, targetType, targetId, enabled, snoozeUntil,
             lastTriggeredAt, createdAt, updatedAt }]
notifications [{ id, reminderId, title, message, kind, read, createdAt, targetType,
                 targetId, url }]
activities [{ id, type, message, meta, at }]
focusSessions [{ id, startedAt, endedAt, durationMinutes, actualDurationMinutes,
                 intendedDurationMinutes, type, status, intention, outcome, interruptions,
                 taskId, projectId, note }]
reviews   [{ id, weekStart, wins, challenges, lessons, nextWeek, createdAt, updatedAt }]
```

`normalizeState()` complète les champs manquants sans supprimer les données existantes. Aucune migration destructive n’est faite.

## 6. Persistance et récupération

- `save()` sérialise puis écrit ; une erreur (quota, navigation privée) déclenche `atlas:save-error` et un toast.
- `mutateSilent()` écrit sans re-render global.
- `exportJSON()` produit `{ app: 'atlas', exportedAt, data }`.
- `importJSON()` vérifie le JSON et refuse un fichier qui ne ressemble pas à une sauvegarde Atlas, au lieu d’écraser le carnet.
- Avant un import ou une remise à zéro, une sauvegarde JSON est téléchargée.
- `undoLast()` restaure le dernier instantané pris par les suppressions.
- `navigator.storage.persist()` peut être demandé dans Paramètres ; un export reste la sauvegarde fiable si le navigateur refuse.

## 6 bis. Emplois du temps (ICS par lien, fichier ou texte)

- `parseICS()` dans `app/js/ics.js` lit les `VEVENT`, les dates (`DATE`, heure locale, UTC converti), les lignes pliées, `EXDATE` et les `RRULE` simples (`DAILY`, `WEEKLY` avec `BYDAY`, `MONTHLY`, `YEARLY`, avec `INTERVAL`, `COUNT`, `UNTIL`).
- Les occurrences sont étendues sur une période choisie (3 à 24 mois, 6 par défaut), avec déduplication par `UID + début`.
- `importScheduleEvents()` ajoute les événements manquants, ne duplique pas, rattache chaque événement à `sourceId` et enregistre un `calendarFeed` (nom, URL, dernier import).
- `deleteCalendarFeed()` retire le lien **et ses événements importés** après confirmation.
- Interface : Calendrier → « Emploi du temps ». Lien `https://…/calendar.ics`, `webcal://…`, fichier `.ics`, ou contenu collé. Aperçu avant import.
- Si le serveur distant refuse la lecture croisée (CORS), Atlas le dit et propose le fichier ou le texte : aucun backend Atlas n’est ajouté.
- Les fuseaux `TZID` sont approximés en heure locale (pas de base de fuseaux embarquée). Documenté comme limite.
- La CSP autorise `connect-src https:` pour pouvoir lire le lien fourni par la personne. Aucune donnée n’est envoyée par Atlas.

## 7. PWA, cache et mises à jour

- `sw.js` précache la coquille (`SHELL`) et sert le cache d’abord pour les fichiers de l’app.
- `CACHE` est versionné ; à chaque changement CSS/JS, l’incrémenter. Cache actuel : voir `app/sw.js`.
- Un ancien service worker peut servir une ancienne version. Le bandeau « Une nouvelle version d’Atlas est prête » apparaît quand un nouveau worker attend, avec un bouton **Mettre à jour** qui envoie `SKIP_WAITING` puis recharge.
- Hors ligne : coquille disponible. Les données restent locales.
- Notifications : fonctionnent app ouverte ; app et navigateur totalement fermés demandent un backend + Web Push + planification serveur.
- `periodicSync`, `TimestampTrigger` et `push` sont des améliorations optionnelles selon le navigateur, pas garanties.
- Installation : bouton dans Paramètres quand le navigateur expose `beforeinstallprompt` ; sinon instructions honnêtes (Firefox, iOS).

## 8. DA et UX

Voir `DESIGN.md` pour le détail et la provenance. Résumé :

- Langage visuel **Atlas System** : gris système (proche noir en sombre, gris clair en clair), accent personnel, typographie système sans, contrôles arrondis en pilule, listes groupées, matériaux translucides uniquement pour la navigation, mouvements courts inspirés des principes HIG d’Apple (sans copie d’assets ni d’identité).
- Une seule idée forte par écran ; la première question est « que faire maintenant ? ».
- Parcours guidé (`openGuidedStart`) et rituel du jour (`openDailyRitual`).
- Prochaine action mise en avant ; priorités limitées à trois.
- Progressive disclosure : les détails avancés ne bloquent pas l’action principale.
- Chaque page a une intro courte : objectif, premier pas, obligatoire vs facultatif.
- États vides actionnables, erreurs explicites, feedback + undo.
- Pas de fausses captures, faux témoignages, faux chiffres.

## 9. Accessibilité

- Langue `fr`, titres hiérarchisés, liens textuels, boutons avec noms accessibles.
- Lien d’évitement « Aller au contenu ».
- Focus visible (`:focus-visible`), piège de focus dans les modales, `Esc` ferme, focus restauré.
- Navigation clavier : `Ctrl+K`, `N`, `P`, `J`, `H`, `F`, `/`, `?`, `T`, `G` + lettre, `M` sur Kanban, `Entrée`/`Espace` sur checklists, touches du calendrier.
- `aria-live` pour les annonces, `aria-current="page"` sur la navigation active.
- Contrastes contrôlés en clair, sombre et accent personnalisé ; texte sur accent calculé.
- `prefers-reduced-motion` et réglage app `Réduire les animations` respectés.

Limites : pas de test lecteur d’écran réel ni de test mobile physique dans cette passe.

## 10. Sécurité

- Markdown échappe le HTML puis n’autorise que des liens « sûrs » (`http`, `https`, `mailto`, `tel`, relatifs).
- Les entrées utilisateur sont échappées avant insertion dans les templates.
- CSP stricte dans `index.html` : `default-src 'self'`, `script-src 'self'`, `object-src 'none'`, `base-uri 'none'`.
- Aucune donnée envoyée à un serveur ; les images externes que tu insères peuvent charger leur URL d’origine.
- Pas de chiffrement local, pas de verrou par mot de passe : quiconque a accès au navigateur/profil a accès aux données. Export et appareil protégé restent les protections concrètes.

## 11. Vérifications

Disponibles :

- `app/tests.html` ou import de `runTests()` depuis `app/js/tests.js`.
- Scans de routes : rendu, `.error-card`, débordement horizontal.
- Console `level="error"`.
- Liens internes : tous les `href="#/..."` rendus sont visités et vérifiés.
- Anomalies de texte : `undefined`, `NaN`, `[object Object]`, liens vides, ids dupliqués.
- Lighthouse : accessibilité, bonnes pratiques, SEO.
- PWA : cache courant uniquement, coquille, CSS, JS, manifeste, contrôleur.
- Persistance : `localStorage` brut restauré à l’identique après tests.

Le Lighthouse fourni ici ne fait pas de benchmark performance ni de test hors ligne complet. Un test PWA offline réseau complet n’est pas prétendu.

## 12. Limites honnêtes

- Local uniquement : pas de synchronisation multi-appareil, pas de cloud.
- Pas de chiffrement des données locales.
- Notifications app/navigateur fermés : besoin d’un backend.
- Rendu Markdown maison : pas de parité complète avec Obsidian (pas de listes imbriquées complètes, etc.).
- Pas de test visuel par capture d’écran dans cette passe.
- Les intégrations externes (Vercel, Claude, notifications système) dépendent de l’environnement et ne sont pas garanties par Atlas.

## 13. Journal de cette passe

Corrigé et vérifié :

- Recherche : résultats sans `#` menaient hors du SPA → « page d’erreur ». Corrigé.
- Focus : après un pomodoro, la pause n’était sélectionnée que si l’auto-démarrage était actif. La pause courte/longue est maintenant toujours choisie.
- Focus : le plein écran ciblait la carte remplacée à chaque rendu → cible stable `.main`.
- Kanban : drop sur toute la colonne, y compris la zone d’ajout ; plus de texte collé à la place du déplacement.
- Calendrier Mode simple : utilise désormais les mêmes vues que le Mode avancé.
- Aide : Markdown expliqué avec exemple source/rendu, pages décrites une par une.
- Rendu : la page ne rejoue plus une animation d’opacité à chaque mise à jour.
- Rappels : plus de réécriture/re-render toutes les 15 s quand rien n’est dû.
- Objectifs/Kanban : débordements horizontaux corrigés.
- Paramètres : boucle de re-render infinie (`refreshStorageEstimate` → `renderCurrent` → `mountSettings`) supprimée.
- PWA : bandeau de mise à jour, `skipWaiting`, rechargement ; invite d’installation quand disponible.
- Import : refus d’un fichier qui n’est pas une sauvegarde Atlas.
- Accessibilité : `aria-current` sur la navigation active.
- Projets et rituel : pleine largeur, structure responsive.
- Import d’emplois du temps ICS par lien, fichier ou texte, avec aperçu, déduplication, source actualisable et retrait.
- Bandeau de mise à jour PWA, `skipWaiting`, installation guidée, `aria-current`, validation d’import, documentation complète.
- Couleurs stockées assainies et liens de projet validés (`safeUrl`) : plus d’injection d’attribut depuis un import.
- `pushStatus()` ne crée plus d’identité pendant le rendu.
- Import : types imbriqués réparés et version future refusée.
- Changement de mot de passe : toutes les sessions de l’utilisateur sont révoquées.
- Synchronisation entrante au retour sur l’onglet, sans écraser les changements locaux non envoyés (conflit signalé).
- Tests du backend conservés dans `app/tests/` + workflow GitHub Actions.
- `publish.ps1` refuse un changement JS/CSS sans incrément de `CACHE`.
- ICS : conversion `TZID` via `Intl` quand le fuseau est valide.
- Accessibilité : labels sur les champs de recherche/édition, noms sur les boutons icône, scan automatisé des 25 routes (zéro manque).
- Mode simple : accueil réduit à trois blocs visibles, outils secondaires repliés ; tâches à quatre vues principales ; jargon retiré (« localStorage », « PWA », « révision »).
- Reste volontairement à faire : découpage du chargement des pages, retrait du `#` des URLs, fusion de synchronisation par entité, chiffrement de bout en bout, réinitialisation par e-mail.
- Optimisation du rendu : un rendu dont le HTML est identique au précédent ne reconstruit plus le DOM (focus, scroll et sélection conservés ; aucune animation rejouée). Vérifié : 3 `renderCurrent()` redondants → 0 remplacement, et le contenu est bien rendu après une reconstruction de coquille.
- Recherche : un seul scan des données au lieu de deux (résultats + compteurs).
- Calendrier : index par date construit une fois par rendu au lieu de refiltrer toutes les données pour chaque case.

# Atlas

Carnet personnel **local-first, zéro dépendance** : tâches, projets, habitudes, journal, notes, objectifs, focus, calendrier et rappels, dans une seule app web française. Sans compte, tout reste dans le navigateur. Un compte e-mail facultatif (et un petit backend Vercel) permet de synchroniser entre appareils.

## Lancer

```powershell
cd app
python -m http.server 8000
```

Puis <http://localhost:8000>. Recharge avec `Ctrl + Shift + R`.

N’ouvre pas `index.html` en `file://` : les modules ES ont besoin d’un serveur statique. Node n’est pas requis.

## L’essentiel

- **Accueil** : une prochaine action, trois priorités max, boussole du jour, rituel quotidien.
- **Mode simple** par défaut, **Mode avancé** disponible sans perdre de données.
- **Saisie naturelle** : `Réviser demain p1 @{BUT} #études 30m`.
- **Projets** avec santé, prochaine action et blocages ; **Kanban** par glisser ou clavier.
- **Habitudes**, **journal**, **notes Markdown** avec backlinks, **objectifs**, **chronique**, **statistiques**, **revue hebdo**.
- **Focus** Pomodoro avec pauses, intention, résultat et interruptions.
- **Calendrier** mois/semaine/agenda, **import ICS par lien**, fichier ou texte, export ICS.
- **Rappels** persistants, récurrence, report (« reviens plus tard »), briefing quotidien, notifications quand l’app est ouverte.
- **PWA** installable et hors ligne pour la coquille.
- Thème clair/sombre, accent personnalisable, réduction des animations, raccourcis clavier, palette `Ctrl + K`.

## Données

- Stockage : `localStorage`, clé **`atlas-os-v1`**.
- **Sauvegarde : Paramètres → Données → Exporter (JSON)**. À faire régulièrement.
- Restauration : **Importer (JSON)**.
- Aucun serveur Atlas ne reçoit tes données. Pas de chiffrement local.
- App et navigateur totalement fermés : pas de notifications sans backend + Web Push.

## Tests

<http://localhost:8000/tests.html>, ou dans la console :

```js
const { runTests } = await import('/js/tests.js');
await runTests();
```

## Documentation

- [AUDIT.md](AUDIT.md) : architecture, modèle de données, routes, PWA, accessibilité, sécurité, limites.
- [DESIGN.md](DESIGN.md) : direction visuelle, références et checklist anti-générique.
- [../README.md](../README.md) : présentation complète pour GitHub.

## PWA

Le service worker met la coquille en cache. Après un changement de CSS/JS, incrémente `CACHE` dans `sw.js`, recharge, et vérifie le cache `atlas-shell-*` courant. Si une ancienne version colle, désenregistre le service worker et supprime les caches, puis recharge.

## Licence

Aucune licence définie pour l’instant.

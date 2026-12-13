// pages/help.js — aide, guide, raccourcis
import { kbd } from '../components.js';
import { icon } from '../icons.js';
import { renderMarkdown } from '../markdown.js';
import { openTour } from '../tour.js';

export function renderHelp() {
  return `
  <div class="page help-page">
    <section class="card">
      <h1>Atlas, en 30 secondes</h1>
      <p>Atlas est un carnet personnel : tu y notes ce que tu dois faire, ce que tu suis et ce que tu apprends. <strong>Par défaut, tout reste sur cet appareil.</strong> Un compte est facultatif, seulement pour retrouver ton carnet sur un autre appareil.</p>
      <ol class="help-list">
        <li><strong>Écris une action</strong> dans « Que veux-tu faire ? ». Verbe + résultat suffit.</li>
        <li><strong>Choisis-en une</strong> dans « À faire maintenant ». Ne regarde pas toute la liste.</li>
        <li><strong>Termine-la</strong>, puis reviens. Ce qui est en retard ou prévu remonte tout seul.</li>
      </ol>
      <p class="muted small">Tu peux ignorer le reste. Les autres pages servent seulement quand tu en as besoin.</p>
      <div class="settings-actions"><button class="btn btn-primary btn-sm" type="button" data-action="start-tour">Faire le tour d’Atlas</button></div>
    </section>

    <section class="card" style="margin-top:16px">
      <h2>${icon('note')} Markdown, c’est quoi ?</h2>
      <p>C’est juste <strong>une façon d’écrire du texte avec des signes simples</strong> : des étoiles pour le gras, des tires pour les listes, des crochets pour les cases à cocher. Tu n’es <strong>pas obligé</strong> de l’utiliser : écris normalement, ça marche aussi.</p>
      <div class="grid-2 help-md-grid">
        <div>
          <p class="field-label">Ce que tu tapes</p>
          <pre class="md-cheatsheet"># Titre
**gras** *italique*
- liste
- [ ] à faire
- [x] fait
> citation
[lien](https://example.com)</pre>
        </div>
        <div>
          <p class="field-label">Ce que tu vois</p>
          <div class="markdown-body md-help-preview">${renderMarkdown('# Titre\n**gras** *italique*\n- liste\n- [ ] à faire\n- [x] fait\n> citation\n[lien](https://example.com)')}</div>
        </div>
      </div>
      <details class="simple-help">
        <summary>Le reste de la syntaxe utile</summary>
        <pre class="md-cheatsheet">## Sous-titre
~~barré~~
1. liste numérotée
\`code\`
\`\`\`
bloc de code
\`\`\`
![image](https://…)
| A | B |
|---|---|
| 1 | 2 |</pre>
      </details>
    </section>

    <div class="grid-2" style="margin-top:16px">
      <section class="card">
        <h2>${icon('folder')} Les pages, en une ligne</h2>
        <p class="muted small">Mode simple montre l’essentiel. Mode avancé ajoute les filtres et les outils. Tu peux changer à tout moment dans Paramètres.</p>
        <ul class="help-list">
          <li><strong>Accueil</strong> : que faire maintenant + tes repères du jour.</li>
          <li><strong>Tâches</strong> : toutes les actions, triables, avec vues Aujourd’hui / En retard / Un jour.</li>
          <li><strong>Projets</strong> : un résultat par projet, avec sa prochaine action et ses blocages.</li>
          <li><strong>Kanban</strong> : les mêmes tâches en colonnes À faire / En cours / Terminé.</li>
          <li><strong>Calendrier</strong> : ce qui est prévu, par jour, semaine ou agenda. L’<strong>Assistant</strong> comprend « cours mardi 14h toutes les semaines ».</li>
          <li><strong>Rappels</strong> : un message à une heure donnée, avec répétition et report (« reviens plus tard »).</li>
          <li><strong>Habitudes</strong> : une action répétée + série + régularité.</li>
          <li><strong>Journal</strong> : quelques lignes datées, humeur, énergie, prompts.</li>
          <li><strong>Notes</strong> : connaissances libres en Markdown, dossiers, tags, liens entre notes.</li>
          <li><strong>Objectifs</strong> : un résultat mesurable (nombre, oui/non, jalons).</li>
          <li><strong>Focus</strong> : un minuteur Pomodoro avec intention, pauses et historique.</li>
          <li><strong>Chronique</strong> : l’historique de ce que tu as fait, filtrable.</li>
          <li><strong>Statistiques</strong> et <strong>Revue hebdo</strong> : prendre du recul, une fois de temps en temps.</li>
          <li><strong>Paramètres</strong> : mode, thème, sauvegarde, notifications.</li>
        </ul>
      </section>

      <section class="card">
        <h2>${icon('keyboard')} Raccourcis</h2>
        <div class="shortcuts-grid">
          <div>${kbd('Ctrl', 'K')} <span>Palette de commandes</span></div>
          <div>${kbd('N')} <span>Nouvelle tâche</span></div>
          <div>${kbd('P')} <span>Nouveau projet</span></div>
          <div>${kbd('J')} <span>Journal du jour</span></div>
          <div>${kbd('H')} <span>Habitudes</span></div>
          <div>${kbd('F')} <span>Focus</span></div>
          <div>${kbd('/')} <span>Recherche</span></div>
          <div>${kbd('?')} <span>Aide</span></div>
          <div>${kbd('T')} <span>Thème</span></div>
          <div>${kbd('G')} <span>puis…</span></div>
          <div>${kbd('G','P')} <span>Projets</span></div>
          <div>${kbd('G','T')} <span>Tâches</span></div>
          <div>${kbd('G','K')} <span>Kanban</span></div>
          <div>${kbd('G','C')} <span>Calendrier</span></div>
          <div>${kbd('G','J')} <span>Journal</span></div>
          <div>${kbd('G','N')} <span>Notes</span></div>
          <div>${kbd('G','S')} <span>Statistiques</span></div>
          <div>${kbd('Esc')} <span>Fermer</span></div>
        </div>
      </section>
    </div>

    <section class="card" style="margin-top:16px">
      <h2>Données et limites</h2>
      <ul class="help-list">
        <li><strong>Local</strong> : tes données sont dans ce navigateur, pas dans le cloud.</li>
        <li><strong>Sauvegarde</strong> : Paramètres → Données → Exporter. Fais-le régulièrement.</li>
        <li><strong>Autre appareil</strong> : importe le fichier JSON exporté.</li>
        <li><strong>Notifications</strong> : elles fonctionnent quand Atlas est ouvert. App et navigateur totalement fermés demandent un service en ligne.</li>
        <li><strong>Mode simple / avancé</strong> : change l’affichage, jamais les données.</li>
      </ul>
      <p class="muted small"><a href="/confidentialite">Politique de confidentialité</a> · <a href="/mentions-legales">Mentions légales</a> · contact : <a href="mailto:carnet.atlas@gmail.com">carnet.atlas@gmail.com</a></p>
    </section>
  </div>`;
}

export function mountHelp(root) {
  root?.addEventListener('click', (event) => { if (event.target.closest('[data-action="start-tour"]')) openTour(); });
}

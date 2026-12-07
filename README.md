# Transporty

Un jeu de gestion détendu : choisissez une ville française et dessinez son réseau de transports en commun.
Deux villes pour commencer : Montpellier et Nouméa.

- Budget de départ, calques pour repérer où vivent les habitants et où ils se rendent.
- Lignes de bus d'abord, puis tram, métro et RER débloqués à mesure que le réseau transporte du monde.
- Aucune fin de partie : si le budget passe dans le rouge, on ne peut simplement plus construire le temps de corriger.

## Jouer en local

```bash
npm install
npm run dev
```

Puis ouvrir l'adresse affichée. Commandes : clic gauche pour poser un arrêt ou sélectionner une ligne,
glisser pour se déplacer, clic droit + glisser pour tourner et incliner, molette pour zoomer,
Entrée pour terminer une ligne, Échap pour annuler, Espace pour mettre en pause.

## Mise en ligne

`.github/workflows/pages.yml` publie le jeu sur GitHub Pages à chaque changement de la branche `main`
(tests, construction, puis mise en ligne de `dist/`). À activer une fois dans les réglages du dépôt :
*Settings → Pages → Source : GitHub Actions*. Le site ne dépend d'aucun serveur : `dist/` peut aussi être
déposé tel quel chez n'importe quel hébergeur de fichiers statiques.

Les parties vivent dans le navigateur. L'accueil permet d'en exporter une dans un fichier et de la
reprendre ailleurs ; quand une carte est mise à jour, la partie en cours est adaptée (`src/sim/migrate.ts`).

## Développement

```bash
npm test          # tests de la simulation
npm run build     # vérification des types + site statique dans dist/
npm run e2e       # parcours complet dans un navigateur (nécessite Playwright sur la machine)
npm run import:city  # reconstruit Montpellier depuis data/osm ; `npm run import:city -- noumea` pour Nouméa
npm run gen:city     # remplace la ville par l'ancienne version dessinée à la main
```

- `src/sim` : règles du jeu, sans dépendance à l'affichage. Tous les réglages sont dans `src/sim/balance.ts`.
- `src/render` : affichage 3D (Three.js). `src/ui` : interface.
- `docs/superpowers/specs` : document de conception.

## Carte

Deux villes : Montpellier et Nouméa. Les cartes viennent d'OpenStreetMap (© les contributeurs d'OpenStreetMap,
licence ODbL). Les exports Overpass sont dans `data/osm/<ville>/` et `npm run import:city -- <ville>` en tire
`public/cities/<ville>/city.json` (format décrit dans `src/city/types.ts`) : rues, voies ferrées, eau, mer
(déduite du trait de côte), parcs, bâtiments, lignes du réseau réel, et une estimation des habitants et des
destinations par case de 250 m à partir des bâtiments. Les réglages de chaque ville sont dans `tools/osm/write.ts`.

Une ville sans voie ferrée (Nouméa) se joue sans RER, une ville de bord de mer reçoit des navettes maritimes ; une petite ville reçoit un `demandScale` pour que les
prix restent les mêmes partout.

`npm run gen:city` réécrit ce fichier avec l'ancienne ville dessinée à la main (`tools/placeholder`).

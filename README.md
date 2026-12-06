# Transporty

Un jeu de gestion détendu : choisissez une ville française et dessinez son réseau de transports en commun.
La première version propose Montpellier.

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

## Développement

```bash
npm test          # tests de la simulation
npm run build     # vérification des types + site statique dans dist/
npm run e2e       # parcours complet dans un navigateur (nécessite Playwright sur la machine)
npm run import:city  # reconstruit la ville depuis data/osm
npm run gen:city     # remplace la ville par l'ancienne version dessinée à la main
```

- `src/sim` : règles du jeu, sans dépendance à l'affichage. Tous les réglages sont dans `src/sim/balance.ts`.
- `src/render` : affichage 3D (Three.js). `src/ui` : interface.
- `docs/superpowers/specs` : document de conception.

## Carte

La carte de Montpellier vient d'OpenStreetMap (© les contributeurs d'OpenStreetMap, licence ODbL). Les exports
Overpass sont dans `data/osm/` et `npm run import:city` en tire `public/cities/montpellier/city.json`
(format décrit dans `src/city/types.ts`) : rues, voies ferrées, eau, parcs, bâtiments, et une estimation
des habitants et des destinations par case de 250 m à partir des bâtiments.

Il manque encore les bâtiments du quart nord-ouest (Mosson, Hôpitaux-Facultés) : les rues y sont, pas les immeubles.

`npm run gen:city` réécrit ce fichier avec l'ancienne ville dessinée à la main (`tools/placeholder`).

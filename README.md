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
npm run gen:city  # régénère la ville provisoire
```

- `src/sim` : règles du jeu, sans dépendance à l'affichage. Tous les réglages sont dans `src/sim/balance.ts`.
- `src/render` : affichage 3D (Three.js). `src/ui` : interface.
- `docs/superpowers/specs` : document de conception.

## Carte provisoire

La Montpellier actuelle est **provisoire** : quartiers, population et tracés sont placés de mémoire par
`tools/placeholder`. Elle sera remplacée par les données OpenStreetMap réelles ; le jeu lit déjà la ville
dans le format (`src/city/types.ts`) que produira ce futur script.

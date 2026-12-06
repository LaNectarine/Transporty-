# Transporty v1 — document de conception

Date : 2026-12-06 · Statut : validé (données : démarrage sur une Montpellier provisoire, issue 2)

## Intention

Un jeu de gestion détendu où l'on construit le réseau de transports en commun
d'une vraie ville française. La première version ne propose que Montpellier.

Pourquoi : le plaisir vient de deux choses à parts égales — une gestion simple
qui ne frustre jamais, et une carte agréable à regarder. On doit pouvoir jouer
vingt minutes sans lire de tutoriel ni craindre de « perdre ».

## Ce qui a été décidé avec le porteur du projet

- Vraies villes de France ; Montpellier seule en v1.
- Carte 3D vue du dessus, légèrement inclinée.
- Budget de départ, analyse des concentrations de population, lignes de bus,
  puis déblocage du tram, du métro, puis de trains longue distance type RER.
- Style tycoon mais chill, ambiance douce, belle esthétique.
- Gestion peu complexe, jamais frustrante.
- Carte tirée des données OpenStreetMap réelles puis stylisée (approche A).

Tout le reste de ce document est une proposition du rédacteur.

## Objectifs

1. Reconnaître Montpellier au premier coup d'œil (Écusson, Antigone, Lez,
   Port Marianne, gare Saint-Roch, voies ferrées).
2. Tracer une première ligne de bus rentable en moins de deux minutes.
3. Débloquer les quatre modes en une à deux heures de jeu cumulées.
4. Ajouter une ville plus tard = relancer le script de données, sans toucher
   au code du jeu.

## Hors périmètre v1

- Simulation individuelle des voyageurs, trafic routier, horaires.
- Réseau TaM existant (on part d'une ville sans transports).
- Autres villes (l'écran de choix les montre grisées « bientôt »).
- Son et musique, cycle jour/nuit, météo.
- Écrans tactiles : la v1 vise l'ordinateur (souris + clavier).
- Événements aléatoires, pannes, grèves, élections.

## Anti-objectifs

- Aucun « game over », aucune faillite.
- Pas de tableaux de chiffres denses : trois ou quatre indicateurs par ligne.
- Pas de micro-gestion (pas d'horaires, pas de dépôt, pas de personnel).

## Approches envisagées pour la carte

| | Description | Compromis |
|---|---|---|
| **A — retenue** | Données OpenStreetMap réelles, réduites une fois par un script en un fichier compact, affichées en volumes pastel | Ville fidèle, densité issue des vrais bâtiments, nouvelle ville quasi gratuite ; demande un accès aux données |
| B | Ville dessinée à la main, bâtiments générés | Aucune dépendance, mais ville évoquée plutôt que fidèle et travail manuel par ville |
| C | Fond de plan 2D incliné | Rapide, mais ni beau ni vraiment 3D |

A retenue par le porteur du projet : « de vraies villes » est le cœur de l'idée.

## Choix techniques (appels du rédacteur)

- Jeu web statique : **Vite + TypeScript + Three.js**. Aucun serveur.
- Interface en HTML/CSS par-dessus le canevas 3D, en français.
- Logique de simulation en TypeScript pur, séparée du rendu, testée avec Vitest.
- Sauvegarde automatique dans le navigateur (localStorage), une partie par ville.
- Script de données en Python (`tools/build_city.py`, bibliothèque `osmium`).

## Données de la ville

Le script lit un extrait OpenStreetMap régional (`.osm.pbf`), le découpe sur
un rectangle d'environ 12 × 10 km autour de Montpellier
(lat 43,565–43,655 ; lon 3,80–3,95) et écrit `public/cities/montpellier/` :

- **bâtiments** : emprise simplifiée + hauteur (étiquette `height`, sinon
  `building:levels` × 3 m, sinon valeur par défaut selon le type) ;
- **routes** : graphe des voies carrossables (de `residential` à `motorway`),
  avec classe de voie ;
- **eau** (Lez, Mosson, bassins), **parcs et espaces verts**, **voies ferrées** ;
- **grille de population** : cellules de 250 m. La population de chaque cellule
  est proportionnelle à la surface de plancher résidentielle qu'elle contient,
  puis l'ensemble est mis à l'échelle pour que la commune de Montpellier
  totalise 300 000 habitants ;
- **grille de destinations** : même maille, pondérée par la surface de plancher
  des commerces, bureaux, universités, hôpitaux et par la gare.

Coordonnées projetées en mètres dans un repère local centré sur la place de la
Comédie. Cible : moins de 10 Mo au total, chargé en une fois.

Le fichier produit est versionné dans le dépôt ; le jeu n'a jamais besoin
d'Internet. Attribution « © les contributeurs d'OpenStreetMap » affichée en jeu.

## Déroulement d'une partie

1. **Écran d'accueil** : titre, liste des villes (Montpellier active, autres
   grisées), bouton « Continuer » si une sauvegarde existe.
2. **Carte** : la caméra arrive doucement sur la ville. Panneau d'accueil de
   trois lignes : « Regardez où vivent les habitants, puis tracez votre
   première ligne de bus. »
3. Le joueur active le calque de densité, trace une ligne, choisit le nombre
   de véhicules ; les bus se mettent à circuler, l'argent rentre chaque mois.
4. Les paliers de fréquentation débloquent les modes suivants.

```
┌──────────────────────────────────────────────────────────────┐
│ 💶 480 000 €  (+12 400/mois)   👥 38 200 voy./mois   Mars an 1 │  ⏸ ▶ ▶▶
├──────────────────────────────────────────────────────────────┤
│                                                      ┌───────┐│
│              carte 3D inclinée                       │Ligne 1││
│        (bâtiments crème, Lez turquoise,              │ 🚌 x4 ││
│         lignes colorées, petits bus)                 │ 9 200 ││
│                                                      │ voy.  ││
│                                                      │ +3 100││
│                                                      └───────┘│
├──────────────────────────────────────────────────────────────┤
│ [🚌 Bus] [🚊 Tram 🔒 100k] [🚇 Métro 🔒] [🚆 RER 🔒]   [Calques ▾] │
└──────────────────────────────────────────────────────────────┘
```

## Règles du jeu

Toutes les valeurs chiffrées vivent dans un seul fichier de réglages
(`src/sim/balance.ts`) et seront ajustées en jouant.

### Temps

Un mois de jeu ≈ 40 secondes à vitesse normale. Pause, ×1, ×3. La
construction reste possible en pause.

### Modes

| Mode | Où passe la ligne | Rayon desservi par arrêt | Capacité / véhicule | Vitesse | Coût relatif | Déblocage |
|---|---|---|---|---|---|---|
| Bus | suit les rues (plus court chemin entre arrêts) | 350 m | petite | lente | 1 | départ |
| Tram | suit les rues principales (tertiaire et plus) | 500 m | moyenne | moyenne | ~8 | 100 000 voy./mois |
| Métro | ligne droite entre stations, sous terre | 700 m | grande | rapide | ~30 | 400 000 voy./mois |
| RER | uniquement le long des voies ferrées existantes | 1 000 m | très grande | très rapide | ~15 | 1 000 000 voy./mois |

### Tracer une ligne

Choisir un mode, cliquer pour poser les arrêts un à un (l'arrêt s'aimante à la
rue ou à la voie ferrée valide la plus proche ; le tracé se calcule tout seul),
Entrée ou double-clic pour terminer, Échap pour annuler. Pendant le tracé, le
coût et la population desservie estimée s'affichent en direct. Ensuite on règle
le nombre de véhicules avec − / +.

Modifier ensuite : ajouter ou retirer des véhicules, prolonger la ligne par une
extrémité, supprimer la ligne (remboursement de 50 %). Pas de réédition des
arrêts intermédiaires en v1.

### Fréquentation (modèle agrégé, sans voyageurs individuels)

Calculée une fois par mois pour chaque ligne :

- chaque arrêt « capte » la population et les destinations dans son rayon ;
  une cellule déjà captée par un autre arrêt ne compte qu'une fois par ligne ;
- demande de la ligne = population captée × attractivité des destinations
  captées le long de la ligne × facteur de vitesse du mode ;
- bonus de correspondance : une ligne qui partage un arrêt (à moins de 150 m)
  avec d'autres lignes gagne une part de leurs destinations ;
- une cellule desservie par plusieurs lignes répartit sa population entre
  elles (pas de double comptage à l'échelle du réseau) ;
- la fréquentation réelle est plafonnée par véhicules × capacité × rotations
  par mois (dérivées de la longueur de ligne et de la vitesse). Une ligne
  plafonnée affiche « saturée — ajoutez des véhicules ».

### Argent

- Départ : 500 000 €.
- Dépenses de construction : par km, par arrêt, par véhicule, selon le mode.
- Chaque mois : recettes = voyageurs × tarif fixe ; subvention de la ville
  proportionnelle à la part de population desservie ; coûts = entretien par
  véhicule et par km.
- On ne peut construire que ce qu'on peut payer. Si le solde mensuel est
  négatif, le solde peut passer sous zéro : on ne peut alors plus construire,
  un conseil doux apparaît (« la ligne 3 coûte plus qu'elle ne rapporte »),
  et rien d'autre ne se passe. Jamais de fin de partie.

### Progression

- Déblocages de modes par fréquentation mensuelle (tableau ci-dessus), annoncés
  par une petite carte de félicitations.
- Jalons doux : 25 %, 50 %, 75 % de la population desservie.

## Calques

- Densité de population (dégradé chaud posé au sol).
- Destinations (emplois, études, commerces).
- Couverture du réseau (zones déjà desservies).

Un seul calque visible à la fois ; les bâtiments deviennent translucides
quand un calque est actif.

## Direction visuelle

- Volumes simples, palette pastel : bâtiments crème et sable, toits légèrement
  plus chauds, sol beige clair, eau turquoise doux, parcs vert sauge, routes
  un ton plus clair que le sol, voies ferrées gris-mauve.
- Lumière de fin de matinée, ombres douces, léger brouillard de distance.
- Lignes de transport en couleurs franches mais douces, posées sur les rues ;
  métro en pointillés avec stations visibles en surface.
- Véhicules : petits volumes arrondis qui glissent le long des lignes.
- Caméra : déplacement, zoom, rotation ; inclinaison bornée entre 30° et 65°.
- Interface : panneaux arrondis translucides, typographie ronde, animations
  lentes, aucun rouge agressif.

## Performance

Bâtiments fusionnés en quelques géométries. Cible : 60 images/s sur un
ordinateur portable ordinaire, chargement en moins de 5 secondes.

## Tests

- Tests unitaires de la simulation (fréquentation, argent, déblocages,
  sauvegarde) et du calcul d'itinéraire.
- Test du script de données sur un petit extrait.
- Vérification visuelle dans un navigateur automatisé : la carte s'affiche,
  on peut tracer une ligne et voir l'argent évoluer.

## Laissé au constructeur

- Valeurs exactes d'équilibrage (coûts, tarifs, capacités, seuils).
- Format précis des fichiers de la ville (JSON ou binaire) selon le poids.
- Algorithmes de simplification des géométries.
- Organisation interne du code au-delà de la séparation simulation / rendu.

## Précisions après relecture (appels du rédacteur)

- **RER et bords de carte** : les voies ferrées qui sortent du rectangle se
  terminent par une « gare hors carte » nommée (vers Sète, vers Nîmes/Lunel).
  Y raccorder une ligne RER apporte un gros volume fixe de voyageurs et de
  destinations, sans agrandir la carte. C'est ce qui donne son intérêt au
  dernier déblocage malgré le peu de voies ferrées en ville.
- **Infrastructure partagée** : chaque ligne possède ses arrêts et paie son
  tracé en entier, même sur une rue déjà empruntée par une autre ligne. Deux
  arrêts de lignes différentes à moins de 150 m forment une correspondance.
  Une ligne peut boucler en revenant sur son premier arrêt.
- **Niveau visuel attendu** : rendu de maquette d'architecte en carton pastel
  — volumes nets, ombres douces, pas de textures. Le porteur du projet juge
  sur captures d'écran à chaque étape ; le rendu de la ville seule (sans jeu)
  est la première chose livrée pour validation.
- **Hébergement** : site statique compatible GitHub Pages (chemin de base
  relatif) ; navigateurs de bureau récents avec WebGL 2.

## Point ouvert

L'environnement de développement actuel n'arrive pas à télécharger l'extrait
OpenStreetMap (connexions coupées vers `overpass-api.de` et
`download.geofabrik.de`). Le script accepte donc un fichier `.osm.pbf` local ;
la manière d'obtenir ce fichier reste à régler avec le porteur du projet.

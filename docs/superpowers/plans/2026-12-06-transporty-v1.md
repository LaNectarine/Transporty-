# Transporty v1 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Un jeu web de gestion détendu où l'on construit le réseau de transports de Montpellier (bus → tram → métro → RER) sur une carte 3D pastel inclinée.

**Architecture:** Simulation en TypeScript pur (`src/sim`, sans dépendance au rendu, testée avec Vitest) ; rendu Three.js (`src/render`) et interface HTML/CSS (`src/ui`) qui lisent l'état du jeu et appellent ses actions. La ville est un fichier de données (`CityData`) ; en v1 il est produit par un générateur de Montpellier provisoire, et sera remplacé plus tard par la sortie du script OpenStreetMap sans changer le jeu.

**Tech Stack:** Vite, TypeScript (strict), Three.js, Vitest, Playwright (déjà installé sur la machine, ne pas le réinstaller).

**Spec:** `docs/superpowers/specs/2026-12-06-transporty-v1-design.md`

## Global Constraints

- Interface entièrement en français. Aucun « game over ».
- Site statique, `base: './'` dans Vite (compatible GitHub Pages), WebGL 2, navigateurs de bureau récents.
- Toutes les valeurs d'équilibrage dans `src/sim/balance.ts`, nulle part ailleurs.
- `src/sim/**` n'importe ni `three` ni le DOM.
- Coordonnées en mètres, x vers l'est, y vers le nord, origine place de la Comédie. En 3D : x → X, y → −Z, hauteur → Y.
- Grille de 250 m ; population totale de la ville provisoire : 300 000.
- Données provisoires : le fichier porte `provisional: true` et le jeu affiche « Carte provisoire » au lieu de l'attribution OpenStreetMap.
- Hors plan (reporté tant que l'extrait `.osm.pbf` n'est pas disponible) : `tools/build_city.py`.
- Chaque commit se termine par les lignes d'attribution de la session.

## Review Focus

1. Clic loin de toute rue (ou voie ferrée pour le RER), ou hors carte → l'arrêt n'est pas posé, message doux, rien ne casse. (Tâche 3, Tâche 7)
2. Ligne terminée avec moins de 2 arrêts, ou deux arrêts consécutifs au même endroit → la ligne n'est pas créée. (Tâche 5)
3. Deux arrêts sans chemin possible (graphe non connexe, tram hors rues principales) → le segment est refusé, les arrêts déjà posés restent. (Tâche 3)
4. Sauvegarde illisible ou d'une ancienne version → nouvelle partie, sans plantage. (Tâche 6)
5. Onglet resté en arrière-plan puis réactivé → pas de bond de plusieurs mois ; le temps écoulé par image est plafonné à 0,25 s. (Tâche 5)

---

## Structure des fichiers

```
index.html, vite.config.ts, tsconfig.json, package.json
tools/placeholder/montpellier.ts   quartiers, axes, Lez, rail (données à la main)
tools/placeholder/generate.ts      génère public/cities/montpellier/city.json
public/cities/montpellier/city.json
src/city/types.ts                  CityData
src/city/load.ts                   chargement + validation
src/sim/balance.ts                 réglages
src/sim/types.ts                   Mode, Stop, Line, GameState
src/sim/graph.ts                   graphe, aimantation, plus court chemin
src/sim/routing.ts                 tracé d'une ligne selon le mode
src/sim/coverage.ts                cellules captées
src/sim/ridership.ts               fréquentation mensuelle
src/sim/economy.ts                 coûts, recettes, subvention
src/sim/game.ts                    état, actions, horloge, événements
src/sim/save.ts                    localStorage
src/render/scene.ts                rendu, lumières, boucle
src/render/camera.ts               contrôles
src/render/cityMesh.ts             sol, eau, parcs, routes, rails, bâtiments
src/render/overlays.ts             calques
src/render/linesView.ts            lignes, arrêts, véhicules
src/render/picking.ts              clic écran → point au sol
src/ui/*.ts, src/ui/styles.css     accueil, barre haute, outils, panneau ligne, messages
src/main.ts
tests/**                           Vitest ; tests/e2e/smoke.mjs (Playwright)
```

---

### Task 1: Socle du projet et ville provisoire

**Files:** Create `package.json`, `vite.config.ts`, `tsconfig.json`, `index.html`, `.gitignore`, `src/city/types.ts`, `src/city/load.ts`, `tools/placeholder/montpellier.ts`, `tools/placeholder/generate.ts`, `public/cities/montpellier/city.json`. Test: `tests/city/placeholder.test.ts`.

**Interfaces — Produces:**

```ts
// src/city/types.ts
export type Pt = [number, number];
export type RoadClass = 'residential' | 'tertiary' | 'secondary' | 'primary' | 'motorway';
export interface Graph { nodes: Pt[]; edges: { a: number; b: number; cls?: RoadClass }[]; }
export interface CityGrid { cell: 250; cols: number; rows: number; originX: number; originY: number; pop: number[]; dest: number[]; }
export interface OffMapStation { name: string; x: number; y: number; pop: number; dest: number; }
export interface CityData {
  id: string; name: string; provisional: boolean;
  bounds: { minX: number; minY: number; maxX: number; maxY: number };
  buildings: { poly: Pt[]; h: number }[];
  roads: Graph; rails: Graph;
  water: Pt[][]; parks: Pt[][];
  grid: CityGrid;
  offMapStations: OffMapStation[];
  labels: { name: string; x: number; y: number }[];
}
// src/city/load.ts
export async function loadCity(id: string): Promise<CityData>; // rejette si le fichier est invalide
export function validateCity(data: unknown): CityData;        // lève une Error descriptive
// tools/placeholder/generate.ts
export function generateMontpellier(seed?: number): CityData; // déterministe, seed par défaut 34
```

npm scripts : `dev`, `build` (`tsc --noEmit && vite build`), `test` (`vitest run`), `gen:city` (écrit le JSON), `e2e`.

Contenu de la ville provisoire (`montpellier.ts`) — bornes x ∈ [−6000, 6000], y ∈ [−5000, 5000] :

| Quartier | x | y | Population | Destinations |
|---|---|---|---|---|
| Écusson | 0 | 0 | 18 000 | 14 |
| Gare Saint-Roch | 200 | −500 | 8 000 | 10 |
| Antigone | 900 | −100 | 9 000 | 8 |
| Beaux-Arts / Boutonnet | 300 | 1100 | 16 000 | 4 |
| Hôpitaux-Facultés | −600 | 3000 | 22 000 | 16 |
| Aiguelongue | 1200 | 2200 | 12 000 | 2 |
| Mosson | −4300 | 2000 | 26 000 | 4 |
| Cévennes / Alco | −2300 | 1200 | 30 000 | 4 |
| Figuerolles | −900 | −400 | 18 000 | 4 |
| Croix d'Argent | −1800 | −2600 | 32 000 | 5 |
| Estanove | −2800 | −800 | 20 000 | 2 |
| Prés d'Arènes | 400 | −2300 | 22 000 | 5 |
| Port Marianne | 2400 | −1500 | 24 000 | 8 |
| Millénaire | 3600 | 300 | 14 000 | 6 |
| Odysseum | 3900 | −900 | 4 000 | 9 |
| Pompignane | 1900 | 700 | 12 000 | 2 |
| Celleneuve | −3600 | 400 | 13 000 | 1 |

Chaque quartier : un semis de rues `residential` en maille déformée, des bâtiments le long des rues (hauteurs plus fortes à Antigone, Port Marianne, Mosson ; basses et serrées dans l'Écusson). Axes `primary`/`secondary`/`tertiaire` tracés à la main reliant tous les quartiers (radiales depuis le centre + une rocade), autoroute A709 au sud. Le Lez : ruban nord → sud-sud-est passant à l'est d'Antigone et par Port Marianne. Parcs : Peyrou, Méric, Montcalm, berges du Lez. Rail : une ligne sud-ouest ↔ nord-est par la gare Saint-Roch ; gares hors carte « vers Sète » (bord sud-ouest, pop 40 000, dest 6) et « vers Nîmes » (bord nord-est, pop 60 000, dest 10). `dest` de la grille normalisé pour sommer à 1 (hors gares hors carte).

- [ ] **Step 1 : test en échec** — `tests/city/placeholder.test.ts` :
  - `generateMontpellier()` appelé deux fois donne des objets profondément égaux ;
  - somme de `grid.pop` = 300 000 ± 1 ; somme de `grid.dest` = 1 ± 1e‑6 ;
  - `buildings.length` ≥ 8 000, toutes les hauteurs dans [3, 60] ;
  - le graphe `roads` est connexe (un seul composant) ; `rails` est connexe ;
  - `offMapStations.length` = 2 ; chaque gare est à moins de 50 m d'un nœud de `rails` ;
  - `validateCity(generateMontpellier())` ne lève pas ; `validateCity({})` lève.
- [ ] **Step 2 :** `npm test` → échec (module absent).
- [ ] **Step 3 :** créer le socle Vite/TS/Vitest, puis implémenter types, validation et générateur.
- [ ] **Step 4 :** `npm test` → vert ; `npm run gen:city` écrit `city.json` (< 10 Mo) ; `npm run build` passe.
- [ ] **Step 5 :** commit `feat: project scaffold and provisional Montpellier data`.

### Task 2: Rendu de la ville (livrable à faire valider sur capture)

**Files:** Create `src/render/scene.ts`, `camera.ts`, `cityMesh.ts`, `picking.ts`, `src/main.ts`, `src/ui/styles.css`, `tests/e2e/shot.mjs`.

**Interfaces — Consumes:** `loadCity`, `CityData`. **Produces:**

```ts
// scene.ts
export interface View { scene: THREE.Scene; camera: THREE.PerspectiveCamera; canvas: HTMLCanvasElement;
  onFrame(cb: (dtSeconds: number) => void): void; setBuildingsFaded(faded: boolean): void; }
export function createView(container: HTMLElement, city: CityData): View;
// picking.ts
export function groundPoint(view: View, clientX: number, clientY: number): Pt | null; // coordonnées ville
// conversions (cityMesh.ts)
export function toWorld(p: Pt, height?: number): THREE.Vector3;
```

Décisions de rendu : palette — sol `#efe6d8`, bâtiments `#fbf5ea` (toits `#f3dfc8`), eau `#9fd6d2`, parcs `#bcd3b0`, routes `#f8f1e6` (largeur selon la classe), rails `#b7aec4`, fond/brouillard `#f4ecdf`. Lumière directionnelle chaude + hémisphérique, ombres douces (PCFSoft), brouillard de distance. Bâtiments extrudés fusionnés en une seule géométrie. Caméra : clic droit ou clic-molette + glisser pour tourner, clic gauche + glisser ou ZQSD/flèches pour se déplacer, molette pour zoomer ; inclinaison bornée 30°–65° ; cible bornée aux limites de la ville ; arrivée animée de 2 s.

- [ ] **Step 1 :** `tests/e2e/shot.mjs` : lance `vite preview`, ouvre la page (1440×900, deviceScaleFactor 2), attend `window.__ready === true`, échoue s'il y a une erreur console, enregistre `shots/city.png`.
- [ ] **Step 2 :** exécuter → échec (pas de `__ready`).
- [ ] **Step 3 :** implémenter le rendu ; `main.ts` charge la ville et pose `window.__ready = true` après la première image.
- [ ] **Step 4 :** `npm run build && node tests/e2e/shot.mjs` → capture produite, zéro erreur console ; regarder la capture et corriger jusqu'à obtenir l'effet « maquette pastel » ; mesurer ≥ 55 images/s en moyenne sur 3 s.
- [ ] **Step 5 :** commit `feat: pastel 3D city view` ; envoyer la capture au porteur du projet.

### Task 3: Graphe et tracé des lignes

**Files:** Create `src/sim/types.ts`, `src/sim/graph.ts`, `src/sim/routing.ts`. Test: `tests/sim/routing.test.ts`.

**Interfaces — Produces:**

```ts
// types.ts
export type Mode = 'bus' | 'tram' | 'metro' | 'rer';
export interface Stop { x: number; y: number; }
// graph.ts
export interface NavGraph { nearest(p: Pt, maxDist: number, filter?: (cls?: RoadClass) => boolean): { node: number; pt: Pt } | null;
  path(a: number, b: number, filter?: (cls?: RoadClass) => boolean): Pt[] | null; }
export function buildNavGraph(g: Graph): NavGraph;
// routing.ts
export interface Router { snap(mode: Mode, p: Pt): Stop | null;               // null si rien de valide à moins de 150 m (métro : jamais null dans les bornes)
  segment(mode: Mode, a: Stop, b: Stop): Pt[] | null;                         // null si aucun chemin
  route(mode: Mode, stops: Stop[]): { path: Pt[]; lengthM: number } | null; }
export function createRouter(city: CityData): Router;
```

Règles : bus = toutes les rues sauf `motorway` ; tram = `tertiary`, `secondary`, `primary` ; RER = graphe `rails` ; métro = segments droits, arrêt libre dans les bornes de la ville. Aimantation : distance maximale 150 m. Plus court chemin : A* sur la longueur.

- [ ] **Step 1 : tests en échec** sur un petit graphe écrit à la main (carré de 4 nœuds + un nœud isolé + une arête `motorway`) :
  - bus : `snap` à 40 m d'un nœud renvoie ce nœud ; à 400 m renvoie `null` ;
  - bus : `route` entre coins opposés a une longueur égale à deux côtés et n'emprunte pas l'arête `motorway` ;
  - tram : `segment` vers un nœud accessible seulement par `residential` renvoie `null` ;
  - nœud isolé : `segment` renvoie `null` (Review Focus 3) ;
  - métro : `route([a,b])` est le segment droit, `lengthM` = distance euclidienne ; `snap` hors bornes renvoie `null` (Review Focus 1) ;
  - RER sur la ville provisoire : `route` entre les deux gares hors carte n'est pas `null`.
- [ ] **Step 2 :** `npm test` → échec. **Step 3 :** implémenter. **Step 4 :** `npm test` → vert.
- [ ] **Step 5 :** commit `feat: road graph and line routing`.

### Task 4: Réglages, couverture, fréquentation, argent

**Files:** Create `src/sim/balance.ts`, `coverage.ts`, `ridership.ts`, `economy.ts`. Test: `tests/sim/ridership.test.ts`, `tests/sim/economy.test.ts`.

**Interfaces — Produces:**

```ts
// balance.ts
export const BALANCE = {
  startMoney: 500_000, monthSeconds: 40, maxFrameDt: 0.25,
  tripsPerResident: 20, destGain: 6, transferShare: 0.3, transferDistM: 150,
  fare: 1.2, subsidyMax: 60_000, refundShare: 0.5, serviceHoursPerMonth: 450, turnover: 2,
  offMapLinkDistM: 300,
  modes: {
    bus:   { radius: 350,  capacity: 60,  speedKmh: 18, speedFactor: 1.0, costKm: 8_000,   costStop: 2_000,  costVehicle: 25_000,  upkeepVehicle: 1_500,  upkeepKm: 100,   unlockRiders: 0 },
    tram:  { radius: 500,  capacity: 200, speedKmh: 22, speedFactor: 1.3, costKm: 64_000,  costStop: 16_000, costVehicle: 150_000, upkeepVehicle: 6_000,  upkeepKm: 600,   unlockRiders: 100_000 },
    metro: { radius: 700,  capacity: 500, speedKmh: 35, speedFactor: 1.7, costKm: 240_000, costStop: 60_000, costVehicle: 400_000, upkeepVehicle: 14_000, upkeepKm: 2_000, unlockRiders: 400_000 },
    rer:   { radius: 1000, capacity: 900, speedKmh: 60, speedFactor: 2.0, costKm: 120_000, costStop: 30_000, costVehicle: 500_000, upkeepVehicle: 18_000, upkeepKm: 1_000, unlockRiders: 1_000_000 },
  },
  milestones: [0.25, 0.5, 0.75],
} as const;
// types.ts (ajouts)
export interface Line { id: number; name: string; mode: Mode; color: string; stops: Stop[]; path: Pt[]; lengthM: number; vehicles: number; }
export interface LineStats { demand: number; capacity: number; riders: number; saturated: boolean; popCaptured: number; revenue: number; upkeep: number; }
// coverage.ts
export function lineCells(city: CityData, line: Pick<Line,'mode'|'stops'>): Set<number>; // indices de cellules dont le centre est dans le rayon d'un arrêt
// ridership.ts
export function computeStats(city: CityData, lines: Line[]): { perLine: Map<number, LineStats>; totalRiders: number; servedShare: number };
// economy.ts
export function buildCost(mode: Mode, lengthM: number, stopCount: number, vehicles: number): number;
export function extendCost(mode: Mode, addedLengthM: number, addedStops: number): number;
export function refund(line: Line): number;
export function monthlyBalance(stats: ReturnType<typeof computeStats>): { revenue: number; subsidy: number; upkeep: number; net: number };
```

Formule de fréquentation (par ligne, par mois) :

```
P  = Σ sur les cellules captées de pop(cellule) / (nombre de lignes qui captent cette cellule)
     + pop des gares hors carte à moins de offMapLinkDistM d'un arrêt (RER seulement)
D  = Σ dest des cellules captées (+ dest des gares hors carte reliées)
     + transferShare × Σ D des autres lignes ayant un arrêt à moins de transferDistM d'un de ses arrêts
demand   = P × tripsPerResident × min(1, D × destGain) × speedFactor
capacity = vehicles × capacity × turnover × serviceHoursPerMonth × speedKmh / (2 × lengthKm)
riders   = min(demand, capacity) ; saturated = demand > capacity
servedShare = population des cellules captées par au moins une ligne / population totale
subsidy = subsidyMax × servedShare ; revenue = riders × fare
upkeep  = vehicles × upkeepVehicle + lengthKm × upkeepKm
```

- [ ] **Step 1 : tests en échec** (ville jouet 4×4 cellules, pop et dest connues) :
  - une cellule captée par deux arrêts de la même ligne ne compte qu'une fois ;
  - deux lignes captant la même cellule se partagent sa population (somme des P = population de la cellule) ;
  - une ligne sans destination captée a `riders` = 0 ;
  - ajouter une seconde ligne en correspondance (arrêt à 100 m) augmente la `demand` de la première ; à 200 m, non ;
  - `riders` ≤ `capacity`, et `saturated` vrai quand la demande dépasse ;
  - `buildCost('bus', 5000, 10, 4)` = 5×8 000 + 10×2 000 + 4×25 000 = 160 000 ;
  - `refund` = 50 % de `buildCost` de la ligne ;
  - `monthlyBalance` : `net = revenue + subsidy − upkeep`, subvention = 60 000 quand tout est desservi ;
  - un RER avec un arrêt à 200 m d'une gare hors carte gagne sa `pop` ; un bus au même endroit, non.
- [ ] **Step 2 :** échec. **Step 3 :** implémenter. **Step 4 :** vert.
- [ ] **Step 5 :** commit `feat: ridership and economy model`.

### Task 5: État du jeu, actions, horloge, progression

**Files:** Create `src/sim/game.ts`. Test: `tests/sim/game.test.ts`.

**Interfaces — Consumes:** Router, `computeStats`, `economy`. **Produces:**

```ts
export type Speed = 0 | 1 | 3;
export interface GameState { cityId: string; money: number; month: number; monthProgress: number; speed: Speed;
  lines: Line[]; nextLineId: number; unlocked: Mode[]; milestonesReached: number[]; }
export type GameEvent =
  | { type: 'month'; net: number } | { type: 'unlock'; mode: Mode } | { type: 'milestone'; share: number }
  | { type: 'advice'; lineId: number } | { type: 'changed' };
export type ActionResult = { ok: true; lineId?: number } | { ok: false; reason: 'funds' | 'locked' | 'invalid' | 'no-route' };
export class Game {
  constructor(city: CityData, state?: GameState);
  readonly state: GameState; readonly stats: ReturnType<typeof computeStats>;   // recalculé à chaque changement de réseau
  on(cb: (e: GameEvent) => void): () => void;
  update(dtSeconds: number): void;
  setSpeed(s: Speed): void;
  preview(mode: Mode, stops: Stop[]): { cost: number; popCaptured: number; lengthM: number } | null;
  createLine(mode: Mode, stops: Stop[]): ActionResult;       // 1 véhicule inclus dans le coût
  extendLine(lineId: number, end: 'start' | 'end', stop: Stop): ActionResult;
  setVehicles(lineId: number, n: number): ActionResult;      // n ≥ 1 ; +1 coûte costVehicle, −1 rembourse 50 %
  deleteLine(lineId: number): ActionResult;
  canBuild(): boolean;                                       // money ≥ 0
}
```

Règles : `update` plafonne `dt` à `maxFrameDt`, avance `monthProgress` de `dt × speed / monthSeconds` ; à chaque mois écoulé, applique `monthlyBalance`, émet `month`, vérifie les déblocages (`totalRiders ≥ unlockRiders`) et les jalons, et émet `advice` pour la ligne au solde propre le plus négatif quand `money < 0`. Les actions payantes sont refusées (`funds`) si le coût dépasse `money`. `createLine` refuse (`invalid`) moins de 2 arrêts ou deux arrêts consécutifs à moins de 30 m, sauf fermeture en boucle sur le premier arrêt. Noms « Ligne 1 », « Tram A », « Métro M1 », « RER R1 » par mode ; couleurs tirées d'une palette douce de 10 teintes, en rotation. Mois 0 = « Janvier, an 1 ».

- [ ] **Step 1 : tests en échec** :
  - nouvelle partie : `money` = 500 000, `unlocked` = `['bus']` ;
  - `createLine('tram', …)` avant déblocage → `locked` ; coût > argent → `funds` et état inchangé ;
  - 1 arrêt, ou 2 arrêts identiques → `invalid` (Review Focus 2) ; boucle revenant au premier arrêt → acceptée ;
  - `createLine` valide retire `buildCost` de l'argent ; `deleteLine` rend 50 % ;
  - `update(40)` en un seul appel n'avance que de 0,25 s de jeu (Review Focus 5) ; 160 appels de `update(0.25)` à vitesse 1 font passer un mois et émettent `month` ; à vitesse 0 rien n'avance ;
  - quand `totalRiders` franchit 100 000 (réglages injectés), `unlock` tram est émis une seule fois ;
  - jalon 0,25 émis une seule fois ;
  - avec `money < 0` : `canBuild()` faux, `createLine` → `funds`, un événement `advice` est émis au changement de mois, et aucune exception ni fin de partie.
- [ ] **Step 2 :** échec. **Step 3 :** implémenter. **Step 4 :** vert.
- [ ] **Step 5 :** commit `feat: game state, actions and progression`.

### Task 6: Sauvegarde

**Files:** Create `src/sim/save.ts`. Test: `tests/sim/save.test.ts`.

**Interfaces — Produces:**

```ts
export const SAVE_VERSION = 1;
export interface Storage { getItem(k: string): string | null; setItem(k: string, v: string): void; removeItem(k: string): void; }
export function saveGame(storage: Storage, state: GameState): void;              // clé `transporty.save.<cityId>`
export function loadGame(storage: Storage, cityId: string): GameState | null;   // null si absent, illisible ou autre version
export function clearGame(storage: Storage, cityId: string): void;
```

- [ ] **Step 1 : tests en échec** : aller-retour identique ; JSON tronqué → `null` ; `version: 0` → `null` ; objet sans `lines` → `null` (Review Focus 4) ; `setItem` qui lève (quota) → `saveGame` ne lève pas.
- [ ] **Step 2–4 :** échec, implémentation, vert.
- [ ] **Step 5 :** commit `feat: local save`.

### Task 7: Lignes, véhicules, calques et outil de tracé

**Files:** Create `src/render/linesView.ts`, `src/render/overlays.ts`, `src/ui/buildTool.ts`. Modify `src/main.ts`.

**Interfaces — Consumes:** `View`, `groundPoint`, `Game`, `Router`. **Produces:**

```ts
export function createLinesView(view: View, game: Game): { setDraft(mode: Mode | null, stops: Stop[], path: Pt[] | null): void; setSelected(lineId: number | null): void; pickLine(clientX: number, clientY: number): number | null; };
export type Overlay = 'none' | 'population' | 'destinations' | 'coverage';
export function createOverlays(view: View, city: CityData, game: Game): { set(o: Overlay): void };
export function createBuildTool(view: View, game: Game, router: Router, lines: ReturnType<typeof createLinesView>, ui: { hint(msg: string | null): void; preview(p: { cost: number; popCaptured: number } | null): void }): { start(mode: Mode): void; cancel(): void; active(): Mode | null };
```

Décisions : lignes en rubans épais posés 1 m au-dessus des rues ; métro en pointillés ; arrêts en petits disques blancs cerclés de la couleur de ligne. Véhicules : un volume arrondi par véhicule, répartis régulièrement, aller-retour le long du tracé, vitesse visuelle proportionnelle à `speedKmh` et à la vitesse du jeu (à l'arrêt en pause). Calques : texture de la grille posée au sol, dégradé du crème au corail (population), au bleu lavande (destinations), au vert menthe (couverture) ; bâtiments translucides quand un calque est actif. Outil : clic = poser un arrêt aimanté ; aperçu fantôme de l'arrêt et du segment sous le curseur ; Entrée ou double-clic = terminer ; Échap = annuler ; Retour arrière = retirer le dernier arrêt. Messages : « Posez l'arrêt plus près d'une rue », « Pas de chemin entre ces deux arrêts », « Budget insuffisant ». Un glisser de caméra ne pose pas d'arrêt (seuil de 5 px).

- [ ] **Step 1 :** étendre `tests/e2e/smoke.mjs` : expose `window.__game` ; clique 3 points au centre de la carte après avoir choisi Bus, appuie sur Entrée ; attend `__game.state.lines.length === 1` ; vérifie que l'argent a baissé ; clique loin hors de la ville et vérifie qu'aucun arrêt n'est ajouté au brouillon (Review Focus 1) ; zéro erreur console.
- [ ] **Step 2 :** échec. **Step 3 :** implémenter. **Step 4 :** vert + capture `shots/line.png` relue.
- [ ] **Step 5 :** commit `feat: line drawing, vehicles and overlays`.

### Task 8: Interface

**Files:** Create `src/ui/home.ts`, `hud.ts`, `toolbar.ts`, `linePanel.ts`, `toasts.ts` ; modify `styles.css`, `main.ts`, `index.html`.

**Interfaces — Consumes:** `Game`, `GameEvent`, outils de la tâche 7, `saveGame`/`loadGame`/`clearGame`.

Contenu :
- **Accueil** : titre « Transporty », cartes de villes — Montpellier active ; Lyon, Toulouse, Nantes, Bordeaux grisées « Bientôt » ; boutons « Nouvelle partie » et, s'il existe une sauvegarde, « Continuer ». Nouvelle partie sur une sauvegarde existante demande confirmation.
- **Barre haute** : argent et solde mensuel (« +12 400 €/mois »), voyageurs par mois, part de population desservie, date (« Mars, an 1 »), boutons pause / ×1 / ×3 (Espace = pause).
- **Barre d'outils** : Bus, Tram, Métro, RER ; les modes verrouillés montrent un cadenas et le seuil (« 100 000 voy./mois ») avec une jauge de progression ; menu Calques.
- **Panneau de ligne** (clic sur une ligne) : nom, couleur, voyageurs/mois, solde de la ligne, « saturée — ajoutez des véhicules » le cas échéant, boutons − / + véhicules avec le prix, « Prolonger », « Supprimer » (confirmation, montant remboursé affiché).
- **Messages** : accueil en trois lignes (« Regardez où vivent les habitants, puis tracez votre première ligne de bus. »), déblocages, jalons, conseil quand l'argent est négatif (« La ligne X coûte plus qu'elle ne rapporte. »). Disparition douce après 6 s.
- Mention « Carte provisoire » en bas à droite.
- Style : panneaux arrondis translucides, police ronde du système (`ui-rounded, "Nunito", system-ui`), transitions de 200–300 ms, pas de rouge vif (les alertes sont en corail doux). Nombres au format français.
- Sauvegarde automatique à chaque événement `month` et `changed`.

- [ ] **Step 1 :** étendre `smoke.mjs` : depuis l'accueil, « Nouvelle partie » → la barre haute affiche « 500 000 € » ; le bouton Tram est verrouillé ; après création d'une ligne et passage en ×3, l'argent affiché change en moins de 20 s ; rechargement de la page puis « Continuer » retrouve la ligne ; `localStorage` corrompu à la main puis rechargement → l'accueil s'affiche sans « Continuer » et sans erreur console (Review Focus 4).
- [ ] **Step 2 :** échec. **Step 3 :** implémenter. **Step 4 :** vert + captures `shots/home.png`, `shots/game.png` relues.
- [ ] **Step 5 :** commit `feat: game interface`.

### Task 9: Équilibrage jouable et finition

**Files:** Modify `src/sim/balance.ts`, `README.md` ; create `tests/sim/playthrough.test.ts`, `.github/workflows/ci.yml`.

- [ ] **Step 1 : test de partie simulée** (`playthrough.test.ts`, sur la ville provisoire) : un joueur scripté trace une ligne de bus Mosson → Écusson → Port Marianne avec 4 véhicules ; assertions : le solde mensuel de cette ligne est positif ; avec 5 lignes de bus raisonnables (définies dans le test) le seuil du tram est atteint en moins de 36 mois de jeu ; l'argent ne passe jamais sous zéro pendant ce scénario.
- [ ] **Step 2 :** exécuter ; ajuster uniquement `balance.ts` jusqu'au vert, puis mettre à jour les valeurs attendues des tests de la tâche 4 qui citent des réglages.
- [ ] **Step 3 :** `README.md` : ce qu'est le jeu, `npm install`, `npm run dev`, `npm test`, statut « carte provisoire ». CI : `npm ci`, `npm test`, `npm run build` sur chaque push.
- [ ] **Step 4 :** `npm test && npm run build && node tests/e2e/smoke.mjs` → tout vert.
- [ ] **Step 5 :** commit `feat: balance pass, README and CI`, push.

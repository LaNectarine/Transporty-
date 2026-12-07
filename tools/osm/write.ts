// Transforme les fichiers Overpass de data/osm/<ville>/ en ville pour le jeu.
// Usage : npm run import:city [-- ville [fichier-de-sortie.json]]
import { gunzipSync } from 'node:zlib';
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { QUARTIERS } from '../placeholder/montpellier';
import { buildCity, type ImportOptions, type OsmElement } from './import';

type Config = Omit<ImportOptions, 'version' | 'transit'> & { transit: Omit<NonNullable<ImportOptions['transit']>, 'stops'> };

const CITIES: Record<string, Config> = {
  montpellier: {
    id: 'montpellier',
    name: 'Montpellier',
    origin: { lat: 43.6086, lon: 3.8797 }, // place de la Comédie
    bbox: { south: 43.51, west: 3.775, north: 43.675, east: 4.03 },
    population: 300_000,
    commune: 'Montpellier',
    // carte agrandie aux communes voisines : de Saint-Jean-de-Védas à Mauguio, de Jacou jusqu'à la mer à Palavas et Carnon
    revision: 'e',
    // la carte agrandie compte 27 % de destinations en plus, hors de l'ancienne emprise : sans ce rattrapage,
    // la demande du centre-ville serait diluée d'autant et le début de partie bien plus lent
    demandScale: 1.37,
    // positions relevées à la main, à une centaine de mètres près
    places: [
      { name: 'Gare Saint-Roch', lat: 43.6047, lon: 3.8807, kind: 'gare' },
      { name: 'Gare Sud de France', lat: 43.5946, lon: 3.9237, kind: 'gare' },
      { name: 'Place de la Comédie', lat: 43.6086, lon: 3.8797, kind: 'centre' },
      { name: 'CHU Lapeyronie', lat: 43.6306, lon: 3.8517, kind: 'hopital' },
      { name: 'Faculté des Sciences', lat: 43.6319, lon: 3.8644, kind: 'campus' },
      { name: 'Université Paul-Valéry', lat: 43.6325, lon: 3.87, kind: 'campus' },
      { name: 'Stade de la Mosson', lat: 43.6222, lon: 3.812, kind: 'stade' },
      { name: 'Odysseum', lat: 43.604, lon: 3.9196, kind: 'commerce' },
      { name: 'Zoo de Lunaret', lat: 43.64, lon: 3.874, kind: 'loisirs' },
      { name: 'Le Corum', lat: 43.614, lon: 3.8822, kind: 'culture' },
      { name: 'Hôtel de Ville', lat: 43.599, lon: 3.897, kind: 'mairie' },
      { name: 'Parc Montcalm', lat: 43.599, lon: 3.856, kind: 'loisirs' },
      { name: 'Promenade du Peyrou', lat: 43.6113, lon: 3.8706, kind: 'loisirs' },
      // placés d'après l'arrêt TaM du même nom
      { name: 'Polygone · Antigone', lat: 43.6086, lon: 3.8867, kind: 'commerce' },
      { name: 'Place de l’Europe', lat: 43.6073, lon: 3.8939, kind: 'loisirs' },
      { name: 'Port Marianne', lat: 43.6016, lon: 3.8998, kind: 'loisirs' },
      { name: 'Hôpital Saint-Éloi', lat: 43.627, lon: 3.8657, kind: 'hopital' },
      { name: 'Stade Yves-du-Manoir', lat: 43.5951, lon: 3.8499, kind: 'stade' },
      { name: 'Stade Philippidès', lat: 43.6189, lon: 3.8695, kind: 'stade' },
      { name: 'Domaine d’O', lat: 43.6319, lon: 3.8424, kind: 'culture' },
      { name: 'Jardin des Plantes', lat: 43.6148, lon: 3.8738, kind: 'loisirs' },
      { name: 'Les Arceaux', lat: 43.6099, lon: 3.8625, kind: 'loisirs' },
      { name: 'Mosson', lat: 43.6161, lon: 3.8196, kind: 'commerce' },
      // communes voisines, placées d'après leur repère OpenStreetMap
      { name: 'Castelnau-le-Lez', lat: 43.6393, lon: 3.9133, kind: 'mairie' },
      { name: 'Lattes', lat: 43.5654, lon: 3.9017, kind: 'mairie' },
      { name: 'Pérols', lat: 43.5586, lon: 3.9502, kind: 'mairie' },
      { name: 'Mauguio', lat: 43.6155, lon: 4.0098, kind: 'mairie' },
      { name: 'Saint-Jean-de-Védas', lat: 43.5752, lon: 3.8264, kind: 'mairie' },
      { name: 'Juvignac', lat: 43.6141, lon: 3.8102, kind: 'mairie' },
      { name: 'Le Crès', lat: 43.6501, lon: 3.9369, kind: 'mairie' },
      { name: 'Jacou', lat: 43.6612, lon: 3.9108, kind: 'mairie' },
      { name: 'Vendargues', lat: 43.6568, lon: 3.9687, kind: 'mairie' },
      { name: 'Aéroport Montpellier-Méditerranée', lat: 43.5795, lon: 3.965, kind: 'gare' },
      { name: 'Sud de France Arena', lat: 43.5727, lon: 3.948, kind: 'culture' },
      // le bord de mer : les plages attirent toute la ville, et les estivants s'ajoutent aux habitants
      { name: 'Palavas-les-Flots', lat: 43.5278, lon: 3.9315, kind: 'mairie', visitors: 8_000 },
      { name: 'Plage de Palavas', lat: 43.5262, lon: 3.9245, kind: 'plage', dest: 0.015 },
      { name: 'Port de Carnon', lat: 43.5467, lon: 3.9796, kind: 'plage', dest: 0.005, visitors: 5_000 },
      { name: 'Plage de Carnon', lat: 43.5445, lon: 3.972, kind: 'plage', dest: 0.01 },
      { name: 'Villeneuve-lès-Maguelone', lat: 43.5328, lon: 3.8627, kind: 'mairie' },
    ],
    transit: { name: 'TaM', network: /\btam\b/i },
    offMap: {
      west: { name: 'vers Sète', pop: 40_000, dest: 0.06 },
      east: { name: 'vers Nîmes', pop: 60_000, dest: 0.1 },
    },
    fallbackLabels: QUARTIERS.map((k) => ({ name: k.name, x: k.x, y: k.y })),
  },
  noumea: {
    id: 'noumea',
    name: 'Nouméa',
    origin: { lat: -22.2745, lon: 166.4405 }, // place des Cocotiers
    bbox: { south: -22.32, west: 166.39, north: -22.145, east: 166.51 },
    population: 94_000,
    commune: 'Nouméa',
    // carte agrandie vers le nord, jusqu'à Dumbéa et Nakutakoin
    revision: 'c',
    // des habitants bien plus clairsemés qu'à Montpellier, sur une carte plus étendue
    demandScale: 3,
    places: [
      { name: 'Place des Cocotiers', lat: -22.2745, lon: 166.4405, kind: 'centre' },
      { name: 'Mairie de Nouméa', lat: -22.2713, lon: 166.4394, kind: 'mairie' },
      { name: 'Marché de Port-Moselle', lat: -22.2755, lon: 166.4414, kind: 'commerce' },
      { name: 'Gare maritime', lat: -22.2681, lon: 166.4365, kind: 'gare' },
      { name: 'Aérodrome de Magenta', lat: -22.2577, lon: 166.4723, kind: 'gare' },
      { name: 'Université de Nouville', lat: -22.2628, lon: 166.4043, kind: 'campus' },
      { name: 'Médipôle de Koutio', lat: -22.2093, lon: 166.4528, kind: 'hopital' },
      { name: 'Stade Numa-Daly', lat: -22.2656, lon: 166.4678, kind: 'stade' },
      { name: 'Centre culturel Tjibaou', lat: -22.2563, lon: 166.4818, kind: 'culture' },
      { name: 'Parc zoologique et forestier', lat: -22.2581, lon: 166.457, kind: 'loisirs' },
      { name: 'Plage de l’Anse Vata', lat: -22.304, lon: 166.4423, kind: 'loisirs' },
      { name: 'Baie des Citrons', lat: -22.298, lon: 166.4375, kind: 'loisirs' },
      { name: 'Ducos Centre', lat: -22.2367, lon: 166.4483, kind: 'commerce' },
      { name: 'Aquarium des Lagons', lat: -22.3024, lon: 166.438, kind: 'loisirs' },
      { name: 'Musée de la Nouvelle-Calédonie', lat: -22.2759, lon: 166.4434, kind: 'culture' },
      { name: 'Plage de Magenta', lat: -22.2663, lon: 166.4723, kind: 'loisirs' },
      { name: 'Plage du Kuendu', lat: -22.2597, lon: 166.3905, kind: 'loisirs' },
      { name: 'Parc du Ouen Toro', lat: -22.3077, lon: 166.4558, kind: 'loisirs' },
      { name: 'Dumbéa Mall', lat: -22.2039, lon: 166.4514, kind: 'commerce' },
      { name: 'Mairie de Dumbéa', lat: -22.1678, lon: 166.4578, kind: 'mairie' },
    ],
    // les lignes de bus portent leur numéro au début de leur nom (« L3 - Tanéo »)
    transit: { name: 'Tanéo', network: /tan[ée]o/i, ref: (t) => /^([A-Z]\d+)\b/.exec(t.name ?? '')?.[1] },
  },
};

const id = process.argv[2] ?? 'montpellier';
const config = CITIES[id];
if (!config) {
  console.error(`Ville inconnue : ${id}. Villes connues : ${Object.keys(CITIES).join(', ')}`);
  process.exit(1);
}
const DIR = `data/osm/${id}`;
const out = process.argv[3] ?? `public/cities/${id}/city.json`;

let stamp = '';
const sources: OsmElement[][] = [];
// les fichiers « arrets-* » ne contiennent que les arrêts du réseau réel
const stops: OsmElement[] = [];
for (const file of readdirSync(DIR).sort()) {
  if (!/\.json(\.gz)?$/.test(file)) continue;
  const raw = readFileSync(`${DIR}/${file}`);
  const data = JSON.parse((file.endsWith('.gz') ? gunzipSync(raw) : raw).toString('utf-8'));
  const date = String(data.osm3s?.timestamp_osm_base ?? '').slice(0, 10);
  if (date > stamp) stamp = date;
  if (file.startsWith('arrets-')) stops.push(...data.elements);
  else sources.push(data.elements);
  console.log(`${file} : ${data.elements.length} éléments`);
}

const city = buildCity(sources, {
  ...config,
  version: `osm-${stamp}${config.revision ? `-${config.revision}` : ''}`,
  transit: { ...config.transit, ...(stops.length > 0 ? { stops } : {}) },
});

if (city.buildings.length === 0) console.warn('Attention : aucun bâtiment dans les données, la ville sera vide.');
mkdirSync(out.split('/').slice(0, -1).join('/') || '.', { recursive: true });
const json = JSON.stringify(city);
writeFileSync(out, json);
console.log(
  `${city.buildings.length} bâtiments, ${city.roads.nodes.length} nœuds et ${city.roads.edges.length} tronçons de rue, ` +
    `${city.rails.nodes.length} nœuds de rail, ${city.water.length} plans d'eau, ${city.parks.length} parcs, ` +
    `${city.labels.length} étiquettes → ${out} (${(json.length / 1e6).toFixed(1)} Mo)`,
);
console.log('lieux :', (city.places ?? []).map((p) => p.name).join(', ') || 'aucun');
console.log('arrêts réels :', (city.transitStops ?? []).length);
console.log('réseau réel :', (city.transit ?? []).map((l) => `${l.mode} ${l.ref || '(rails)'}`).join(', ') || 'aucun');
console.log('gares hors carte :', city.offMapStations.map((s) => `${s.name} (${Math.round(s.x)}, ${Math.round(s.y)})`).join(' ; '));

// Transforme les fichiers Overpass de data/osm/ en ville pour le jeu.
// Usage : npm run import:city [-- fichier-de-sortie.json]
import { gunzipSync } from 'node:zlib';
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { QUARTIERS } from '../placeholder/montpellier';
import { buildCity, type OsmElement } from './import';

const DIR = 'data/osm';
const out = process.argv[2] ?? 'public/cities/montpellier/city.json';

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
  id: 'montpellier',
  name: 'Montpellier',
  origin: { lat: 43.6086, lon: 3.8797 }, // place de la Comédie
  bbox: { south: 43.565, west: 3.8, north: 43.655, east: 3.95 },
  population: 300_000,
  version: `osm-${stamp}`,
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
  ],
  transit: { name: 'TaM', network: /\btam\b/i, stops },
  fallbackLabels: QUARTIERS.map((k) => ({ name: k.name, x: k.x, y: k.y })),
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

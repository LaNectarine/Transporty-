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
for (const file of readdirSync(DIR).sort()) {
  if (!/\.json(\.gz)?$/.test(file)) continue;
  const raw = readFileSync(`${DIR}/${file}`);
  const data = JSON.parse((file.endsWith('.gz') ? gunzipSync(raw) : raw).toString('utf-8'));
  const date = String(data.osm3s?.timestamp_osm_base ?? '').slice(0, 10);
  if (date > stamp) stamp = date;
  sources.push(data.elements);
  console.log(`${file} : ${data.elements.length} éléments`);
}

const city = buildCity(sources, {
  id: 'montpellier',
  name: 'Montpellier',
  origin: { lat: 43.6086, lon: 3.8797 }, // place de la Comédie
  bbox: { south: 43.565, west: 3.8, north: 43.655, east: 3.95 },
  population: 300_000,
  version: `osm-${stamp}`,
  transit: { name: 'TaM', network: /\btam\b/i },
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
console.log('réseau réel :', (city.transit ?? []).map((l) => `${l.mode} ${l.ref || '(rails)'}`).join(', ') || 'aucun');
console.log('gares hors carte :', city.offMapStations.map((s) => `${s.name} (${Math.round(s.x)}, ${Math.round(s.y)})`).join(' ; '));

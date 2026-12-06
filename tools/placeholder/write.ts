import { mkdirSync, writeFileSync } from 'node:fs';
import { generateMontpellier } from './generate';

const city = generateMontpellier();
mkdirSync('public/cities/montpellier', { recursive: true });
const json = JSON.stringify(city);
writeFileSync('public/cities/montpellier/city.json', json);
console.log(
  `${city.buildings.length} bâtiments, ${city.roads.nodes.length} nœuds, ${city.roads.edges.length} rues, ` +
    `${(json.length / 1e6).toFixed(2)} Mo`,
);

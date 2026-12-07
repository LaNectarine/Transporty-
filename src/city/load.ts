import type { CityData, Graph } from './types';

function fail(msg: string): never {
  throw new Error(`Données de ville invalides : ${msg}`);
}

function checkGraph(g: unknown, name: string): void {
  const graph = g as Graph;
  if (!graph || !Array.isArray(graph.nodes) || !Array.isArray(graph.edges)) fail(`${name} absent`);
  const n = graph.nodes.length;
  for (const e of graph.edges) {
    if (!(e.a >= 0 && e.a < n && e.b >= 0 && e.b < n)) fail(`${name} : arête hors limites`);
  }
}

export function validateCity(data: unknown): CityData {
  const c = data as CityData;
  if (!c || typeof c !== 'object') fail('objet attendu');
  if (typeof c.id !== 'string' || typeof c.name !== 'string') fail('id ou nom absent');
  if (typeof c.version !== 'string') fail('version absente');
  const b = c.bounds;
  if (!b || ![b.minX, b.minY, b.maxX, b.maxY].every(Number.isFinite)) fail('bornes absentes');
  if (!Array.isArray(c.buildings)) fail('bâtiments absents');
  checkGraph(c.roads, 'rues');
  checkGraph(c.rails, 'voies ferrées');
  if (!Array.isArray(c.water) || !Array.isArray(c.parks)) fail('eau ou parcs absents');
  const g = c.grid;
  if (!g || !Array.isArray(g.pop) || !Array.isArray(g.dest)) fail('grille absente');
  if (g.pop.length !== g.cols * g.rows || g.dest.length !== g.pop.length) fail('grille incohérente');
  if (!Array.isArray(c.offMapStations) || !Array.isArray(c.labels)) fail('gares ou étiquettes absentes');
  return c;
}

export async function loadCity(id: string): Promise<CityData> {
  const res = await fetch(`./cities/${id}/city.json`);
  if (!res.ok) throw new Error(`Ville introuvable : ${id}`);
  return validateCity(await res.json());
}

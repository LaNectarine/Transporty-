import type { CityData, Graph } from '../../src/city/types';

/** Ville jouet : grille de `cols` × `rows` cellules de 250 m, origine (0, 0). */
export function toyCity(over: Partial<CityData> & { cols?: number; rows?: number } = {}): CityData {
  const cols = over.cols ?? 4;
  const rows = over.rows ?? 4;
  const empty: Graph = { nodes: [], edges: [] };
  return {
    id: 'jouet',
    name: 'Jouet',
    provisional: true,
    version: '',
    bounds: { minX: 0, minY: 0, maxX: cols * 250, maxY: rows * 250 },
    buildings: [],
    roads: empty,
    rails: empty,
    water: [],
    parks: [],
    grid: {
      cell: 250, cols, rows, originX: 0, originY: 0,
      pop: new Array(cols * rows).fill(0),
      dest: new Array(cols * rows).fill(0),
    },
    offMapStations: [],
    labels: [],
    ...over,
  };
}

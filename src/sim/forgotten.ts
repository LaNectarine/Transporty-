import type { CityData } from '../city/types';
import { lineCells } from './coverage';
import type { Line } from './types';

export interface ForgottenDistrict {
  name: string;
  x: number;
  y: number;
  /** habitants du quartier */
  pop: number;
  /** ceux qui n'ont aucun arrêt à portée */
  unserved: number;
}

/** au-delà, une case n'appartient à aucun quartier nommé */
const DISTRICT_REACH_M = 1500;
const cellDistricts = new WeakMap<CityData['grid'], Int32Array>();

/** Quartier (étiquette de la carte) le plus proche de chaque case de la grille, ou -1. */
function districtOfCells(city: CityData): Int32Array {
  const g = city.grid;
  let owner = cellDistricts.get(g);
  if (owner) return owner;
  owner = new Int32Array(g.cols * g.rows).fill(-1);
  // un lieu-dit compte pour sa commune, quand elle a son étiquette
  const parent = city.labels.map((l, k) => {
    const town = l.in === undefined ? -1 : city.labels.findIndex((t) => t.name === l.in && t.in === undefined);
    return town < 0 ? k : town;
  });
  for (let i = 0; i < owner.length; i++) {
    const cx = g.originX + ((i % g.cols) + 0.5) * g.cell;
    const cy = g.originY + (Math.floor(i / g.cols) + 0.5) * g.cell;
    let best = DISTRICT_REACH_M;
    city.labels.forEach((l, k) => {
      const d = Math.hypot(l.x - cx, l.y - cy);
      if (d < best) {
        best = d;
        owner![i] = parent[k];
      }
    });
  }
  cellDistricts.set(g, owner);
  return owner;
}

/**
 * Les quartiers que le réseau oublie : ceux où le plus d'habitants n'ont aucun arrêt à portée.
 * Un quartier déjà desservi aux trois quarts, ou presque vide, n'y figure pas.
 */
export function forgottenDistricts(city: CityData, lines: Pick<Line, 'mode' | 'stops'>[], max = 6): ForgottenDistrict[] {
  const owner = districtOfCells(city);
  const covered = new Set<number>();
  for (const line of lines) for (const c of lineCells(city, line)) covered.add(c);
  const pop = city.labels.map(() => 0);
  const unserved = city.labels.map(() => 0);
  city.grid.pop.forEach((p, i) => {
    const k = owner[i];
    if (k < 0 || p <= 0) return;
    pop[k] += p;
    if (!covered.has(i)) unserved[k] += p;
  });
  return city.labels
    .map((l, k) => ({ name: l.name, x: l.x, y: l.y, pop: Math.round(pop[k]), unserved: Math.round(unserved[k]) }))
    .filter((d) => d.unserved >= 500 && d.unserved > d.pop * 0.25)
    .sort((a, b) => b.unserved - a.unserved)
    .slice(0, max);
}

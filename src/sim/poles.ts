import type { CityData } from '../city/types';
import { lineCells } from './coverage';
import type { Line } from './types';

export interface Pole {
  name: string;
  x: number;
  y: number;
  /** part des destinations de la ville rassemblée dans ce pôle, 0–1 */
  share: number;
  /** ses cases de la grille */
  cells: number[];
}

/** rayon d'un pôle : ce qu'un arrêt de tram bien placé met à portée */
const POLE_RADIUS_M = 500;
/** en dessous, ce n'est plus un pôle mais un bout de quartier */
const MIN_SHARE = 0.006;
const cache = new WeakMap<CityData, Pole[]>();

/**
 * Les pôles d'activité de la ville : là où se concentrent emplois, commerces et études.
 * On prend le disque le plus chargé en destinations, on le retire, et on recommence.
 */
export function activityPoles(city: CityData, max = 14): Pole[] {
  const cached = cache.get(city);
  if (cached) return cached.slice(0, max);
  const g = city.grid;
  const left = Array.from(g.dest);
  const reach = Math.ceil(POLE_RADIUS_M / g.cell);
  const disc = (c: number, r: number) => {
    const cells: number[] = [];
    for (let dr = -reach; dr <= reach; dr++) {
      for (let dc = -reach; dc <= reach; dc++) {
        const rr = r + dr;
        const cc = c + dc;
        if (rr < 0 || rr >= g.rows || cc < 0 || cc >= g.cols) continue;
        if (Math.hypot(dr, dc) * g.cell <= POLE_RADIUS_M) cells.push(rr * g.cols + cc);
      }
    }
    return cells;
  };
  const poles: Pole[] = [];
  const places = (city.places ?? []).filter((p) => p.kind !== 'ecole');
  while (poles.length < 24) {
    let best = -1;
    let bestSum = 0;
    for (let i = 0; i < left.length; i++) {
      if (left[i] <= 0) continue;
      let sum = 0;
      for (const k of disc(i % g.cols, Math.floor(i / g.cols))) sum += left[k];
      if (sum > bestSum) [best, bestSum] = [i, sum];
    }
    if (best < 0 || bestSum < MIN_SHARE) break;
    const cells = disc(best % g.cols, Math.floor(best / g.cols)).filter((k) => left[k] > 0);
    let x = 0;
    let y = 0;
    for (const k of cells) {
      x += (g.originX + ((k % g.cols) + 0.5) * g.cell) * left[k];
      y += (g.originY + (Math.floor(k / g.cols) + 0.5) * g.cell) * left[k];
      left[k] = 0;
    }
    x /= bestSum;
    y /= bestSum;
    const nearest = <T extends { x: number; y: number }>(list: T[]) =>
      list.reduce<T | undefined>((a, b) => (!a || Math.hypot(b.x - x, b.y - y) < Math.hypot(a.x - x, a.y - y) ? b : a), undefined);
    const place = nearest(places);
    const label = nearest(city.labels);
    let name = place && Math.hypot(place.x - x, place.y - y) <= 600 ? place.name : label ? `Pôle d’activités · ${label.name}` : 'Pôle d’activités';
    // deux pôles du même quartier : le second dit de quel côté du premier il se trouve
    const twin = poles.find((p) => p.name === name);
    if (twin) {
      const [dx, dy] = [x - twin.x, y - twin.y];
      name = `${name} ${Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'est' : 'ouest') : dy > 0 ? 'nord' : 'sud'}`;
    }
    if (poles.some((p) => p.name === name)) name = `${name} (${poles.length + 1})`;
    poles.push({ name, x, y, share: bestSum, cells });
  }
  cache.set(city, poles);
  return poles.slice(0, max);
}

/** Part des destinations d'un pôle à portée d'un arrêt du réseau, 0–1. */
export function poleService(city: CityData, pole: Pole, covered: Set<number>): number {
  let served = 0;
  for (const k of pole.cells) if (covered.has(k)) served += city.grid.dest[k];
  return pole.share > 0 ? served / pole.share : 0;
}

export function coveredCells(city: CityData, lines: Pick<Line, 'mode' | 'stops'>[]): Set<number> {
  const covered = new Set<number>();
  for (const line of lines) for (const c of lineCells(city, line)) covered.add(c);
  return covered;
}

/** Les pôles que cette ligne ne dessert pas (ou à peine) mais qui sont à sa portée : les plus gros d'abord. */
export function polesWithinReach(city: CityData, line: Pick<Line, 'mode' | 'stops'>, withinM = 2000): { pole: Pole; distM: number }[] {
  const own = lineCells(city, line);
  return activityPoles(city)
    .filter((pole) => poleService(city, pole, own) < 0.34)
    .map((pole) => ({ pole, distM: Math.min(...line.stops.map((s) => Math.hypot(s.x - pole.x, s.y - pole.y))) }))
    .filter((p) => p.distM <= withinM)
    .sort((a, b) => b.pole.share - a.pole.share);
}

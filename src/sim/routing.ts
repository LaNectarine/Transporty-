import type { CityData, Pt, RoadClass } from '../city/types';
import { buildNavGraph, type EdgeFilter } from './graph';
import { BALANCE } from './balance';
import { createSeaNav } from './sea';
import type { Mode, Stop } from './types';

/** Distance maximale d'aimantation d'un embarcadère au rivage, en mètres. */
export const PIER_DIST = 300;

/** Distance maximale d'aimantation d'un arrêt à une rue ou une voie, en mètres. */
export const SNAP_DIST = 150;

export interface Router {
  /** Position d'arrêt valide la plus proche, ou null s'il n'y en a pas à portée. */
  snap(mode: Mode, p: Pt): Stop | null;
  segment(mode: Mode, a: Stop, b: Stop): Pt[] | null;
  route(mode: Mode, stops: Stop[]): { path: Pt[]; lengthM: number } | null;
}

const TRAM_CLASSES: RoadClass[] = ['tertiary', 'secondary', 'primary'];
const busFilter: EdgeFilter = (cls) => cls !== 'motorway';
const tramFilter: EdgeFilter = (cls) => cls !== undefined && TRAM_CLASSES.includes(cls);

export function pathLength(path: Pt[]): number {
  let total = 0;
  for (let i = 1; i < path.length; i++) total += Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]);
  return total;
}

export function createRouter(city: CityData): Router {
  const roads = buildNavGraph(city.roads);
  const rails = buildNavGraph(city.rails);
  const sea = createSeaNav(city.sea);
  const network = (mode: Mode) =>
    mode === 'rer' ? { graph: rails, filter: undefined } : { graph: roads, filter: mode === 'tram' ? tramFilter : busFilter };
  const inBounds = (p: Pt) =>
    p[0] >= city.bounds.minX && p[0] <= city.bounds.maxX && p[1] >= city.bounds.minY && p[1] <= city.bounds.maxY;

  const segment = (mode: Mode, a: Stop, b: Stop): Pt[] | null => {
    if (mode === 'metro') return [[a.x, a.y], [b.x, b.y]];
    if (mode === 'boat') return sea?.path([a.x, a.y], [b.x, b.y]) ?? null;
    const { graph, filter } = network(mode);
    const na = graph.nearest([a.x, a.y], 1, filter);
    const nb = graph.nearest([b.x, b.y], 1, filter);
    if (!na || !nb) return null;
    return graph.path(na.node, nb.node, filter);
  };

  return {
    snap(mode, p) {
      if (!inBounds(p)) return null;
      if (mode === 'metro') {
        // le métro se pose où l'on veut, mais il s'aimante sur les lieux importants tout proches
        let best: Stop | null = null;
        let bestD = BALANCE.metroMagnetM;
        for (const place of city.places ?? []) {
          const d = Math.hypot(place.x - p[0], place.y - p[1]);
          if (d <= bestD) {
            bestD = d;
            best = { x: place.x, y: place.y };
          }
        }
        return best ?? { x: p[0], y: p[1] };
      }
      if (mode === 'boat') {
        const pier = sea?.pier(p, PIER_DIST);
        return pier ? { x: pier[0], y: pier[1] } : null;
      }
      const { graph, filter } = network(mode);
      const hit = graph.nearest(p, SNAP_DIST, filter);
      return hit ? { x: hit.pt[0], y: hit.pt[1] } : null;
    },
    segment,
    route(mode, stops) {
      if (stops.length < 2) return null;
      const path: Pt[] = [[stops[0].x, stops[0].y]];
      for (let i = 1; i < stops.length; i++) {
        const seg = segment(mode, stops[i - 1], stops[i]);
        if (!seg) return null;
        path.push(...seg.slice(1));
      }
      return { path, lengthM: pathLength(path) };
    },
  };
}

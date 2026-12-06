import type { CityData, Pt } from '../city/types';
import { BALANCE } from './balance';
import { lineCells } from './coverage';
import type { Line, Mode } from './types';

/** Ce que l'on mesure d'un réseau pour le comparer à un autre. */
export interface NetworkMeasure {
  /** part des habitants à portée d'un arrêt, 0–1 */
  served: number;
  /** part des destinations à portée d'un arrêt, 0–1 */
  dest: number;
  /** quartiers (étiquettes de la carte) à portée d'un arrêt */
  districts: number;
  /** kilomètres de voies ferrées : tram, métro et RER */
  railKm: number;
}

export type RoundId = keyof NetworkMeasure;

export interface Round {
  id: RoundId;
  label: string;
  badge: string;
  you: number;
  rival: number;
  /** valeur pleine échelle de la jauge */
  max: number;
  won: boolean;
}

const ROUNDS: { id: RoundId; label: string; badge: string }[] = [
  { id: 'served', label: 'Habitants desservis', badge: 'Proche des gens' },
  { id: 'dest', label: 'Destinations à portée', badge: 'Toute la ville à portée' },
  { id: 'districts', label: 'Quartiers reliés', badge: 'Aucun quartier oublié' },
  { id: 'railKm', label: 'Kilomètres de rails', badge: 'Roi du rail' },
];

type Shape = Pick<Line, 'mode' | 'stops'> & { lengthM: number };


/** Arrêts supposés, posés à intervalle régulier le long d'un tracé dont on ne connaît pas les arrêts. */
function sampleStops(path: Pt[], gap: number): { x: number; y: number }[] {
  if (path.length === 0) return [];
  const stops = [{ x: path[0][0], y: path[0][1] }];
  let left = gap;
  for (let i = 1; i < path.length; i++) {
    const [ax, ay] = path[i - 1];
    const [bx, by] = path[i];
    const seg = Math.hypot(bx - ax, by - ay);
    let done = 0;
    while (seg - done >= left) {
      done += left;
      stops.push({ x: ax + ((bx - ax) * done) / seg, y: ay + ((by - ay) * done) / seg });
      left = gap;
    }
    left -= seg - done;
  }
  const last = path[path.length - 1];
  stops.push({ x: last[0], y: last[1] });
  return stops;
}

export function measure(city: CityData, lines: Shape[]): NetworkMeasure {
  const g = city.grid;
  const cells = new Set<number>();
  let railKm = 0;
  for (const l of lines) {
    for (const c of lineCells(city, l)) cells.add(c);
    if (l.mode !== 'bus' && l.mode !== 'boat') railKm += l.lengthM / 1000;
  }
  let pop = 0;
  let dest = 0;
  for (const c of cells) {
    pop += g.pop[c];
    dest += g.dest[c];
  }
  const totalPop = g.pop.reduce((s, v) => s + v, 0);
  const totalDest = g.dest.reduce((s, v) => s + v, 0);
  const districts = city.labels.filter((q) =>
    lines.some((l) => l.stops.some((s) => Math.hypot(s.x - q.x, s.y - q.y) <= BALANCE.duel.districtRadiusM)),
  ).length;
  return {
    served: totalPop > 0 ? pop / totalPop : 0,
    dest: totalDest > 0 ? dest / totalDest : 0,
    districts,
    railKm,
  };
}

const rivals = new WeakMap<CityData, NetworkMeasure | null>();

/** À appeler quand la population de la ville change : la mesure du réseau réel est à refaire. */
export const forgetRival = (city: CityData): void => void rivals.delete(city);

/** Mesure du réseau réel de la ville, ou null quand la carte n'en contient pas. */
export function rivalMeasure(city: CityData): NetworkMeasure | null {
  if (rivals.has(city)) return rivals.get(city)!;
  let result: NetworkMeasure | null = null;
  if (city.transit?.length) {
    const shapes: Shape[] = [];
    const known = city.transitStops ?? [];
    for (const mode of ['tram', 'bus'] as const) {
      const stops = known.filter((k) => k.mode === mode);
      if (stops.length > 0) shapes.push({ mode, stops, lengthM: 0 });
    }
    for (const t of known.length > 0 ? [] : city.transit) {
      const mode: Mode = t.mode;
      // plusieurs lignes partagent les mêmes rails : on ne compte les voies qu'une fois, plus bas
      for (const path of t.paths) {
        shapes.push({ mode, stops: sampleStops(path, BALANCE.duel.stopGapM[mode]), lengthM: 0 });
      }
    }
    result = measure(city, shapes);
    result.railKm = sharedLengthKm(city.transit.filter((t) => t.mode === 'tram').flatMap((t) => t.paths));
  }
  rivals.set(city, result);
  return result;
}

/** Longueur de tracés qui se superposent en partie, chaque tronçon compté une seule fois (grille de 40 m). */
function sharedLengthKm(paths: Pt[][]): number {
  const STEP = 20;
  const CELL = 40;
  const seen = new Set<string>();
  let km = 0;
  for (const path of paths) {
    const own = new Set<string>();
    for (let i = 1; i < path.length; i++) {
      const [ax, ay] = path[i - 1];
      const [bx, by] = path[i];
      const seg = Math.hypot(bx - ax, by - ay);
      const n = Math.max(1, Math.round(seg / STEP));
      for (let k = 0; k < n; k++) {
        const t = (k + 0.5) / n;
        const key = `${Math.floor((ax + (bx - ax) * t) / CELL)},${Math.floor((ay + (by - ay) * t) / CELL)}`;
        own.add(key);
        if (!seen.has(key)) km += seg / n / 1000;
      }
    }
    for (const key of own) seen.add(key);
  }
  return km;
}

/** Les manches du duel entre le réseau du joueur et le réseau réel ; vide sans réseau réel. */
export function duel(city: CityData, lines: Line[]): Round[] {
  const rival = rivalMeasure(city);
  if (!rival) return [];
  const you = measure(city, lines);
  // une manche où le réseau réel n'a rien (pas de rails, par exemple) ne se joue pas
  return ROUNDS.filter((r) => rival[r.id] > 0).map((r) => {
    const max = r.id === 'districts' ? city.labels.length : r.id === 'railKm' ? Math.max(you.railKm, rival.railKm) * 1.1 : 1;
    return { ...r, you: you[r.id], rival: rival[r.id], max, won: you[r.id] > rival[r.id] };
  });
}


import type { CityData } from '../city/types';
import { BALANCE } from './balance';
import type { Router } from './routing';
import type { Line, Mode } from './types';

/** Un lieu que les habitants peuvent vouloir relier : quartier ou lieu connu. */
export interface RequestPoint {
  name: string;
  x: number;
  y: number;
  /** nature du lieu, pour savoir qui demande ; absent pour un quartier */
  kind?: string;
}

/**
 * Souhait des habitants. `link` : pouvoir aller de a à b, correspondances comprises.
 * `direct` : une ligne du mode demandé qui dessert a et b. `rer` : un RER jusqu'à la gare hors carte b.
 */
export interface Request {
  id: number;
  kind: 'link' | 'direct' | 'rer';
  mode?: Mode;
  a?: RequestPoint;
  b: RequestPoint;
  reward: number;
}

export interface RequestsState {
  active: Request[];
  done: number;
  nextId: number;
  /** mois à partir duquel une nouvelle demande peut arriver */
  nextAt: number;
  seed: number;
}

export function newRequestsState(seed = Math.floor(Math.random() * 2 ** 31)): RequestsState {
  return { active: [], done: 0, nextId: 1, nextAt: BALANCE.requests.firstMonth, seed };
}

export function requestPoints(city: CityData): RequestPoint[] {
  return [...(city.places ?? []), ...city.labels.map((l) => ({ name: l.name, x: l.x, y: l.y }))];
}

const serves = (line: Line, p: RequestPoint) => {
  const r = BALANCE.modes[line.mode].radius;
  return line.stops.some((s) => Math.hypot(s.x - p.x, s.y - p.y) <= r);
};

const transfer = (a: Line, b: Line) =>
  a.stops.some((s) => b.stops.some((t) => Math.hypot(s.x - t.x, s.y - t.y) <= BALANCE.transferDistM));

export function isSatisfied(lines: Line[], req: Request): boolean {
  if (req.kind === 'rer') {
    return lines.some(
      (l) => l.mode === 'rer' && l.stops.some((s) => Math.hypot(s.x - req.b.x, s.y - req.b.y) <= BALANCE.offMapLinkDistM),
    );
  }
  const a = req.a!;
  if (req.kind === 'direct') return lines.some((l) => l.mode === req.mode && serves(l, a) && serves(l, req.b));
  // de proche en proche, par les correspondances
  const reached = new Set(lines.filter((l) => serves(l, a)));
  const queue = [...reached];
  while (queue.length) {
    const line = queue.pop()!;
    if (serves(line, req.b)) return true;
    for (const other of lines) {
      if (!reached.has(other) && transfer(line, other)) {
        reached.add(other);
        queue.push(other);
      }
    }
  }
  return false;
}

export function requestReward(kind: Request['kind'], mode: Mode, distM: number): number {
  const r = BALANCE.requests.reward;
  if (kind === 'rer') return r.rer;
  const [base, perM] = kind === 'direct' && mode !== 'bus' ? r[mode as 'tram' | 'metro'] : r.link;
  return Math.round((base + perM * distM) / 1000) * 1000;
}

/** Générateur pseudo-aléatoire reproductible : renvoie la valeur et la graine suivante. */
function next(seed: number): [number, number] {
  const s = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff;
  return [s / 0x80000000, s];
}

/**
 * Propose une nouvelle demande qui n'est ni déjà satisfaite ni déjà en cours, ou null s'il n'y en a pas.
 * Fait avancer la graine de `state`.
 */
export function generateRequest(
  city: CityData,
  router: Router,
  lines: Line[],
  unlocked: Mode[],
  state: RequestsState,
): Request | null {
  const rnd = () => {
    const [v, s] = next(state.seed);
    state.seed = s;
    return v;
  };
  const pick = <T>(list: T[]): T => list[Math.floor(rnd() * list.length)];
  const fresh = (req: Request) =>
    !isSatisfied(lines, req) &&
    !state.active.some((o) => o.kind === req.kind && o.mode === req.mode && o.a?.name === req.a?.name && o.b.name === req.b.name);
  const id = state.nextId;

  // de temps en temps, une envie d'ailleurs
  if (unlocked.includes('rer') && rnd() < BALANCE.requests.rerChance) {
    const stations = city.offMapStations
      .map((s): Request => ({ id, kind: 'rer', mode: 'rer', b: { name: s.name, x: s.x, y: s.y }, reward: requestReward('rer', 'rer', 0) }))
      .filter(fresh);
    if (stations.length) return pick(stations);
  }

  const points = requestPoints(city);
  if (points.length < 2) return null;
  const heavy = unlocked.filter((m) => m === 'tram' || m === 'metro');
  const { minDistM, maxDistM } = BALANCE.requests;
  for (let attempt = 0; attempt < 60; attempt++) {
    const a = pick(points);
    const b = pick(points);
    const dist = Math.hypot(a.x - b.x, a.y - b.y);
    if (a === b || a.name === b.name || dist < minDistM || dist > maxDistM) continue;
    const direct = heavy.length > 0 && rnd() < BALANCE.requests.directChance;
    const mode: Mode = direct ? pick(heavy) : 'bus';
    // les deux lieux doivent pouvoir recevoir un arrêt
    if (!router.snap(mode, [a.x, a.y]) || !router.snap(mode, [b.x, b.y])) continue;
    const req: Request = direct
      ? { id, kind: 'direct', mode, a, b, reward: requestReward('direct', mode, dist) }
      : { id, kind: 'link', a, b, reward: requestReward('link', 'bus', dist) };
    if (fresh(req)) return req;
  }
  return null;
}

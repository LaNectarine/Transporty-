import type { CityData } from '../city/types';
import { BALANCE } from './balance';
import { lineCells } from './coverage';
import type { Router } from './routing';
import type { StoryState } from './stories';
import { idealMinutes, travelMinutes } from './travel';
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
 * Souhait des habitants. `link` : pouvoir aller du quartier a au pôle d'activité b, correspondances comprises.
 * `direct` : une ligne du mode demandé qui dessert a et b. `rer` : un RER jusqu'à la gare hors carte b.
 * `serve` : amener un arrêt aux habitants du quartier b, encore sans transport.
 * `time` : défi de trajet, aller de a à b en `minutes` au plus, attente et correspondances comprises.
 */
export interface Request {
  id: number;
  kind: 'link' | 'direct' | 'rer' | 'serve' | 'time';
  /** temps à tenir, pour un défi `time` */
  minutes?: number;
  /** étape d'une histoire d'habitant : qui demande, et son récit */
  story?: { key: string; who: string; role: string; avatar: string; step: number; of: number; text: string };
  /** habitants qui attendent, pour une demande `serve` */
  pop?: number;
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
  /** histoire d'habitant en cours */
  story?: StoryState;
  /** mois à partir duquel une nouvelle histoire peut commencer */
  storyAt?: number;
  /** histoires menées au bout */
  stories?: string[];
  /** défis de trajet réussis */
  timed?: number;
}

export function newRequestsState(seed = Math.floor(Math.random() * 2 ** 31)): RequestsState {
  return { active: [], done: 0, nextId: 1, nextAt: BALANCE.requests.firstMonth, seed };
}

const hubCache = new WeakMap<CityData, RequestPoint[]>();

/**
 * Pôles d'activité de la ville : ses lieux connus, complétés par les zones où se concentrent
 * les destinations (emplois, commerces, études) et qui n'ont pas de lieu connu à proximité.
 */
export function activityHubs(city: CityData): RequestPoint[] {
  const cached = hubCache.get(city);
  if (cached) return cached;
  const hubs: RequestPoint[] = [...(city.places ?? [])];
  const g = city.grid;
  const zones: { x: number; y: number; dest: number }[] = [];
  for (let r = 0; r < g.rows; r++) {
    for (let c = 0; c < g.cols; c++) {
      let dest = 0;
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          const rr = r + dr;
          const cc = c + dc;
          if (rr >= 0 && rr < g.rows && cc >= 0 && cc < g.cols) dest += g.dest[rr * g.cols + cc];
        }
      }
      if (dest > 0) zones.push({ x: g.originX + (c + 0.5) * g.cell, y: g.originY + (r + 0.5) * g.cell, dest });
    }
  }
  zones.sort((a, b) => b.dest - a.dest);
  let added = 0;
  for (const z of zones) {
    if (added >= BALANCE.requests.activityZones) break;
    if (hubs.some((h) => Math.hypot(h.x - z.x, h.y - z.y) < 900)) continue;
    let near = city.labels[0];
    for (const l of city.labels) {
      if (!near || Math.hypot(l.x - z.x, l.y - z.y) < Math.hypot(near.x - z.x, near.y - z.y)) near = l;
    }
    const name = near ? `Zone d'activités · ${near.name}` : "Zone d'activités";
    if (hubs.some((h) => h.name === name)) continue;
    hubs.push({ name, x: z.x, y: z.y, kind: 'activites' });
    added++;
  }
  hubCache.set(city, hubs);
  return hubs;
}

/** Les pôles tels qu'on les tire au sort : collèges et lycées, nombreux, pèsent trois fois moins que les grands lieux. */
function weightedHubs(city: CityData): RequestPoint[] {
  return activityHubs(city).flatMap((h) => (h.kind === 'ecole' ? [h] : [h, h, h]));
}

/** Habitants dans un rayon de `BALANCE.requests.serveRadiusM` autour d'un point, et part déjà desservie. */
export function residentsAround(city: CityData, lines: Line[], p: { x: number; y: number }): { pop: number; served: number } {
  const g = city.grid;
  const radius = BALANCE.requests.serveRadiusM;
  const covered = new Set<number>();
  for (const l of lines) for (const c of lineCells(city, l)) covered.add(c);
  let pop = 0;
  let servedPop = 0;
  for (let r = 0; r < g.rows; r++) {
    for (let c = 0; c < g.cols; c++) {
      const cx = g.originX + (c + 0.5) * g.cell;
      const cy = g.originY + (r + 0.5) * g.cell;
      if (Math.hypot(cx - p.x, cy - p.y) > radius) continue;
      const i = r * g.cols + c;
      pop += g.pop[i];
      if (covered.has(i)) servedPop += g.pop[i];
    }
  }
  return { pop, served: pop > 0 ? servedPop / pop : 1 };
}

const serves = (line: Line, p: RequestPoint) => {
  const r = BALANCE.modes[line.mode].radius;
  return line.stops.some((s) => Math.hypot(s.x - p.x, s.y - p.y) <= r);
};

const transfer = (a: Line, b: Line) =>
  a.stops.some((s) => b.stops.some((t) => Math.hypot(s.x - t.x, s.y - t.y) <= BALANCE.transferDistM));

/** `city` n'est nécessaire que pour les demandes `serve`. */
export function isSatisfied(lines: Line[], req: Request, city?: CityData): boolean {
  if (req.kind === 'serve') return !!city && residentsAround(city, lines, req.b).served >= BALANCE.requests.serveGoal;
  if (req.kind === 'rer') {
    return lines.some(
      (l) => l.mode === 'rer' && l.stops.some((s) => Math.hypot(s.x - req.b.x, s.y - req.b.y) <= BALANCE.offMapLinkDistM),
    );
  }
  const a = req.a!;
  if (req.kind === 'time') {
    const t = travelMinutes(lines, a, req.b);
    return t !== null && t <= (req.minutes ?? 0);
  }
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

/**
 * Temps demandé pour un défi de trajet : tenable par une ligne assez directe du meilleur mode débloqué,
 * mais pas par un bus qui flâne ni par une chaîne de correspondances.
 */
export function timeGoal(unlocked: Mode[], distM: number): number {
  const best: Mode = unlocked.includes('metro') ? 'metro' : unlocked.includes('tram') ? 'tram' : 'bus';
  const bus = idealMinutes('bus', distM);
  if (best === 'bus') return Math.ceil(bus * 1.15 + 1);
  return Math.ceil(Math.min(bus * 0.9, idealMinutes(best, distM) * 1.3 + 2));
}

export function requestReward(kind: Request['kind'], mode: Mode, distM: number): number {
  const r = BALANCE.requests.reward;
  if (kind === 'rer') return r.rer;
  const [base, perM] = (kind === 'direct' || kind === 'time') && mode !== 'bus' ? r[mode as 'tram' | 'metro'] : r.link;
  return Math.round((base + perM * distM) / 1000) * 1000;
}

/** Générateur pseudo-aléatoire reproductible : renvoie la valeur et la graine suivante. */
export function next(seed: number): [number, number] {
  // mulberry32 : bien mélangé même pour des graines voisines
  const state = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(state ^ (state >>> 15), 1 | state);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return [((t ^ (t >>> 14)) >>> 0) / 4294967296, state & 0x7fffffff];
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
    !isSatisfied(lines, req, city) &&
    !state.active.some((o) => o.kind === req.kind && o.mode === req.mode && o.a?.name === req.a?.name && o.b.name === req.b.name);
  const id = state.nextId;

  // de temps en temps, une envie d'ailleurs
  if (unlocked.includes('rer') && rnd() < BALANCE.requests.rerChance) {
    const stations = city.offMapStations
      .map((s): Request => ({ id, kind: 'rer', mode: 'rer', b: { name: s.name, x: s.x, y: s.y }, reward: requestReward('rer', 'rer', 0) }))
      .filter(fresh);
    if (stations.length) return pick(stations);
  }

  const quartiers: RequestPoint[] = city.labels.map((l) => ({ name: l.name, x: l.x, y: l.y }));

  // des habitants encore sans transport
  const waiting = () => {
    const list: Request[] = [];
    for (const q of quartiers) {
      const { pop, served } = residentsAround(city, lines, q);
      if (pop < BALANCE.requests.serveMinPop || served > BALANCE.requests.serveMaxServed) continue;
      const [base, perResident] = BALANCE.requests.reward.serve;
      const req: Request = {
        id, kind: 'serve', b: q, pop: Math.round(pop / 100) * 100,
        reward: Math.round((base + perResident * pop) / 1000) * 1000,
      };
      if (router.snap('bus', [q.x, q.y]) && fresh(req)) list.push(req);
    }
    return list.length ? pick(list) : null;
  };

  // un quartier qui veut rejoindre un pôle d'activité
  const towardsHub = () => {
    const hubs = weightedHubs(city);
    if (quartiers.length === 0 || hubs.length === 0) return null;
    const heavy = unlocked.filter((m) => m === 'tram' || m === 'metro');
    const { minDistM, maxDistM } = BALANCE.requests;
    for (let attempt = 0; attempt < 60; attempt++) {
      const a = pick(quartiers);
      const b = pick(hubs);
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      if (a.name === b.name || dist < minDistM || dist > maxDistM) continue;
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
  };

  // un défi de trajet : le même genre de liaison, mais montre en main
  const againstTheClock = () => {
    const hubs = weightedHubs(city);
    if (quartiers.length === 0 || hubs.length === 0) return null;
    const best: Mode = unlocked.includes('metro') ? 'metro' : unlocked.includes('tram') ? 'tram' : 'bus';
    const { minDistM, maxDistM } = BALANCE.requests;
    for (let attempt = 0; attempt < 60; attempt++) {
      const a = pick(quartiers);
      const b = pick(hubs);
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      if (a.name === b.name || dist < minDistM || dist > maxDistM) continue;
      if (!router.snap('bus', [a.x, a.y]) || !router.snap('bus', [b.x, b.y])) continue;
      const bonus = best === 'bus' ? Math.round((requestReward('link', 'bus', dist) * 1.5) / 1000) * 1000 : requestReward('time', best, dist);
      const req: Request = { id, kind: 'time', a, b, minutes: timeGoal(unlocked, dist), reward: bonus };
      if (fresh(req)) return req;
    }
    return null;
  };
  if (rnd() < BALANCE.requests.timeChance) {
    const challenge = againstTheClock();
    if (challenge) return challenge;
  }

  return rnd() < BALANCE.requests.serveChance ? (waiting() ?? towardsHub()) : (towardsHub() ?? waiting());
}

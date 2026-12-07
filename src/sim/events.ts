import type { CityData } from '../city/types';
import { BALANCE } from './balance';
import type { Line } from './types';

/** Un événement en ville : annoncé à l'avance, il attire du monde vers un lieu pendant un ou deux mois. */
export interface CityEvent {
  id: number;
  title: string;
  place: { name: string; x: number; y: number };
  /** premier mois de l'événement, et premier mois après lui */
  start: number;
  end: number;
  reward: number;
  /** la prime a été versée */
  paid: boolean;
}

export interface EventsState {
  current: CityEvent | null;
  /** mois à partir duquel un nouvel événement peut être annoncé */
  nextAt: number;
  nextId: number;
  seed: number;
  done: number;
}

export function newEventsState(seed = Math.floor(Math.random() * 2 ** 31)): EventsState {
  return { current: null, nextAt: BALANCE.events.firstMonth, nextId: 1, seed, done: 0 };
}

/** Par type de lieu : titre, mois de l'année où il peut commencer (0 = janvier), durée en mois. */
const CATALOGUE: Record<string, [title: string, months: number[], length: number][]> = {
  stade: [['Soirs de match', [0, 1, 2, 3, 4, 8, 9, 10, 11], 2], ['Grand concert', [5, 6], 1]],
  culture: [['Festival de musique', [6], 1], ['Saison des spectacles', [9, 10, 0, 1], 2]],
  centre: [['Marché de Noël', [11], 1], ['Fête de la musique', [5], 1], ['Grande braderie', [8], 1]],
  loisirs: [['Fête des jardins', [3, 4], 1], ['Journées du patrimoine', [8], 1], ['Pique-nique géant', [5, 6], 1]],
  plage: [['Feu d’artifice du 14 juillet', [6], 1], ['Grandes vacances', [6, 7], 2], ['Fête de la mer', [5], 1]],
  commerce: [['Grandes soldes', [0, 6], 1], ['Courses de Noël', [11], 1]],
  campus: [['Rentrée universitaire', [8], 2], ['Journées portes ouvertes', [1, 2], 1]],
  gare: [['Grands départs en vacances', [6, 7], 1], ['Retours de fêtes', [0], 1]],
  mairie: [['Forum des associations', [8], 1]],
};

function next(seed: number): [number, number] {
  const state = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(state ^ (state >>> 15), 1 | state);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return [((t ^ (t >>> 14)) >>> 0) / 4294967296, state & 0x7fffffff];
}

/** La prime grandit doucement avec les années, pour rester intéressante. */
export function eventReward(month: number): number {
  return Math.round(BALANCE.events.reward * (1 + Math.floor(month / 12) * 0.25));
}

/**
 * Annonce le prochain événement : le premier créneau, à partir du délai d'annonce, où un lieu
 * de la ville a quelque chose au calendrier. Null si la ville n'a aucun lieu connu.
 */
export function scheduleEvent(city: CityData, state: EventsState, month: number): CityEvent | null {
  const e = BALANCE.events;
  for (let lead = e.announceMonths; lead < e.announceMonths + 6; lead++) {
    const start = month + lead;
    const options: { title: string; length: number; place: { name: string; x: number; y: number } }[] = [];
    for (const p of city.places ?? []) {
      for (const [title, months, length] of CATALOGUE[p.kind] ?? []) {
        if (months.includes(start % 12)) options.push({ title, length, place: { name: p.name, x: p.x, y: p.y } });
      }
    }
    if (options.length === 0) continue;
    const [r, seed] = next(state.seed);
    state.seed = seed;
    const o = options[Math.min(options.length - 1, Math.floor(r * options.length))];
    return { id: state.nextId, title: o.title, place: o.place, start, end: start + o.length, reward: eventReward(start), paid: false };
  }
  return null;
}

export function servesEvent(lines: Line[], ev: CityEvent): boolean {
  const r = BALANCE.events.radiusM;
  return lines.some((l) => l.stops.some((s) => Math.hypot(s.x - ev.place.x, s.y - ev.place.y) <= r));
}

export const eventActive = (ev: CityEvent | null, month: number): ev is CityEvent => !!ev && month >= ev.start && month < ev.end;

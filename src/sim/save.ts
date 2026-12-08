import type { GameState } from './game';
import { MODES } from './types';

export const SAVE_VERSION = 1;

export interface Storage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

const key = (cityId: string) => `transporty.save.${cityId}`;

export function saveGame(storage: Storage, state: GameState): void {
  try {
    storage.setItem(key(state.cityId), JSON.stringify({ version: SAVE_VERSION, state }));
  } catch {
    // stockage plein ou indisponible : la partie continue, simplement sans sauvegarde
  }
}

function isState(s: unknown): s is GameState {
  const st = s as GameState;
  return (
    !!st &&
    typeof st === 'object' &&
    typeof st.cityId === 'string' &&
    typeof st.cityVersion === 'string' &&
    Number.isFinite(st.money) &&
    Number.isInteger(st.month) &&
    Number.isFinite(st.monthProgress) &&
    [0, 1, 3].includes(st.speed) &&
    Number.isInteger(st.nextLineId) &&
    !!st.lineCounts &&
    MODES.every((m) => Number.isInteger(st.lineCounts[m])) &&
    Array.isArray(st.unlocked) &&
    st.unlocked.every((m) => MODES.includes(m)) &&
    Array.isArray(st.milestonesReached) &&
    (st.goals === undefined ||
      (!!st.goals &&
        Number.isInteger(st.goals.tier) &&
        Number.isInteger(st.goals.nextAt) &&
        Number.isInteger(st.goals.seed) &&
        Array.isArray(st.goals.perks) &&
        !!st.goals.climate &&
        Number.isFinite(st.goals.climate.targetKg))) &&
    (st.requests === undefined ||
      (!!st.requests &&
        Number.isInteger(st.requests.done) &&
        Number.isInteger(st.requests.nextId) &&
        Number.isInteger(st.requests.nextAt) &&
        Number.isInteger(st.requests.seed) &&
        Array.isArray(st.requests.active) &&
        st.requests.active.every(
          (q) =>
            !!q &&
            Number.isInteger(q.id) &&
            ['link', 'direct', 'rer', 'serve', 'time'].includes(q.kind) &&
            Number.isFinite(q.reward) &&
            !!q.b &&
            typeof q.b.name === 'string' &&
            Number.isFinite(q.b.x) &&
            Number.isFinite(q.b.y) &&
            (q.kind === 'rer' || q.kind === 'serve' || (!!q.a && typeof q.a.name === 'string' && Number.isFinite(q.a.x) && Number.isFinite(q.a.y))) &&
            (q.kind !== 'direct' || MODES.includes(q.mode!)) &&
            (q.kind !== 'time' || Number.isFinite(q.minutes)),
        ))) &&
    (st.co2 === undefined || (Number.isFinite(st.co2) && st.co2 >= 0)) &&
    (st.history === undefined ||
      (!!st.history && typeof st.history === 'object' &&
        Object.values(st.history).every((h) => Array.isArray(h) && h.every((m) => Array.isArray(m) && m.length === 2 && m.every((v) => Number.isFinite(v)))))) &&
    (st.parkings === undefined || (Array.isArray(st.parkings) && st.parkings.every((p) => !!p && Number.isFinite(p.x) && Number.isFinite(p.y)))) &&
    (st.duel === undefined || (Array.isArray(st.duel) && st.duel.every((d) => typeof d === 'string'))) &&
    (st.achievements === undefined || (Array.isArray(st.achievements) && st.achievements.every((a) => typeof a === 'string'))) &&
    (st.tally === undefined || (!!st.tally && Object.values(st.tally).every((v) => Number.isInteger(v)))) &&
    (st.growth === undefined ||
      (!!st.growth && typeof st.growth === 'object' && Object.values(st.growth).every((v) => Number.isFinite(v)))) &&
    (st.events === undefined ||
      (!!st.events &&
        Number.isInteger(st.events.nextAt) &&
        Number.isInteger(st.events.nextId) &&
        Number.isInteger(st.events.seed) &&
        (st.events.current === null ||
          (!!st.events.current &&
            typeof st.events.current.title === 'string' &&
            !!st.events.current.place &&
            Number.isFinite(st.events.current.place.x) &&
            Number.isFinite(st.events.current.place.y) &&
            Number.isInteger(st.events.current.start) &&
            Number.isInteger(st.events.current.end) &&
            Number.isFinite(st.events.current.reward))))) &&
    (st.free === undefined ||
      (!!st.free &&
        typeof st.free.offered === 'boolean' &&
        typeof st.free.on === 'boolean' &&
        typeof st.free.done === 'boolean' &&
        Number.isInteger(st.free.months))) &&
    Array.isArray(st.lines) &&
    st.lines.every(
      (l) =>
        !!l &&
        Number.isInteger(l.id) &&
        typeof l.name === 'string' &&
        typeof l.color === 'string' &&
        MODES.includes(l.mode) &&
        Number.isInteger(l.vehicles) &&
        (l.upgrades === undefined || (Array.isArray(l.upgrades) && l.upgrades.every((u) => ['lane', 'long', 'night', 'comfort'].includes(u)))) &&
        l.vehicles >= 1 &&
        Number.isFinite(l.lengthM) &&
        Array.isArray(l.stops) &&
        l.stops.length >= 2 &&
        l.stops.every((p) => !!p && Number.isFinite(p.x) && Number.isFinite(p.y)) &&
        Array.isArray(l.path) &&
        l.path.length >= 2 &&
        l.path.every((p) => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1])),
    )
  );
}

/** Partie sauvegardée telle quelle, quelle que soit la version de la carte ; null si elle est absente ou illisible. */
export function readSave(storage: Storage, cityId: string): GameState | null {
  try {
    const raw = storage.getItem(key(cityId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { version?: number; state?: unknown };
    if (parsed.version !== SAVE_VERSION || !isState(parsed.state)) return null;
    return parsed.state.cityId === cityId ? parsed.state : null;
  } catch {
    return null;
  }
}

/** Le texte d'une partie, à garder dans un fichier ; null s'il n'y a pas de partie lisible. */
export function exportSave(storage: Storage, cityId: string): string | null {
  const state = readSave(storage, cityId);
  return state ? JSON.stringify({ version: SAVE_VERSION, state }) : null;
}

/**
 * Reprend une partie depuis le texte d'un fichier exporté : elle remplace celle de sa ville.
 * Renvoie la ville concernée, ou null si le fichier n'est pas une partie de l'une des villes connues.
 */
export function importSave(storage: Storage, text: string, cityIds: string[]): string | null {
  try {
    const parsed = JSON.parse(text) as { version?: number; state?: unknown };
    if (parsed.version !== SAVE_VERSION || !isState(parsed.state) || !cityIds.includes(parsed.state.cityId)) return null;
    storage.setItem(key(parsed.state.cityId), JSON.stringify({ version: SAVE_VERSION, state: parsed.state }));
    return parsed.state.cityId;
  } catch {
    return null;
  }
}

/** Partie sauvegardée, ou null si elle est absente, illisible, d'une autre version du jeu ou d'une autre version de la carte. */
export function loadGame(storage: Storage, cityId: string, cityVersion = ''): GameState | null {
  try {
    const raw = storage.getItem(key(cityId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { version?: number; state?: unknown };
    if (parsed.version !== SAVE_VERSION || !isState(parsed.state)) return null;
    const state = parsed.state;
    return state.cityId === cityId && state.cityVersion === cityVersion ? state : null;
  } catch {
    return null;
  }
}

export function clearGame(storage: Storage, cityId: string): void {
  try {
    storage.removeItem(key(cityId));
  } catch {
    // rien à faire
  }
}

/**
 * Enveloppe un stockage auquel l'accès même peut être refusé (navigation privée, page intégrée) :
 * il se comporte alors comme un stockage vide.
 */
export function safeStorage(get: () => Storage): Storage {
  const attempt = <T>(fn: (s: Storage) => T, fallback: T): T => {
    try {
      return fn(get());
    } catch {
      return fallback;
    }
  };
  return {
    getItem: (k) => attempt((s) => s.getItem(k), null),
    setItem: (k, v) => attempt((s) => s.setItem(k, v), undefined),
    removeItem: (k) => attempt((s) => s.removeItem(k), undefined),
  };
}

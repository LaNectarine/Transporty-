import type { Storage } from '../sim/save';

export interface Prefs {
  /** cycle jour/nuit */
  cycle: boolean;
  sound: boolean;
}

const KEY = 'transporty.prefs';
const DEFAULTS: Prefs = { cycle: true, sound: true };

export function loadPrefs(storage: Storage): Prefs {
  try {
    const raw = JSON.parse(storage.getItem(KEY) ?? '{}') as Partial<Prefs>;
    return {
      cycle: typeof raw.cycle === 'boolean' ? raw.cycle : DEFAULTS.cycle,
      sound: typeof raw.sound === 'boolean' ? raw.sound : DEFAULTS.sound,
    };
  } catch {
    return { ...DEFAULTS };
  }
}

export function savePrefs(storage: Storage, prefs: Prefs): void {
  try {
    storage.setItem(KEY, JSON.stringify(prefs));
  } catch {
    // tant pis : les réglages vaudront pour cette session
  }
}

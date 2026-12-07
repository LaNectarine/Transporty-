import type { Storage } from '../sim/save';

export interface Prefs {
  /** cycle jour/nuit */
  cycle: boolean;
  sound: boolean;
  /** paroles d'habitants sur la carte */
  voices: boolean;
  /** le tutoriel a déjà été suivi ou passé */
  tutorial?: boolean;
  /** dernière ville jouée */
  city?: string;
}

const KEY = 'transporty.prefs';
const DEFAULTS: Prefs = { cycle: true, sound: true, voices: true };

export function loadPrefs(storage: Storage): Prefs {
  try {
    const raw = JSON.parse(storage.getItem(KEY) ?? '{}') as Partial<Prefs>;
    return {
      cycle: typeof raw.cycle === 'boolean' ? raw.cycle : DEFAULTS.cycle,
      sound: typeof raw.sound === 'boolean' ? raw.sound : DEFAULTS.sound,
      voices: typeof raw.voices === 'boolean' ? raw.voices : DEFAULTS.voices,
      ...(raw.tutorial === true ? { tutorial: true } : {}),
      ...(typeof raw.city === 'string' ? { city: raw.city } : {}),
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

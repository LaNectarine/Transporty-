import { describe, expect, it } from 'vitest';
import { loadPrefs, savePrefs } from '../../src/ui/prefs';

const memory = () => {
  const store = new Map<string, string>();
  return { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) };
};

describe('réglages', () => {
  it('sont activés par défaut', () => {
    expect(loadPrefs(memory())).toEqual({ cycle: true, sound: true, voices: true });
  });

  it('se retrouvent après enregistrement', () => {
    const s = memory();
    savePrefs(s, { cycle: false, sound: true, voices: true });
    expect(loadPrefs(s)).toEqual({ cycle: false, sound: true, voices: true });
  });

  it('retiennent que le tutoriel a été suivi', () => {
    const s = memory();
    savePrefs(s, { cycle: true, sound: true, voices: true, tutorial: true });
    expect(loadPrefs(s).tutorial).toBe(true);
    s.setItem('transporty.prefs', '{"tutorial":"oui"}');
    expect(loadPrefs(s).tutorial).toBeUndefined();
  });

  it('ignorent un contenu abîmé ou étranger', () => {
    const s = memory();
    s.setItem('transporty.prefs', '{oops');
    expect(loadPrefs(s)).toEqual({ cycle: true, sound: true, voices: true });
    s.setItem('transporty.prefs', '{"cycle":"non","sound":false}');
    expect(loadPrefs(s)).toEqual({ cycle: true, sound: false, voices: true });
  });
});

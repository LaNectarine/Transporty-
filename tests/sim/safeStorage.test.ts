import { describe, expect, it } from 'vitest';
import { safeStorage } from '../../src/sim/save';

describe('stockage du navigateur indisponible', () => {
  it('se comporte comme un stockage vide au lieu de planter', () => {
    const storage = safeStorage(() => {
      throw new Error('SecurityError');
    });
    expect(storage.getItem('x')).toBeNull();
    expect(() => storage.setItem('x', '1')).not.toThrow();
    expect(() => storage.removeItem('x')).not.toThrow();
  });

  it('utilise le vrai stockage quand il existe', () => {
    const data = new Map<string, string>();
    const storage = safeStorage(() => ({
      getItem: (k) => data.get(k) ?? null,
      setItem: (k, v) => void data.set(k, v),
      removeItem: (k) => void data.delete(k),
    }));
    storage.setItem('x', '1');
    expect(storage.getItem('x')).toBe('1');
  });
});

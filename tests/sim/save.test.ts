import { describe, expect, it } from 'vitest';
import { newGameState } from '../../src/sim/game';
import { clearGame, loadGame, saveGame, SAVE_VERSION, type Storage } from '../../src/sim/save';

function memory(): Storage & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, v),
    removeItem: (k) => void data.delete(k),
  };
}

const KEY = 'transporty.save.jouet';

describe('sauvegarde', () => {
  it('restitue la partie à l’identique', () => {
    const storage = memory();
    const state = newGameState('jouet');
    state.money = 1234;
    state.lines.push({
      id: 1, name: 'Ligne 1', mode: 'bus', color: '#abc', vehicles: 2, lengthM: 10,
      stops: [{ x: 0, y: 0 }, { x: 10, y: 0 }], path: [[0, 0], [10, 0]],
    });
    saveGame(storage, state);
    expect(loadGame(storage, 'jouet', '')).toEqual(state);
  });

  it('renvoie null sans sauvegarde, et après effacement', () => {
    const storage = memory();
    expect(loadGame(storage, 'jouet')).toBeNull();
    saveGame(storage, newGameState('jouet'));
    clearGame(storage, 'jouet');
    expect(loadGame(storage, 'jouet')).toBeNull();
  });

  it('ignore une sauvegarde tronquée', () => {
    const storage = memory();
    storage.data.set(KEY, '{"version":1,"state":{"money":12');
    expect(loadGame(storage, 'jouet')).toBeNull();
  });

  it("ignore une sauvegarde d'une autre version", () => {
    const storage = memory();
    storage.data.set(KEY, JSON.stringify({ version: SAVE_VERSION - 1, state: newGameState('jouet') }));
    expect(loadGame(storage, 'jouet')).toBeNull();
  });

  it('ignore une sauvegarde incomplète', () => {
    const storage = memory();
    const { lines: _lines, ...rest } = newGameState('jouet');
    storage.data.set(KEY, JSON.stringify({ version: SAVE_VERSION, state: rest }));
    expect(loadGame(storage, 'jouet')).toBeNull();
    storage.data.set(KEY, JSON.stringify({ version: SAVE_VERSION, state: { ...newGameState('jouet'), money: 'beaucoup' } }));
    expect(loadGame(storage, 'jouet')).toBeNull();
  });

  it("ignore une partie jouée sur une autre version de la carte", () => {
    const storage = memory();
    saveGame(storage, newGameState('jouet', 'carte-1'));
    expect(loadGame(storage, 'jouet', 'carte-1')).not.toBeNull();
    expect(loadGame(storage, 'jouet', 'carte-2')).toBeNull();
  });

  it('ne plante pas quand le stockage est plein', () => {
    const storage = memory();
    storage.setItem = () => {
      throw new Error('quota');
    };
    expect(() => saveGame(storage, newGameState('jouet'))).not.toThrow();
  });
});

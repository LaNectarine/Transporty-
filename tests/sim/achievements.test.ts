import { describe, expect, it } from 'vitest';
import type { CityData, Pt } from '../../src/city/types';
import { ACHIEVEMENTS } from '../../src/sim/achievements';
import { Game, type GameEvent } from '../../src/sim/game';
import { loadGame, saveGame } from '../../src/sim/save';
import { toyCity } from './helpers';

function city(): CityData {
  const nodes: Pt[] = Array.from({ length: 25 }, (_, i) => [125 + i * 250, 125]);
  const c = toyCity({
    cols: 25,
    rows: 1,
    roads: { nodes, edges: nodes.slice(1).map((_, i) => ({ a: i, b: i + 1, cls: 'tertiary' as const })) },
    places: [{ name: 'Gare A', x: 125, y: 125, kind: 'gare' }, { name: 'Gare B', x: 3125, y: 125, kind: 'gare' }],
  });
  c.grid.pop.fill(1000);
  c.grid.dest.fill(1 / 25);
  return c;
}

describe('carnet de succès', () => {
  it('a des identifiants uniques et une trentaine d’entrées', () => {
    expect(new Set(ACHIEVEMENTS.map((a) => a.id)).size).toBe(ACHIEVEMENTS.length);
    expect(ACHIEVEMENTS.length).toBeGreaterThanOrEqual(30);
  });

  it('tamponne chaque succès une seule fois, au moment où il est rempli', () => {
    const g = new Game(city());
    const got: string[] = [];
    g.on((e: GameEvent) => e.type === 'achievement' && got.push(e.achievement.id));
    expect(g.state.achievements).toEqual([]);
    const id = g.createLine('bus', [{ x: 125, y: 125 }, { x: 3125, y: 125 }]).lineId!;
    expect(got).toContain('first-line');
    expect(got).toContain('two-stations');
    expect(got).toContain('all-places');
    expect(got).not.toContain('first-tram');
    g.renameLine(id, 'La Directe');
    expect(got).toContain('rename');
    g.note('rides');
    g.note('rides');
    g.note('photos');
    expect(got.filter((x) => x === 'ride')).toHaveLength(1);
    expect(got).toContain('photo');
    expect(new Set(got).size).toBe(got.length);
    expect(g.state.achievements).toEqual(got);
  });

  it('reste acquis après un retour en arrière, et se retrouve dans la sauvegarde', () => {
    const c = city();
    const g = new Game(c);
    const id = g.createLine('bus', [{ x: 125, y: 125 }, { x: 3125, y: 125 }]).lineId!;
    g.deleteLine(id);
    expect(g.state.achievements).toContain('first-line');
    const store = new Map<string, string>();
    const storage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) } as Storage;
    saveGame(storage, g.state);
    const again = new Game(c, loadGame(storage, c.id, c.version)!);
    expect(again.state.achievements).toEqual(g.state.achievements);
    expect(again.state.tally.rides).toBe(0);
  });
});

import { describe, expect, it } from 'vitest';
import type { CityData, Pt } from '../../src/city/types';
import { buildCost } from '../../src/sim/economy';
import { Game } from '../../src/sim/game';
import { migrateState } from '../../src/sim/migrate';
import { exportSave, importSave, loadGame, readSave, saveGame, type Storage } from '../../src/sim/save';
import { toyCity } from './helpers';

/** Une rue de `n` nœuds tous les 250 m, à la hauteur `y`. */
function street(n: number, y: number, version: string): CityData {
  const nodes: Pt[] = Array.from({ length: n }, (_, i) => [125 + i * 250, y]);
  const c = toyCity({ cols: 14, rows: 4, version, roads: { nodes, edges: nodes.slice(1).map((_, i) => ({ a: i, b: i + 1, cls: 'tertiary' as const })) } });
  c.grid.pop.fill(2000);
  c.grid.dest.fill(1 / 56);
  return c;
}
const memory = (): Storage => {
  const store = new Map<string, string>();
  return { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => void store.set(k, v), removeItem: (k) => void store.delete(k) };
};

describe('partie adaptée à une nouvelle carte', () => {
  const old = street(14, 125, 'v1');
  const play = () => {
    const g = new Game(old);
    g.state.money = 2_000_000;
    g.createLine('bus', [{ x: 125, y: 125 }, { x: 1625, y: 125 }]);
    g.createLine('bus', [{ x: 2125, y: 125 }, { x: 3375, y: 125 }]);
    g.state.month = 30;
    g.state.growth = { 3: 120 };
    g.state.achievements = ['first-line'];
    return g;
  };

  it('retrace les lignes sur les nouvelles rues et garde l’argent, la date et le carnet', () => {
    const g = play();
    // la rue a glissé de 100 m vers le nord
    const next = street(14, 225, 'v2');
    const m = migrateState(g.state, next);
    expect(m.dropped).toEqual([]);
    expect(m.kept).toBe(2);
    expect(m.state.cityVersion).toBe('v2');
    expect(m.state.lines[0].stops).toEqual([{ x: 125, y: 225 }, { x: 1625, y: 225 }]);
    expect(m.state.lines[0].lengthM).toBeCloseTo(1500);
    expect(m.state.money).toBe(g.state.money);
    expect(m.state.month).toBe(30);
    expect(m.state.achievements).toEqual(['first-line']);
    expect(m.state.growth).toEqual({});
    expect(m.state.requests.active).toEqual([]);
    // l'ancienne partie n'est pas touchée, et la nouvelle se joue
    expect(g.state.lines[0].stops[0].y).toBe(125);
    const resumed = new Game(next, m.state);
    expect(resumed.stats.totalRiders).toBeGreaterThan(0);
  });

  it('rembourse en entier une ligne qui ne passe plus', () => {
    const g = play();
    // la nouvelle carte s'arrête avant la seconde ligne
    const next = street(7, 125, 'v2');
    const second = g.state.lines[1];
    const m = migrateState(g.state, next);
    expect(m.kept).toBe(1);
    expect(m.dropped).toEqual([second.name]);
    expect(m.state.money).toBe(g.state.money + buildCost('bus', second.lengthM, 2, second.vehicles));
  });
});

describe('export et import d’une partie', () => {
  it('fait le tour : exportée d’un côté, reprise de l’autre', () => {
    const g = new Game(street(14, 125, 'v1'));
    g.createLine('bus', [{ x: 125, y: 125 }, { x: 1625, y: 125 }]);
    const from = memory();
    saveGame(from, g.state);
    const text = exportSave(from, 'jouet')!;
    const to = memory();
    expect(importSave(to, text, ['jouet'])).toBe('jouet');
    expect(loadGame(to, 'jouet', 'v1')).toEqual(g.state);
  });

  it('refuse un fichier quelconque ou une ville inconnue, sans rien écraser', () => {
    const g = new Game(street(14, 125, 'v1'));
    const s = memory();
    saveGame(s, g.state);
    const text = exportSave(s, 'jouet')!;
    expect(importSave(s, 'bonjour', ['jouet'])).toBeNull();
    expect(importSave(s, '{"version":1,"state":{}}', ['jouet'])).toBeNull();
    expect(importSave(s, text, ['ailleurs'])).toBeNull();
    expect(readSave(s, 'jouet')).toEqual(g.state);
    expect(exportSave(s, 'ailleurs')).toBeNull();
  });

  it('lit une partie même quand la carte a changé de version', () => {
    const g = new Game(street(14, 125, 'v1'));
    const s = memory();
    saveGame(s, g.state);
    expect(loadGame(s, 'jouet', 'v2')).toBeNull();
    expect(readSave(s, 'jouet')?.cityVersion).toBe('v1');
  });
});

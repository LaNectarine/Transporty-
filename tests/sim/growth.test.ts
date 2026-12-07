import { describe, expect, it } from 'vitest';
import type { CityData, Pt } from '../../src/city/types';
import { BALANCE } from '../../src/sim/balance';
import { Game, type GameEvent } from '../../src/sim/game';
import { growCity, grownPop, totalGrowth, type Growth } from '../../src/sim/growth';
import { loadGame, saveGame } from '../../src/sim/save';
import type { Line } from '../../src/sim/types';
import { toyCity } from './helpers';

function city(): CityData {
  const nodes: Pt[] = Array.from({ length: 25 }, (_, i) => [125 + i * 250, 125]);
  const c = toyCity({
    cols: 25,
    rows: 1,
    roads: { nodes, edges: nodes.slice(1).map((_, i) => ({ a: i, b: i + 1, cls: 'tertiary' as const })) },
  });
  c.grid.pop.fill(1000);
  c.grid.pop[24] = 10; // presque vide : ne se densifie pas
  c.grid.dest.fill(1 / 25);
  return c;
}
const line = (mode: Line['mode'], xs: number[]): Line => ({
  id: 1, name: 'L', mode, color: '#000', stops: xs.map((x) => ({ x, y: 125 })), path: xs.map((x) => [x, 125] as Pt), lengthM: 1000, vehicles: 1,
});

describe('la ville grandit', () => {
  it('seulement là où elle est desservie et déjà habitée', () => {
    const c = city();
    const growth: Growth = {};
    const added = growCity(c, c.grid.pop, growth, [line('bus', [125, 6125])]);
    expect(added).toBeGreaterThan(0);
    expect(growth[0]).toBeCloseTo((1000 * BALANCE.growth.yearly.bus * BALANCE.growth.everyMonths) / 12, 0);
    expect(growth[24]).toBeUndefined();
    expect(growth[10]).toBeUndefined();
    expect(grownPop(c.grid.pop, growth)[0]).toBeGreaterThan(1000);
    expect(growCity(c, c.grid.pop, {}, [])).toBe(0);
  });

  it('plus vite et plus loin autour du métro qu’autour du bus, jusqu’à un plafond', () => {
    const c = city();
    const bus: Growth = {};
    const metro: Growth = {};
    for (let i = 0; i < 400; i++) {
      growCity(c, c.grid.pop, bus, [line('bus', [125])]);
      growCity(c, c.grid.pop, metro, [line('metro', [125])]);
    }
    expect(bus[0]).toBeCloseTo(1000 * BALANCE.growth.cap.bus, 0);
    expect(metro[0]).toBeCloseTo(1000 * BALANCE.growth.cap.metro, 0);
    expect(totalGrowth(metro)).toBeGreaterThan(totalGrowth(bus));
  });

  it('en jeu : les habitants arrivent, la demande suit, la carte d’origine reste intacte et la sauvegarde s’en souvient', () => {
    const c = city();
    const g = new Game(c);
    g.setSpeed(3);
    const events: GameEvent[] = [];
    g.on((e) => events.push(e));
    const id = g.createLine('bus', [{ x: 125, y: 125 }, { x: 2125, y: 125 }]).lineId!;
    const before = g.stats.perLine.get(id)!.demand;
    while (g.state.month < 12) g.update(0.25);
    expect(events.some((e) => e.type === 'growth')).toBe(true);
    expect(g.city.grid.pop[0]).toBeGreaterThan(1000);
    expect(c.grid.pop[0]).toBe(1000);
    expect(g.stats.perLine.get(id)!.demand).toBeGreaterThan(before);

    const store = new Map<string, string>();
    const storage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) } as Storage;
    saveGame(storage, g.state);
    const again = new Game(c, loadGame(storage, c.id, c.version)!);
    expect(again.city.grid.pop[0]).toBe(g.city.grid.pop[0]);
  });
});

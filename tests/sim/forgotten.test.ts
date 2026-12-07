import { describe, expect, it } from 'vitest';
import type { Pt } from '../../src/city/types';
import { forgottenDistricts } from '../../src/sim/forgotten';
import type { Line } from '../../src/sim/types';
import { toyCity } from './helpers';

function city() {
  const nodes: Pt[] = Array.from({ length: 20 }, (_, i) => [125 + i * 250, 125]);
  const c = toyCity({ cols: 20, rows: 1, roads: { nodes, edges: nodes.slice(1).map((_, i) => ({ a: i, b: i + 1, cls: 'tertiary' as const })) } });
  c.labels = [{ name: 'Ouest', x: 375, y: 125 }, { name: 'Centre', x: 2375, y: 125 }, { name: 'Est', x: 4375, y: 125 }];
  c.grid.pop.fill(0);
  c.grid.pop[1] = 4_000; // Ouest
  c.grid.pop[9] = 9_000; // Centre
  c.grid.pop[17] = 2_000; // Est
  c.grid.pop[18] = 300;
  return c;
}
const stop = (i: number) => ({ x: 125 + i * 250, y: 125 });
const line = (stops: number[]): Pick<Line, 'mode' | 'stops'> => ({ mode: 'bus', stops: stops.map(stop) });

describe('quartiers oubliés', () => {
  it('sans réseau, classe les quartiers par habitants sans arrêt', () => {
    expect(forgottenDistricts(city(), []).map((d) => [d.name, d.unserved])).toEqual([['Centre', 9_000], ['Ouest', 4_000], ['Est', 2_300]]);
  });

  it('retire un quartier dès qu’il est desservi pour l’essentiel', () => {
    const c = city();
    expect(forgottenDistricts(c, [line([9, 12])]).map((d) => d.name)).toEqual(['Ouest', 'Est']);
    // l'Est garde 300 habitants sans arrêt sur 2 300 : ce n'est plus un oubli
    expect(forgottenDistricts(c, [line([9, 12]), line([1, 17])])).toEqual([]);
  });

  it('compte un lieu-dit avec sa commune', () => {
    const c = city();
    c.labels.push({ name: 'Le Mas', x: 4625, y: 125, in: 'Est' });
    expect(forgottenDistricts(c, []).map((d) => [d.name, d.unserved])).toEqual([['Centre', 9_000], ['Ouest', 4_000], ['Est', 2_300]]);
  });

  it('se limite aux plus peuplés', () => {
    expect(forgottenDistricts(city(), [], 2).map((d) => d.name)).toEqual(['Centre', 'Ouest']);
  });
});

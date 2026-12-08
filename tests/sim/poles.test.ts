import { describe, expect, it } from 'vitest';
import type { Pt } from '../../src/city/types';
import { activityPoles, coveredCells, poleService, polesWithinReach } from '../../src/sim/poles';
import { toyCity } from './helpers';

function city() {
  const nodes: Pt[] = Array.from({ length: 30 }, (_, i) => [125 + i * 250, 125]);
  const c = toyCity({ cols: 30, rows: 1, roads: { nodes, edges: nodes.slice(1).map((_, i) => ({ a: i, b: i + 1, cls: 'tertiary' as const })) } });
  c.labels = [{ name: 'Ouest', x: 625, y: 125 }, { name: 'Est', x: 6125, y: 125 }];
  c.places = [{ name: 'La Halle', x: 600, y: 125, kind: 'commerce' }];
  c.grid.dest.fill(0);
  c.grid.dest[2] = 0.3; // La Halle
  c.grid.dest[3] = 0.2;
  c.grid.dest[24] = 0.4; // à l'est, sans lieu connu
  c.grid.dest[12] = 0.003; // trop peu pour un pôle
  return c;
}
const stop = (i: number) => ({ x: 125 + i * 250, y: 125 });

describe('pôles d’activité', () => {
  it('repère les concentrations de destinations, les plus grosses d’abord, et les nomme', () => {
    const poles = activityPoles(city());
    expect(poles.map((p) => [p.name, Math.round(p.share * 100)])).toEqual([['La Halle', 50], ['Pôle d’activités · Est', 40]]);
    expect(poles[0].x).toBeCloseTo(725, 0);
  });

  it('mesure ce que le réseau dessert d’un pôle', () => {
    const c = city();
    const [halle, est] = activityPoles(c);
    const covered = coveredCells(c, [{ mode: 'bus', stops: [stop(2), stop(8)] }]);
    expect(poleService(c, halle, covered)).toBeCloseTo(1, 6);
    expect(poleService(c, est, covered)).toBe(0);
  });

  it('propose à une ligne les pôles à sa portée qu’elle ne dessert pas', () => {
    const c = city();
    const near = polesWithinReach(c, { mode: 'bus', stops: [stop(14), stop(19)] });
    expect(near.map((n) => [n.pole.name, n.distM])).toEqual([['Pôle d’activités · Est', 1250]]);
    expect(polesWithinReach(c, { mode: 'bus', stops: [stop(19), stop(24)] })).toEqual([]);
  });
});

import { describe, expect, it } from 'vitest';
import { generateMontpellier } from '../../tools/placeholder/generate';
import { validateCity } from '../../src/city/load';
import type { Graph } from '../../src/city/types';

function components(g: Graph): number {
  const parent = g.nodes.map((_, i) => i);
  const find = (i: number): number => {
    while (parent[i] !== i) {
      parent[i] = parent[parent[i]];
      i = parent[i];
    }
    return i;
  };
  for (const e of g.edges) parent[find(e.a)] = find(e.b);
  return new Set(g.nodes.map((_, i) => find(i))).size;
}

const sum = (a: number[]) => a.reduce((s, v) => s + v, 0);

describe('ville provisoire de Montpellier', () => {
  const city = generateMontpellier();

  it('est déterministe', () => {
    expect(generateMontpellier()).toEqual(city);
  });

  it('totalise 300 000 habitants et des destinations normalisées', () => {
    expect(Math.abs(sum(city.grid.pop) - 300_000)).toBeLessThanOrEqual(1);
    expect(Math.abs(sum(city.grid.dest) - 1)).toBeLessThan(1e-6);
    expect(city.grid.pop.length).toBe(city.grid.cols * city.grid.rows);
  });

  it('contient assez de bâtiments, de hauteur plausible', () => {
    expect(city.buildings.length).toBeGreaterThanOrEqual(8000);
    for (const b of city.buildings) {
      expect(b.h).toBeGreaterThanOrEqual(3);
      expect(b.h).toBeLessThanOrEqual(60);
    }
  });

  it('a un réseau de rues et un réseau ferré connexes', () => {
    expect(components(city.roads)).toBe(1);
    expect(components(city.rails)).toBe(1);
  });

  it('a deux gares hors carte posées sur les voies', () => {
    expect(city.offMapStations.length).toBe(2);
    for (const s of city.offMapStations) {
      const d = Math.min(...city.rails.nodes.map(([x, y]) => Math.hypot(x - s.x, y - s.y)));
      expect(d).toBeLessThan(50);
    }
  });

  it('est marquée provisoire et passe la validation', () => {
    expect(city.provisional).toBe(true);
    expect(city.version).toBe('provisoire-1');
    expect(() => validateCity(city)).not.toThrow();
    expect(() => validateCity({})).toThrow();
  });
});

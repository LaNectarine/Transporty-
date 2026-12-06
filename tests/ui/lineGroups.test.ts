import { describe, expect, it } from 'vitest';
import type { Line } from '../../src/sim/types';
import { densityFactor, groupLines, shortName } from '../../src/ui/lineGroups';

const line = (id: number, mode: Line['mode'], name: string): Line => ({
  id, name, mode, color: '#000', stops: [], path: [], lengthM: 0, vehicles: 1,
});

describe('liste des lignes', () => {
  it('raccourcit les noms', () => {
    expect(shortName('Ligne 12')).toBe('12');
    expect(shortName('Métro M1')).toBe('M1');
    expect(shortName('Tram A')).toBe('A');
    // un nom choisi par le joueur est gardé, raccourci s'il est long
    expect(shortName('La Plage')).toBe('La Plage');
    expect(shortName('Ligne des étudiants')).toBe('Ligne des é…');
  });

  it('range par mode dans l’ordre du jeu et omet les modes vides', () => {
    const groups = groupLines([line(1, 'bus', 'Ligne 1'), line(2, 'rer', 'RER R1'), line(3, 'bus', 'Ligne 2'), line(4, 'tram', 'Tram A')]);
    expect(groups.map((g) => [g.mode, g.lines.map((l) => l.id)])).toEqual([['bus', [1, 3]], ['tram', [4]], ['rer', [2]]]);
  });

  it('affine les tracés des grands réseaux, sans excès', () => {
    expect(densityFactor(1)).toBe(1);
    expect(densityFactor(10)).toBe(1);
    expect(densityFactor(40)).toBeLessThan(0.6);
    expect(densityFactor(40)).toBeGreaterThanOrEqual(0.55);
    expect(densityFactor(500)).toBe(0.55);
  });
});

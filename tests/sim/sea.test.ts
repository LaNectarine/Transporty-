import { describe, expect, it } from 'vitest';
import type { Pt, SeaGrid } from '../../src/city/types';
import { achievementsFor } from '../../src/sim/achievements';
import { BALANCE } from '../../src/sim/balance';
import { Game } from '../../src/sim/game';
import { createRouter, pathLength } from '../../src/sim/routing';
import { createSeaNav } from '../../src/sim/sea';
import { cityModes } from '../../src/sim/types';
import { toyCity } from './helpers';

// Une baie de 1 km : la mer au sud (rangées 0 à 4), une presqu'île qui descend au milieu, un bassin fermé au nord-est.
const mask = [
  '1111111111',
  '1111111111',
  '1111001111',
  '1111001111',
  '1111001111',
  '0000000000',
  '0000000110',
  '0000000110',
  '0000000000',
  '0000000000',
];
const sea: SeaGrid = { cell: 100, cols: 10, rows: 10, originX: 0, originY: 0, mask };
const nodes: Pt[] = [[50, 550], [950, 550]];
const city = () => {
  const c = toyCity({ cols: 4, rows: 4, sea, roads: { nodes, edges: [{ a: 0, b: 1, cls: 'tertiary' }] } });
  c.grid.pop.fill(3000);
  c.grid.dest.fill(1 / 16);
  return c;
};

describe('navettes maritimes', () => {
  it('n’existent que dans une ville qui a la mer', () => {
    expect(cityModes(toyCity())).not.toContain('boat');
    expect(cityModes(city())).toEqual(['bus', 'boat', 'tram', 'metro']);
    expect(createSeaNav(undefined)).toBeNull();
    expect(achievementsFor(city()).map((a) => a.id)).toContain('first-boat');
    expect(achievementsFor(toyCity()).map((a) => a.id)).not.toContain('first-boat');
  });

  it('l’embarcadère se pose au bord de l’eau, pas au large ni dans un bassin fermé', () => {
    const nav = createSeaNav(sea)!;
    expect(nav.pier([150, 520], 300)).toEqual([150, 450]);
    // au large, rien à moins de 100 m du rivage
    expect(nav.pier([150, 50], 100)).toBeNull();
    // le bassin fermé n'est pas navigable : on est renvoyé vers la baie, ou nulle part
    expect(nav.pier([750, 650], 120)).toBeNull();
  });

  it('la route contourne la presqu’île en restant en mer', () => {
    const router = createRouter(city());
    const a = router.snap('boat', [350, 480])!;
    const b = router.snap('boat', [650, 480])!;
    expect(a).toEqual({ x: 350, y: 450 });
    expect(b).toEqual({ x: 650, y: 450 });
    const path = router.segment('boat', a, b)!;
    expect(pathLength(path)).toBeGreaterThan(600);
    for (let i = 1; i < path.length; i++) {
      for (let t = 0; t <= 1; t += 0.05) {
        const x = path[i - 1][0] + (path[i][0] - path[i - 1][0]) * t;
        const y = path[i - 1][1] + (path[i][1] - path[i - 1][1]) * t;
        expect(mask[Math.floor(y / 100)][Math.floor(x / 100)]).toBe('1');
      }
    }
    expect(router.snap('boat', [500, 900])).toBeNull();
  });

  it('se débloque, se construit et transporte des voyageurs', () => {
    const g = new Game(city());
    const a = g.router.snap('boat', [150, 480])!;
    const b = g.router.snap('boat', [850, 480])!;
    expect(g.createLine('boat', [a, b])).toMatchObject({ ok: false, reason: 'locked' });
    g.state.unlocked.push('boat');
    g.state.money = 1e7;
    expect(g.createLine('boat', [a, b])).toMatchObject({ ok: true });
    const line = g.state.lines[0];
    expect(line.name).toBe('Navette N1');
    expect(g.stats.perLine.get(line.id)!.riders).toBeGreaterThan(0);
    expect(g.state.achievements).toContain('first-boat');
    expect(BALANCE.modes.boat.unlockRiders).toBeLessThan(BALANCE.modes.tram.unlockRiders);
  });
});

describe('le large, au-delà du bord de la carte', () => {
  // deux baies séparées par une pointe qui touche le bord ouest de la carte
  const split = ['11111', '11111', '00011', '11111', '11111'].map((l) => l.replace(/11$/, '00'));
  const grid = (open?: string): SeaGrid => ({ cell: 100, cols: 5, rows: 5, originX: 0, originY: 0, mask: split, ...(open ? { open } : {}) });

  it('sans ouverture sur le large, les deux baies ne communiquent pas', () => {
    const nav = createSeaNav(grid())!;
    expect(nav.pier([150, 450], 120) === null || nav.pier([150, 50], 120) === null).toBe(true);
  });

  it('une carte ouverte à l’ouest laisse contourner la pointe par le large', () => {
    const nav = createSeaNav(grid('w'))!;
    const a = nav.pier([150, 50], 120)!;
    const b = nav.pier([150, 450], 120)!;
    expect(a).not.toBeNull();
    expect(b).not.toBeNull();
    const path = nav.path(a, b)!;
    expect(path).not.toBeNull();
    expect(Math.min(...path.map((p) => p[0]))).toBeLessThan(0);
    // on n'accoste pas au large
    expect(nav.pier([-50, 250], 40)).toBeNull();
  });
});

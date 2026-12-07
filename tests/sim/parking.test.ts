import { describe, expect, it } from 'vitest';
import type { CityData, Pt } from '../../src/city/types';
import { achievementsFor } from '../../src/sim/achievements';
import { BALANCE } from '../../src/sim/balance';
import { monthlyBalance } from '../../src/sim/economy';
import { Game } from '../../src/sim/game';
import { parkingDrivers } from '../../src/sim/parking';
import { computeStats } from '../../src/sim/ridership';
import { loadGame, saveGame } from '../../src/sim/save';
import type { Line } from '../../src/sim/types';
import { toyCity } from './helpers';

/** Une rue de 6 km au milieu d'une ville carrée : ses deux bouts sont « l'entrée de la ville ». */
const Y = 3125;
function city(): CityData {
  const nodes: Pt[] = Array.from({ length: 25 }, (_, i) => [125 + i * 250, Y]);
  const c = toyCity({
    cols: 25,
    rows: 25,
    roads: { nodes, edges: nodes.slice(1).map((_, i) => ({ a: i, b: i + 1, cls: 'tertiary' as const })) },
  });
  c.grid.pop.fill(4000);
  c.grid.dest.fill(1 / 625);
  return c;
}
const stop = (i: number) => ({ x: 125 + i * 250, y: Y });
const line = (id: number, mode: Line['mode'] = 'bus'): Line => ({
  id, name: `L${id}`, mode, color: '#000', stops: [stop(0), stop(24)], path: [[125, Y], [6125, Y]], lengthM: 6000, vehicles: 1,
});
const P = BALANCE.parking;

function game(): Game {
  const g = new Game(city());
  g.state.unlocked = ['bus', 'tram'];
  g.state.money = 5_000_000;
  return g;
}

describe('parkings relais', () => {
  it('un parking près d’un arrêt amène ses automobilistes à la ligne', () => {
    const c = city();
    const plain = computeStats(c, [line(1)]).perLine.get(1)!;
    const fed = computeStats(c, [line(1)], false, null, [stop(0)]).perLine.get(1)!;
    expect(plain.parkingPop).toBe(0);
    expect(fed.parkingPop).toBe(P.pop);
    expect(fed.demand).toBeGreaterThan(plain.demand);
  });

  it('attire d’autant plus d’automobilistes que les alentours sont peuplés, dans la limite de ses places', () => {
    const c = city();
    expect(parkingDrivers(c, stop(0))).toBe(P.pop);
    c.grid.pop.fill(0);
    expect(parkingDrivers(c, stop(0))).toBe(P.base);
    // 5 000 habitants à 500 m, 5 000 autres hors de portée
    c.grid.pop[12 * 25 + 2] = 5_000;
    c.grid.pop[12 * 25 + 20] = 5_000;
    expect(parkingDrivers(c, stop(0))).toBe(P.base + 5_000 * P.share);
    const fed = computeStats(c, [line(1)], false, null, [stop(0)]).perLine.get(1)!;
    expect(fed.parkingPop).toBe(P.base + 5_000 * P.share);
  });

  it('loin de tout arrêt, il ne sert à rien mais coûte quand même', () => {
    const c = city();
    const stats = computeStats(c, [line(1)], false, null, [stop(12)]);
    expect(stats.perLine.get(1)!.parkingPop).toBe(0);
    expect(stats.parkingUpkeep).toBe(P.upkeep);
    const without = computeStats(c, [line(1)]);
    expect(monthlyBalance(stats).upkeep).toBe(monthlyBalance(without).upkeep + P.upkeep);
  });

  it('deux lignes au même parking se le partagent selon leur attrait', () => {
    const stats = computeStats(city(), [line(1), line(2, 'tram')], false, null, [stop(0)]);
    const bus = stats.perLine.get(1)!.parkingPop;
    const tram = stats.perLine.get(2)!.parkingPop;
    expect(bus + tram).toBeCloseTo(P.pop);
    expect(tram / bus).toBeCloseTo(BALANCE.modes.tram.appeal / BALANCE.modes.bus.appeal);
  });

  it('se débloque avec le deuxième mode', () => {
    const g = new Game(city());
    expect(g.parkingsUnlocked()).toBe(false);
    expect(g.parkingSpot([125, Y])).toEqual({ ok: false, reason: 'locked' });
    expect(g.buildParking([125, Y])).toEqual({ ok: false, reason: 'locked' });
  });

  it('se pose au bord de la carte, sur une rue, à distance des autres', () => {
    const g = game();
    expect(g.parkingSpot([3125, Y])).toEqual({ ok: false, reason: 'edge' });
    const before = g.state.money;
    expect(g.buildParking([130, Y]).ok).toBe(true);
    expect(g.state.money).toBe(before - P.cost);
    expect(g.state.parkings).toHaveLength(1);
    expect(g.parkingSpot([625, Y])).toEqual({ ok: false, reason: 'near' });
    expect(g.buildParking([6125, Y]).ok).toBe(true);
  });

  it('refuse sans budget, et plafonne le nombre de parkings', () => {
    const g = game();
    g.state.money = P.cost - 1;
    expect(g.buildParking([125, Y])).toEqual({ ok: false, reason: 'funds' });
    g.state.parkings = Array.from({ length: P.max }, (_, i) => ({ x: i * 5000, y: 90_000 }));
    expect(g.parkingSpot([125, Y])).toEqual({ ok: false, reason: 'full' });
  });

  it('fermer un parking rend une part du prix', () => {
    const g = game();
    g.buildParking([125, Y]);
    const before = g.state.money;
    expect(g.removeParking(0).ok).toBe(true);
    expect(g.state.money).toBe(before + P.cost * BALANCE.refundShare);
    expect(g.state.parkings).toHaveLength(0);
    expect(g.removeParking(0).ok).toBe(false);
  });

  it('survit à la sauvegarde et compte dans le carnet', () => {
    const g = game();
    expect(g.createLine('bus', [stop(0), stop(24)]).ok).toBe(true);
    g.buildParking([125, Y]);
    const store = new Map<string, string>();
    const storage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) };
    saveGame(storage as Storage, g.state);
    expect(loadGame(storage as Storage, g.city.id)?.parkings).toEqual(g.state.parkings);
    expect(achievementsFor(g.city).some((a) => a.id === 'parking1')).toBe(true);
    expect(g.state.achievements).toContain('parking1');
  });
});

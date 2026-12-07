import { describe, expect, it } from 'vitest';
import type { CityData, Pt } from '../../src/city/types';
import { BALANCE } from '../../src/sim/balance';
import { Game } from '../../src/sim/game';
import { computeStats } from '../../src/sim/ridership';
import { loadGame, saveGame } from '../../src/sim/save';
import { travelMinutes } from '../../src/sim/travel';
import type { Line } from '../../src/sim/types';
import { UPGRADE_IDS, lineTraits, upgradeCost, upgradeInfo } from '../../src/sim/upgrades';
import { toyCity } from './helpers';

function city(): CityData {
  const nodes: Pt[] = Array.from({ length: 25 }, (_, i) => [125 + i * 250, 125]);
  const c = toyCity({
    cols: 25,
    rows: 1,
    roads: { nodes, edges: nodes.slice(1).map((_, i) => ({ a: i, b: i + 1, cls: 'tertiary' as const })) },
  });
  c.grid.pop.fill(4000);
  c.grid.dest.fill(1 / 25);
  return c;
}
const stop = (i: number) => ({ x: 125 + i * 250, y: 125 });
const line = (id: number, upgrades?: Line['upgrades'], vehicles = 1): Line => ({
  id, name: `L${id}`, mode: 'bus', color: '#000', stops: [stop(0), stop(24)], path: [[125, 125], [6125, 125]],
  lengthM: 6000, vehicles, ...(upgrades ? { upgrades } : {}),
});
const u = BALANCE.upgrades;

describe('améliorations de ligne', () => {
  it('sans amélioration, une ligne vaut exactement son mode', () => {
    const m = BALANCE.modes.bus;
    expect(lineTraits(line(1))).toEqual({
      speedKmh: m.speedKmh, capacity: m.capacity, upkeepVehicle: m.upkeepVehicle, costVehicle: m.costVehicle, appeal: m.appeal, demand: 1, offDemand: 1, offCapacity: 1,
    });
  });

  it('la voie rapide raccourcit le trajet et augmente la capacité et la demande', () => {
    const c = city();
    const plain = computeStats(c, [line(1)]).perLine.get(1)!;
    const fast = computeStats(c, [line(1, ['lane'])]).perLine.get(1)!;
    expect(fast.capacity).toBeCloseTo(plain.capacity * u.lane.speed);
    expect(fast.demand).toBeCloseTo(plain.demand * u.lane.demand);
    expect(travelMinutes([line(1, ['lane'])], stop(0), stop(24))!).toBeLessThan(travelMinutes([line(1)], stop(0), stop(24))!);
  });

  it('les véhicules longs portent plus et coûtent plus à entretenir et à acheter', () => {
    const c = city();
    const plain = computeStats(c, [line(1)]).perLine.get(1)!;
    const long = computeStats(c, [line(1, ['long'])]).perLine.get(1)!;
    expect(long.capacity).toBeCloseTo(plain.capacity * u.long.capacity);
    expect(long.upkeep - plain.upkeep).toBeCloseTo(BALANCE.modes.bus.upkeepVehicle * (u.long.upkeep - 1));
    expect(lineTraits(line(1, ['long'])).costVehicle).toBeCloseTo(BALANCE.modes.bus.costVehicle * (1 + u.long.cost));
  });

  it('le service de nuit et le confort attirent plus de monde ; le confort pèse dans le partage', () => {
    const c = city();
    const plain = computeStats(c, [line(1)]).perLine.get(1)!;
    expect(computeStats(c, [line(1, ['night'])]).perLine.get(1)!.demand).toBeCloseTo(plain.demand * u.night.demand);
    expect(computeStats(c, [line(1, ['comfort'])]).perLine.get(1)!.demand).toBeCloseTo(plain.demand * u.comfort.demand);
    // le service de nuit n'ajoute ses voyageurs que le soir et le week-end, avec les places qui vont avec
    const night = computeStats(c, [line(1, ['night'])]).perLine.get(1)!;
    expect(night.periods.peak.demand).toBeCloseTo(plain.periods.peak.demand);
    expect(night.periods.off.demand).toBeGreaterThan(plain.periods.off.demand * 1.5);
    expect(night.periods.off.capacity).toBeCloseTo(plain.periods.off.capacity * u.night.offCapacity);
    const shared = computeStats(c, [line(1, ['comfort']), line(2)]);
    expect(shared.perLine.get(1)!.popCaptured).toBeGreaterThan(shared.perLine.get(2)!.popCaptured);
  });

  it('chaque amélioration a un nom, un effet chiffré et un prix pour chaque mode', () => {
    for (const mode of ['bus', 'tram', 'metro', 'rer'] as const) {
      for (const id of UPGRADE_IDS) {
        const info = upgradeInfo(mode, id);
        expect(info.name.length).toBeGreaterThan(3);
        expect(info.text).toMatch(/\d+ %/);
        expect(upgradeCost({ ...line(1), mode }, id)).toBeGreaterThan(0);
      }
    }
    // le prix suit la taille de la ligne
    expect(upgradeCost(line(1, undefined, 4), 'long')).toBe(4 * upgradeCost(line(1), 'long'));
  });

  it('s’achète une fois, se paie, se garde dans la sauvegarde et donne un succès', () => {
    const g = new Game(city());
    g.createLine('bus', [stop(0), stop(24)]);
    const id = g.state.lines[0].id;
    g.state.money = 1e6;
    const cost = upgradeCost(g.state.lines[0], 'lane');
    expect(g.buyUpgrade(id, 'lane')).toMatchObject({ ok: true });
    expect(g.state.money).toBe(1e6 - cost);
    expect(g.buyUpgrade(id, 'lane')).toMatchObject({ ok: false, reason: 'invalid' });
    expect(g.state.achievements).toContain('upgrade1');
    g.state.money = 10;
    expect(g.buyUpgrade(id, 'night')).toMatchObject({ ok: false, reason: 'funds' });
    g.state.money = 1e6;
    for (const up of ['long', 'night', 'comfort'] as const) g.buyUpgrade(id, up);
    expect(g.state.achievements).toContain('upgrade4');
    // un véhicule de plus coûte désormais le prix d'un long
    const before = g.state.money;
    g.setVehicles(id, 2);
    expect(before - g.state.money).toBeCloseTo(BALANCE.modes.bus.costVehicle * (1 + u.long.cost));
    const store = new Map<string, string>();
    const storage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) };
    saveGame(storage, g.state);
    expect(loadGame(storage, g.city.id, g.city.version)!.lines[0].upgrades).toEqual(['lane', 'long', 'night', 'comfort']);
  });
});

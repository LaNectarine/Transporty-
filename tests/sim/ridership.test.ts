import { describe, expect, it } from 'vitest';
import { BALANCE } from '../../src/sim/balance';
import { lineCells } from '../../src/sim/coverage';
import { computeStats } from '../../src/sim/ridership';
import type { Line, Mode, Stop } from '../../src/sim/types';
import { toyCity } from './helpers';

let nextId = 1;
function line(mode: Mode, stops: Stop[], vehicles = 1): Line {
  const lengthM = stops.slice(1).reduce((s, p, i) => s + Math.hypot(p.x - stops[i].x, p.y - stops[i].y), 0);
  return { id: nextId++, name: 'L', mode, color: '#000', stops, path: stops.map((s) => [s.x, s.y]), lengthM, vehicles };
}

/** Bande de 14 cellules : habitants à l'ouest (cellule 0), destinations réglables. */
function strip(dest: Record<number, number>, pop = 1000) {
  const city = toyCity({ cols: 14, rows: 1 });
  city.grid.pop[0] = pop;
  for (const [i, v] of Object.entries(dest)) city.grid.dest[Number(i)] = v;
  return city;
}

describe('couverture', () => {
  it('capte les cellules dont le centre est dans le rayon du mode', () => {
    const city = toyCity({ cols: 14, rows: 1 });
    // rayon bus 350 m autour de x = 125 : centres 125 et 375, pas 625
    expect([...lineCells(city, { mode: 'bus', stops: [{ x: 125, y: 125 }] })].sort()).toEqual([0, 1]);
  });
});

describe('fréquentation', () => {
  it("ne compte qu'une fois une cellule captée par deux arrêts de la même ligne", () => {
    const city = strip({ 0: 0.5 });
    const l = line('bus', [{ x: 125, y: 125 }, { x: 140, y: 125 }]);
    expect(computeStats(city, [l]).perLine.get(l.id)!.popCaptured).toBe(1000);
  });

  it('partage la population entre deux lignes qui captent la même cellule', () => {
    const city = strip({ 0: 0.5 });
    const a = line('bus', [{ x: 125, y: 125 }, { x: 140, y: 125 }]);
    const b = line('bus', [{ x: 100, y: 125 }, { x: 150, y: 125 }]);
    const stats = computeStats(city, [a, b]);
    expect(stats.perLine.get(a.id)!.popCaptured + stats.perLine.get(b.id)!.popCaptured).toBeCloseTo(1000, 6);
    expect(stats.perLine.get(a.id)!.popCaptured).toBeCloseTo(500, 6);
    expect(stats.servedShare).toBeCloseTo(1, 6);
  });

  it("n'a aucun voyageur sans destination desservie", () => {
    const city = strip({});
    const l = line('bus', [{ x: 125, y: 125 }, { x: 1125, y: 125 }]);
    expect(computeStats(city, [l]).perLine.get(l.id)!.riders).toBe(0);
  });

  it('applique la formule de demande', () => {
    const city = strip({ 0: 0.05 });
    const l = line('bus', [{ x: 125, y: 125 }, { x: 1125, y: 125 }], 50);
    const expected = 1000 * BALANCE.tripsPerResident * (0.05 * BALANCE.destGain) * BALANCE.modes.bus.speedFactor;
    expect(computeStats(city, [l]).perLine.get(l.id)!.demand).toBeCloseTo(expected, 6);
  });

  it("gagne des voyageurs grâce à une correspondance à moins de 150 m, pas au-delà", () => {
    const city = strip({ 0: 0.02, 12: 0.05 });
    const a = line('bus', [{ x: 125, y: 125 }, { x: 1125, y: 125 }], 50);
    const alone = computeStats(city, [a]).perLine.get(a.id)!.demand;
    const near = line('bus', [{ x: 1225, y: 125 }, { x: 3125, y: 125 }]);
    const far = line('bus', [{ x: 1325, y: 125 }, { x: 3125, y: 125 }]);
    expect(computeStats(city, [a, near]).perLine.get(a.id)!.demand).toBeGreaterThan(alone * 1.5);
    expect(computeStats(city, [a, far]).perLine.get(a.id)!.demand).toBeCloseTo(alone, 6);
    // ce que la correspondance rapporte est compté à part
    const linked = computeStats(city, [a, near]).perLine.get(a.id)!;
    expect(linked.transferRiders).toBeCloseTo(linked.riders - alone, 6);
    expect(computeStats(city, [a, far]).perLine.get(a.id)!.transferRiders).toBe(0);
  });

  it('sature d’abord aux heures de pointe, quand la ligne a encore de la place le reste du temps', () => {
    const l = line('bus', [{ x: 125, y: 125 }, { x: 1125, y: 125 }], 1);
    const m = BALANCE.modes.bus;
    const capacity = (m.capacity * BALANCE.turnover * BALANCE.serviceHoursPerMonth * m.speedKmh) / 2;
    // une demande à 95 % de la capacité : seule la pointe déborde
    const perPop = BALANCE.tripsPerResident * Math.min(1, 0.5 * BALANCE.destGain);
    const s = computeStats(strip({ 0: 0.5 }, (capacity * 0.95) / perPop), [l]).perLine.get(l.id)!;
    expect(s.demand).toBeCloseTo(capacity * 0.95, 3);
    expect(s.saturated).toBe(true);
    expect(s.periods.peak.riders).toBeCloseTo(s.periods.peak.capacity, 6);
    expect(s.periods.day.riders).toBeCloseTo(s.periods.day.demand, 6);
    expect(s.periods.off.riders).toBeCloseTo(s.periods.off.demand, 6);
    expect(s.riders).toBeLessThan(s.demand);
    const P = BALANCE.periods;
    expect(P.peak.demand + P.day.demand + P.off.demand).toBeCloseTo(1);
    expect(P.peak.capacity + P.day.capacity + P.off.capacity).toBeCloseTo(1);
  });

  it('plafonne la fréquentation à la capacité et signale la saturation', () => {
    const city = strip({ 0: 0.5 }, 5_000_000);
    const l = line('bus', [{ x: 125, y: 125 }, { x: 1125, y: 125 }], 1);
    const s = computeStats(city, [l]).perLine.get(l.id)!;
    const m = BALANCE.modes.bus;
    const capacity = (1 * m.capacity * BALANCE.turnover * BALANCE.serviceHoursPerMonth * m.speedKmh) / (2 * 1);
    expect(s.capacity).toBeCloseTo(capacity, 6);
    expect(s.riders).toBeCloseTo(capacity, 6);
    expect(s.saturated).toBe(true);
    const roomy = line('bus', [{ x: 125, y: 125 }, { x: 1125, y: 125 }], 1);
    const small = computeStats(strip({ 0: 0.5 }, 10), [roomy]).perLine.get(roomy.id)!;
    expect(small.saturated).toBe(false);
    expect(small.riders).toBeCloseTo(small.demand, 6);
  });

  it('donne au RER, et à lui seul, les voyageurs des gares hors carte', () => {
    const city = strip({ 0: 0.05 });
    city.offMapStations = [{ name: 'vers Ailleurs', x: 3000, y: 125, pop: 40_000, dest: 0.1 }];
    const stops = [{ x: 125, y: 125 }, { x: 2800, y: 125 }];
    const rer = line('rer', stops);
    const bus = line('bus', stops);
    expect(computeStats(city, [rer]).perLine.get(rer.id)!.popCaptured).toBe(1000 + 40_000 * BALANCE.offMapPopShare);
    expect(computeStats(city, [bus]).perLine.get(bus.id)!.popCaptured).toBe(1000);
  });

  it('calcule la part de population desservie', () => {
    const city = strip({ 0: 0.5 });
    city.grid.pop[13] = 3000;
    const l = line('bus', [{ x: 125, y: 125 }, { x: 140, y: 125 }]);
    expect(computeStats(city, [l]).servedShare).toBeCloseTo(0.25, 6);
    expect(computeStats(city, []).servedShare).toBe(0);
  });
});

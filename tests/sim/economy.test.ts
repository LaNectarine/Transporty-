import { describe, expect, it } from 'vitest';
import { BALANCE } from '../../src/sim/balance';
import { buildCost, extendCost, monthlyBalance, refund } from '../../src/sim/economy';
import type { Line, LineStats } from '../../src/sim/types';

const stats = (over: Partial<LineStats>): LineStats => ({
  demand: 0, capacity: 0, riders: 0, saturated: false, popCaptured: 0, popAround: 0, destFactor: 1, revenue: 0, upkeep: 0, overhead: 0, parkingPop: 0, periods: { peak: { demand: 0, capacity: 0, riders: 0 }, day: { demand: 0, capacity: 0, riders: 0 }, off: { demand: 0, capacity: 0, riders: 0 } }, transferRiders: 0, ...over,
});

describe('argent', () => {
  it('additionne kilomètres, arrêts et véhicules', () => {
    const m = BALANCE.modes.bus;
    expect(buildCost('bus', 5000, 10, 4)).toBe(5 * m.costKm + 10 * m.costStop + 4 * m.costVehicle);
  });

  it('fait payer un prolongement sans véhicule', () => {
    const m = BALANCE.modes.tram;
    expect(extendCost('tram', 2000, 1)).toBe(2 * m.costKm + m.costStop);
  });

  it('rembourse la moitié du coût de construction', () => {
    const line = { mode: 'bus', lengthM: 5000, stops: new Array(10).fill({ x: 0, y: 0 }), vehicles: 4 } as Line;
    expect(refund(line)).toBe(buildCost('bus', 5000, 10, 4) * BALANCE.refundShare);
  });

  it('calcule le solde mensuel : recettes + subvention − entretien', () => {
    const perLine = new Map([[1, stats({ revenue: 1000, upkeep: 300 })], [2, stats({ revenue: 500, upkeep: 900 })]]);
    const b = monthlyBalance({ perLine, totalRiders: 0, servedShare: 1, parkingUpkeep: 0 });
    expect(b.revenue).toBe(1500);
    expect(b.upkeep).toBe(1200);
    expect(b.subsidy).toBe(BALANCE.subsidyMax);
    expect(b.net).toBe(1500 + BALANCE.subsidyMax - 1200);
  });
});

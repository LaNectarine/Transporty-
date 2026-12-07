import { BALANCE } from './balance';
import type { NetworkStats } from './ridership';
import type { Line, Mode } from './types';

export function buildCost(mode: Mode, lengthM: number, stopCount: number, vehicles: number): number {
  const m = BALANCE.modes[mode];
  return Math.round((lengthM / 1000) * m.costKm + stopCount * m.costStop + vehicles * m.costVehicle);
}

export function extendCost(mode: Mode, addedLengthM: number, addedStops: number): number {
  return buildCost(mode, addedLengthM, addedStops, 0);
}

export function refund(line: Pick<Line, 'mode' | 'lengthM' | 'stops' | 'vehicles'>): number {
  return Math.round(buildCost(line.mode, line.lengthM, line.stops.length, line.vehicles) * BALANCE.refundShare);
}

export interface MonthlyBalance {
  revenue: number;
  subsidy: number;
  upkeep: number;
  net: number;
}

export function monthlyBalance(stats: NetworkStats): MonthlyBalance {
  let revenue = 0;
  let upkeep = 0;
  for (const s of stats.perLine.values()) {
    revenue += s.revenue;
    upkeep += s.upkeep;
  }
  upkeep += stats.parkingUpkeep ?? 0;
  const subsidy = BALANCE.subsidyMax * stats.servedShare;
  return { revenue, subsidy, upkeep, net: revenue + subsidy - upkeep };
}

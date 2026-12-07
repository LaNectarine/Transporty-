import type { CityData } from '../city/types';
import { BALANCE } from './balance';

/**
 * Automobilistes qu'un parking relais peut amener au réseau : ceux qui arrivent de plus loin que la carte,
 * plus une part des habitants des alentours, dans la limite des places du parking.
 */
export function parkingDrivers(city: CityData, p: { x: number; y: number }): number {
  const rules = BALANCE.parking;
  const g = city.grid;
  const c0 = Math.max(0, Math.floor((p.x - rules.catchM - g.originX) / g.cell));
  const c1 = Math.min(g.cols - 1, Math.floor((p.x + rules.catchM - g.originX) / g.cell));
  const r0 = Math.max(0, Math.floor((p.y - rules.catchM - g.originY) / g.cell));
  const r1 = Math.min(g.rows - 1, Math.floor((p.y + rules.catchM - g.originY) / g.cell));
  let around = 0;
  for (let r = r0; r <= r1; r++) {
    for (let c = c0; c <= c1; c++) {
      const cx = g.originX + (c + 0.5) * g.cell;
      const cy = g.originY + (r + 0.5) * g.cell;
      if (Math.hypot(cx - p.x, cy - p.y) <= rules.catchM) around += g.pop[r * g.cols + c];
    }
  }
  return Math.min(rules.pop, Math.round(rules.base + around * rules.share));
}

import type { CityData } from '../city/types';
import { BALANCE } from './balance';
import type { Line } from './types';

/** Indices des cellules dont le centre est dans le rayon d'au moins un arrêt de la ligne. */
export function lineCells(city: CityData, line: Pick<Line, 'mode' | 'stops'>): Set<number> {
  const g = city.grid;
  const radius = BALANCE.modes[line.mode].radius;
  const cells = new Set<number>();
  for (const s of line.stops) {
    const c0 = Math.max(0, Math.floor((s.x - radius - g.originX) / g.cell));
    const c1 = Math.min(g.cols - 1, Math.floor((s.x + radius - g.originX) / g.cell));
    const r0 = Math.max(0, Math.floor((s.y - radius - g.originY) / g.cell));
    const r1 = Math.min(g.rows - 1, Math.floor((s.y + radius - g.originY) / g.cell));
    for (let r = r0; r <= r1; r++) {
      for (let c = c0; c <= c1; c++) {
        const cx = g.originX + (c + 0.5) * g.cell;
        const cy = g.originY + (r + 0.5) * g.cell;
        if (Math.hypot(cx - s.x, cy - s.y) <= radius) cells.add(r * g.cols + c);
      }
    }
  }
  return cells;
}

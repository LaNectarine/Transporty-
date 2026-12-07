import { BALANCE } from './balance';
import type { Line } from './types';

/** Un point de correspondance : des arrêts de lignes différentes à quelques pas les uns des autres. */
export interface Hub {
  x: number;
  y: number;
  lineIds: number[];
}

/** Les lignes en correspondance avec celle-ci. */
export function transfersOf(lines: Line[], line: Line): Line[] {
  const d = BALANCE.transferDistM;
  return lines.filter((o) => o.id !== line.id && o.stops.some((s) => line.stops.some((t) => Math.hypot(s.x - t.x, s.y - t.y) <= d)));
}

/** Tous les points de correspondance du réseau, un par groupe d'arrêts voisins. */
export function transferHubs(lines: Line[]): Hub[] {
  const d = BALANCE.transferDistM;
  const hubs: { xs: number; ys: number; n: number; ids: Set<number> }[] = [];
  lines.forEach((a, i) => {
    for (const s of a.stops) {
      for (let j = i + 1; j < lines.length; j++) {
        const t = lines[j].stops.find((q) => Math.hypot(q.x - s.x, q.y - s.y) <= d);
        if (!t) continue;
        const x = (s.x + t.x) / 2;
        const y = (s.y + t.y) / 2;
        // un même carrefour ne reçoit qu'un repère
        let hub = hubs.find((h) => Math.hypot(h.xs / h.n - x, h.ys / h.n - y) <= d * 1.5);
        if (!hub) hubs.push((hub = { xs: 0, ys: 0, n: 0, ids: new Set() }));
        hub.xs += x;
        hub.ys += y;
        hub.n += 1;
        hub.ids.add(a.id).add(lines[j].id);
      }
    }
  });
  return hubs.map((h) => ({ x: h.xs / h.n, y: h.ys / h.n, lineIds: [...h.ids].sort((p, q) => p - q) }));
}

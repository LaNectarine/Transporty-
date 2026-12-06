import { BALANCE } from './balance';
import type { Line } from './types';
import { lineTraits } from './upgrades';

/** Minutes d'attente à chaque montée, et minutes de marche pour une correspondance. */
const WAIT = 3;
const CHANGE = 1;

/**
 * Meilleur temps de trajet (minutes, attente comprise) entre deux lieux par le réseau, correspondances
 * permises, ou null s'ils ne sont pas reliés. Un lieu est desservi par un arrêt dans le rayon de son mode.
 */
export function travelMinutes(lines: Line[], a: { x: number; y: number }, b: { x: number; y: number }): number | null {
  interface Node { line: number; x: number; y: number; end: boolean }
  const nodes: Node[] = [];
  const first: number[] = [];
  /** minutes entre un arrêt et le suivant sur sa ligne */
  const hop: number[] = [];
  const time: number[] = [];
  lines.forEach((l, li) => {
    const m = BALANCE.modes[l.mode];
    const speed = lineTraits(l).speedKmh;
    let straight = 0;
    for (let i = 1; i < l.stops.length; i++) straight += Math.hypot(l.stops[i].x - l.stops[i - 1].x, l.stops[i].y - l.stops[i - 1].y);
    // le tracé réel est plus long que la ligne droite entre arrêts
    const detour = straight > 0 ? Math.max(1, l.lengthM / straight) : 1;
    first.push(nodes.length);
    l.stops.forEach((s, i) => {
      const next = l.stops[i + 1];
      hop.push(next ? ((Math.hypot(next.x - s.x, next.y - s.y) * detour) / 1000 / speed) * 60 : Infinity);
      nodes.push({ line: li, x: s.x, y: s.y, end: Math.hypot(s.x - b.x, s.y - b.y) <= m.radius });
      time.push(Math.hypot(s.x - a.x, s.y - a.y) <= m.radius ? WAIT : Infinity);
    });
  });
  const done = new Uint8Array(nodes.length);
  for (;;) {
    let k = -1;
    for (let i = 0; i < nodes.length; i++) if (!done[i] && time[i] < Infinity && (k < 0 || time[i] < time[k])) k = i;
    if (k < 0) return null;
    if (nodes[k].end) return Math.ceil(time[k] - 1e-9);
    done[k] = 1;
    const n = nodes[k];
    // arrêt suivant et arrêt précédent sur la même ligne
    if (k + 1 < nodes.length && nodes[k + 1].line === n.line) time[k + 1] = Math.min(time[k + 1], time[k] + hop[k]);
    if (k > first[n.line]) time[k - 1] = Math.min(time[k - 1], time[k] + hop[k - 1]);
    // correspondance à pied vers une autre ligne
    for (let j = 0; j < nodes.length; j++) {
      const o = nodes[j];
      if (done[j] || o.line === n.line || Math.hypot(o.x - n.x, o.y - n.y) > BALANCE.transferDistM) continue;
      time[j] = Math.min(time[j], time[k] + CHANGE + WAIT);
    }
  }
}

/** Temps d'un trajet direct, sans détour inutile, dans un mode donné : sert à fixer un objectif réaliste. */
export function idealMinutes(mode: Line['mode'], distM: number): number {
  return ((distM * 1.25) / 1000 / BALANCE.modes[mode].speedKmh) * 60 + WAIT;
}

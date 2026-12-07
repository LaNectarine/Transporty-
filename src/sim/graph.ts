import type { Graph, Pt, RoadClass } from '../city/types';

export type EdgeFilter = (cls?: RoadClass) => boolean;

export interface NavGraph {
  /** Nœud le plus proche ayant au moins une arête acceptée par le filtre. */
  nearest(p: Pt, maxDist: number, filter?: EdgeFilter): { node: number; pt: Pt } | null;
  /** Plus court chemin (A*) en n'empruntant que les arêtes acceptées. */
  path(a: number, b: number, filter?: EdgeFilter): Pt[] | null;
}

const BUCKET = 200;

class MinHeap {
  private items: { n: number; f: number }[] = [];
  get size(): number {
    return this.items.length;
  }
  push(n: number, f: number): void {
    const a = this.items;
    a.push({ n, f });
    let i = a.length - 1;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (a[parent].f <= a[i].f) break;
      [a[parent], a[i]] = [a[i], a[parent]];
      i = parent;
    }
  }
  pop(): number {
    const a = this.items;
    const top = a[0].n;
    const last = a.pop()!;
    if (a.length > 0) {
      a[0] = last;
      let i = 0;
      for (;;) {
        const l = i * 2 + 1;
        const r = l + 1;
        let m = i;
        if (l < a.length && a[l].f < a[m].f) m = l;
        if (r < a.length && a[r].f < a[m].f) m = r;
        if (m === i) break;
        [a[m], a[i]] = [a[i], a[m]];
        i = m;
      }
    }
    return top;
  }
}

export function buildNavGraph(g: Graph): NavGraph {
  const adj: { to: number; len: number; cls?: RoadClass }[][] = g.nodes.map(() => []);
  for (const e of g.edges) {
    const len = Math.hypot(g.nodes[e.a][0] - g.nodes[e.b][0], g.nodes[e.a][1] - g.nodes[e.b][1]);
    adj[e.a].push({ to: e.b, len, cls: e.cls });
    adj[e.b].push({ to: e.a, len, cls: e.cls });
  }
  const buckets = new Map<string, number[]>();
  g.nodes.forEach(([x, y], i) => {
    const k = `${Math.floor(x / BUCKET)},${Math.floor(y / BUCKET)}`;
    const b = buckets.get(k);
    if (b) b.push(i);
    else buckets.set(k, [i]);
  });

  return {
    nearest(p, maxDist, filter) {
      const reach = Math.ceil(maxDist / BUCKET);
      const bx = Math.floor(p[0] / BUCKET);
      const by = Math.floor(p[1] / BUCKET);
      let best = -1;
      let bestD = maxDist;
      for (let dx = -reach; dx <= reach; dx++) {
        for (let dy = -reach; dy <= reach; dy++) {
          for (const i of buckets.get(`${bx + dx},${by + dy}`) ?? []) {
            const d = Math.hypot(g.nodes[i][0] - p[0], g.nodes[i][1] - p[1]);
            if (d > bestD) continue;
            if (filter && !adj[i].some((e) => filter(e.cls))) continue;
            bestD = d;
            best = i;
          }
        }
      }
      return best < 0 ? null : { node: best, pt: g.nodes[best] };
    },

    path(a, b, filter) {
      if (a === b) return [g.nodes[a]];
      const goal = g.nodes[b];
      const h = (n: number) => Math.hypot(g.nodes[n][0] - goal[0], g.nodes[n][1] - goal[1]);
      const cost = new Map<number, number>([[a, 0]]);
      const from = new Map<number, number>();
      const done = new Set<number>();
      const open = new MinHeap();
      open.push(a, h(a));
      while (open.size > 0) {
        const n = open.pop();
        if (n === b) {
          const out: Pt[] = [];
          for (let c: number | undefined = b; c !== undefined; c = from.get(c)) out.push(g.nodes[c]);
          return out.reverse();
        }
        if (done.has(n)) continue;
        done.add(n);
        for (const e of adj[n]) {
          if (filter && !filter(e.cls)) continue;
          const c = cost.get(n)! + e.len;
          if (c < (cost.get(e.to) ?? Infinity)) {
            cost.set(e.to, c);
            from.set(e.to, n);
            open.push(e.to, c + h(e.to));
          }
        }
      }
      return null;
    },
  };
}

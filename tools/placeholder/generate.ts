import type { CityData, Graph, Pt, RoadClass } from '../../src/city/types';
import { ARTERIALS, BASINS, BOUNDS, OFF_MAP, PARKS, QUARTIERS, RAIL, RIVERS, type Quartier } from './montpellier';

const CELL = 250;
const MASK = 10; // maille du masque d'occupation, m

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const r1 = (v: number) => Math.round(v * 10) / 10;
const dist = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1]);

/** Courbe de Catmull-Rom passant par tous les points, échantillonnée tous les `step` mètres environ. */
function smooth(pts: Pt[], step: number): Pt[] {
  const out: Pt[] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[Math.min(pts.length - 1, i + 2)];
    const n = Math.max(1, Math.round(dist(p1, p2) / step));
    for (let k = 0; k < n; k++) {
      const t = k / n;
      const t2 = t * t;
      const t3 = t2 * t;
      const f = (a: number, b: number, c: number, d: number) =>
        0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
      out.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]);
    }
  }
  out.push(pts[pts.length - 1]);
  return out;
}

function ribbon(line: Pt[], width: number): Pt[] {
  const left: Pt[] = [];
  const right: Pt[] = [];
  for (let i = 0; i < line.length; i++) {
    const a = line[Math.max(0, i - 1)];
    const b = line[Math.min(line.length - 1, i + 1)];
    const len = dist(a, b) || 1;
    const nx = (-(b[1] - a[1]) / len) * (width / 2);
    const ny = ((b[0] - a[0]) / len) * (width / 2);
    left.push([r1(line[i][0] + nx), r1(line[i][1] + ny)]);
    right.push([r1(line[i][0] - nx), r1(line[i][1] - ny)]);
  }
  return left.concat(right.reverse());
}

class Mask {
  readonly cols = Math.ceil((BOUNDS.maxX - BOUNDS.minX) / MASK);
  readonly rows = Math.ceil((BOUNDS.maxY - BOUNDS.minY) / MASK);
  readonly data = new Uint8Array(this.cols * this.rows);

  private idx(x: number, y: number): number {
    const c = Math.floor((x - BOUNDS.minX) / MASK);
    const r = Math.floor((y - BOUNDS.minY) / MASK);
    if (c < 0 || r < 0 || c >= this.cols || r >= this.rows) return -1;
    return r * this.cols + c;
  }

  get(x: number, y: number): boolean {
    const i = this.idx(x, y);
    return i < 0 || this.data[i] === 1;
  }

  disc(x: number, y: number, radius: number): void {
    for (let dy = -radius; dy <= radius; dy += MASK) {
      for (let dx = -radius; dx <= radius; dx += MASK) {
        if (dx * dx + dy * dy > radius * radius) continue;
        const i = this.idx(x + dx, y + dy);
        if (i >= 0) this.data[i] = 1;
      }
    }
  }

  line(pts: Pt[], halfWidth: number): void {
    for (let i = 0; i < pts.length - 1; i++) {
      const n = Math.max(1, Math.ceil(dist(pts[i], pts[i + 1]) / MASK));
      for (let k = 0; k <= n; k++) {
        const t = k / n;
        this.disc(
          pts[i][0] + (pts[i + 1][0] - pts[i][0]) * t,
          pts[i][1] + (pts[i + 1][1] - pts[i][1]) * t,
          halfWidth,
        );
      }
    }
  }
}

function blob(x: number, y: number, radius: number, rand: () => number): Pt[] {
  const pts: Pt[] = [];
  const n = 18;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const rr = radius * (0.82 + rand() * 0.3);
    pts.push([r1(x + Math.cos(a) * rr), r1(y + Math.sin(a) * rr)]);
  }
  return pts;
}

function ownerOf(x: number, y: number): Quartier | null {
  let best: Quartier | null = null;
  let bestD = 1;
  for (const k of QUARTIERS) {
    const d = Math.hypot(x - k.x, y - k.y) / k.r;
    if (d < bestD) {
      bestD = d;
      best = k;
    }
  }
  return best;
}

class GraphBuilder {
  nodes: Pt[] = [];
  edges: { a: number; b: number; cls: RoadClass }[] = [];
  private seen = new Set<string>();
  private buckets = new Map<string, number[]>();
  private static readonly B = 60;

  private key(x: number, y: number): string {
    return `${Math.floor(x / GraphBuilder.B)},${Math.floor(y / GraphBuilder.B)}`;
  }

  near(p: Pt, radius: number): number {
    let best = -1;
    let bestD = radius;
    const bx = Math.floor(p[0] / GraphBuilder.B);
    const by = Math.floor(p[1] / GraphBuilder.B);
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        for (const i of this.buckets.get(`${bx + dx},${by + dy}`) ?? []) {
          const d = dist(this.nodes[i], p);
          if (d < bestD) {
            bestD = d;
            best = i;
          }
        }
      }
    }
    return best;
  }

  /** Ajoute un nœud, ou réutilise un nœud existant à moins de `merge` mètres. */
  node(p: Pt, merge: number): number {
    const hit = merge > 0 ? this.near(p, merge) : -1;
    if (hit >= 0) return hit;
    const i = this.nodes.length;
    this.nodes.push([r1(p[0]), r1(p[1])]);
    const k = this.key(p[0], p[1]);
    const bucket = this.buckets.get(k);
    if (bucket) bucket.push(i);
    else this.buckets.set(k, [i]);
    return i;
  }

  edge(a: number, b: number, cls: RoadClass): void {
    if (a === b) return;
    const k = a < b ? `${a}-${b}` : `${b}-${a}`;
    if (this.seen.has(k)) return;
    this.seen.add(k);
    this.edges.push({ a, b, cls });
  }

  /** Ne garde que le plus grand ensemble connexe. */
  finish(): Graph & { edges: { a: number; b: number; cls: RoadClass }[] } {
    const parent = this.nodes.map((_, i) => i);
    const find = (i: number): number => {
      while (parent[i] !== i) {
        parent[i] = parent[parent[i]];
        i = parent[i];
      }
      return i;
    };
    for (const e of this.edges) parent[find(e.a)] = find(e.b);
    const size = new Map<number, number>();
    this.nodes.forEach((_, i) => size.set(find(i), (size.get(find(i)) ?? 0) + 1));
    let root = 0;
    let max = 0;
    for (const [k, v] of size) {
      if (v > max) {
        max = v;
        root = k;
      }
    }
    const remap = new Map<number, number>();
    const nodes: Pt[] = [];
    this.nodes.forEach((p, i) => {
      if (find(i) === root) {
        remap.set(i, nodes.length);
        nodes.push(p);
      }
    });
    const edges = this.edges
      .filter((e) => remap.has(e.a) && remap.has(e.b))
      .map((e) => ({ a: remap.get(e.a)!, b: remap.get(e.b)!, cls: e.cls }));
    return { nodes, edges };
  }
}

export function generateMontpellier(seed = 34): CityData {
  const rand = mulberry32(seed);
  const mask = new Mask();

  // --- eau, parcs, rail -------------------------------------------------
  const water: Pt[][] = [];
  const parks: Pt[][] = [];
  for (const river of RIVERS) {
    const line = smooth(river.pts, 80);
    water.push(ribbon(line, river.width));
    mask.line(line, river.width / 2 + 14);
    if (river.width > 30) parks.push(ribbon(line, river.width + 130));
  }
  for (const b of BASINS) {
    const c = Math.cos(b.angle);
    const s = Math.sin(b.angle);
    const corner = (u: number, v: number): Pt => [r1(b.x + u * c - v * s), r1(b.y + u * s + v * c)];
    water.push([corner(-b.w / 2, -b.h / 2), corner(b.w / 2, -b.h / 2), corner(b.w / 2, b.h / 2), corner(-b.w / 2, b.h / 2)]);
    mask.line([corner(-b.w / 2, 0), corner(b.w / 2, 0)], b.h / 2 + 12);
  }
  for (const p of PARKS) {
    parks.push(blob(p.x, p.y, p.r, rand));
    mask.disc(p.x, p.y, p.r * 0.9);
  }

  const railLine = smooth(RAIL, 100);
  mask.line(railLine, 18);
  const rails: Graph = {
    nodes: railLine.map(([x, y]) => [r1(x), r1(y)] as Pt),
    edges: railLine.slice(1).map((_, i) => ({ a: i, b: i + 1 })),
  };

  // --- rues -------------------------------------------------------------
  const gb = new GraphBuilder();
  for (const art of ARTERIALS) {
    const line = smooth(art.pts, 90);
    mask.line(line, art.cls === 'motorway' ? 22 : art.cls === 'primary' ? 14 : 11);
    let prev = -1;
    for (const p of line) {
      const n = gb.node(p, 40);
      if (prev >= 0) gb.edge(prev, n, art.cls);
      prev = n;
    }
  }
  const arterialNodeCount = gb.nodes.length;

  interface Street { a: number; b: number; q: Quartier }
  const streets: Street[] = [];
  for (const k of QUARTIERS) {
    const angle = rand() * Math.PI;
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    const n = Math.ceil(k.r / k.spacing);
    const ids = new Map<string, number>();
    for (let i = -n; i <= n; i++) {
      for (let j = -n; j <= n; j++) {
        const jx = (rand() - 0.5) * k.spacing * 0.3;
        const jy = (rand() - 0.5) * k.spacing * 0.3;
        const u = i * k.spacing + jx;
        const v = j * k.spacing + jy;
        const x = k.x + u * c - v * s;
        const y = k.y + u * s + v * c;
        if (ownerOf(x, y) !== k) continue;
        if (x < BOUNDS.minX + 50 || x > BOUNDS.maxX - 50 || y < BOUNDS.minY + 50 || y > BOUNDS.maxY - 50) continue;
        if (mask.get(x, y) && gb.near([x, y], 45) < 0) continue; // dans l'eau, un parc ou sur les voies
        const hit = gb.near([x, y], 45);
        ids.set(`${i},${j}`, hit >= 0 && hit < arterialNodeCount ? hit : gb.node([x, y], 0));
      }
    }
    for (let i = -n; i <= n; i++) {
      for (let j = -n; j <= n; j++) {
        const a = ids.get(`${i},${j}`);
        if (a === undefined) continue;
        for (const [di, dj] of [[1, 0], [0, 1]] as const) {
          const b = ids.get(`${i + di},${j + dj}`);
          if (b === undefined || rand() < 0.07) continue;
          const lineIndex = di === 1 ? j : i;
          const cls: RoadClass = ((lineIndex % 4) + 4) % 4 === 0 ? 'tertiary' : 'residential';
          const before = gb.edges.length;
          gb.edge(a, b, cls);
          if (gb.edges.length > before) streets.push({ a, b, q: k });
        }
      }
    }
  }

  // --- bâtiments --------------------------------------------------------
  // Les bâtiments utilisent les positions d'avant élagage : un bâtiment au bord d'une rue
  // retirée du graphe reste simplement un bâtiment.
  const buildings: { poly: Pt[]; h: number }[] = [];
  const cols = Math.round((BOUNDS.maxX - BOUNDS.minX) / CELL);
  const rows = Math.round((BOUNDS.maxY - BOUNDS.minY) / CELL);
  const floorByQuartier = new Map<Quartier, Map<number, number>>();
  const destByQuartier = new Map<Quartier, Map<number, number>>();
  for (const k of QUARTIERS) {
    floorByQuartier.set(k, new Map());
    destByQuartier.set(k, new Map());
  }
  const cellOf = (x: number, y: number) =>
    Math.min(rows - 1, Math.max(0, Math.floor((y - BOUNDS.minY) / CELL))) * cols +
    Math.min(cols - 1, Math.max(0, Math.floor((x - BOUNDS.minX) / CELL)));

  for (const st of streets) {
    const A = gb.nodes[st.a];
    const B = gb.nodes[st.b];
    const len = dist(A, B);
    if (len < 40) continue;
    const ux = (B[0] - A[0]) / len;
    const uy = (B[1] - A[1]) / len;
    const k = st.q;
    for (const side of [1, -1]) {
      const nx = -uy * side;
      const ny = ux * side;
      let t = 13;
      while (t < len - 13) {
        const w = Math.min(13 + rand() * 18, len - 13 - t);
        const depth = 11 + rand() * 11;
        const gap = (1 - k.fill) * (3 + rand() * 12);
        if (w < 7) break;
        const cx = A[0] + ux * (t + w / 2) + nx * (7 + depth / 2);
        const cy = A[1] + uy * (t + w / 2) + ny * (7 + depth / 2);
        const dq = Math.hypot(cx - k.x, cy - k.y) / k.r;
        const keep = rand() < k.fill * (1 - 0.3 * dq * dq);
        // on teste le centre et les quatre coins contre le masque
        const corners: Pt[] = [
          [t, 7], [t + w, 7], [t + w, 7 + depth], [t, 7 + depth],
        ].map(([along, across]) => [A[0] + ux * along + nx * across, A[1] + uy * along + ny * across] as Pt);
        const free = !mask.get(cx, cy) && corners.every(([x, y]) => !mask.get(x, y));
        if (keep && free) {
          const centrality = 1 - Math.min(1, dq);
          const tall = rand() < 0.12 ? 1 : rand() * 0.6;
          const h = Math.round(k.hMin + (k.hMax - k.hMin) * tall * (0.5 + 0.5 * centrality));
          buildings.push({ poly: corners.map(([x, y]) => [r1(x), r1(y)] as Pt), h: Math.min(60, Math.max(3, h)) });
          mask.line([corners[0], corners[2]], 6);
          mask.line([corners[1], corners[3]], 6);
          const floor = w * depth * (h / 3);
          const cell = cellOf(cx, cy);
          const fm = floorByQuartier.get(k)!;
          fm.set(cell, (fm.get(cell) ?? 0) + floor);
          const dm = destByQuartier.get(k)!;
          dm.set(cell, (dm.get(cell) ?? 0) + floor * Math.exp(-(dq * dq) / 0.18));
        }
        t += w + gap;
      }
    }
  }

  // --- grilles ----------------------------------------------------------
  const popF = new Array<number>(cols * rows).fill(0);
  const dest = new Array<number>(cols * rows).fill(0);
  const destTotal = QUARTIERS.reduce((s, k) => s + k.dest, 0);
  for (const k of QUARTIERS) {
    const fm = floorByQuartier.get(k)!;
    const fsum = [...fm.values()].reduce((s, v) => s + v, 0);
    for (const [cell, v] of fm) popF[cell] += (k.pop * v) / fsum;
    const dm = destByQuartier.get(k)!;
    const dsum = [...dm.values()].reduce((s, v) => s + v, 0);
    for (const [cell, v] of dm) dest[cell] += ((k.dest / destTotal) * v) / dsum;
  }
  const pop = popF.map(Math.round);
  const total = QUARTIERS.reduce((s, k) => s + k.pop, 0);
  let biggest = 0;
  pop.forEach((v, i) => {
    if (v > pop[biggest]) biggest = i;
  });
  pop[biggest] += total - pop.reduce((s, v) => s + v, 0);
  const dsumAll = dest.reduce((s, v) => s + v, 0);
  for (let i = 0; i < dest.length; i++) dest[i] /= dsumAll;

  const roads = gb.finish();
  const railEnds = { start: rails.nodes[0], end: rails.nodes[rails.nodes.length - 1] };

  return {
    id: 'montpellier',
    name: 'Montpellier',
    provisional: true,
    version: 'provisoire-1',
    bounds: { ...BOUNDS },
    buildings,
    roads,
    rails,
    water,
    parks,
    grid: { cell: CELL, cols, rows, originX: BOUNDS.minX, originY: BOUNDS.minY, pop, dest },
    offMapStations: OFF_MAP.map((o) => ({
      name: o.name,
      x: railEnds[o.end][0],
      y: railEnds[o.end][1],
      pop: o.pop,
      dest: o.dest / destTotal,
    })),
    labels: QUARTIERS.map((k) => ({ name: k.name, x: k.x, y: k.y })),
  };
}

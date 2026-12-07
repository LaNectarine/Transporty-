import type { SeaGrid, CityData, Graph, OffMapStation, Pt, RoadClass, TransitLine } from '../../src/city/types';

/** Élément d'une réponse Overpass (`out geom`). */
export interface OsmElement {
  type: 'node' | 'way' | 'relation';
  id: number;
  tags?: Record<string, string>;
  lat?: number;
  lon?: number;
  /** centre d'un tracé ou d'une relation, quand la requête le demande */
  center?: { lat: number; lon: number };
  nodes?: number[];
  geometry?: ({ lat: number; lon: number } | null)[];
  members?: { type: string; role: string; ref?: number; lat?: number; lon?: number; geometry?: ({ lat: number; lon: number } | null)[] }[];
}

export interface ImportOptions {
  id: string;
  name: string;
  /** point (0, 0) de la carte */
  origin: { lat: number; lon: number };
  bbox: { south: number; west: number; north: number; east: number };
  /** habitants de la commune, répartis sur ses logements */
  /** suffixe de version, à changer quand l'emprise de la carte change (les anciennes parties ne s'y retrouveraient pas) */
  revision?: string;
  population: number;
  /** nom de la commune qui totalise `population`, quand les données en contiennent plusieurs */
  commune?: string;
  version: string;
  /** étiquettes de secours quand les données ne contiennent aucun nom de quartier */
  fallbackLabels?: { name: string; x: number; y: number }[];
  /** lieux connus que les habitants demandent à relier */
  /** `dest` : part des destinations de la ville que le lieu attire en plus de ses bâtiments (0,01 = 1 %) ;
   *  `visitors` : estivants et visiteurs logés sur place, comptés comme habitants autour du lieu */
  places?: { name: string; lat: number; lon: number; kind: string; dest?: number; visitors?: number }[];
  /** réseau réel à montrer en calque : son nom, et le motif qui reconnaît ses lignes de bus */
  /** `stops` : nœuds d'arrêt du réseau réel (membres de ses lignes), fournis à part des autres sources */
  /** `ref` : numéro d'une ligne quand la donnée ne le porte pas dans son champ habituel */
  transit?: { name: string; network: RegExp; stops?: OsmElement[]; ref?: (tags: Record<string, string>) => string | undefined };
  /** gares hors carte, là où les voies quittent la carte à l'ouest puis à l'est */
  offMap?: { west: { name: string; pop: number; dest: number }; east: { name: string; pop: number; dest: number } };
  /** multiplie la demande de transport, pour qu'une petite ville reste jouable avec les mêmes prix */
  demandScale?: number;
}

/** Couleurs nommées que l'on rencontre dans les données, en version douce. */
const NAMED_COLOURS: Record<string, string> = {
  red: '#d9534f', orange: '#e8943a', yellow: '#e2c044', green: '#5fae6b', blue: '#4f8fd0', purple: '#9166c4',
  brown: '#9b7653', black: '#4a4a52', pink: '#dd6fa5', grey: '#8d8a84', gray: '#8d8a84',
};
/** Pour les lignes sans couleur connue. */
const SPARE_COLOURS = ['#3fa7a0', '#c96f8f', '#7d8fd6', '#b0a13c', '#d07f5a', '#6aa3c2', '#a57fc9', '#74a86a'];

/** « Lycée polyvalent privé Jean Mermoz » → « Lycée Jean Mermoz » ; les sections et annexes ne comptent pas. */
export function schoolName(raw: string): string {
  if (/^section|segpa/i.test(raw) && !/^(lycée|collège)/i.test(raw)) return '';
  const m = /(lyc[ée]e|coll[èe]g[ei])\s+(.*)$/i.exec(raw);
  if (!m) return '';
  const rest = m[2]
    .replace(/(?<![\wà-ÿ])(g[ée]n[ée]ral|et|technologique|polyvalent|professionnel|priv[ée]|agricole|public|SEGPA)(?![\wà-ÿ])/gi, ' ')
    .replace(/\(.*?\)/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^(d[eu]s?|la|les?) /i, (w) => w.toLowerCase());
  const tidy = rest === rest.toUpperCase() && rest.length > 3 ? rest[0] + rest.slice(1).toLowerCase() : rest;
  return tidy ? `${/^l/i.test(m[1]) ? 'Lycée' : 'Collège'} ${tidy}` : '';
}

/** Taille des cases (m) qui servent à reconnaître la mer. */
const SEA_CELL = 6;
/** Taille des cases (m) où les navettes naviguent : un multiple de SEA_CELL. */
const SEA_NAV_CELL = 60;

/**
 * La mer, déduite du trait de côte : dans les données, la terre est toujours à gauche du trait.
 * La carte est découpée en petites cases ; le trait fait barrage, chaque zone fermée est classée
 * mer ou terre selon le côté du trait qu'elle touche le plus, puis la mer est rendue en bandes.
 */
function seaPolygons(coast: Pt[][], b: { minX: number; minY: number; maxX: number; maxY: number }): { polys: Pt[][]; nav?: SeaGrid; ashore(p: Pt): Pt } {
  if (coast.length === 0) return { polys: [], ashore: (p) => p };
  const cols = Math.ceil((b.maxX - b.minX) / SEA_CELL);
  const rows = Math.ceil((b.maxY - b.minY) / SEA_CELL);
  const zone = new Int32Array(cols * rows); // 0 = pas encore vu, -1 = trait de côte
  const at = (x: number, y: number) => {
    const c = Math.floor((x - b.minX) / SEA_CELL);
    const r = Math.floor((y - b.minY) / SEA_CELL);
    return c < 0 || r < 0 || c >= cols || r >= rows ? -1 : r * cols + c;
  };
  for (const line of coast) {
    for (let i = 1; i < line.length; i++) {
      const [ax, ay] = line[i - 1];
      const [bx, by] = line[i];
      const steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / (SEA_CELL / 3)));
      for (let s = 0; s <= steps; s++) {
        const k = at(ax + ((bx - ax) * s) / steps, ay + ((by - ay) * s) / steps);
        if (k >= 0) zone[k] = -1;
      }
    }
  }
  // zones fermées par le trait
  let zones = 0;
  const stack: number[] = [];
  for (let start = 0; start < zone.length; start++) {
    if (zone[start] !== 0) continue;
    zones++;
    zone[start] = zones;
    stack.push(start);
    while (stack.length) {
      const k = stack.pop()!;
      const c = k % cols;
      if (c > 0 && zone[k - 1] === 0) { zone[k - 1] = zones; stack.push(k - 1); }
      if (c < cols - 1 && zone[k + 1] === 0) { zone[k + 1] = zones; stack.push(k + 1); }
      if (k >= cols && zone[k - cols] === 0) { zone[k - cols] = zones; stack.push(k - cols); }
      if (k < zone.length - cols && zone[k + cols] === 0) { zone[k + cols] = zones; stack.push(k + cols); }
    }
  }
  // vote : à droite du trait la mer, à gauche la terre
  const votes = new Float64Array(zones + 1);
  const reach = SEA_CELL * 2.5;
  for (const line of coast) {
    for (let i = 1; i < line.length; i++) {
      const [ax, ay] = line[i - 1];
      const [bx, by] = line[i];
      const len = Math.hypot(bx - ax, by - ay);
      if (len < 1) continue;
      const nx = (by - ay) / len; // vers la droite du sens de parcours
      const ny = -(bx - ax) / len;
      const mx = (ax + bx) / 2;
      const my = (ay + by) / 2;
      const right = at(mx + nx * reach, my + ny * reach);
      const left = at(mx - nx * reach, my - ny * reach);
      if (right >= 0 && zone[right] > 0) votes[zone[right]] += len;
      if (left >= 0 && zone[left] > 0) votes[zone[left]] -= len;
    }
  }
  // bandes : par rangée, puis fusion des bandes identiques d'une rangée à l'autre ;
  // le trait lui-même compte pour la mer quand il la touche, pour ne pas laisser de liseré
  const isSea = (k: number) => zone[k] > 0 && votes[zone[k]] > 0;
  const sea = new Uint8Array(cols * rows);
  for (let k = 0; k < sea.length; k++) {
    if (isSea(k)) sea[k] = 1;
    else if (zone[k] === -1) {
      const c = k % cols;
      if ((c > 0 && isSea(k - 1)) || (c < cols - 1 && isSea(k + 1)) || (k >= cols && isSea(k - cols)) || (k < sea.length - cols && isSea(k + cols))) sea[k] = 1;
    }
  }
  const out: Pt[][] = [];
  let open = new Map<string, { c0: number; c1: number; r0: number }>();
  const close = (v: { c0: number; c1: number; r0: number }, r1: number) => {
    const x0 = b.minX + v.c0 * SEA_CELL;
    const x1 = Math.min(b.maxX, b.minX + v.c1 * SEA_CELL);
    const y0 = b.minY + v.r0 * SEA_CELL;
    const y1 = Math.min(b.maxY, b.minY + r1 * SEA_CELL);
    out.push([[x0, y0], [x1, y0], [x1, y1], [x0, y1]]);
  };
  for (let r = 0; r <= rows; r++) {
    const next = new Map<string, { c0: number; c1: number; r0: number }>();
    if (r < rows) {
      let c = 0;
      while (c < cols) {
        if (!sea[r * cols + c]) { c++; continue; }
        const c0 = c;
        while (c < cols && sea[r * cols + c]) c++;
        const key = `${c0}-${c}`;
        next.set(key, open.get(key) ?? { c0, c1: c, r0: r });
      }
    }
    for (const [key, v] of open) if (!next.has(key)) close(v, r);
    open = next;
  }
  // grille de navigation : une case compte quand elle est presque entièrement en mer
  const N = SEA_NAV_CELL / SEA_CELL;
  const navCols = Math.floor(cols / N);
  const navRows = Math.floor(rows / N);
  const mask: string[] = [];
  for (let R = 0; R < navRows; R++) {
    let line = '';
    for (let C = 0; C < navCols; C++) {
      let wet = 0;
      for (let r = R * N; r < (R + 1) * N; r++) for (let c = C * N; c < (C + 1) * N; c++) wet += sea[r * cols + c];
      line += wet >= N * N * 0.85 ? '1' : '0';
    }
    mask.push(line);
  }
  // ramène sur la terre ferme un point tombé à l'eau (une plage, un quai) : la terre la plus proche, puis 40 m de plus
  const ashore = (p: Pt): Pt => {
    const k = at(p[0], p[1]);
    if (k < 0 || !sea[k]) return p;
    const c0 = k % cols;
    const r0 = Math.floor(k / cols);
    for (let ring = 1; ring < 80; ring++) {
      let best: Pt | null = null;
      let bestD = Infinity;
      for (let dr = -ring; dr <= ring; dr++) {
        for (let dc = -ring; dc <= ring; dc++) {
          if (Math.max(Math.abs(dr), Math.abs(dc)) !== ring) continue;
          const c = c0 + dc;
          const r = r0 + dr;
          if (c < 0 || r < 0 || c >= cols || r >= rows || sea[r * cols + c]) continue;
          const d = Math.hypot(dc, dr);
          if (d < bestD) {
            bestD = d;
            best = [dc, dr];
          }
        }
      }
      if (best) {
        const reach = (bestD * SEA_CELL + 40) / bestD;
        const q: Pt = [p[0] + best[0] * reach, p[1] + best[1] * reach];
        const kq = at(q[0], q[1]);
        // si les 40 m de plus retombent à l'eau (langue de terre étroite), on s'arrête au rivage
        return kq >= 0 && !sea[kq] ? q : [p[0] + best[0] * SEA_CELL, p[1] + best[1] * SEA_CELL];
      }
    }
    return p;
  };
  // les côtés où la carte donne surtout sur la mer : au-delà, c'est le large
  const share = (cells: string[]) => cells.filter((v) => v === '1').length / Math.max(1, cells.length);
  const sides: [string, string[]][] = [
    ['w', mask.map((l) => l[0])], ['e', mask.map((l) => l[navCols - 1])],
    ['s', [...(mask[0] ?? '')]], ['n', [...(mask[navRows - 1] ?? '')]],
  ];
  const wide = sides.filter(([, cells]) => share(cells) > 0.25).map(([side]) => side).join('');
  const FAR = 15_000;
  const y0 = wide.includes('s') ? b.minY - FAR : b.minY;
  const y1 = wide.includes('n') ? b.maxY + FAR : b.maxY;
  if (wide.includes('w')) out.push([[b.minX - FAR, y0], [b.minX, y0], [b.minX, y1], [b.minX - FAR, y1]]);
  if (wide.includes('e')) out.push([[b.maxX, y0], [b.maxX + FAR, y0], [b.maxX + FAR, y1], [b.maxX, y1]]);
  if (wide.includes('s')) out.push([[b.minX, b.minY - FAR], [b.maxX, b.minY - FAR], [b.maxX, b.minY], [b.minX, b.minY]]);
  if (wide.includes('n')) out.push([[b.minX, b.maxY], [b.maxX, b.maxY], [b.maxX, b.maxY + FAR], [b.minX, b.maxY + FAR]]);
  return { polys: out, ashore, nav: { cell: SEA_NAV_CELL, cols: navCols, rows: navRows, originX: b.minX, originY: b.minY, mask, ...(wide ? { open: wide } : {}) } };
}

const CELL = 250;
/** En deçà de cette longueur de voies, la ville est considérée sans chemin de fer. */
/** distance maximale (m) entre le repère d'un lieu et la rue la plus proche */
const PLACE_ROAD_M = 25;
/** au-delà, un lieu-dit ne se range plus sous le nom de la commune voisine */
const TOWN_REACH_M = 2500;
/** au-delà, on ne déplace pas le lieu : il n'y a pas de rue à lui donner */
const PLACE_SNAP_M = 600;
const MIN_RAIL_M = 1000;
const M_PER_DEG = 111_195;
/** Au-delà de cette longueur, une rue reçoit des nœuds intermédiaires pour qu'on puisse y poser des arrêts. */
const MAX_EDGE = 120;

const ROAD_CLASS: Record<string, RoadClass> = {
  motorway: 'motorway', motorway_link: 'motorway', trunk: 'motorway', trunk_link: 'motorway',
  primary: 'primary', primary_link: 'primary',
  secondary: 'secondary', secondary_link: 'secondary',
  tertiary: 'tertiary', tertiary_link: 'tertiary',
  residential: 'residential', unclassified: 'residential', living_street: 'residential',
  pedestrian: 'residential', busway: 'residential',
};

/** Hauteur par défaut (m) et part de logements selon le type de bâtiment. */
const BUILDING_KIND: Record<string, { h: number; homes: number; dest: number }> = {
  yes: { h: 9, homes: 0.8, dest: 0.15 },
  apartments: { h: 15, homes: 1, dest: 0 },
  residential: { h: 12, homes: 1, dest: 0 },
  house: { h: 6, homes: 1, dest: 0 },
  detached: { h: 6, homes: 1, dest: 0 },
  semidetached_house: { h: 6, homes: 1, dest: 0 },
  terrace: { h: 6, homes: 1, dest: 0 },
  dormitory: { h: 12, homes: 1, dest: 0.2 },
  commercial: { h: 9, homes: 0, dest: 1 },
  retail: { h: 8, homes: 0, dest: 1.3 },
  office: { h: 15, homes: 0, dest: 1 },
  industrial: { h: 8, homes: 0, dest: 0.4 },
  warehouse: { h: 8, homes: 0, dest: 0.2 },
  university: { h: 12, homes: 0, dest: 1.5 },
  school: { h: 9, homes: 0, dest: 1 },
  college: { h: 9, homes: 0, dest: 1 },
  hospital: { h: 15, homes: 0, dest: 1.5 },
  public: { h: 12, homes: 0, dest: 1 },
  civic: { h: 12, homes: 0, dest: 1 },
  train_station: { h: 12, homes: 0, dest: 3 },
  hotel: { h: 15, homes: 0, dest: 0.6 },
  church: { h: 15, homes: 0, dest: 0.2 },
  garage: { h: 3, homes: 0, dest: 0 },
  garages: { h: 3, homes: 0, dest: 0 },
  shed: { h: 3, homes: 0, dest: 0 },
  roof: { h: 4, homes: 0, dest: 0 },
  greenhouse: { h: 3, homes: 0, dest: 0 },
};
const OTHER_BUILDING = { h: 9, homes: 0, dest: 0.5 };

const r1 = (v: number) => Math.round(v * 10) / 10;

export function project(p: { lat: number; lon: number }, origin: { lat: number; lon: number }): Pt {
  const k = Math.cos((origin.lat * Math.PI) / 180) * M_PER_DEG;
  return [(p.lon - origin.lon) * k, (p.lat - origin.lat) * M_PER_DEG];
}

function area(poly: Pt[]): number {
  let a = 0;
  for (let i = 0; i < poly.length; i++) {
    const [x1, y1] = poly[i];
    const [x2, y2] = poly[(i + 1) % poly.length];
    a += x1 * y2 - x2 * y1;
  }
  return Math.abs(a) / 2;
}

function centroid(poly: Pt[]): Pt {
  let x = 0;
  let y = 0;
  for (const p of poly) {
    x += p[0];
    y += p[1];
  }
  return [x / poly.length, y / poly.length];
}

function inside(p: Pt, poly: Pt[]): boolean {
  let hit = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) hit = !hit;
  }
  return hit;
}

/** Indices conservés par Douglas-Peucker (toujours le premier et le dernier). */
function keptIndices(pts: Pt[], tolerance: number): Set<number> {
  const keep = new Set<number>([0, pts.length - 1]);
  const stack: [number, number][] = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop()!;
    const [ax, ay] = pts[a];
    const [bx, by] = pts[b];
    const len = Math.hypot(bx - ax, by - ay) || 1;
    let worst = -1;
    let worstD = tolerance;
    for (let i = a + 1; i < b; i++) {
      const d = Math.abs((bx - ax) * (ay - pts[i][1]) - (ax - pts[i][0]) * (by - ay)) / len;
      if (d > worstD) {
        worstD = d;
        worst = i;
      }
    }
    if (worst >= 0) {
      keep.add(worst);
      stack.push([a, worst], [worst, b]);
    }
  }
  return keep;
}

/** Polygone simplifié, sans point de fermeture répété ; null s'il dégénère. */
function simplePolygon(pts: Pt[], tolerance: number): Pt[] | null {
  let ring = pts;
  if (ring.length > 1 && Math.hypot(ring[0][0] - ring[ring.length - 1][0], ring[0][1] - ring[ring.length - 1][1]) < 0.01) {
    ring = ring.slice(0, -1);
  }
  if (ring.length < 3) return null;
  // on simplifie en deux moitiés pour ne pas dépendre du point de départ
  const half = Math.floor(ring.length / 2);
  const a = ring.slice(0, half + 1);
  const b = [...ring.slice(half), ring[0]];
  const ka = keptIndices(a, tolerance);
  const kb = keptIndices(b, tolerance);
  const out: Pt[] = [];
  a.forEach((p, i) => ka.has(i) && i < a.length - 1 && out.push(p));
  b.forEach((p, i) => kb.has(i) && i < b.length - 1 && out.push(p));
  return out.length >= 3 ? out.map(([x, y]) => [r1(x), r1(y)] as Pt) : null;
}

function ribbon(line: Pt[], width: number): Pt[] {
  const left: Pt[] = [];
  const right: Pt[] = [];
  for (let i = 0; i < line.length; i++) {
    const a = line[Math.max(0, i - 1)];
    const b = line[Math.min(line.length - 1, i + 1)];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const nx = (-(b[1] - a[1]) / len) * (width / 2);
    const ny = ((b[0] - a[0]) / len) * (width / 2);
    left.push([r1(line[i][0] + nx), r1(line[i][1] + ny)]);
    right.push([r1(line[i][0] - nx), r1(line[i][1] - ny)]);
  }
  return left.concat(right.reverse());
}

/** Recoud des tronçons en anneaux fermés (limites administratives, plans d'eau en plusieurs morceaux). */
function joinRings(parts: Pt[][]): Pt[][] {
  const same = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.5;
  const rings: Pt[][] = [];
  const pool = parts.filter((p) => p.length >= 2).map((p) => [...p]);
  while (pool.length) {
    let ring = pool.pop()!;
    let grew = true;
    while (!same(ring[0], ring[ring.length - 1]) && grew) {
      grew = false;
      for (let i = 0; i < pool.length; i++) {
        const part = pool[i];
        const end = ring[ring.length - 1];
        if (same(part[0], end)) ring = ring.concat(part.slice(1));
        else if (same(part[part.length - 1], end)) ring = ring.concat([...part].reverse().slice(1));
        else continue;
        pool.splice(i, 1);
        grew = true;
        break;
      }
    }
    if (ring.length >= 4 && same(ring[0], ring[ring.length - 1])) rings.push(ring);
  }
  return rings;
}

interface RawEdge {
  a: number;
  b: number;
  cls?: RoadClass;
}

/** Graphe à partir de voies OSM : les nœuds partagés deviennent des carrefours. */
function buildGraph(
  ways: { nodes: number[]; pts: Pt[]; cls?: RoadClass }[],
  inBounds: (p: Pt) => boolean,
): Graph {
  const uses = new Map<number, number>();
  for (const w of ways) for (const id of w.nodes) uses.set(id, (uses.get(id) ?? 0) + 1);

  const index = new Map<number, number>();
  const nodes: Pt[] = [];
  const edges: RawEdge[] = [];
  const seen = new Set<string>();
  const nodeFor = (id: number, p: Pt) => {
    let i = index.get(id);
    if (i === undefined) {
      i = nodes.length;
      nodes.push([r1(p[0]), r1(p[1])]);
      index.set(id, i);
    }
    return i;
  };
  const link = (a: number, b: number, cls?: RoadClass) => {
    if (a === b) return;
    const k = a < b ? `${a}-${b}` : `${b}-${a}`;
    if (seen.has(k)) return;
    seen.add(k);
    edges.push(cls ? { a, b, cls } : { a, b });
  };

  for (const w of ways) {
    const shape = keptIndices(w.pts, 3);
    let prev: { i: number; p: Pt } | null = null;
    for (let k = 0; k < w.pts.length; k++) {
      const p = w.pts[k];
      if (!inBounds(p)) {
        prev = null;
        continue;
      }
      const junction = (uses.get(w.nodes[k]) ?? 0) > 1;
      if (!junction && !shape.has(k) && prev && k < w.pts.length - 1 && inBounds(w.pts[k + 1])) continue;
      const i = nodeFor(w.nodes[k], p);
      if (prev) {
        // découpe des longs tronçons
        const len = Math.hypot(p[0] - prev.p[0], p[1] - prev.p[1]);
        const pieces = Math.max(1, Math.ceil(len / MAX_EDGE));
        let from = prev.i;
        for (let s = 1; s < pieces; s++) {
          const t = s / pieces;
          const mid = nodes.length;
          nodes.push([r1(prev.p[0] + (p[0] - prev.p[0]) * t), r1(prev.p[1] + (p[1] - prev.p[1]) * t)]);
          link(from, mid, w.cls);
          from = mid;
        }
        link(from, i, w.cls);
      }
      prev = { i, p };
    }
  }
  return largestComponent({ nodes, edges });
}

function largestComponent(g: Graph): Graph {
  const parent = g.nodes.map((_, i) => i);
  const find = (i: number): number => {
    while (parent[i] !== i) {
      parent[i] = parent[parent[i]];
      i = parent[i];
    }
    return i;
  };
  for (const e of g.edges) parent[find(e.a)] = find(e.b);
  const size = new Map<number, number>();
  for (const e of g.edges) size.set(find(e.a), (size.get(find(e.a)) ?? 0) + 1);
  let root = -1;
  let max = 0;
  for (const [k, v] of size) {
    if (v > max) {
      max = v;
      root = k;
    }
  }
  const remap = new Map<number, number>();
  const nodes: Pt[] = [];
  g.nodes.forEach((p, i) => {
    if (find(i) === root) {
      remap.set(i, nodes.length);
      nodes.push(p);
    }
  });
  const edges = g.edges
    .filter((e) => remap.has(e.a) && remap.has(e.b))
    .map((e) => ({ ...e, a: remap.get(e.a)!, b: remap.get(e.b)! }));
  return { nodes, edges };
}

function parseHeight(tags: Record<string, string>, fallback: number): number {
  const h = parseFloat((tags.height ?? '').replace(',', '.'));
  if (Number.isFinite(h) && h > 0) return h;
  const levels = parseFloat(tags['building:levels'] ?? '');
  if (Number.isFinite(levels) && levels > 0) return levels * 3;
  return fallback;
}

export function buildCity(sources: OsmElement[][], opts: ImportOptions): CityData {
  const xy = (p: { lat: number; lon: number }) => project(p, opts.origin);
  const [minX, minY] = xy({ lat: opts.bbox.south, lon: opts.bbox.west });
  const [maxX, maxY] = xy({ lat: opts.bbox.north, lon: opts.bbox.east });
  const bounds = { minX: Math.floor(minX), minY: Math.floor(minY), maxX: Math.ceil(maxX), maxY: Math.ceil(maxY) };
  const inBounds = (p: Pt) => p[0] >= bounds.minX && p[0] <= bounds.maxX && p[1] >= bounds.minY && p[1] <= bounds.maxY;
  const geom = (g?: ({ lat: number; lon: number } | null)[]) =>
    (g ?? []).filter((p): p is { lat: number; lon: number } => !!p).map(xy);

  // un même élément peut figurer dans plusieurs fichiers (tuiles qui se chevauchent)
  const seen = new Set<string>();
  const elements: OsmElement[] = [];
  for (const source of sources) {
    for (const e of source) {
      const k = `${e.type}${e.id}`;
      if (seen.has(k)) continue;
      seen.add(k);
      elements.push(e);
    }
  }

  const roadWays: { nodes: number[]; pts: Pt[]; cls?: RoadClass }[] = [];
  const railWays: { nodes: number[]; pts: Pt[] }[] = [];
  const water: Pt[][] = [];
  const parks: Pt[][] = [];
  const communeParts: Pt[][] = [];
  const rawLabels: { name: string; x: number; y: number; rank: number }[] = [];
  /** communes voisines dont OSM donne la population, avec la surface de logements qui en dépend */
  const towns: { name: string; x: number; y: number; pop: number; floor: number }[] = [];
  const rawBuildings: { poly: Pt[]; tags: Record<string, string> }[] = [];
  const tramTracks: Pt[][] = [];
  const coast: Pt[][] = [];
  const rawSchools: { name: string; x: number; y: number }[] = [];
  const memberStops: OsmElement[] = [];
  const routes = new Map<string, { line: TransitLine; seen: Set<number> }>();
  /** Coupe un tracé aux bornes de la carte et l'allège. */
  const clipped = (pts: Pt[]): Pt[][] => {
    const runs: Pt[][] = [];
    let run: Pt[] = [];
    for (const p of pts) {
      if (inBounds(p)) run.push(p);
      else {
        if (run.length > 1) runs.push(run);
        run = [];
      }
    }
    if (run.length > 1) runs.push(run);
    return runs.map((r) => [...keptIndices(r, 3)].sort((a, b) => a - b).map((i) => [r1(r[i][0]), r1(r[i][1])] as Pt));
  };

  const pushPolygon = (into: Pt[][], pts: Pt[], minArea: number) => {
    const poly = simplePolygon(pts, 2);
    if (poly && area(poly) >= minArea && poly.some(inBounds)) into.push(poly);
  };

  for (const e of elements) {
    const t = e.tags ?? {};
    if (t.amenity === 'school' && t.name) {
      const where = e.center ?? (e.lat !== undefined && e.lon !== undefined ? { lat: e.lat, lon: e.lon } : null);
      if (where) {
        const [x, y] = xy(where);
        rawSchools.push({ name: t.name, x, y });
        continue;
      }
    }
    if (e.type === 'node') {
      if (t.place && t.name && e.lat !== undefined && e.lon !== undefined) {
        const [x, y] = xy({ lat: e.lat, lon: e.lon });
        const townPop = t.place === 'town' || t.place === 'village' ? parseInt(t.population ?? '', 10) : NaN;
        if (townPop > 0) towns.push({ name: t.name, x, y, pop: townPop, floor: 0 });
        if (inBounds([x, y])) {
          const rank = t.place === 'suburb' ? 0 : t.place === 'quarter' || t.place === 'town' || t.place === 'village' ? 1 : 2;
          rawLabels.push({ name: t.name, x: r1(x), y: r1(y), rank });
        }
      }
      continue;
    }
    if (e.type === 'relation') {
      const ref = t.type === 'route' && opts.transit ? (opts.transit.ref ? opts.transit.ref(t) : t.ref) : undefined;
      if (t.type === 'route' && (t.route === 'tram' || t.route === 'bus') && opts.transit && ref) {
        const owner = `${t.network ?? ''} ${t.operator ?? ''}`;
        if (t.route === 'bus' && !opts.transit.network.test(owner)) continue;
        const key = `${t.route}:${ref}`;
        let entry = routes.get(key);
        if (!entry) {
          const named = NAMED_COLOURS[(t.colour ?? '').toLowerCase()];
          const spare = opts.transit.ref ? SPARE_COLOURS[routes.size % SPARE_COLOURS.length] : '#8d8a84';
          const colour = /^#[0-9a-f]{6}$/i.test(t.colour ?? '') ? t.colour.toLowerCase() : (named ?? (t.route === 'tram' ? '#5b76c9' : spare));
          entry = { line: { ref, mode: t.route, colour, paths: [] }, seen: new Set() };
          routes.set(key, entry);
        }
        // l'aller et le retour partagent presque toutes leurs rues : chaque tronçon n'est gardé qu'une fois
        for (const m of e.members ?? []) {
          if (m.type === 'node' && /^(stop|platform)/.test(m.role) && m.lat !== undefined && m.lon !== undefined) {
            memberStops.push({ type: 'node', id: m.ref ?? 0, lat: m.lat, lon: m.lon, tags: {} });
          }
          if (m.type !== 'way' || m.role.startsWith('platform') || m.role.startsWith('stop')) continue;
          if (m.ref !== undefined) {
            if (entry.seen.has(m.ref)) continue;
            entry.seen.add(m.ref);
          }
          entry.line.paths.push(...clipped(geom(m.geometry)));
        }
        continue;
      }
      const outers = (e.members ?? []).filter((m) => m.role === 'outer').map((m) => geom(m.geometry));
      if (t.boundary === 'administrative') {
        if (!opts.commune || t.name === opts.commune) communeParts.push(...outers);
      } else if (t.natural === 'water') for (const ring of joinRings(outers)) pushPolygon(water, ring, 150);
      else if (t.building) for (const ring of joinRings(outers)) rawBuildings.push({ poly: ring, tags: t });
      continue;
    }
    const pts = geom(e.geometry);
    if (pts.length < 2) continue;
    if (t.building) rawBuildings.push({ poly: pts, tags: t });
    else if (t.highway) {
      const cls = ROAD_CLASS[t.highway];
      if (cls && e.nodes && e.nodes.length === pts.length && t.area !== 'yes') roadWays.push({ nodes: e.nodes, pts, cls });
    } else if (t.railway === 'rail') {
      if (!t.service && e.nodes && e.nodes.length === pts.length) railWays.push({ nodes: e.nodes, pts });
    } else if (t.railway === 'tram') {
      if (!t.service) tramTracks.push(...clipped(pts));
    } else if (t.natural === 'coastline') coast.push(pts);
    else if (t.natural === 'water') pushPolygon(water, pts, 150);
    else if (t.waterway === 'river' || t.waterway === 'canal') {
      const line = [...keptIndices(pts, 2)].sort((a, b) => a - b).map((i) => pts[i]);
      if (line.some(inBounds)) water.push(ribbon(line, t.waterway === 'river' ? 22 : 8));
    } else if (t.leisure === 'park' || t.leisure === 'garden' || t.leisure === 'dog_park') pushPolygon(parks, pts, 400);
    else if (t.landuse === 'forest' || t.landuse === 'meadow' || t.landuse === 'grass' || t.landuse === 'recreation_ground') {
      pushPolygon(parks, pts, 1500);
    }
  }

  const roads = buildGraph(roadWays, inBounds);
  // un bout de voie isolé (ancien tunnel, voie de musée) ne fait pas un réseau ferré
  const railLength = railWays.reduce((sum, w) => sum + w.pts.slice(1).reduce((d, p, i) => d + Math.hypot(p[0] - w.pts[i][0], p[1] - w.pts[i][1]), 0), 0);
  const rails = buildGraph(railLength >= MIN_RAIL_M ? railWays : [], inBounds);

  // --- bâtiments et grilles ----------------------------------------------
  const commune = joinRings(communeParts);
  const inCommune = (p: Pt) => commune.length === 0 || commune.some((ring) => inside(p, ring));
  const cols = Math.ceil((bounds.maxX - bounds.minX) / CELL);
  const rows = Math.ceil((bounds.maxY - bounds.minY) / CELL);
  const homes = new Array<number>(cols * rows).fill(0);
  /** commune voisine (la plus proche) dont dépendent les logements de chaque case hors de la commune */
  const townOf = new Array<number>(cols * rows).fill(-1);
  const nearestTown = (c: Pt) => {
    let best = -1;
    let bestD = Infinity;
    towns.forEach((t, k) => {
      const d = Math.hypot(t.x - c[0], t.y - c[1]);
      if (d < bestD) [best, bestD] = [k, d];
    });
    return best;
  };
  const homesInCommune = new Array<number>(cols * rows).fill(0);
  const dest = new Array<number>(cols * rows).fill(0);
  const buildings: { poly: Pt[]; h: number }[] = [];
  for (const b of rawBuildings) {
    const poly = simplePolygon(b.poly, 1.2);
    if (!poly) continue;
    const footprint = area(poly);
    const c = centroid(poly);
    if (footprint < 30 || !inBounds(c)) continue;
    const kind = BUILDING_KIND[b.tags.building] ?? OTHER_BUILDING;
    const h = Math.min(80, Math.max(3, Math.round(parseHeight(b.tags, kind.h))));
    buildings.push({ poly, h });
    const floor = footprint * Math.max(1, Math.round(h / 3));
    const cell = Math.floor((c[1] - bounds.minY) / CELL) * cols + Math.floor((c[0] - bounds.minX) / CELL);
    if (inCommune(c)) homesInCommune[cell] += floor * kind.homes;
    else {
      homes[cell] += floor * kind.homes;
      if (townOf[cell] < 0) townOf[cell] = nearestTown(c);
      if (townOf[cell] >= 0) towns[townOf[cell]].floor += floor * kind.homes;
    }
    dest[cell] += floor * kind.dest;
  }
  // la commune totalise `population` ; les communes voisines reçoivent au plus la même densité par m² de logement
  const communeFloor = homesInCommune.reduce((s, v) => s + v, 0);
  const rate = communeFloor > 0 ? opts.population / communeFloor : 0;
  const pop = homesInCommune.map((v) => Math.round(v * rate));
  if (communeFloor > 0) {
    let biggest = 0;
    pop.forEach((v, i) => v > pop[biggest] && (biggest = i));
    pop[biggest] += opts.population - pop.reduce((s, v) => s + v, 0);
  }
  // une commune voisine dont on connaît la population ne la dépasse pas : ses hangars ne logent personne
  const townRate = towns.map((t) => (t.floor > 0 ? Math.min(rate, t.pop / t.floor) : rate));
  homes.forEach((v, i) => (pop[i] += Math.round(v * (townOf[i] >= 0 ? townRate[townOf[i]] : rate))));
  const destTotal = dest.reduce((s, v) => s + v, 0);
  if (destTotal > 0) for (let i = 0; i < dest.length; i++) dest[i] /= destTotal;

  // --- gares hors carte : là où les voies quittent la carte, à l'ouest et à l'est ----
  const offMapStations: OffMapStation[] = [];
  if (rails.nodes.length > 1) {
    const degree = new Array<number>(rails.nodes.length).fill(0);
    for (const e of rails.edges) {
      degree[e.a]++;
      degree[e.b]++;
    }
    const ends = rails.nodes.filter((_, i) => degree[i] === 1);
    const pool = ends.length >= 2 ? ends : rails.nodes;
    const west = pool.reduce((a, b) => (b[0] < a[0] ? b : a));
    const east = pool.reduce((a, b) => (b[0] > a[0] ? b : a));
    const names = opts.offMap ?? {
      west: { name: 'vers l’ouest', pop: 40_000, dest: 0.06 },
      east: { name: 'vers l’est', pop: 60_000, dest: 0.1 },
    };
    offMapStations.push(
      { name: names.west.name, x: west[0], y: west[1], pop: names.west.pop, dest: names.west.dest },
      { name: names.east.name, x: east[0], y: east[1], pop: names.east.pop, dest: names.east.dest },
    );
  }

  // Étiquettes : les plus importantes d'abord, sans doublon de nom ni voisin à moins de 450 m.
  const labels: { name: string; x: number; y: number; in?: string }[] = [];
  for (const l of [...rawLabels].sort((a, b) => a.rank - b.rank)) {
    if (labels.some((k) => k.name === l.name || Math.hypot(k.x - l.x, k.y - l.y) < 450)) continue;
    // un lieu-dit d'une commune voisine se range sous le nom de sa commune
    const town = commune.length && !inCommune([l.x, l.y]) ? towns[nearestTown([l.x, l.y])] : undefined;
    const within = town && town.name !== l.name && Math.hypot(town.x - l.x, town.y - l.y) < TOWN_REACH_M;
    labels.push({ name: l.name, x: l.x, y: l.y, ...(within ? { in: town.name } : {}) });
  }

  // Réseau réel : les lignes connues, tram d'abord ; à défaut, les seuls rails du tram.
  const byRef = (a: TransitLine, b: TransitLine) =>
    (a.mode === b.mode ? 0 : a.mode === 'tram' ? -1 : 1) || a.ref.localeCompare(b.ref, 'fr', { numeric: true });
  const transit = [...routes.values()].map((r) => r.line).filter((l) => l.paths.length > 0).sort(byRef);
  if (opts.transit && !transit.some((l) => l.mode === 'tram') && tramTracks.length > 0) {
    transit.unshift({ ref: '', mode: 'tram', colour: '#5b76c9', paths: tramTracks });
  }

  // Arrêts réels : quai et point d'arrêt d'un même arrêt, ou les deux sens d'une rue, n'en font qu'un.
  const transitStops: { x: number; y: number; mode: 'tram' | 'bus' }[] = [];
  for (const e of opts.transit?.stops ?? memberStops) {
    if (e.type !== 'node' || e.lat === undefined || e.lon === undefined) continue;
    const t = e.tags ?? {};
    const mode = t.railway === 'tram_stop' || t.tram === 'yes' ? 'tram' : 'bus';
    const [x, y] = xy({ lat: e.lat, lon: e.lon });
    if (!inBounds([x, y])) continue;
    if (transitStops.some((k) => k.mode === mode && Math.hypot(k.x - x, k.y - y) < 60)) continue;
    transitStops.push({ x: r1(x), y: r1(y), mode });
  }

  const sea = seaPolygons(coast, bounds);
  // un lieu se pose au bord de la rue la plus proche : son repère tombe là où l'on mettrait l'arrêt
  const streets = roads.edges.filter((e) => e.cls !== 'motorway').map((e) => [roads.nodes[e.a], roads.nodes[e.b]] as [Pt, Pt]);
  const byStreet = (p: Pt): Pt => {
    let best: Pt | null = null;
    let bestD = Infinity;
    for (const [a, b] of streets) {
      if (Math.abs(a[0] - p[0]) > bestD + 600 || Math.abs(a[1] - p[1]) > bestD + 600) continue;
      const dx = b[0] - a[0];
      const dy = b[1] - a[1];
      const len2 = dx * dx + dy * dy;
      const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2));
      const q: Pt = [a[0] + t * dx, a[1] + t * dy];
      const d = Math.hypot(q[0] - p[0], q[1] - p[1]);
      if (d < bestD) {
        bestD = d;
        best = q;
      }
    }
    // sans rue aux alentours, le lieu reste où il est
    if (!best || bestD <= PLACE_ROAD_M || bestD > PLACE_SNAP_M) return p;
    const k = PLACE_ROAD_M / bestD;
    return [best[0] + (p[0] - best[0]) * k, best[1] + (p[1] - best[1]) * k];
  };
  let extraDest = 0;
  const places = (opts.places ?? [])
    .filter((p) => inBounds(xy(p)))
    .map((p) => {
      const [x, y] = byStreet(sea.ashore(xy(p)));
      return { name: p.name, x: r1(x), y: r1(y), kind: p.kind, dest: p.dest ?? 0, visitors: p.visitors ?? 0 };
    })
    .filter((p) => inBounds([p.x, p.y]))
    .map(({ dest: share, visitors, ...p }) => {
      // une plage n'a pas de bâtiments : son attrait et ses estivants s'ajoutent à la case où elle se trouve
      const cell = Math.floor((p.y - bounds.minY) / CELL) * cols + Math.floor((p.x - bounds.minX) / CELL);
      dest[cell] += share;
      extraDest += share;
      pop[cell] += Math.round(visitors);
      return p;
    });
  if (extraDest > 0) for (let i = 0; i < dest.length; i++) dest[i] /= 1 + extraDest;
  // lycées et collèges : un seul repère par établissement (les annexes et sections voisines sont fondues), lycées d'abord
  const schools = rawSchools
    .map((s) => ({ ...s, name: schoolName(s.name) }))
    .filter((s) => s.name && inBounds([s.x, s.y]))
    .sort((a, b) => Number(/^Collège/.test(a.name)) - Number(/^Collège/.test(b.name)) || a.name.localeCompare(b.name, 'fr'));
  for (const s of schools) {
    if (places.some((p) => (p.kind === 'ecole' && Math.hypot(p.x - s.x, p.y - s.y) < 180) || p.name === s.name)) continue;
    const [x, y] = byStreet(sea.ashore([s.x, s.y]));
    places.push({ name: s.name, x: r1(x), y: r1(y), kind: 'ecole' });
  }

  return {
    id: opts.id,
    name: opts.name,
    provisional: false,
    version: opts.version,
    bounds,
    buildings,
    roads,
    rails,
    water: [...sea.polys, ...water],
    parks,
    grid: { cell: CELL, cols, rows, originX: bounds.minX, originY: bounds.minY, pop, dest },
    offMapStations,
    labels: labels.length ? labels : (opts.fallbackLabels ?? []),
    ...(places.length > 0 ? { places } : {}),
    ...(sea.nav ? { sea: sea.nav } : {}),
    ...(opts.demandScale && opts.demandScale !== 1 ? { demandScale: opts.demandScale } : {}),
    ...(opts.transit && transit.length > 0 ? { transitName: opts.transit.name, transit } : {}),
    ...(transit.length > 0 && transitStops.length > 0 ? { transitStops } : {}),
  };
}

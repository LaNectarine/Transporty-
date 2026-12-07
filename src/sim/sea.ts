import type { Pt, SeaGrid } from '../city/types';

export interface SeaNav {
  /** Embarcadère le plus proche : une case de mer qui touche la terre, ou null hors de portée. */
  pier(p: Pt, maxDist: number): Pt | null;
  /** Route en mer entre deux embarcadères, ou null s'ils ne donnent pas sur les mêmes eaux. */
  path(a: Pt, b: Pt): Pt[] | null;
}

/** Navigation des navettes sur la grille de mer de la ville. */
export function createSeaNav(sea: SeaGrid | undefined): SeaNav | null {
  if (!sea) return null;
  // la grille est entourée d'un anneau de cases : du côté où la carte donne sur le large, on peut
  // contourner une pointe qui touche le bord de la carte
  const { cell } = sea;
  const cols = sea.cols + 2;
  const rows = sea.rows + 2;
  const originX = sea.originX - cell;
  const originY = sea.originY - cell;
  const open = sea.open ?? '';
  const ring = (c: number, r: number) => c === 0 || r === 0 || c === cols - 1 || r === rows - 1;
  const wet = new Uint8Array(cols * rows);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      wet[r * cols + c] = ring(c, r)
        ? Number((c === 0 && open.includes('w')) || (c === cols - 1 && open.includes('e')) || (r === 0 && open.includes('s')) || (r === rows - 1 && open.includes('n')))
        : sea.mask[r - 1]?.[c - 1] === '1' ? 1 : 0;
    }
  }
  // on ne navigue que sur la plus grande étendue d'eau : pas d'embarcadère dans un bassin fermé
  const zone = new Int32Array(cols * rows);
  let biggest = 0;
  let biggestSize = 0;
  for (let start = 0, id = 0; start < wet.length; start++) {
    if (!wet[start] || zone[start]) continue;
    id++;
    let size = 0;
    const stack = [start];
    zone[start] = id;
    while (stack.length) {
      const k = stack.pop()!;
      size++;
      const c = k % cols;
      for (const n of [c > 0 ? k - 1 : -1, c < cols - 1 ? k + 1 : -1, k - cols, k + cols]) {
        if (n >= 0 && n < wet.length && wet[n] && !zone[n]) {
          zone[n] = id;
          stack.push(n);
        }
      }
    }
    if (size > biggestSize) {
      biggestSize = size;
      biggest = id;
    }
  }
  for (let k = 0; k < wet.length; k++) if (zone[k] !== biggest) wet[k] = 0;
  const isWet = (c: number, r: number) => c >= 0 && r >= 0 && c < cols && r < rows && wet[r * cols + c] === 1;
  const centre = (k: number): Pt => [originX + ((k % cols) + 0.5) * cell, originY + (Math.floor(k / cols) + 0.5) * cell];
  const cellOf = (p: Pt) => {
    const c = Math.floor((p[0] - originX) / cell);
    const r = Math.floor((p[1] - originY) / cell);
    return isWet(c, r) ? r * cols + c : -1;
  };
  // les cases où l'on peut accoster : en mer, avec de la terre juste à côté (pas le bord de la carte)
  const piers: number[] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (!wet[r * cols + c] || ring(c, r)) continue;
      let land = false;
      for (let dr = -1; dr <= 1 && !land; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          const cc = c + dc;
          const rr = r + dr;
          if (!ring(cc, rr) && !wet[rr * cols + cc]) land = true;
        }
      }
      if (land) piers.push(r * cols + c);
    }
  }

  /** Vrai si le segment reste en mer. */
  const clear = (a: Pt, b: Pt) => {
    const steps = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / (cell / 3)));
    for (let s = 0; s <= steps; s++) {
      if (cellOf([a[0] + ((b[0] - a[0]) * s) / steps, a[1] + ((b[1] - a[1]) * s) / steps]) < 0) return false;
    }
    return true;
  };

  return {
    pier(p, maxDist) {
      let best = -1;
      let bestD = maxDist;
      for (const k of piers) {
        const q = centre(k);
        const d = Math.hypot(q[0] - p[0], q[1] - p[1]);
        if (d <= bestD) {
          bestD = d;
          best = k;
        }
      }
      return best < 0 ? null : centre(best);
    },
    path(a, b) {
      const start = cellOf(a);
      const goal = cellOf(b);
      if (start < 0 || goal < 0) return null;
      if (start === goal) return [a, b];
      const gc = goal % cols;
      const gr = Math.floor(goal / cols);
      const h = (k: number) => Math.hypot((k % cols) - gc, Math.floor(k / cols) - gr);
      const cost = new Float32Array(cols * rows).fill(Infinity);
      const from = new Int32Array(cols * rows).fill(-1);
      const closed = new Uint8Array(cols * rows);
      // tas binaire : [case, priorité]
      const heap: [number, number][] = [];
      const push = (k: number, f: number) => {
        heap.push([k, f]);
        let i = heap.length - 1;
        while (i > 0) {
          const parent = (i - 1) >> 1;
          if (heap[parent][1] <= heap[i][1]) break;
          [heap[parent], heap[i]] = [heap[i], heap[parent]];
          i = parent;
        }
      };
      const pop = () => {
        const top = heap[0][0];
        const last = heap.pop()!;
        if (heap.length) {
          heap[0] = last;
          let i = 0;
          for (;;) {
            const l = 2 * i + 1;
            const r = l + 1;
            let m = i;
            if (l < heap.length && heap[l][1] < heap[m][1]) m = l;
            if (r < heap.length && heap[r][1] < heap[m][1]) m = r;
            if (m === i) break;
            [heap[m], heap[i]] = [heap[i], heap[m]];
            i = m;
          }
        }
        return top;
      };
      cost[start] = 0;
      push(start, h(start));
      while (heap.length) {
        const k = pop();
        if (closed[k]) continue;
        closed[k] = 1;
        if (k === goal) break;
        const c = k % cols;
        const r = Math.floor(k / cols);
        for (let dr = -1; dr <= 1; dr++) {
          for (let dc = -1; dc <= 1; dc++) {
            if (!dr && !dc) continue;
            if (!isWet(c + dc, r + dr)) continue;
            // pas de diagonale qui coupe un coin de terre
            if (dr && dc && (!isWet(c + dc, r) || !isWet(c, r + dr))) continue;
            const n = (r + dr) * cols + c + dc;
            const g = cost[k] + (dr && dc ? Math.SQRT2 : 1);
            if (g < cost[n]) {
              cost[n] = g;
              from[n] = k;
              push(n, g + h(n));
            }
          }
        }
      }
      if (!closed[goal]) return null;
      const cells: Pt[] = [];
      for (let k = goal; k >= 0; k = from[k]) cells.push(centre(k));
      cells.reverse();
      // on tend la route : de point en point, aussi loin que la vue porte sur l'eau
      const out: Pt[] = [cells[0]];
      let i = 0;
      while (i < cells.length - 1) {
        let j = cells.length - 1;
        while (j > i + 1 && !clear(cells[i], cells[j])) j--;
        out.push(cells[j]);
        i = j;
      }
      return out;
    },
  };
}

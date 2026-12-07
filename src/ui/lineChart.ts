import { el, euros } from './dom';

const NS = 'http://www.w3.org/2000/svg';
const svg = <K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number>): SVGElementTagNameMap[K] => {
  const node = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
  return node;
};

/** Couleurs des deux séries, vérifiées pour les daltoniens sur le fond des panneaux. */
export const CHART = { revenue: '#2a8fbf', upkeep: '#d9634c' };

/**
 * Recettes et coûts d'une ligne, mois par mois (douze au plus) : deux courbes sur un même axe,
 * leur dernière valeur écrite au bout, et le détail d'un mois au survol.
 */
export function lineChart(history: [number, number][], monthLabel: (back: number) => string): HTMLElement {
  const box = el('div', 'chart');
  if (history.length < 2) {
    box.appendChild(el('p', 'fine', 'Le graphique des recettes et des coûts apparaîtra après deux mois de service.'));
    return box;
  }
  const legend = el('div', 'legend');
  for (const [key, label] of [['revenue', 'Recettes'], ['upkeep', 'Coûts']] as const) {
    const item = el('span');
    const swatch = el('i');
    swatch.style.background = CHART[key];
    item.append(swatch, document.createTextNode(label));
    legend.appendChild(item);
  }
  box.appendChild(legend);

  const W = 264;
  const H = 96;
  const pad = { l: 6, r: 6, t: 8, b: 16 };
  const max = Math.max(1, ...history.flat()) * 1.08;
  const n = history.length;
  const x = (i: number) => pad.l + (i / (n - 1)) * (W - pad.l - pad.r);
  const y = (v: number) => pad.t + (1 - v / max) * (H - pad.t - pad.b);
  const root = svg('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': `Recettes et coûts de la ligne sur ${n} mois` });
  root.appendChild(svg('line', { x1: pad.l, x2: W - pad.r, y1: y(0), y2: y(0), class: 'axis' }));
  const cross = svg('line', { y1: pad.t, y2: y(0), class: 'cross' });
  cross.style.display = 'none';
  root.appendChild(cross);
  const dots: SVGCircleElement[] = [];
  ([['revenue', 0], ['upkeep', 1]] as const).forEach(([key, k]) => {
    const d = history.map((m, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(m[k]).toFixed(1)}`).join(' ');
    root.appendChild(svg('path', { d, fill: 'none', stroke: CHART[key], 'stroke-width': 2, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }));
    const dot = svg('circle', { r: 4, fill: CHART[key], stroke: '#fffaf3', 'stroke-width': 2, cx: x(n - 1), cy: y(history[n - 1][k]) });
    root.appendChild(dot);
    dots.push(dot);
  });
  const first = svg('text', { x: pad.l, y: H - 3, class: 'tick' });
  first.textContent = monthLabel(n - 1);
  const last = svg('text', { x: W - pad.r, y: H - 3, class: 'tick', 'text-anchor': 'end' });
  last.textContent = monthLabel(0);
  root.append(first, last);
  box.appendChild(root);

  const tip = el('p', 'tip');
  const show = (i: number) => {
    const [rev, cost] = history[i];
    tip.textContent = '';
    tip.append(
      el('b', '', monthLabel(n - 1 - i)),
      document.createTextNode(` · recettes ${euros(rev)} · coûts ${euros(cost)} · `),
      el('b', rev < cost ? 'low' : '', `${rev >= cost ? '+' : '−'}${euros(Math.abs(rev - cost))}`),
    );
    dots[0].setAttribute('cx', String(x(i)));
    dots[0].setAttribute('cy', String(y(rev)));
    dots[1].setAttribute('cx', String(x(i)));
    dots[1].setAttribute('cy', String(y(cost)));
    cross.setAttribute('x1', String(x(i)));
    cross.setAttribute('x2', String(x(i)));
  };
  show(n - 1);
  box.appendChild(tip);
  root.addEventListener('pointermove', (e) => {
    const r = root.getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * W;
    const i = Math.min(n - 1, Math.max(0, Math.round(((px - pad.l) / (W - pad.l - pad.r)) * (n - 1))));
    cross.style.display = '';
    show(i);
  });
  root.addEventListener('pointerleave', () => {
    cross.style.display = 'none';
    show(n - 1);
  });
  return box;
}

import type { TransitLine } from '../city/types';
import { el } from './dom';

/** Noir ou blanc, selon ce qui se lit le mieux sur la couleur de la ligne. */
export function inkOn(colour: string): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(colour.trim());
  if (!m) return '#fff';
  const n = parseInt(m[1], 16);
  const lum = (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
  return lum > 0.62 ? '#3b302a' : '#fff';
}

/**
 * Légende du réseau réel : un numéro par ligne, à sa couleur. Survoler ou cliquer un numéro
 * fait ressortir la ligne sur la carte ; un second clic la relâche.
 */
export function createTransitLegend(
  parent: HTMLElement,
  lines: TransitLine[],
  name: string,
  onFocus: (index: number | null) => void,
): { show(on: boolean): void } {
  const box = el('div', 'transit-legend panel hidden');
  box.appendChild(el('span', 'label', `Lignes ${name}`));
  let pinned: number | null = null;
  const chips: HTMLButtonElement[] = [];
  const sync = () => chips.forEach((c, i) => c.classList.toggle('on', i === pinned));
  for (const mode of ['tram', 'bus'] as const) {
    const group = lines.map((line, index) => ({ line, index })).filter((x) => x.line.mode === mode && x.line.ref);
    if (group.length === 0) continue;
    const row = el('div', 'legend-row');
    row.appendChild(el('small', '', mode === 'tram' ? 'Tram' : 'Bus'));
    const list = el('div', 'legend-chips');
    for (const { line, index } of group) {
      const chip = el('button', 'legend-chip', line.ref, {
        'data-transit': String(index),
        title: `${mode === 'tram' ? 'Tram' : 'Bus'} ${line.ref}`,
      });
      chip.style.background = line.colour;
      chip.style.color = inkOn(line.colour);
      chip.addEventListener('pointerenter', () => onFocus(index));
      chip.addEventListener('pointerleave', () => onFocus(pinned));
      chip.addEventListener('click', () => {
        pinned = pinned === index ? null : index;
        onFocus(pinned);
        sync();
      });
      chips[index] = chip;
      list.appendChild(chip);
    }
    row.appendChild(list);
    box.appendChild(row);
  }
  parent.appendChild(box);
  return {
    show(on) {
      box.classList.toggle('hidden', !on);
      if (!on) {
        pinned = null;
        sync();
      }
    },
  };
}

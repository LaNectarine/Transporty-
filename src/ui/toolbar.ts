import type { Overlay } from '../render/overlays';
import { BALANCE } from '../sim/balance';
import type { Game } from '../sim/game';
import { cityModes, type Mode } from '../sim/types';
import { el, int } from './dom';

const ICON: Record<Mode, string> = { bus: '🚌', boat: '⛴️', tram: '🚊', metro: '🚇', rer: '🚆' };
const LABEL: Record<Mode, string> = { bus: 'Bus', boat: 'Navette', tram: 'Tram', metro: 'Métro', rer: 'RER' };
const LAYERS: [Exclude<Overlay, 'none'>, string][] = [
  ['population', 'Habitants'],
  ['destinations', 'Destinations'],
  ['coverage', 'Couverture'],
];

export function createToolbar(
  parent: HTMLElement,
  game: Game,
  opts: { onMode(mode: Mode): void; activeMode(): Mode | null; onOverlay(o: Overlay): void;
    overlay(): Overlay;
    /** calque du réseau réel, absent quand la ville n'en a pas */
    transit?: { label: string; toggle(): void; on(): boolean };
  },
): { refresh(): void } {
  const bar = el('div', 'toolbar panel');
  const modes = el('div', 'modes');
  const modeButtons = new Map<Mode, { button: HTMLButtonElement; sub: HTMLElement; gauge: HTMLElement }>();
  for (const mode of cityModes(game.city)) {
    const button = el('button', 'mode', '', { 'data-mode': mode });
    button.appendChild(el('span', 'icon', ICON[mode]));
    const text = el('span', 'text');
    text.appendChild(el('b', '', LABEL[mode]));
    const sub = el('small');
    text.appendChild(sub);
    button.appendChild(text);
    const gauge = el('i', 'gauge');
    button.appendChild(gauge);
    button.addEventListener('click', () => opts.onMode(mode));
    modes.appendChild(button);
    modeButtons.set(mode, { button, sub, gauge });
  }
  bar.appendChild(modes);

  const layers = el('div', 'layers');
  layers.appendChild(el('span', 'label', 'Calques'));
  const layerButtons = LAYERS.map(([id, label]) => {
    const b = el('button', '', label, { 'data-overlay': id });
    b.addEventListener('click', () => opts.onOverlay(opts.overlay() === id ? 'none' : id));
    layers.appendChild(b);
    return b;
  });
  let transitButton: HTMLButtonElement | null = null;
  if (opts.transit) {
    const t = opts.transit;
    transitButton = el('button', '', t.label, { 'data-layer': 'transit' });
    transitButton.addEventListener('click', () => {
      t.toggle();
      refresh();
    });
    layers.appendChild(transitButton);
  }
  bar.appendChild(layers);
  parent.appendChild(bar);

  const refresh = () => {
    for (const [mode, { button, sub, gauge }] of modeButtons) {
      const unlocked = game.state.unlocked.includes(mode);
      const need = BALANCE.modes[mode].unlockRiders;
      button.classList.toggle('locked', !unlocked);
      button.classList.toggle('on', opts.activeMode() === mode);
      button.disabled = !unlocked;
      sub.textContent = unlocked ? 'Nouvelle ligne' : `🔒 ${int(need)} voy./mois`;
      gauge.style.width = unlocked ? '0' : `${Math.min(100, (game.stats.totalRiders / need) * 100)}%`;
    }
    layerButtons.forEach((b) => b.classList.toggle('on', b.dataset.overlay === opts.overlay()));
    transitButton?.classList.toggle('on', opts.transit!.on());
  };
  game.on(refresh);
  refresh();
  return { refresh };
}

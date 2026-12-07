import type { Overlay } from '../render/overlays';
import { BALANCE } from '../sim/balance';
import type { Game } from '../sim/game';
import { cityModes, type Mode } from '../sim/types';
import { MODE_COLOR } from '../render/linesView';
import { el, int } from './dom';
import { MODE_ICON, setLabel } from './icons';

function roundel(kind: Mode | 'parking', color: string): HTMLElement {
  const icon = el('span', 'icon');
  icon.innerHTML = MODE_ICON[kind];
  icon.style.setProperty('--mode', color);
  return icon;
}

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
    /** outil des parkings relais */
    parking: { toggle(): void; on(): boolean };
    /** calque du réseau réel, absent quand la ville n'en a pas */
    transit?: { label: string; toggle(): void; on(): boolean };
  },
): { refresh(): void } {
  const bar = el('div', 'toolbar panel');
  const modes = el('div', 'modes');
  const modeButtons = new Map<Mode, { button: HTMLButtonElement; sub: HTMLElement; gauge: HTMLElement }>();
  for (const mode of cityModes(game.city)) {
    const button = el('button', 'mode', '', { 'data-mode': mode });
    button.appendChild(roundel(mode, MODE_COLOR[mode]));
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
  const park = el('button', 'mode', '', { 'data-tool': 'parking' });
  park.appendChild(roundel('parking', '#0b63ce'));
  const parkText = el('span', 'text');
  parkText.appendChild(el('b', '', 'P+R'));
  const parkSub = el('small');
  parkText.appendChild(parkSub);
  park.appendChild(parkText);
  park.addEventListener('click', () => opts.parking.toggle());
  modes.appendChild(park);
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
      setLabel(sub, unlocked ? 'Nouvelle ligne' : `🔒 ${int(need)} voy./mois`);
      gauge.style.width = unlocked ? '0' : `${Math.min(100, (game.stats.totalRiders / need) * 100)}%`;
    }
    const parkOpen = game.parkingsUnlocked();
    park.classList.toggle('locked', !parkOpen);
    park.classList.toggle('on', opts.parking.on());
    park.disabled = !parkOpen;
    park.title = parkOpen ? 'Un parking à l’entrée de la ville : les automobilistes finissent le trajet sur vos lignes.' : 'Débloqué avec votre deuxième mode de transport.';
    setLabel(parkSub, parkOpen ? `Parking relais · ${game.state.parkings?.length ?? 0}/${BALANCE.parking.max}` : '🔒 2ᵉ mode');
    layerButtons.forEach((b) => b.classList.toggle('on', b.dataset.overlay === opts.overlay()));
    transitButton?.classList.toggle('on', opts.transit!.on());
  };
  game.on(refresh);
  refresh();
  return { refresh };
}

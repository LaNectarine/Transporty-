import type { LinesView } from '../render/linesView';
import type { View } from '../render/scene';
import type { Game } from '../sim/game';
import { el } from './dom';

/**
 * À bord : la caméra suit un véhicule par l'arrière, l'interface s'efface, le temps continue.
 * On en sort par « Descendre », Échap, ou en déplaçant la carte.
 */
export function createRideMode(
  ui: HTMLElement,
  view: View,
  lines: LinesView,
  game: Game,
): { board(lineId: number, index?: number): void; active(): boolean } {
  let bar: HTMLElement | null = null;
  let seat: { lineId: number; index: number } | null = null;

  const closeBar = () => {
    bar?.remove();
    bar = null;
    seat = null;
    ui.classList.remove('riding');
  };

  const board = (lineId: number, index = 0) => {
    const line = game.state.lines.find((l) => l.id === lineId);
    if (!line || lines.vehicleCount(lineId) === 0) return;
    if (!seat) game.note('rides');
    seat = { lineId, index: index % lines.vehicleCount(lineId) };
    const here = seat;
    view.rig.follow(() => lines.vehiclePose(here.lineId, here.index), () => seat === here && closeBar());
    bar?.remove();
    ui.classList.add('riding');
    bar = el('div', 'ride-bar panel');
    const dot = el('i');
    dot.style.background = line.color;
    const label = el('span', '', '');
    label.append(dot, el('b', '', `À bord · ${line.name}`));
    const nextOne = el('button', '', 'Véhicule suivant', { 'data-action': 'ride-next' });
    nextOne.disabled = lines.vehicleCount(lineId) < 2;
    nextOne.addEventListener('click', () => board(here.lineId, here.index + 1));
    const quit = el('button', 'primary', 'Descendre', { 'data-action': 'ride-quit', title: 'Quitter (Échap)' });
    quit.addEventListener('click', () => view.rig.follow(null));
    bar.append(label, nextOne, quit);
    if (game.state.speed === 0) bar.appendChild(el('small', '', 'Le jeu est en pause : relancez le temps pour rouler.'));
    ui.appendChild(bar);
  };

  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && seat) view.rig.follow(null);
  });

  return { board, active: () => seat !== null };
}

import { achievementsFor } from '../sim/achievements';
import type { Game } from '../sim/game';
import { el } from './dom';
import { setLabel } from './icons';

/** Bouton du bandeau et carnet des succès : les obtenus sont tamponnés, les autres donnent des idées. */
export function createAchievementsPanel(parent: HTMLElement, hud: HTMLElement, game: Game): void {
  const button = el('button', 'book-button', '', { id: 'hud-book', title: 'Carnet de succès' });
  hud.insertBefore(button, hud.querySelector('.date'));
  let veil: HTMLElement | null = null;
  let shown = -1;

  const shut = () => {
    veil?.remove();
    veil = null;
  };

  const ACHIEVEMENTS = achievementsFor(game.city);
  const render = () => {
    const earned = game.state.achievements.filter((id) => ACHIEVEMENTS.some((a) => a.id === id));
    setLabel(button, `📒 ${earned.length}/${ACHIEVEMENTS.length}`);
    if (!veil || shown === earned.length) return;
    shown = earned.length;
    const card = veil.firstElementChild as HTMLElement;
    card.replaceChildren();
    card.appendChild(el('span', 'label', 'Carnet de succès'));
    card.appendChild(el('h2', '', `${earned.length} sur ${ACHIEVEMENTS.length}`));
    const scroll = el('div', 'book-scroll');
    for (const group of [...new Set(ACHIEVEMENTS.map((a) => a.group))]) {
      scroll.appendChild(el('span', 'label', group));
      const grid = el('div', 'book-grid');
      for (const a of ACHIEVEMENTS.filter((x) => x.group === group)) {
        const got = earned.includes(a.id);
        const item = el('div', `stamp${got ? ' got' : ''}`, '', { 'data-achievement': a.id });
        const text = el('div');
        text.append(el('b', '', a.title), el('small', '', a.text));
        item.append(el('span', 'icon', a.icon), text);
        grid.appendChild(item);
      }
      scroll.appendChild(grid);
    }
    card.appendChild(scroll);
    const close = el('button', 'primary', 'Fermer le carnet', { 'data-action': 'book-close' });
    close.addEventListener('click', shut);
    card.appendChild(close);
  };

  button.addEventListener('click', () => {
    if (veil) return;
    veil = el('div', 'veil');
    veil.appendChild(el('div', 'ending book panel'));
    veil.addEventListener('click', (e) => e.target === veil && shut());
    parent.appendChild(veil);
    shown = -1;
    render();
  });
  game.on(render);
  render();
}

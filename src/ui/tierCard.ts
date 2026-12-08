import { BALANCE } from '../sim/balance';
import type { Game } from '../sim/game';
import { PERKS, perkText, type PerkId } from '../sim/goals';
import { el, int } from './dom';

/** Carte de palier : le jeu se met en pause le temps de choisir l'un des deux bonus. */
export function showTier(parent: HTMLElement, game: Game, tier: number, offer: [PerkId, PerkId]): void {
  const before = game.state.speed;
  game.setSpeed(0);
  const veil = el('div', 'veil');
  const card = el('div', 'ending tier-card panel');
  const close = () => {
    veil.remove();
    game.setSpeed(before);
  };
  card.appendChild(el('span', 'label', `Palier ${tier}`));
  card.appendChild(el('h2', '', `${int(tier * BALANCE.goals.tierRiders)} voyageurs par mois`));
  card.appendChild(el('p', '', 'Le réseau change d’échelle. La métropole vous laisse choisir un coup de pouce.'));
  const choice = el('div', 'perk-choice');
  for (const id of offer) {
    const b = el('button', 'perk', '', { 'data-perk': id });
    b.append(el('b', '', `${PERKS[id].icon} ${PERKS[id].name}`), el('span', '', perkText(id)));
    b.addEventListener('click', () => {
      game.choosePerk(id);
      close();
    });
    choice.appendChild(b);
  }
  card.appendChild(choice);
  const later = el('button', 'link', 'Choisir plus tard, dans Avancée', { 'data-action': 'tier-later' });
  later.addEventListener('click', close);
  card.appendChild(later);
  veil.appendChild(card);
  parent.appendChild(veil);
}

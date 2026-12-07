import { dateLabel, type Game } from '../sim/game';
import { el, int, percent } from './dom';

/** Carte de fin, douce : la partie continue ensuite librement. */
export function showEnding(parent: HTMLElement, game: Game, cityName: string): void {
  const before = game.state.speed;
  game.setSpeed(0);
  const veil = el('div', 'veil');
  const card = el('div', 'ending panel');
  card.appendChild(el('span', 'label', 'Objectif atteint'));
  card.appendChild(el('h2', '', `${cityName} roule gratuitement`));
  card.appendChild(
    el('p', '', 'Un an de transports gratuits sans le moindre déficit : pari tenu. Les habitants vous disent merci.'),
  );
  const stats = el('div', 'ending-stats');
  const km = game.state.lines.reduce((s, l) => s + l.lengthM, 0) / 1000;
  const rows: [string, string][] = [
    [dateLabel(game.state.month), 'date'],
    [int(game.state.lines.length), 'lignes'],
    [`${int(km)} km`, 'de réseau'],
    [int(game.stats.totalRiders), 'voyageurs / mois'],
    [percent(game.stats.servedShare), 'des habitants desservis'],
    [`+${int(game.city.grid.pop.reduce((a, b) => a + b, 0) - game.baseCity.grid.pop.reduce((a, b) => a + b, 0))}`, 'nouveaux habitants'],
  ];
  for (const [value, label] of rows) {
    const box = el('div');
    box.append(el('b', '', value), el('small', '', label));
    stats.appendChild(box);
  }
  card.appendChild(stats);
  const go = el('button', 'primary', 'Continuer à jouer', { 'data-action': 'ending-continue' });
  go.addEventListener('click', () => {
    veil.remove();
    game.setSpeed(before === 0 ? 1 : before);
  });
  card.appendChild(go);
  veil.appendChild(card);
  parent.appendChild(veil);
}

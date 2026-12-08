import { duel, type Round } from '../sim/duel';
import type { Game } from '../sim/game';
import { el, int, percent } from './dom';
import { setLabel } from './icons';

export function roundValue(r: Pick<Round, 'id' | 'max'>, v: number): string {
  if (r.id === 'districts') return `${int(v)} / ${int(r.max)}`;
  if (r.id === 'railKm') return `${int(v)} km`;
  return percent(v);
}

/** Bouton du bandeau et carte comparant le réseau du joueur au réseau réel de la ville. */
export function createDuelPanel(parent: HTMLElement, hud: HTMLElement, game: Game, rival: string): { open(): void } {
  const button = el('button', 'duel-button', '', { id: 'hud-duel', title: `Comparer votre réseau au réseau ${rival}` });
  hud.insertBefore(button, hud.querySelector('.date'));
  let veil: HTMLElement | null = null;

  const render = () => {
    const rounds = duel(game.city, game.state.lines);
    const badges = game.state.duel.length;
    setLabel(button, `⚔ ${rival} · ${badges}/${rounds.length}`);
    button.classList.toggle('on', badges === rounds.length);
    if (!veil) return;
    const card = veil.firstElementChild as HTMLElement;
    card.replaceChildren();
    card.appendChild(el('span', 'label', 'Le duel'));
    card.appendChild(el('h2', '', `Vous face au réseau ${rival}`));
    card.appendChild(
      el('p', '', badges === rounds.length
        ? `Toutes les manches, tous les badges : votre réseau fait mieux que le vrai.`
        : `Le vrai réseau de la ville, mesuré avec les mêmes règles que le vôtre. Chaque manche gagnée donne un badge, acquis pour de bon.`),
    );
    for (const r of rounds) {
      const earned = game.state.duel.includes(r.id);
      const row = el('div', `duel-row${earned ? ' earned' : ''}`, '', { 'data-round': r.id });
      const head = el('div', 'duel-head');
      head.append(el('b', '', r.label), el('span', 'badge', `${earned ? '🏅' : '○'} ${r.badge}`));
      row.appendChild(head);
      const bar = (who: string, v: number, cls: string) => {
        const line = el('div', `duel-bar ${cls}`);
        const track = el('div', 'track');
        const fill = el('i');
        fill.style.width = `${Math.min(100, (v / r.max) * 100)}%`;
        track.appendChild(fill);
        line.append(el('small', '', who), track, el('span', 'value', roundValue(r, v)));
        return line;
      };
      row.append(bar('Vous', r.you, r.you > r.rival ? 'you ahead' : 'you'), bar(rival, r.rival, 'rival'));
      card.appendChild(row);
    }
    card.appendChild(
      el('small', 'duel-note', game.city.transitStops?.length
        ? `Mesuré d'après les vrais arrêts du réseau ${rival} (OpenStreetMap). Seule la partie du réseau visible sur la carte compte.`
        : `Les arrêts du réseau ${rival} ne figurent pas sur la carte : ils sont supposés à intervalle régulier le long des lignes. Seule la partie du réseau visible sur la carte compte.`),
    );
    const close = el('button', 'primary', 'Retour au chantier', { 'data-action': 'duel-close' });
    close.addEventListener('click', shut);
    card.appendChild(close);
  };
  const shut = () => {
    veil?.remove();
    veil = null;
  };
  const open = () => {
    if (veil) return;
    veil = el('div', 'veil');
    veil.appendChild(el('div', 'ending duel panel'));
    veil.addEventListener('click', (e) => e.target === veil && shut());
    parent.appendChild(veil);
    render();
  };
  button.addEventListener('click', open);
  game.on(render);
  render();
  return { open };
}

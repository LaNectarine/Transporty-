import type { Game } from '../sim/game';
import type { Request } from '../sim/requests';
import { el, euros, int } from './dom';

const WHO: Record<string, string> = {
  gare: 'Les voyageurs',
  campus: 'Les étudiants',
  hopital: 'Les soignants',
  stade: 'Les supporters',
  loisirs: 'Les familles',
  commerce: 'Les commerçants',
  culture: 'Les spectateurs',
  mairie: 'Les agents de la mairie',
  centre: 'Les promeneurs',
  activites: 'Les salariés',
};
const MODE_WORD: Record<string, string> = { bus: 'bus', tram: 'tram', metro: 'métro', rer: 'RER' };

export function requestTitle(req: Request): string {
  if (req.kind === 'serve') return `Desservir ${req.b.name}`;
  return req.kind === 'rer' ? `RER ${req.b.name}` : `${req.a!.name} ↔ ${req.b.name}`;
}

export function requestText(req: Request): string {
  if (req.kind === 'serve') return `${int(req.pop ?? 0)} habitants attendent encore un arrêt près de chez eux.`;
  if (req.kind === 'rer') return 'Les habitants rêvent d’escapades : amenez un RER jusqu’au bord de la carte.';
  const who = WHO[req.b.kind ?? ''] ?? 'Les habitants';
  return req.kind === 'direct'
    ? `${who} demandent un ${MODE_WORD[req.mode!]} direct.`
    : `${who} demandent une liaison, correspondances permises.`;
}

/** Les demandes en cours : on les regarde, on les écarte, ou on les laisse là — rien ne presse. */
export function createRequestsPanel(
  parent: HTMLElement,
  game: Game,
  opts: { onHover(requestId: number | null): void; onShow(req: Request): void },
): void {
  const box = el('div', 'requests');
  parent.appendChild(box);
  let key = '';

  const render = () => {
    const active = game.state.requests.active;
    const k = active.map((r) => r.id).join(',');
    if (k === key) return;
    key = k;
    opts.onHover(null);
    box.replaceChildren();
    if (active.length === 0) return;
    box.appendChild(el('span', 'label', 'Demandes des habitants'));
    for (const req of active) {
      const card = el('div', 'request panel', '', { 'data-request': String(req.id) });
      const close = el('button', 'close', '×', { title: 'Écarter cette demande (sans conséquence)' });
      close.addEventListener('click', (e) => {
        e.stopPropagation();
        game.dismissRequest(req.id);
      });
      const head = el('div', 'head');
      head.append(el('b', '', requestTitle(req)), close);
      const foot = el('div', 'foot');
      foot.append(el('span', 'reward', `Prime ${euros(req.reward)}`), el('small', '', 'Voir sur la carte'));
      card.append(head, el('p', '', requestText(req)), foot);
      card.addEventListener('mouseenter', () => opts.onHover(req.id));
      card.addEventListener('mouseleave', () => opts.onHover(null));
      card.addEventListener('click', () => opts.onShow(req));
      box.appendChild(card);
    }
  };
  game.on((e) => {
    if (e.type === 'changed' || e.type === 'request-new') render();
  });
  render();
}

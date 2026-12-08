import { BALANCE } from '../sim/balance';
import { eventActive, servesEvent, type CityEvent } from '../sim/events';
import type { Game } from '../sim/game';
import { residentsAround, type Request } from '../sim/requests';
import type { CityData } from '../city/types';
import { travelMinutes } from '../sim/travel';
import type { Line } from '../sim/types';
import { el, euros, int } from './dom';
import { avatar } from './icons';

const WHO: Record<string, string> = {
  gare: 'Les voyageurs',
  campus: 'Les étudiants',
  ecole: 'Les élèves',
  hopital: 'Les soignants',
  stade: 'Les supporters',
  loisirs: 'Les familles',
  plage: 'Les baigneurs',
  commerce: 'Les commerçants',
  culture: 'Les spectateurs',
  mairie: 'Les agents de la mairie',
  centre: 'Les promeneurs',
  activites: 'Les salariés',
};
const MODE_WORD: Record<string, string> = { bus: 'bus', tram: 'tram', metro: 'métro', rer: 'RER' };

export function requestTitle(req: Request): string {
  if (req.kind === 'serve') return `Desservir ${req.b.name}`;
  if (req.kind === 'time') return `${req.a!.name} → ${req.b.name} en ${req.minutes} min`;
  return req.kind === 'rer' ? `RER ${req.b.name}` : `${req.a!.name} ↔ ${req.b.name}`;
}

/** Où en est un défi de trajet avec le réseau actuel. */
export function timeStatus(req: Request, lines: Line[]): string {
  const now = travelMinutes(lines, req.a!, req.b);
  return now === null ? 'Pas encore relié' : `Aujourd’hui : ${now} min`;
}

/** Avancement d'une demande, de 0 à 1, quand il se mesure : habitants desservis, temps de trajet. */
export function requestProgress(req: Request, lines: Line[], city: CityData): number | null {
  if (req.kind === 'serve') return Math.min(1, residentsAround(city, lines, req.b).served / BALANCE.requests.serveGoal);
  if (req.kind === 'time') {
    const now = travelMinutes(lines, req.a!, req.b);
    return now === null ? 0 : Math.min(1, (req.minutes ?? 0) / now);
  }
  return null;
}

export function requestText(req: Request): string {
  if (req.story) return req.story.text;
  if (req.kind === 'time') return `⏱️ Défi de trajet : ${req.minutes} minutes au plus, attente et correspondances comprises.`;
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
  opts: { onHover(requestId: number | null): void; onShow(req: Request): void; onShowEvent?(ev: CityEvent): void },
): void {
  const box = el('div', 'requests');
  parent.appendChild(box);
  let key = '';

  const render = () => {
    const active = game.state.requests.active;
    const ev = game.state.events.current;
    const month = game.state.month;
    const served = !!ev && servesEvent(game.state.lines, ev);
    const status = (r: Request) =>
      r.kind === 'time'
        ? timeStatus(r, game.state.lines)
        : r.kind === 'serve'
        ? `${Math.round(residentsAround(game.city, game.state.lines, r.b).served * 100)} % desservis (objectif ${Math.round(BALANCE.requests.serveGoal * 100)} %)`
        : '';
    const k = active.map((r) => r.id + status(r)).join(',') + (ev ? `|${ev.id}:${ev.start - month}:${served}:${ev.paid}` : '');
    if (k === key) return;
    key = k;
    opts.onHover(null);
    box.replaceChildren();
    if (ev) {
      const live = eventActive(ev, month);
      const wait = ev.start - month;
      box.appendChild(el('span', 'label', live ? 'En ce moment en ville' : 'Bientôt en ville'));
      const card = el('div', `request event panel${live ? ' live' : ''}`, '', { 'data-event': String(ev.id) });
      const head = el('div', 'head');
      head.append(el('b', '', `🎪 ${ev.title}`));
      const when = live ? 'C’est en ce moment.' : `Dans ${wait} mois.`;
      const text = ev.paid
        ? `${ev.place.name} — ${when} Vos lignes y gagnent ${Math.round((BALANCE.events.boost - 1) * 100)} % de voyageurs.`
        : `${ev.place.name} — ${when} Un arrêt à moins de ${BALANCE.events.radiusM} m, et vos lignes y gagneront ${Math.round((BALANCE.events.boost - 1) * 100)} % de voyageurs.`;
      const foot = el('div', 'foot');
      foot.append(
        el('span', 'reward', ev.paid ? 'Prime versée ✓' : `Prime ${euros(ev.reward)}`),
        el('small', '', served ? 'Lieu desservi ✓' : 'Pas encore desservi'),
      );
      card.append(head, el('p', '', text), foot);
      card.addEventListener('click', () => opts.onShowEvent?.(ev));
      box.appendChild(card);
    }
    if (active.length === 0) return;
    // l'histoire d'habitant d'abord, puis les demandes ordinaires
    const ordered = [...active.filter((r) => r.story), ...active.filter((r) => !r.story)];
    let labelled = false;
    for (const req of ordered) {
      if (req.story) box.appendChild(el('span', 'label', `L’histoire de ${req.story.who}`));
      else if (!labelled) {
        labelled = true;
        box.appendChild(el('span', 'label', 'Demandes des habitants'));
      }
      const card = el('div', `request panel${req.story ? ' story' : ''}`, '', { 'data-request': String(req.id) });
      const close = el('button', 'close', '×', {
        title: req.story ? 'Laisser cette histoire de côté (sans conséquence, une autre viendra)' : 'Écarter cette demande (sans conséquence)',
      });
      close.addEventListener('click', (e) => {
        e.stopPropagation();
        game.dismissRequest(req.id);
      });
      const head = el('div', 'head');
      if (req.story) {
        const who = el('div', 'who');
        who.append(avatar(req.story.who), el('small', '', `${req.story.who}, ${req.story.role} · étape ${req.story.step}/${req.story.of}`));
        card.appendChild(who);
      }
      head.append(el('b', '', requestTitle(req)), close);
      const foot = el('div', 'foot');
      foot.append(el('span', 'reward', `Prime ${euros(req.reward)}`), el('small', '', status(req) || 'Voir sur la carte'));
      card.append(head, el('p', '', requestText(req)));
      const ratio = requestProgress(req, game.state.lines, game.city);
      if (ratio !== null) {
        const bar = el('div', 'bar');
        const fill = el('i');
        fill.style.width = `${Math.round(ratio * 100)}%`;
        bar.appendChild(fill);
        card.appendChild(bar);
      }
      card.appendChild(foot);
      card.addEventListener('mouseenter', () => opts.onHover(req.id));
      card.addEventListener('mouseleave', () => opts.onHover(null));
      card.addEventListener('click', () => opts.onShow(req));
      box.appendChild(card);
    }
  };
  game.on((e) => {
    if (e.type === 'changed' || e.type === 'request-new' || e.type === 'month') render();
  });
  render();
}

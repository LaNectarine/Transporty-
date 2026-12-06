import { BALANCE } from '../sim/balance';
import { refund } from '../sim/economy';
import type { Game } from '../sim/game';
import { createConfirm } from './confirm';
import { el, euros, int, signedEuros } from './dom';
import { MODE_LABEL, groupLines, shortName } from './lineGroups';

export interface LinePanel {
  select(lineId: number | null): void;
  selected(): number | null;
}

export function createLinePanel(
  parent: HTMLElement,
  game: Game,
  opts: { onSelect(lineId: number | null): void; onExtend(lineId: number): void; warn(message: string): void },
): LinePanel {
  const list = el('div', 'line-list panel hidden');
  const folded = new Set<string>();
  const panel = el('div', 'line-panel panel hidden');
  parent.append(list, panel);
  let current: number | null = null;
  const confirmDelete = createConfirm();

  const select = (id: number | null) => {
    current = id;
    confirmDelete.reset();
    opts.onSelect(id);
    render();
  };

  const render = () => {
    const scroll = list.scrollTop;
    list.replaceChildren();
    list.classList.toggle('hidden', game.state.lines.length === 0);
    for (const group of groupLines(game.state.lines)) {
      const closed = folded.has(group.mode);
      const head = el('button', 'group', '', { 'data-group': group.mode, 'aria-expanded': String(!closed) });
      head.append(el('span', '', MODE_LABEL[group.mode]), el('small', '', `${group.lines.length} ${closed ? '▸' : '▾'}`));
      head.addEventListener('click', () => {
        if (closed) folded.delete(group.mode);
        else folded.add(group.mode);
        render();
      });
      list.appendChild(head);
      if (closed) continue;
      const chips = el('div', 'chips');
      for (const line of group.lines) {
        const saturated = game.stats.perLine.get(line.id)?.saturated;
        const chip = el('button', `chip${line.id === current ? ' on' : ''}${saturated ? ' full' : ''}`, '', {
          'data-line': String(line.id),
          title: saturated ? `${line.name} — saturée` : line.name,
        });
        const dot = el('i');
        dot.style.background = line.color;
        chip.append(dot, el('span', '', shortName(line.name)));
        chip.addEventListener('click', () => select(line.id === current ? null : line.id));
        chips.appendChild(chip);
      }
      list.appendChild(chips);
    }
    list.scrollTop = scroll;

    const line = game.state.lines.find((l) => l.id === current);
    const stats = line && game.stats.perLine.get(line.id);
    panel.classList.toggle('hidden', !line || !stats);
    if (!line || !stats) {
      if (current !== null) {
        current = null;
        opts.onSelect(null);
      }
      return;
    }
    panel.replaceChildren();
    const head = el('div', 'head');
    const dot = el('i');
    dot.style.background = line.color;
    const close = el('button', 'close', '×', { title: 'Fermer' });
    close.addEventListener('click', () => select(null));
    head.append(dot, el('b', '', line.name), close);
    panel.appendChild(head);

    const row = (label: string, value: string, cls = '') => {
      const r = el('div', `row ${cls}`);
      r.append(el('span', '', label), el('b', '', value));
      panel.appendChild(r);
    };
    row('Voyageurs / mois', int(stats.riders));
    row('Solde de la ligne', `${signedEuros(stats.revenue - stats.upkeep)} / mois`, stats.revenue < stats.upkeep ? 'low' : '');
    row('Longueur', `${(line.lengthM / 1000).toFixed(1).replace('.', ',')} km · ${line.stops.length} arrêts`);
    if (stats.saturated) panel.appendChild(el('p', 'note', 'Ligne saturée — ajoutez des véhicules.'));

    const price = BALANCE.modes[line.mode].costVehicle;
    const vehicles = el('div', 'vehicles');
    const minus = el('button', '', '−', { title: `Retirer un véhicule (+${euros(price * BALANCE.refundShare)})` });
    const plus = el('button', '', '+', { title: `Ajouter un véhicule (${euros(price)})`, 'data-action': 'add-vehicle' });
    minus.disabled = line.vehicles <= 1;
    minus.addEventListener('click', () => game.setVehicles(line.id, line.vehicles - 1));
    plus.addEventListener('click', () => {
      const res = game.setVehicles(line.id, line.vehicles + 1);
      if (!res.ok) opts.warn('Budget insuffisant pour un véhicule de plus.');
    });
    const count = el('span', '', `${line.vehicles} véhicule${line.vehicles > 1 ? 's' : ''}`);
    count.appendChild(el('small', '', `${euros(price)} l'unité`));
    vehicles.append(minus, count, plus);
    panel.appendChild(vehicles);

    const actions = el('div', 'actions');
    const extend = el('button', '', 'Prolonger');
    extend.addEventListener('click', () => opts.onExtend(line.id));
    const del = el('button', 'soft-danger', confirmDelete.armed() ? `Confirmer (+${euros(refund(line))})` : 'Supprimer');
    del.addEventListener('click', () => {
      const step = confirmDelete.press();
      if (step === 'armed') render();
      else if (step === 'confirmed') game.deleteLine(line.id);
    });
    actions.append(extend, del);
    panel.appendChild(actions);
  };

  game.on((e) => {
    if (e.type === 'changed' || e.type === 'month') render();
  });
  render();
  return { select, selected: () => current };
}

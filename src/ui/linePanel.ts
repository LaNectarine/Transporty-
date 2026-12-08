import { BALANCE } from '../sim/balance';
import { refund } from '../sim/economy';
import { LINE_COLORS, dateLabel, type Game } from '../sim/game';
import type { Mode } from '../sim/types';
import { createConfirm } from './confirm';
import { diagnose } from './diagnosis';
import { el, euros, int, percent, signedEuros } from './dom';
import { MODE_ICON } from './icons';
import { polesWithinReach } from '../sim/poles';
import { lineChart } from './lineChart';
import { transfersOf } from '../sim/transfers';
import { PERIOD_IDS, type PeriodId } from '../sim/types';

const PERIOD_NAME: Record<PeriodId, string> = { peak: 'Pointe', day: 'Journée', off: 'Soir, week-end' };
import { MODE_LABEL, groupLines, shortName } from './lineGroups';
import { UPGRADE_IDS, lineTraits, upgradeCost, upgradeInfo } from '../sim/upgrades';

/** Les couleurs du jeu, plus quelques teintes franches pour les lignes qu'on veut voir de loin. */
const PALETTE = [...LINE_COLORS, '#d9534f', '#3f7fbf', '#3d9a6a', '#8a5fc2', '#e0a51b', '#5a6470'];

export interface LinePanel {
  select(lineId: number | null): void;
  selected(): number | null;
}

export function createLinePanel(
  parent: HTMLElement,
  game: Game,
  opts: {
    onSelect(lineId: number | null): void;
    onExtend(lineId: number): void;
    onMove(lineId: number): void;
    onInsert(lineId: number): void;
    onRemove(lineId: number): void;
    /** monter à bord d'un véhicule de la ligne */
    onRide(lineId: number): void;
    warn(message: string): void;
    /** modes à masquer sur la carte */
    onHidden(modes: ReadonlySet<Mode>): void;
  },
): LinePanel {
  const list = el('div', 'line-list panel hidden');
  const folded = new Set<string>();
  const hiddenModes = new Set<Mode>();
  const panel = el('div', 'line-panel panel hidden');
  parent.append(list, panel);
  let current: number | null = null;
  const confirmDelete = createConfirm();
  /** le diagnostic reste ouvert d'une ligne à l'autre une fois demandé */
  let showWhy = false;
  let showUpgrades = false;
  /** le bloc « nom et couleur » est ouvert */
  let editing = false;

  const select = (id: number | null) => {
    current = id;
    editing = false;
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
      const head = el('div', 'group-head');
      const fold = el('button', 'group', '', { 'data-group': group.mode, 'aria-expanded': String(!closed) });
      fold.append(el('span', '', MODE_LABEL[group.mode]), el('small', '', `${group.lines.length} ${closed ? '▸' : '▾'}`));
      fold.addEventListener('click', () => {
        if (closed) folded.delete(group.mode);
        else folded.add(group.mode);
        render();
      });
      const masked = hiddenModes.has(group.mode);
      const eye = el('button', `eye${masked ? ' off' : ''}`, '👁', {
        'data-hide': group.mode,
        'aria-pressed': String(masked),
        title: `${masked ? 'Afficher' : 'Masquer'} les lignes de ${MODE_LABEL[group.mode].toLowerCase()} sur la carte`,
      });
      eye.addEventListener('click', () => {
        if (masked) hiddenModes.delete(group.mode);
        else hiddenModes.add(group.mode);
        opts.onHidden(new Set(hiddenModes));
        render();
      });
      head.append(fold, eye);
      list.appendChild(head);
      if (closed) continue;
      const chips = el('div', 'chips');
      for (const line of group.lines) {
        const st = game.stats.perLine.get(line.id);
        const saturated = st?.saturated;
        const loss = !!st && st.revenue < st.upkeep;
        const chip = el('button', `chip${line.id === current ? ' on' : ''}${saturated ? ' full' : ''}${loss ? ' loss' : ''}${shortName(line.name).length > 4 ? ' named' : ''}`, '', {
          'data-line': String(line.id),
          title: `${line.name}${saturated ? ' — saturée' : ''}${loss ? ' — à perte' : ''}`,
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
    dot.innerHTML = MODE_ICON[line.mode];
    const close = el('button', 'close', '×', { title: 'Fermer' });
    close.addEventListener('click', () => select(null));
    const edit = el('button', `edit${editing ? ' on' : ''}`, '✎', {
      'data-action': 'edit-line',
      'aria-expanded': String(editing),
      title: 'Changer le nom et la couleur',
    });
    edit.addEventListener('click', () => {
      editing = !editing;
      render();
    });
    head.append(dot, el('b', '', line.name), edit, close);
    panel.appendChild(head);
    if (editing) {
      const box = el('div', 'customise');
      const input = el('input', '', '', { type: 'text', maxlength: '24', 'aria-label': 'Nom de la ligne', 'data-field': 'line-name' });
      input.value = line.name;
      const commit = () => {
        if (input.value.trim() && input.value.trim() !== line.name) game.renameLine(line.id, input.value);
      };
      input.addEventListener('change', commit);
      input.addEventListener('keydown', (e) => {
        e.stopPropagation();
        if (e.key === 'Enter') input.blur();
      });
      const swatches = el('div', 'swatches');
      for (const color of PALETTE) {
        const sw = el('button', `swatch${color === line.color ? ' on' : ''}`, '', { 'data-color': color, title: 'Choisir cette couleur' });
        sw.style.background = color;
        sw.addEventListener('click', () => game.recolorLine(line.id, color));
        swatches.appendChild(sw);
      }
      box.append(input, swatches);
      panel.appendChild(box);
    }

    const row = (label: string, value: string, cls = '') => {
      const r = el('div', `row ${cls}`);
      r.append(el('span', '', label), el('b', '', value));
      panel.appendChild(r);
    };
    row('Voyageurs / mois', int(stats.riders));
    const loss = stats.revenue < stats.upkeep;
    row('Solde de la ligne', `${signedEuros(stats.revenue - stats.upkeep)} / mois`, loss ? 'low' : '');
    // l'œil sur l'argent : d'où vient ce solde, et ce qui pèse sur la ligne
    const why = el('button', `why${showWhy ? ' on' : ''}${loss ? ' alert' : ''}`, '🤑', {
      'data-action': 'why',
      'aria-expanded': String(showWhy),
      title: 'Comprendre le solde de cette ligne',
    });
    why.addEventListener('click', () => {
      showWhy = !showWhy;
      render();
    });
    panel.lastElementChild!.querySelector('span')!.after(why);
    if (showWhy) {
      const d = diagnose(line, stats, game.state.free.on, polesWithinReach(game.city, line));
      const box = el('div', 'diagnosis');
      const money = (label: string, value: number) => {
        const r = el('div', 'money');
        r.append(el('span', '', label), el('b', '', signedEuros(value)));
        box.appendChild(r);
      };
      money(`Recettes (${int(stats.riders)} voy. × ${d.perRider.toFixed(2).replace('.', ',')} €)`, d.revenue);
      money(`Entretien de ${line.vehicles} véhicule${line.vehicles > 1 ? 's' : ''}`, -d.upkeepVehicles);
      money('Entretien du tracé', -d.upkeepTrack);
      if (d.overhead > 0) {
        money(`Frais de structure (${game.state.lines.length} lignes)`, -d.overhead);
        box.lastElementChild!.setAttribute('title', 'Plus le réseau compte de lignes, plus chacune coûte à organiser : dépôts, régulation, personnel. Quelques lignes fortes valent mieux que beaucoup de petites.');
      }
      box.appendChild(lineChart(game.state.history?.[line.id] ?? [], (back) => dateLabel(Math.max(0, game.state.month - 1 - back)).replace(', an ', ' an ')));
      if (d.issues.length === 0) box.appendChild(el('p', 'fine', loss ? 'Rien de particulier à signaler.' : 'Rien à signaler : la ligne est bien réglée.'));
      for (const issue of d.issues) {
        const item = el('p', 'issue');
        item.append(el('b', '', issue.title), document.createTextNode(` — ${issue.text}`));
        box.appendChild(item);
      }
      panel.appendChild(box);
    }
    row('Longueur', `${(line.lengthM / 1000).toFixed(1).replace('.', ',')} km · ${line.stops.length} arrêts`);
    // la journée de la ligne : où elle déborde, où elle roule à vide
    const day = el('div', 'periods', '', { title: 'Remplissage de la ligne selon le moment : une ligne sature d’abord aux heures de pointe.' });
    for (const id of PERIOD_IDS) {
      const p = stats.periods[id];
      const fill = p.capacity > 0 ? p.demand / p.capacity : 0;
      const item = el('div', `period${fill > 1 ? ' full' : ''}`, '', { 'data-period': id });
      const gauge = el('i');
      gauge.style.width = `${Math.min(100, fill * 100)}%`;
      const track = el('span', 'track');
      track.appendChild(gauge);
      item.append(el('span', 'name', PERIOD_NAME[id]), track, el('b', '', fill > 1 ? 'pleine' : percent(fill)));
      day.appendChild(item);
    }
    panel.appendChild(day);
    const links = transfersOf(game.state.lines, line);
    if (links.length > 0) {
      row('Correspondances', stats.transferRiders >= 1 ? `+${int(stats.transferRiders)} voy. / mois` : 'sans effet pour l’instant');
      panel.lastElementChild!.setAttribute('title', `En correspondance avec ${links.map((l) => l.name).join(', ')} : leurs destinations deviennent accessibles depuis cette ligne.`);
      panel.appendChild(el('p', 'links', `⇄ ${links.map((l) => l.name).join(' · ')}`));
    }
    if (stats.parkingPop > 0) row('Parking relais', `${int(stats.parkingPop)} automobilistes à portée`);
    if (stats.saturated) {
      const maxed = line.vehicles >= BALANCE.modes[line.mode].maxVehicles;
      const longer = !line.upgrades?.includes('long');
      panel.appendChild(el('p', 'note', maxed ? (longer ? `Ligne saturée, et au maximum de véhicules : passez aux ${upgradeInfo(line.mode, 'long').name.toLowerCase()}, ci-dessous.` : 'Ligne saturée, et au maximum de véhicules : un mode plus lourd soulagerait ce trajet.') : 'Ligne saturée aux heures de pointe — ajoutez des véhicules.'));
    }

    const price = lineTraits(line).costVehicle;
    const vehicles = el('div', 'vehicles');
    const minus = el('button', '', '−', { title: `Retirer un véhicule (+${euros(price * BALANCE.refundShare)})` });
    const plus = el('button', '', '+', { title: `Ajouter un véhicule (${euros(price)})`, 'data-action': 'add-vehicle' });
    minus.disabled = line.vehicles <= 1;
    const cap = BALANCE.modes[line.mode].maxVehicles;
    if (line.vehicles >= cap) {
      plus.disabled = true;
      plus.title = `Maximum atteint : ${cap} véhicules par ligne de ${MODE_LABEL[line.mode].toLowerCase()}`;
    }
    minus.addEventListener('click', () => game.setVehicles(line.id, line.vehicles - 1));
    plus.addEventListener('click', () => {
      const res = game.setVehicles(line.id, line.vehicles + 1);
      if (!res.ok) opts.warn('Budget insuffisant pour un véhicule de plus.');
    });
    const count = el('span', '', `${line.vehicles} véhicule${line.vehicles > 1 ? 's' : ''} / ${cap}`);
    count.appendChild(el('small', '', `${euros(price)} l'unité`));
    vehicles.append(minus, count, plus);
    panel.appendChild(vehicles);

    // améliorations : une fois chacune, pour de bon
    const owned = line.upgrades ?? [];
    const fold = el('button', `upgrades-head${showUpgrades ? ' on' : ''}`, '', { 'data-action': 'upgrades', 'aria-expanded': String(showUpgrades) });
    fold.append(el('span', '', 'Améliorations'), el('small', '', `${owned.length}/${UPGRADE_IDS.length} ${showUpgrades ? '▾' : '▸'}`));
    fold.addEventListener('click', () => {
      showUpgrades = !showUpgrades;
      render();
    });
    panel.appendChild(fold);
    if (showUpgrades) {
      const box = el('div', 'upgrades');
      for (const id of UPGRADE_IDS) {
        const info = upgradeInfo(line.mode, id);
        const got = owned.includes(id);
        const cost = upgradeCost(line, id);
        const b = el('button', `upgrade${got ? ' got' : ''}`, '', { 'data-upgrade': id, title: info.text });
        const text = el('span', 'text');
        text.append(el('b', '', info.name), el('small', '', info.text));
        b.append(el('span', 'icon', info.icon), text, el('span', 'price', got ? '✓' : euros(cost)));
        b.disabled = got || cost > game.state.money;
        b.addEventListener('click', () => {
          const res = game.buyUpgrade(line.id, id);
          if (!res.ok) opts.warn('Budget insuffisant pour cette amélioration.');
        });
        box.appendChild(b);
      }
      panel.appendChild(box);
    }

    const actions = el('div', 'actions');
    const extend = el('button', '', 'Prolonger');
    extend.addEventListener('click', () => opts.onExtend(line.id));
    const del = el('button', 'soft-danger wide', confirmDelete.armed() ? `Confirmer (+${euros(refund(line))})` : 'Supprimer la ligne');
    del.addEventListener('click', () => {
      const step = confirmDelete.press();
      if (step === 'armed') render();
      else if (step === 'confirmed') game.deleteLine(line.id);
    });
    const move = el('button', '', 'Déplacer un arrêt', { 'data-action': 'move-stop' });
    move.addEventListener('click', () => opts.onMove(line.id));
    const insert = el('button', '', 'Ajouter un arrêt', { 'data-action': 'insert-stop' });
    insert.addEventListener('click', () => opts.onInsert(line.id));
    const remove = el('button', '', 'Retirer un arrêt', { 'data-action': 'remove-stop' });
    remove.disabled = line.stops.length <= 2;
    remove.addEventListener('click', () => opts.onRemove(line.id));
    const ride = el('button', 'wide', '🎥 Monter à bord', { 'data-action': 'ride', title: 'Suivre un véhicule de la ligne au ras des toits' });
    ride.addEventListener('click', () => opts.onRide(line.id));
    actions.append(extend, move, insert, remove, ride, del);
    panel.appendChild(actions);
  };

  game.on((e) => {
    if (e.type === 'changed' || e.type === 'month') render();
  });
  render();
  return { select, selected: () => current };
}

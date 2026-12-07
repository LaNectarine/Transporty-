import { achievementsFor } from '../sim/achievements';
import { BALANCE } from '../sim/balance';
import { duel } from '../sim/duel';
import { forgottenDistricts } from '../sim/forgotten';
import type { Game } from '../sim/game';
import { STORIES } from '../sim/stories';
import { cityModes, type Mode } from '../sim/types';
import { el, int, percent } from './dom';

const kilo = (v: number) => (v >= 10_000 ? `${Math.round(v / 1000)} k` : int(v));
const MODE_WORD: Record<Mode, string> = { bus: 'Bus', boat: 'Navette', tram: 'Tram', metro: 'Métro', rer: 'RER' };

/**
 * Journal, à gauche : un onglet pour les quêtes en cours (rempli par le panneau des demandes),
 * un onglet pour l'avancée de la partie. Se replie d'un clic sur l'onglet ouvert.
 */
export function createJournal(
  parent: HTMLElement,
  game: Game,
  opts: { openBook(): void; openDuel?(): void; showDistrict?(d: { x: number; y: number }): void },
): { quests: HTMLElement } {
  const box = el('div', 'journal panel');
  const tabs = el('div', 'tabs');
  const questsTab = el('button', '', '', { 'data-tab': 'quests' });
  const progressTab = el('button', '', 'Avancée', { 'data-tab': 'progress' });
  tabs.append(questsTab, progressTab);
  const quests = el('div', 'journal-body quests');
  const empty = el('p', 'empty', 'Aucune quête pour l’instant : les habitants écriront bientôt.');
  const progress = el('div', 'journal-body progress');
  box.append(tabs, quests, progress);
  parent.appendChild(box);

  let tab: 'quests' | 'progress' | null = 'quests';
  const show = () => {
    questsTab.classList.toggle('on', tab === 'quests');
    progressTab.classList.toggle('on', tab === 'progress');
    quests.classList.toggle('hidden', tab !== 'quests');
    progress.classList.toggle('hidden', tab !== 'progress');
    box.classList.toggle('folded', tab === null);
    questsTab.setAttribute('aria-expanded', String(tab === 'quests'));
    progressTab.setAttribute('aria-expanded', String(tab === 'progress'));
  };
  questsTab.addEventListener('click', () => {
    tab = tab === 'quests' ? null : 'quests';
    show();
  });
  progressTab.addEventListener('click', () => {
    tab = tab === 'progress' ? null : 'progress';
    show();
    render();
  });

  const goal = (label: string, value: string, ratio: number | null, attrs: Record<string, string> = {}, onClick?: () => void) => {
    const row = el(onClick ? 'button' : 'div', 'goal', '', attrs);
    const head = el('div', 'goal-head');
    head.append(el('span', '', label), el('b', '', value));
    row.appendChild(head);
    if (ratio !== null) {
      const bar = el('div', 'bar');
      const fill = el('i');
      fill.style.width = `${Math.round(Math.max(0, Math.min(1, ratio)) * 100)}%`;
      if (ratio >= 1) bar.classList.add('full');
      bar.appendChild(fill);
      row.appendChild(bar);
    }
    if (onClick) row.addEventListener('click', onClick);
    progress.appendChild(row);
  };

  const modes = cityModes(game.city);
  const book = achievementsFor(game.city);
  let key = '';
  const render = () => {
    const s = game.state;
    const active = s.requests.active.length + (s.events.current ? 1 : 0);
    questsTab.textContent = active > 0 ? `Quêtes · ${active}` : 'Quêtes';
    if (active === 0 && !empty.isConnected) quests.appendChild(empty);
    else if (active > 0) empty.remove();
    if (tab !== 'progress') return;
    const forgotten = forgottenDistricts(game.city, s.lines);
    const riders = Math.round(game.stats.totalRiders / 1000);
    const k = [riders, s.unlocked.length, Math.round(game.stats.servedShare * 200), s.free.offered, s.free.on, s.free.months, s.free.done,
      s.duel.length, s.achievements.length, s.requests.done, s.requests.stories?.length, s.requests.timed, s.growth ? game.city.grid.pop.reduce((a, b) => a + b, 0) : 0,
      ...forgotten.map((d) => `${d.name}:${d.unserved}`)].join('|');
    if (k === key) return;
    key = k;
    progress.replaceChildren();

    progress.appendChild(el('span', 'label', 'Objectifs'));
    const next = modes.find((m) => !s.unlocked.includes(m));
    if (next) {
      const need = BALANCE.modes[next].unlockRiders;
      goal(`Prochain mode : ${MODE_WORD[next]}`, `${kilo(game.stats.totalRiders)} / ${kilo(need)} voy.`, game.stats.totalRiders / need, { 'data-goal': 'unlock' });
    } else goal('Modes de transport', 'Tous débloqués ✓', 1, { 'data-goal': 'unlock' });
    const share = game.stats.servedShare;
    const step = BALANCE.milestones.find((m) => !s.milestonesReached.includes(m));
    if (step) goal(`Desservir ${percent(step)} des habitants`, percent(share), share / step, { 'data-goal': 'served' });
    else goal('Habitants desservis', percent(share), share, { 'data-goal': 'served' });
    const f = s.free;
    if (f.done) goal('Transports gratuits', 'Réussi ✓', 1, { 'data-goal': 'free' });
    else if (f.on) goal('Gratuité : mois sans déficit', `${f.months} / ${BALANCE.free.monthsToWin}`, f.months / BALANCE.free.monthsToWin, { 'data-goal': 'free' });
    else if (f.offered) goal('Gratuité', 'Prête : bouton en haut', 1, { 'data-goal': 'free' });
    else goal('Vers la gratuité', `modes + ${percent(BALANCE.free.unlockShare)} desservis`, Math.min(s.unlocked.length / modes.length, 1) * 0.5 + Math.min(share / BALANCE.free.unlockShare, 1) * 0.5, { 'data-goal': 'free' });

    // les quartiers où le plus d'habitants attendent encore un arrêt : un clic y emmène la caméra
    progress.appendChild(el('span', 'label', 'Quartiers oubliés'));
    if (forgotten.length === 0) progress.appendChild(el('p', 'empty', s.lines.length ? 'Aucun : chaque quartier a ses arrêts.' : 'Tracez une première ligne pour voir qui reste à l’écart.'));
    for (const d of forgotten) {
      goal(d.name, `${kilo(d.unserved)} hab. sans arrêt`, 1 - d.unserved / d.pop, { 'data-goal': 'district', title: `${int(d.pop)} habitants, dont ${int(d.unserved)} sans arrêt à portée. Cliquez pour y aller.` }, () => opts.showDistrict?.(d));
    }

    progress.appendChild(el('span', 'label', 'Palmarès'));
    const earned = s.achievements.filter((id) => book.some((a) => a.id === id)).length;
    goal('📒 Carnet de succès', `${earned} / ${book.length}`, earned / book.length, { 'data-goal': 'book' }, opts.openBook);
    const rounds = duel(game.city, []).length;
    if (rounds > 0 && opts.openDuel) goal(`⚔ Duel ${game.city.transitName ?? ''}`.trim(), `${s.duel.length} / ${rounds} badges`, s.duel.length / rounds, { 'data-goal': 'duel' }, opts.openDuel);
    const told = s.requests.stories?.length ?? 0;
    goal('📖 Histoires d’habitants', `${Math.min(told, STORIES.length)} / ${STORIES.length}`, told / STORIES.length, { 'data-goal': 'stories' });

    progress.appendChild(el('span', 'label', 'En chiffres'));
    goal('Demandes exaucées', int(s.requests.done), null);
    goal('Défis de trajet réussis', int(s.requests.timed ?? 0), null);
    goal('Fêtes desservies', int(s.tally.eventsServed), null);
    const base = game.baseCity.grid.pop.reduce((a, b) => a + b, 0);
    const now = game.city.grid.pop.reduce((a, b) => a + b, 0);
    goal('Nouveaux habitants', `+${int(now - base)}`, null);
    goal('Lignes', `${s.lines.length} · ${(s.lines.reduce((a, l) => a + l.lengthM, 0) / 1000).toFixed(0)} km`, null);
  };
  game.on((e) => {
    if (e.type === 'changed' || e.type === 'month' || e.type === 'request-new') render();
  });
  show();
  render();
  return { quests };
}

import { BALANCE } from '../sim/balance';
import type { Game } from '../sim/game';
import { cityModes } from '../sim/types';
import { el, int } from './dom';

export interface TutorialHooks {
  /** calque affiché */
  overlay(): string;
  /** mode de l'outil de construction en main, ou null */
  activeMode(): string | null;
  /** appelé quand le tutoriel se termine ou est passé */
  onEnd(): void;
}

interface Step {
  title: string;
  text: string;
  /** élément de l'écran à faire ressortir */
  target?: string;
  /** l'étape se valide toute seule quand c'est vrai ; sinon un bouton « Suivant » */
  done?(): boolean;
}

const NEXT_MODE = { bus: 'le bus', boat: 'la navette maritime', tram: 'le tram', metro: 'le métro', rer: 'le RER' } as const;

/**
 * Le tutoriel d'une première partie : quelques étapes qui se valident en jouant,
 * une à la fois, qu'on peut passer à tout moment. Rien n'est bloqué pendant ce temps.
 */
export function createTutorial(parent: HTMLElement, game: Game, hooks: TutorialHooks): { stop(): void } {
  const startMonth = game.state.month;
  let waitFrom = startMonth;
  const next = cityModes(game.city).find((m) => m !== 'bus' && !game.state.unlocked.includes(m));
  const steps: Step[] = [
    {
      title: 'Où vivent les habitants ?',
      text: 'Cliquez sur le calque « Habitants », en bas. Plus la couleur est soutenue, plus il y a de monde à transporter.',
      target: '[data-overlay="population"]',
      done: () => hooks.overlay() === 'population',
    },
    {
      title: 'Prenez l’outil Bus',
      text: 'Le bus est votre premier mode : peu cher, il passe par toutes les rues.',
      target: '[data-mode="bus"]',
      done: () => hooks.activeMode() === 'bus' || game.state.lines.length > 0,
    },
    {
      title: 'Tracez votre première ligne',
      text: 'Cliquez sur la carte pour poser trois ou quatre arrêts, d’un quartier bien peuplé vers le centre. Appuyez sur Entrée (ou double-cliquez) pour terminer.',
      done: () => game.state.lines.length > 0,
    },
    {
      title: 'La fiche de la ligne',
      text: 'À droite : ses voyageurs, son solde, et son remplissage selon le moment de la journée. Si elle est « pleine » aux heures de pointe, ajoutez un véhicule avec le bouton +.',
      target: '.line-panel',
    },
    {
      title: 'Laissez passer un mois',
      text: 'Les recettes tombent à chaque fin de mois. ▶▶ accélère le temps, la barre d’espace le met en pause.',
      target: '.speeds',
      done: () => game.state.month > waitFrom,
    },
    {
      title: 'À vous de jouer',
      text:
        (next
          ? `Votre prochain objectif : ${int(BALANCE.modes[next].unlockRiders)} voyageurs par mois débloquent ${NEXT_MODE[next]}. `
          : '') + 'Le journal, à gauche, suit vos quêtes et votre avancée. Prenez votre temps : rien ne presse.',
      target: '.journal',
    },
  ];

  const card = el('div', 'coach panel', '', { role: 'status' });
  const count = el('small', 'count');
  const title = el('b');
  const text = el('p');
  const actions = el('div', 'actions');
  const skip = el('button', 'link', 'Passer le tutoriel', { 'data-action': 'skip-tutorial' });
  const forward = el('button', 'primary', 'Suivant', { 'data-action': 'next-tutorial' });
  actions.append(skip, forward);
  card.append(count, title, text, actions);
  parent.appendChild(card);

  let index = 0;
  let marked: Element | null = null;
  let ended = false;
  const mark = () => {
    const target = steps[index]?.target ? parent.querySelector(steps[index].target!) : null;
    if (target === marked) return;
    marked?.classList.remove('coach-target');
    marked = target;
    marked?.classList.add('coach-target');
  };
  const show = () => {
    const step = steps[index];
    count.textContent = `Tutoriel · ${index + 1}/${steps.length}`;
    title.textContent = step.title;
    text.textContent = step.text;
    forward.hidden = !!step.done;
    forward.textContent = index === steps.length - 1 ? 'Terminer' : 'Suivant';
    card.dataset.step = String(index + 1);
    mark();
  };
  const stop = () => {
    if (ended) return;
    ended = true;
    clearInterval(timer);
    marked?.classList.remove('coach-target');
    card.classList.add('leaving');
    setTimeout(() => card.remove(), 400);
    hooks.onEnd();
  };
  const advance = () => {
    index += 1;
    if (index >= steps.length) return stop();
    waitFrom = game.state.month;
    show();
  };
  skip.addEventListener('click', stop);
  forward.addEventListener('click', advance);
  // les étapes se valident en jouant ; l'élément visé peut apparaître après coup (la fiche de ligne)
  const timer = setInterval(() => {
    if (steps[index].done?.()) advance();
    else mark();
  }, 300);
  show();
  return { stop };
}

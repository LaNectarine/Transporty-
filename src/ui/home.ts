import { createConfirm } from './confirm';
import { el } from './dom';

export interface HomeCity {
  id: string;
  name: string;
  /** une ligne pour donner envie */
  note: string;
}

const SOON = ['Lyon', 'Toulouse', 'Nantes'];

/**
 * Écran d'accueil : on choisit sa ville (la carte change derrière), puis on continue ou on recommence.
 * `onPick` charge la ville ; les boutons attendent qu'elle soit prête.
 */
export function showHome(
  parent: HTMLElement,
  opts: {
    cities: HomeCity[];
    selected: string;
    hasSave(id: string): boolean;
    onPick(id: string): Promise<void>;
    onNew(): void;
    onContinue(): void;
  },
): void {
  const screen = el('div', 'home');
  const card = el('div', 'home-card panel');
  card.appendChild(el('h1', '', 'Transporty'));
  card.appendChild(el('p', 'tagline', 'Dessinez tranquillement les transports de votre ville.'));

  let selected = opts.selected;
  let busy = false;
  const cities = el('div', 'cities');
  const buttons = opts.cities.map((c) => {
    const b = el('button', 'city', c.name, { 'data-city': c.id });
    b.appendChild(el('small', '', c.note));
    b.addEventListener('click', () => {
      if (busy || c.id === selected) return;
      busy = true;
      selected = c.id;
      sync();
      void opts.onPick(c.id).finally(() => {
        // la nouvelle carte s'est ajoutée à la page : l'accueil repasse devant
        parent.appendChild(screen);
        busy = false;
        sync();
      });
    });
    cities.appendChild(b);
    return { id: c.id, b };
  });
  for (const name of SOON) {
    const c = el('div', 'city soon', name);
    c.appendChild(el('small', '', 'Bientôt'));
    cities.appendChild(c);
  }
  card.appendChild(cities);

  const actions = el('div', 'home-actions');
  card.appendChild(actions);
  const leave = (then: () => void) => {
    screen.classList.add('leaving');
    setTimeout(() => screen.remove(), 500);
    then();
  };
  const sync = () => {
    for (const { id, b } of buttons) {
      b.classList.toggle('active', id === selected);
      b.setAttribute('aria-pressed', String(id === selected));
    }
    actions.replaceChildren();
    const hasSave = opts.hasSave(selected);
    if (hasSave) {
      const cont = el('button', 'primary', 'Continuer', { 'data-action': 'continue' });
      cont.disabled = busy;
      cont.addEventListener('click', () => leave(opts.onContinue));
      actions.appendChild(cont);
    }
    const fresh = el('button', hasSave ? '' : 'primary', busy ? 'Chargement…' : 'Nouvelle partie', { 'data-action': 'new' });
    fresh.disabled = busy;
    const confirm = createConfirm();
    fresh.addEventListener('click', () => {
      if (!hasSave) return leave(opts.onNew);
      const step = confirm.press();
      if (step === 'armed') fresh.textContent = 'Effacer la partie en cours ?';
      else if (step === 'confirmed') leave(opts.onNew);
    });
    actions.appendChild(fresh);
  };
  sync();
  screen.appendChild(card);
  parent.appendChild(screen);
}

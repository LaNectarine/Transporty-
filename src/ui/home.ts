import { el } from './dom';

const SOON = ['Lyon', 'Toulouse', 'Nantes', 'Bordeaux'];

export function showHome(
  parent: HTMLElement,
  opts: { hasSave: boolean; onNew(): void; onContinue(): void },
): void {
  const screen = el('div', 'home');
  const card = el('div', 'home-card panel');
  card.appendChild(el('h1', '', 'Transporty'));
  card.appendChild(el('p', 'tagline', 'Dessinez tranquillement les transports de votre ville.'));

  const cities = el('div', 'cities');
  cities.appendChild(el('div', 'city active', 'Montpellier'));
  for (const name of SOON) {
    const c = el('div', 'city soon', name);
    c.appendChild(el('small', '', 'Bientôt'));
    cities.appendChild(c);
  }
  card.appendChild(cities);

  const actions = el('div', 'home-actions');
  const leave = (then: () => void) => {
    screen.classList.add('leaving');
    setTimeout(() => screen.remove(), 500);
    then();
  };
  if (opts.hasSave) {
    const cont = el('button', 'primary', 'Continuer', { 'data-action': 'continue' });
    cont.addEventListener('click', () => leave(opts.onContinue));
    actions.appendChild(cont);
  }
  const fresh = el('button', opts.hasSave ? '' : 'primary', 'Nouvelle partie', { 'data-action': 'new' });
  let armed = false;
  fresh.addEventListener('click', () => {
    if (opts.hasSave && !armed) {
      armed = true;
      fresh.textContent = 'Effacer la partie en cours ?';
      return;
    }
    leave(opts.onNew);
  });
  actions.appendChild(fresh);
  card.appendChild(actions);
  screen.appendChild(card);
  parent.appendChild(screen);
}

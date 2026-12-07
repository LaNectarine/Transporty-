import { createConfirm } from './confirm';
import { el } from './dom';
import { LOGO_MARK } from './icons';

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
    /** le texte de la partie de cette ville, à enregistrer dans un fichier */
    exportSave(id: string): string | null;
    /** reprend une partie depuis le texte d'un fichier ; renvoie sa ville, ou null si le fichier ne convient pas */
    importSave(text: string): string | null;
    onPick(id: string): Promise<void>;
    onNew(): void;
    onContinue(): void;
  },
): void {
  const screen = el('div', 'home');
  const card = el('div', 'home-card panel');
  const mark = el('div', 'logo-mark');
  mark.innerHTML = LOGO_MARK;
  card.appendChild(mark);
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

    // garder sa partie dans un fichier, ou la reprendre sur un autre appareil
    files.replaceChildren();
    if (hasSave) {
      const out = el('button', 'link', 'Exporter la partie', { 'data-action': 'export', title: 'Enregistrer la partie de cette ville dans un fichier' });
      out.addEventListener('click', () => {
        const text = opts.exportSave(selected);
        if (!text) return;
        const a = el('a', '', '', { download: `transporty-${selected}-${new Date().toISOString().slice(0, 10)}.json` });
        a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      });
      files.appendChild(out);
    }
    const into = el('button', 'link', 'Importer une partie', { 'data-action': 'import', title: 'Reprendre une partie depuis un fichier exporté' });
    into.addEventListener('click', () => picker.click());
    files.append(into, message);
  };
  const files = el('div', 'home-files');
  const message = el('small', 'message');
  const picker = el('input', '', '', { type: 'file', accept: '.json,application/json', 'data-field': 'import-file' });
  picker.hidden = true;
  picker.addEventListener('change', () => {
    const file = picker.files?.[0];
    picker.value = '';
    if (!file || busy) return;
    void file.text().then((text) => {
      const id = opts.importSave(text);
      if (!id) {
        message.textContent = 'Ce fichier n’est pas une partie de Transporty.';
        return;
      }
      message.textContent = `Partie de ${opts.cities.find((c) => c.id === id)?.name ?? id} importée.`;
      if (id === selected) return sync();
      buttons.find((b) => b.id === id)?.b.click();
    });
  });
  card.append(files, picker);
  sync();
  screen.appendChild(card);
  parent.appendChild(screen);
}

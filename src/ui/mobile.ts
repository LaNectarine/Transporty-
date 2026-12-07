import { el } from './dom';

export interface MobileNav {
  /** Referme les volets (lignes, journal, réglages). */
  close(): void;
}

type Sheet = 'lines' | 'journal' | 'prefs';
const SHEETS: [Sheet, string, string][] = [
  ['lines', '🚏', 'Mes lignes'],
  ['journal', '📜', 'Quêtes et avancée'],
  ['prefs', '⚙️', 'Réglages'],
];

/**
 * Sur téléphone, la colonne de gauche et les réglages ne tiennent pas à l'écran :
 * trois boutons les ouvrent en volets. Sur grand écran, ces boutons sont masqués par la feuille de style.
 * Mesure aussi les barres du haut et du bas, pour que les volets se rangent entre les deux.
 */
export function createMobileNav(ui: HTMLElement, opts: { onOpen(): void }): MobileNav {
  const nav = el('div', 'mobile-nav');
  const buttons = new Map<Sheet, HTMLButtonElement>();
  let open: Sheet | null = null;
  const show = (sheet: Sheet | null) => {
    open = sheet;
    for (const [id, b] of buttons) {
      ui.classList.toggle(`m-${id}`, id === sheet);
      b.classList.toggle('on', id === sheet);
      b.setAttribute('aria-pressed', String(id === sheet));
    }
  };
  for (const [id, icon, label] of SHEETS) {
    const b = el('button', '', icon, { 'data-sheet': id, title: label, 'aria-label': label });
    b.addEventListener('click', () => {
      const next = open === id ? null : id;
      if (next) opts.onOpen();
      show(next);
    });
    buttons.set(id, b);
    nav.appendChild(b);
  }
  ui.appendChild(nav);

  if (typeof ResizeObserver !== 'undefined') {
    const measure = (selector: string, name: string) => {
      const node = ui.querySelector<HTMLElement>(selector);
      if (!node) return;
      const set = () => ui.style.setProperty(name, `${Math.round(node.getBoundingClientRect().height)}px`);
      new ResizeObserver(set).observe(node);
      set();
    };
    measure('.hud', '--hud-h');
    measure('.toolbar', '--bar-h');
  }
  return { close: () => show(null) };
}

import type { Mode } from '../sim/types';

const svg = (body: string) => `<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;

/** Pictogrammes de signalétique : un trait blanc dans une pastille à la couleur du mode. */
export const MODE_ICON: Record<Mode | 'parking', string> = {
  bus: svg('<rect x="4" y="3.5" width="16" height="14" rx="3"/><path d="M4 11h16M8 17.5v2.5M16 17.5v2.5"/><path d="M8 14.2h.01M16 14.2h.01" stroke-width="2.6"/>'),
  tram: svg('<path d="M9 2.5h6M12 2.5V6"/><rect x="5" y="6" width="14" height="12" rx="3"/><path d="M5 12h14M8.5 18l-2 3M15.5 18l2 3"/><path d="M9 15h.01M15 15h.01" stroke-width="2.6"/>'),
  metro: svg('<path d="M6 18V7l6 7 6-7v11" stroke-width="2.6"/>'),
  rer: svg('<path d="M7 3.5h10a3 3 0 0 1 3 3V14a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4V6.5a3 3 0 0 1 3-3Z"/><path d="M4 10h16M12 3.5V10M8 18l-2.5 3M16 18l2.5 3"/><path d="M8.5 14h.01M15.5 14h.01" stroke-width="2.6"/>'),
  boat: svg('<path d="M4 13l1.800 5h12.400L20 13l-8-3-8 3Z"/><path d="M8 11.500V6.500h8v5M12 3.500v3"/><path d="M3 21.500c1.5-1 3-1 4.5 0s3 1 4.5 0 3-1 4.5 0 3 1 4.5 0"/>'),
  parking: svg('<path d="M8.5 19V5h4.500a4 4 0 0 1 0 8H8.5" stroke-width="2.6"/>'),
};

/** Le sigle du jeu : deux lignes qui se croisent en correspondance. */
export const LOGO_MARK = `<svg viewBox="0 0 120 56" width="120" height="56" fill="none" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
<path d="M6 44h30l20-32h58" stroke="#ffc81a" stroke-width="7"/>
<path d="M6 14h34l22 28h52" stroke="#e5484d" stroke-width="7"/>
<g fill="#fff" stroke="#0f1f3a" stroke-width="3.5"><circle cx="48.5" cy="25" r="7"/><circle cx="12" cy="44" r="4.5"/><circle cx="12" cy="14" r="4.5"/><circle cx="106" cy="12" r="4.5"/><circle cx="106" cy="42" r="4.5"/></g></svg>`;

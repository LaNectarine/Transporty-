import type { Mode } from '../sim/types';

const svg = (body: string) => `<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;

/** Pictogrammes de signalétique : un trait blanc dans une pastille à la couleur du mode. */
export const MODE_ICON: Record<Mode | 'parking', string> = {
  bus: svg('<rect x="4" y="3.5" width="16" height="14" rx="3"/><path d="M4 11h16M8 17.5v2.5M16 17.5v2.5"/><path d="M8 14.2h.01M16 14.2h.01" stroke-width="2.6"/>'),
  tram: svg('<path d="M9 2.5h6M12 2.5V6"/><rect x="5" y="6" width="14" height="12" rx="3"/><path d="M5 12h14M8.5 18l-2 3M15.5 18l2 3"/><path d="M9 15h.01M15 15h.01" stroke-width="2.6"/>'),
  metro: svg('<path d="M6 18V7l6 7 6-7v11" stroke-width="2.6"/>'),
  rer: svg('<path d="M7 3.5h10a3 3 0 0 1 3 3V14a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4V6.5a3 3 0 0 1 3-3Z"/><path d="M4 10h16M12 3.5V10M8 18l-2.5 3M16 18l2.5 3"/><path d="M8.5 14h.01M15.5 14h.01" stroke-width="2.6"/>'),
  boat: svg('<path d="M4 13l1.8 5h12.400L20 13l-8-3-8 3Z"/><path d="M8 11.500V6.500h8v5M12 3.500v3"/><path d="M3 21.500c1.5-1 3-1 4.5 0s3 1 4.5 0 3-1 4.5 0 3 1 4.5 0"/>'),
  parking: svg('<path d="M8.5 19V5h4.500a4 4 0 0 1 0 8H8.5" stroke-width="2.6"/>'),
};

/** Le sigle du jeu : deux lignes qui se croisent en correspondance. */
export const LOGO_MARK = `<svg viewBox="0 0 120 56" width="120" height="56" fill="none" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
<path d="M6 44h30l20-32h58" stroke="#ffc81a" stroke-width="7"/>
<path d="M6 14h34l22 28h52" stroke="#e5484d" stroke-width="7"/>
<g fill="#fff" stroke="#0f1f3a" stroke-width="3.5"><circle cx="48.5" cy="25" r="7"/><circle cx="12" cy="44" r="4.5"/><circle cx="12" cy="14" r="4.5"/><circle cx="106" cy="12" r="4.5"/><circle cx="106" cy="42" r="4.5"/></g></svg>`;

/** Repères de la carte : un pictogramme blanc sur une épingle à la couleur du type de lieu. */
export const PLACE_PIN: Record<string, { color: string; icon: string }> = {
  gare: { color: '#0f1f3a', icon: MODE_ICON.rer },
  port: { color: '#0f9bb3', icon: MODE_ICON.boat },
  aeroport: { color: '#0f1f3a', icon: svg('<path d="M12 3c1 0 1.6 1 1.6 2.4V9l6.4 4v2l-6.4-2v4l2 1.6V20l-3.6-1-3.6 1v-1.400L10.4 17v-4L4 15v-2l6.4-4V5.400C10.4 4 11 3 12 3Z" fill="currentColor" stroke-width="1"/>') },
  centre: { color: '#f08c00', icon: svg('<path d="M12 3.500l2.6 5.3 5.9.9-4.3 4.1 1 5.800L12 16.900l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9L12 3.500Z" fill="currentColor"/>') },
  hopital: { color: '#e5484d', icon: svg('<path d="M12 5v14M5 12h14" stroke-width="4"/>') },
  campus: { color: '#6e56cf', icon: svg('<path d="M2.5 9.500L12 5l9.5 4.500L12 14 2.5 9.500Z"/><path d="M6.5 12v4.500c1.5 1.5 3.3 2 5.5 2s4-.5 5.5-2V12M21.5 9.500V15"/>') },
  ecole: { color: '#b8590e', icon: svg('<path d="M12 6.500C10 5 7 4.5 4 5v13c3-.5 6 0 8 1.5 2-1.5 5-2 8-1.500V5c-3-.5-6 0-8 1.500ZM12 6.500v13"/>') },
  stade: { color: '#1f9d6b', icon: svg('<ellipse cx="12" cy="12" rx="9" ry="6"/><ellipse cx="12" cy="12" rx="3.5" ry="2.2"/><path d="M12 6v3.800M12 14.200V18"/>') },
  commerce: { color: '#d6409f', icon: svg('<path d="M5 8h14l-1 12H6L5 8Z"/><path d="M9 8V7a3 3 0 0 1 6 0v1"/>') },
  loisirs: { color: '#2f9e44', icon: svg('<path d="M12 3.500c3.5 0 6 2.5 6 5.5 0 2.8-2.2 5-5 5.400h-2c-2.8-.4-5-2.6-5-5.4 0-3 2.5-5.5 6-5.500Z" fill="currentColor"/><path d="M12 11v9.500M9 20.500h6"/>') },
  plage: { color: '#0b84d8', icon: svg('<path d="M4 12a8 8 0 0 1 16 0Z" fill="currentColor"/><path d="M12 12v6.500M12 4V2.5"/><path d="M3 21c1.5-1 3-1 4.5 0s3 1 4.5 0 3-1 4.5 0 3 1 4.5 0"/>') },
  culture: { color: '#8e4ec6', icon: svg('<path d="M5 4.500h14v7a7 7 0 0 1-14 0v-7Z"/><path d="M9 9h.01M15 9h.01" stroke-width="2.6"/><path d="M9 13.500c1 1.3 2 1.8 3 1.800s2-.5 3-1.8"/>') },
  mairie: { color: '#5a6b85', icon: svg('<path d="M3.5 9.500L12 4l8.5 5.500M5 20h14M6.5 10.500V17M10.2 10.500V17M13.8 10.500V17M17.5 10.500V17"/>') },
  autre: { color: '#5a6b85', icon: svg('<circle cx="12" cy="12" r="4" fill="currentColor"/>') },
};

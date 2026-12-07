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

/** Pictogrammes d'interface, au trait, qui prennent la couleur du texte. */
const GLYPH: Record<string, string> = {
  book: svg('<path d="M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3V4Z"/><path d="M5 17a3 3 0 0 1 3-3h11M9 8h6"/>'),
  swords: svg('<path d="M4 4l10 10M4 4v3M4 4h3M20 4L10 14M20 4v3M20 4h-3M6 15l3 3M5 19l2-2M18 15l-3 3M19 19l-2-2"/>'),
  medal: svg('<circle cx="12" cy="14.5" r="5.5"/><path d="M8.5 3.500l2.3 5.700M15.5 3.500l-2.3 5.700M12 12.500v4"/>'),
  trophy: svg('<path d="M7.5 4h9v5a4.5 4.5 0 0 1-9 0V4ZM7.5 5.500H4.500V7a3 3 0 0 0 3 3M16.5 5.500h3V7a3 3 0 0 1-3 3M12 13.500V17M8.5 20h7M9.5 17h5v3h-5Z"/>'),
  star: svg('<path d="M12 3.500l2.6 5.3 5.9.9-4.3 4.1 1 5.800L12 16.900l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9L12 3.500Z"/>'),
  leaf: svg('<path d="M5 19c0-8 4.5-13.5 14.5-14.500C19.5 13 15 19 7.5 19H5Z"/><path d="M5 19l8-8.5"/>'),
  eye: svg('<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z"/><circle cx="12" cy="12" r="2.8"/>'),
  coins: svg('<ellipse cx="12" cy="7" rx="7" ry="3.2"/><path d="M5 7v5c0 1.8 3.1 3.2 7 3.200s7-1.4 7-3.200V7M5 12v5c0 1.8 3.1 3.2 7 3.200s7-1.4 7-3.200v-5"/>'),
  chart: svg('<path d="M4 20V5M4 20h16M7.5 15.500l3.5-4 3 2.5 5-6.5"/>'),
  scales: svg('<path d="M12 4v16M8 20h8M5 7l7-2 7 2M5 7l-2.5 6h5L5 7ZM19 7l-2.5 6h5L19 7Z"/>'),
  video: svg('<rect x="3" y="6.5" width="12.5" height="11" rx="2.5"/><path d="M15.5 10.500l5.5-3v9l-5.5-3"/>'),
  camera: svg('<path d="M4 8.500A2.5 2.5 0 0 1 6.5 6H8l1.5-2.500h5L16 6h1.500A2.5 2.5 0 0 1 20 8.500v8A2.5 2.5 0 0 1 17.5 19h-11A2.5 2.5 0 0 1 4 16.500v-8Z"/><circle cx="12" cy="12.5" r="3.3"/>'),
  stop: svg('<path d="M7 21V3.500M7 4.500h10.500v7H7"/><path d="M10 8h4.5"/>'),
  list: svg('<path d="M6 3.500h12v17H6zM9 8h6M9 12h6M9 16h3.5"/>'),
  gear: svg('<circle cx="12" cy="12" r="3"/><path d="M12 3v2.500M12 18.500V21M3 12h2.500M18.5 12H21M5.6 5.600l1.8 1.800M16.6 16.600l1.8 1.800M5.6 18.400l1.8-1.800M16.6 7.400l1.8-1.8"/>'),
  wrench: svg('<path d="M14.5 3.500a5 5 0 0 0-4.3 7.200L4 17v3h3l6.3-6.200a5 5 0 0 0 7.2-4.300l-3 3-3-1-1-3 3-3a5 5 0 0 0-2-1Z"/>'),
  event: svg('<path d="M3.5 19.500L12 4l8.5 15.500h-17ZM12 4V2M12 19.500v-6M9 19.500l3-6 3 6"/>'),
  party: svg('<path d="M4 20l4.5-12 7.5 7.500L4 20ZM13 6l1-2.500M17 9.500l3-1M15.5 3.500l.5 1.500M19.5 12.500l1.5.5M18 5.500l1.5-1.5"/>'),
  ticket: svg('<path d="M3.5 8.500V6h17v2.500a2.5 2.5 0 0 0 0 5V18h-17v-4.500a2.5 2.5 0 0 0 0-5ZM14.5 6v12"/>'),
  timer: svg('<circle cx="12" cy="13.5" r="7"/><path d="M12 13.500V9.500M10 3h4M12 3v3.500M18 7l1.5-1.5"/>'),
  calendar: svg('<rect x="4" y="5.5" width="16" height="14.5" rx="2.5"/><path d="M4 10h16M8.5 3.500v4M15.5 3.500v4"/>'),
  lock: svg('<rect x="5.5" y="10.5" width="13" height="9.5" rx="2.5"/><path d="M8.5 10.500V8a3.5 3.5 0 0 1 7 0v2.5"/>'),
  speech: svg('<path d="M4 6.500A2.5 2.5 0 0 1 6.5 4h11A2.5 2.5 0 0 1 20 6.500v7a2.5 2.5 0 0 1-2.5 2.500H11l-4.5 4v-4A2.5 2.5 0 0 1 4 13.500v-7Z"/>'),
  handshake: svg('<path d="M3 8.500l4-2 4 1.5 2-1.5 4 0 4 2v6l-3 0-4 4-2-1.5-1.5.5L7 14.500H3v-6ZM11 8l-2.5 3 2 1.500L13 10l3.5 3.5"/>'),
  sunrise: svg('<path d="M4 18h16M7 18a5 5 0 0 1 10 0M12 7V4.500M5.6 10.600L4 9M18.4 10.600L20 9M2.5 21.500h19"/>'),
  sun: svg('<circle cx="12" cy="12" r="4"/><path d="M12 3v2.500M12 18.500V21M3 12h2.500M18.5 12H21M5.6 5.600l1.8 1.800M16.6 16.600l1.8 1.800M5.6 18.400l1.8-1.800M16.6 7.400l1.8-1.8"/>'),
  moon: svg('<path d="M19.5 14.500A8 8 0 0 1 9.5 4.500a8 8 0 1 0 10 10Z"/>'),
  bolt: svg('<path d="M13 3L5 13.500h6L10 21l8.5-11h-6L13 3Z"/>'),
  seat: svg('<path d="M7 4v9h8.500a2.5 2.5 0 0 1 2.5 2.500V20M7 13v7M5 9.500h4"/>'),
  city: svg('<path d="M3.5 20.500V9.500l5-2.500v13.500M8.5 20.500V4h7v16.500M15.5 20.500V11h5v9.500M2.5 20.500h19M11 8h2M11 12h2M11 16h2"/>'),
  houses: svg('<path d="M3 20.500v-8l4.5-4 4.5 4v8M12 20.500v-6l4.5-4 4.5 4v6M2 20.500h20M6.5 20.500v-4h2v4"/>'),
  sprout: svg('<path d="M12 20.500V11M12 13c0-4-2.5-6.5-7.5-6.500C4.5 10.5 7 13 12 13ZM12 11c0-3.5 2.5-6 7.5-6C19.5 8.5 17 11 12 11ZM8 20.500h8"/>'),
  tree: svg('<path d="M12 3.500c3.5 0 6 2.5 6 5.500s-2.5 5.5-6 5.500S6 12 6 9s2.5-5.5 6-5.500ZM12 11v9.500M9 20.500h6"/>'),
  pencil: svg('<path d="M4 20l1-4.500L15.5 5l3.5 3.500L8.5 19 4 20ZM13.5 7l3.5 3.5"/>'),
  palette: svg('<path d="M12 3.500a8.5 8.5 0 0 0 0 17c1.5 0 2-1 1.5-2.2-.6-1.5.3-2.8 2-2.800H18a2.5 2.5 0 0 0 2.5-2.500C20.5 7.5 16.7 3.5 12 3.500Z"/><path d="M8 11h.01M11 7.500h.01M15.5 9h.01" stroke-width="2.8"/>'),
  route: svg('<circle cx="6" cy="18" r="2.5"/><circle cx="18" cy="6" r="2.5"/><path d="M8.5 18H14a3 3 0 0 0 0-6h-4a3 3 0 0 1 0-6h5.5"/>'),
  swap: svg('<path d="M4 8.500h15M15.5 5l3.5 3.5-3.5 3.500M20 15.500H5M8.5 12L5 15.5 8.5 19"/>'),
  ruler: svg('<path d="M3.5 16.500l13-13 4 4-13 13-4-4ZM7.5 12.500l2 2M10.5 9.500l2 2M13.5 6.500l2 2"/>'),
  map: svg('<path d="M3.5 6.500l5.5-2 6 2 5.5-2v13l-5.5 2-6-2-5.5 2v-13ZM9 4.500v13M15 6.500v13"/>'),
  compass: svg('<circle cx="12" cy="12" r="8.5"/><path d="M15.5 8.500l-2 5-5 2 2-5 5-2Z"/>'),
  school: svg('<path d="M12 6.500C10 5 7 4.5 4 5v13c3-.5 6 0 8 1.5 2-1.5 5-2 8-1.500V5c-3-.5-6 0-8 1.500ZM12 6.500v13"/>'),
  note: svg('<path d="M9 18V6l10-2v12"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="16.5" cy="16" r="2.5"/>'),
  ear: svg('<path d="M7 9.500a5 5 0 0 1 10 0c0 3-3 3.5-3 6.500a3 3 0 0 1-5.5 1.500M10 10a2 2 0 0 1 4 0"/>'),
  cards: svg('<rect x="4" y="6" width="10" height="14" rx="2"/><path d="M10 6V4.500h8a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2h-4"/>'),
  parking: MODE_ICON.parking,
  bus: MODE_ICON.bus, tram: MODE_ICON.tram, metro: MODE_ICON.metro, rer: MODE_ICON.rer, boat: MODE_ICON.boat,
};

/** Les émojis du texte du jeu et le pictogramme qui les remplace à l'affichage. */
const EMOJI: Record<string, string> = {
  '📒': 'book', '📖': 'book', '📚': 'book', '⚔': 'swords', '🏅': 'medal', '🎖': 'medal', '🏆': 'trophy', '🌟': 'star', '💎': 'star', '⭐': 'star',
  '🌿': 'leaf', '👁': 'eye', '🤑': 'coins', '💰': 'coins', '📈': 'chart', '⚖': 'scales', '🎥': 'video', '📷': 'camera', '🚏': 'stop', '📜': 'list',
  '⚙': 'gear', '🔧': 'wrench', '🅿': 'parking', '🎪': 'event', '🎉': 'party', '🎈': 'party', '🎟': 'ticket', '⏱': 'timer', '🐌': 'timer', '📅': 'calendar',
  '🔒': 'lock', '💬': 'speech', '👂': 'ear', '🤝': 'handshake', '🌅': 'sunrise', '🌇': 'sunrise', '☀': 'sun', '🌙': 'moon', '☾': 'moon', '⚡': 'bolt',
  '🚃': 'tram', '🪑': 'seat', '🌆': 'city', '🏙': 'city', '🏘': 'houses', '🌱': 'sprout', '🌳': 'tree', '✏': 'pencil', '✎': 'pencil', '🌈': 'palette',
  '↔': 'swap', '🔀': 'swap', '📏': 'ruler', '🛤': 'route', '🗺': 'map', '🧭': 'compass', '🏫': 'school', '🚉': 'rer', '🚆': 'rer', '🚇': 'metro',
  '🚊': 'tram', '⛴': 'boat', '🚌': 'bus', '♪': 'note', '🎴': 'cards', '🧃': 'ticket',
};

const VARIATION = /️/g;

/** Le pictogramme qui ouvre un texte, s'il commence par un émoji connu, et le texte qui reste. */
export function leadingPicto(text: string): { svg: string; rest: string } | null {
  const clean = text.replace(VARIATION, '');
  for (const emoji of Object.keys(EMOJI)) {
    if (clean.startsWith(emoji)) return { svg: GLYPH[EMOJI[emoji]], rest: clean.slice(emoji.length).replace(/^ /, '') };
  }
  return null;
}

/** Écrit un texte dans un élément ; un émoji connu en tête devient un pictogramme. */
export function setLabel(node: HTMLElement, text: string): void {
  const lead = leadingPicto(text);
  if (!lead) {
    node.textContent = text;
    return;
  }
  const icon = document.createElement('span');
  icon.className = 'picto';
  icon.innerHTML = lead.svg;
  node.replaceChildren(icon, ...(lead.rest ? [document.createTextNode(lead.rest)] : []));
}

const AVATAR_COLORS = ['#e5484d', '#0b84d8', '#1f9d6b', '#8e4ec6', '#f08c00', '#3358d4', '#d6409f', '#12a594'];

/** Un habitant : sa pastille porte son initiale, d'une couleur qui lui reste attachée. */
export function avatar(name: string): HTMLElement {
  const node = document.createElement('span');
  node.className = 'avatar';
  node.textContent = name.trim().charAt(0).toUpperCase();
  let hash = 0;
  for (const ch of name) hash = (hash * 31 + ch.codePointAt(0)!) >>> 0;
  node.style.setProperty('--who', AVATAR_COLORS[hash % AVATAR_COLORS.length]);
  return node;
}

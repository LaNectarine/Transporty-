import type { CityData } from '../city/types';
import { BALANCE } from './balance';
import { monthlyBalance } from './economy';
import type { NetworkStats } from './ridership';
import { cityModes, type Line } from './types';

/** Ce que le carnet regarde pour décider d'un succès. */
export interface Progress {
  city: CityData;
  basePop: number;
  lines: Line[];
  stats: NetworkStats;
  money: number;
  requestsDone: number;
  storiesDone: number;
  timedDone: number;
  duelBadges: number;
  /** nombre de manches que le duel compte dans cette ville */
  duelRounds: number;
  parkings: number;
  free: { on: boolean; done: boolean };
  tally: Tally;
}

/** Petits compteurs de ce que le joueur a fait, hors réseau. */
export interface Tally {
  rides: number;
  photos: number;
  renamed: number;
  eventsServed: number;
}

export const newTally = (): Tally => ({ rides: 0, photos: 0, renamed: 0, eventsServed: 0 });

export interface Achievement {
  id: string;
  icon: string;
  title: string;
  text: string;
  group: 'Réseau' | 'Modes' | 'Habitants' | 'Gestion' | 'Pour le plaisir';
  done(p: Progress): boolean;
  /** absent : le succès existe dans toutes les villes */
  when?(city: CityData): boolean;
}

const km = (p: Progress) => p.lines.reduce((s, l) => s + l.lengthM, 0) / 1000;
const near = (l: Line, x: number, y: number, r = 400) => l.stops.some((s) => Math.hypot(s.x - x, s.y - y) <= r);
const places = (p: Progress, kind?: string) => (p.city.places ?? []).filter((x) => !kind || x.kind === kind);
const servedPlace = (p: Progress, x: { x: number; y: number }) => p.lines.some((l) => near(l, x.x, x.y));
const pop = (p: Progress) => p.city.grid.pop.reduce((a, b) => a + b, 0);

/** Le plus grand nombre de lignes différentes qui s'arrêtent à moins de 150 m d'un même arrêt. */
function busiestStop(lines: Line[]): number {
  let best = 0;
  for (const l of lines) {
    for (const s of l.stops) {
      let n = 0;
      for (const other of lines) if (near(other, s.x, s.y, BALANCE.transferDistM)) n++;
      if (n > best) best = n;
    }
  }
  return best;
}

export const ACHIEVEMENTS: Achievement[] = [
  { id: 'first-line', icon: '🚏', group: 'Réseau', title: 'Premier départ', text: 'Ouvrir une première ligne.', done: (p) => p.lines.length >= 1 },
  { id: 'five-lines', icon: '🗺️', group: 'Réseau', title: 'Petit réseau', text: 'Avoir 5 lignes en service.', done: (p) => p.lines.length >= 5 },
  { id: 'km50', icon: '📏', group: 'Réseau', title: 'Cinquante bornes', text: 'Atteindre 50 km de réseau.', done: (p) => km(p) >= 50 },
  { id: 'km100', icon: '🛤️', group: 'Réseau', title: 'Cent bornes', text: 'Atteindre 100 km de réseau.', done: (p) => km(p) >= 100 },
  { id: 'long-line', icon: '↔️', group: 'Réseau', title: 'Grande traversée', text: 'Une ligne d’au moins 10 km.', done: (p) => p.lines.some((l) => l.lengthM >= 10_000) },
  { id: 'omnibus', icon: '🐌', group: 'Réseau', title: 'Omnibus', text: 'Une ligne d’au moins 20 arrêts.', done: (p) => p.lines.some((l) => l.stops.length >= 20) },
  { id: 'hub', icon: '🔀', group: 'Réseau', title: 'Grand carrefour', text: 'Quatre lignes en correspondance au même arrêt.', done: (p) => p.lines.length >= 4 && busiestStop(p.lines) >= 4 },
  {
    id: 'two-stations', icon: '🚉', group: 'Réseau', title: 'D’une gare à l’autre', text: 'Une même ligne qui dessert deux gares de la ville.',
    done: (p) => p.lines.some((l) => places(p, 'gare').filter((g) => near(l, g.x, g.y)).length >= 2),
  },
  {
    id: 'all-places', icon: '🧭', group: 'Réseau', title: 'Guide touristique', text: 'Un arrêt à moins de 400 m de chaque grand lieu de la ville (hors collèges et lycées).',
    done: (p) => { const big = places(p).filter((x) => x.kind !== 'ecole'); return big.length > 0 && big.every((x) => servedPlace(p, x)); },
  },
  {
    id: 'schools', icon: '🏫', group: 'Réseau', title: 'Carnet de correspondance', text: 'Un arrêt à moins de 400 m de dix collèges ou lycées.',
    done: (p) => places(p, 'ecole').filter((x) => servedPlace(p, x)).length >= 10, when: (c) => (c.places ?? []).filter((x) => x.kind === 'ecole').length >= 10,
  },

  { id: 'first-tram', icon: '🚊', group: 'Modes', title: 'Sur les rails', text: 'Ouvrir une ligne de tram.', done: (p) => p.lines.some((l) => l.mode === 'tram') },
  { id: 'first-metro', icon: '🚇', group: 'Modes', title: 'Sous la ville', text: 'Ouvrir une ligne de métro.', done: (p) => p.lines.some((l) => l.mode === 'metro') },
  { id: 'first-rer', icon: '🚆', group: 'Modes', title: 'Au-delà de la carte', text: 'Ouvrir une ligne de RER.', done: (p) => p.lines.some((l) => l.mode === 'rer'), when: (c) => cityModes(c).includes('rer') },
  { id: 'first-boat', icon: '⛴️', group: 'Modes', title: 'Larguez les amarres', text: 'Ouvrir une navette maritime.', done: (p) => p.lines.some((l) => l.mode === 'boat'), when: (c) => cityModes(c).includes('boat') },
  { id: 'all-modes', icon: '🎴', group: 'Modes', title: 'Toutes les familles', text: 'Une ligne de chaque mode en même temps.', done: (p) => cityModes(p.city).every((m) => p.lines.some((l) => l.mode === m)) },
  {
    id: 'full-line', icon: '🧃', group: 'Modes', title: 'À plein régime', text: 'Une ligne équipée du maximum de véhicules.',
    done: (p) => p.lines.some((l) => l.vehicles >= BALANCE.modes[l.mode].maxVehicles),
  },

  { id: 'served25', icon: '🏘️', group: 'Habitants', title: 'Un quart de la ville', text: 'Desservir 25 % des habitants.', done: (p) => p.stats.servedShare >= 0.25 },
  { id: 'served50', icon: '🏙️', group: 'Habitants', title: 'La moitié de la ville', text: 'Desservir 50 % des habitants.', done: (p) => p.stats.servedShare >= 0.5 },
  { id: 'served90', icon: '🌆', group: 'Habitants', title: 'Presque tout le monde', text: 'Desservir 90 % des habitants.', done: (p) => p.stats.servedShare >= 0.9 },
  { id: 'riders100k', icon: '🎟️', group: 'Habitants', title: 'Ça circule', text: '100 000 voyageurs par mois.', done: (p) => p.stats.totalRiders >= 100_000 },
  { id: 'riders1m', icon: '🎉', group: 'Habitants', title: 'Le million', text: 'Un million de voyageurs par mois.', done: (p) => p.stats.totalRiders >= 1_000_000 },
  { id: 'parking1', icon: '🅿️', group: 'Réseau', title: 'Laissez la voiture', text: 'Ouvrir un parking relais relié à une ligne.', done: (p) => p.parkings >= 1 && [...p.stats.perLine.values()].some((s) => s.parkingPop > 0) },
  { id: 'upgrade1', icon: '🔧', group: 'Gestion', title: 'Coup de neuf', text: 'Améliorer une ligne.', done: (p) => p.lines.some((l) => (l.upgrades?.length ?? 0) >= 1) },
  { id: 'upgrade4', icon: '💎', group: 'Gestion', title: 'Ligne modèle', text: 'Une ligne avec ses quatre améliorations.', done: (p) => p.lines.some((l) => (l.upgrades?.length ?? 0) >= 4) },
  { id: 'request1', icon: '👂', group: 'Habitants', title: 'À l’écoute', text: 'Exaucer une demande des habitants.', done: (p) => p.requestsDone >= 1 },
  { id: 'timed1', icon: '⏱️', group: 'Habitants', title: 'Montre en main', text: 'Réussir un défi de trajet.', done: (p) => p.timedDone >= 1 },
  { id: 'story1', icon: '📖', group: 'Habitants', title: 'Une histoire qui finit bien', text: 'Mener au bout l’histoire d’un habitant.', done: (p) => p.storiesDone >= 1 },
  { id: 'story3', icon: '📚', group: 'Habitants', title: 'Le roman du quartier', text: 'Mener au bout trois histoires d’habitants.', done: (p) => p.storiesDone >= 3 },
  { id: 'request5', icon: '🤝', group: 'Habitants', title: 'Élu du quartier', text: 'Exaucer 5 demandes des habitants.', done: (p) => p.requestsDone >= 5 },
  { id: 'request15', icon: '🎖️', group: 'Habitants', title: 'Maire bis', text: 'Exaucer 15 demandes des habitants.', done: (p) => p.requestsDone >= 15 },
  { id: 'event1', icon: '🎪', group: 'Habitants', title: 'Jour de fête', text: 'Desservir un événement en ville.', done: (p) => p.tally.eventsServed >= 1 },
  { id: 'event5', icon: '📅', group: 'Habitants', title: 'Agenda complet', text: 'Desservir 5 événements en ville.', done: (p) => p.tally.eventsServed >= 5 },
  { id: 'growth5k', icon: '🌱', group: 'Habitants', title: 'Ville attirante', text: '1 % d’habitants en plus grâce au réseau.', done: (p) => pop(p) - p.basePop >= p.basePop * 0.01 },
  { id: 'growth20k', icon: '🌳', group: 'Habitants', title: 'Ville en plein essor', text: '5 % d’habitants en plus grâce au réseau.', done: (p) => pop(p) - p.basePop >= p.basePop * 0.05 },

  { id: 'million', icon: '💰', group: 'Gestion', title: 'Premier million', text: 'Avoir un million d’euros en caisse.', done: (p) => p.money >= 1_000_000 },
  { id: 'profit', icon: '📈', group: 'Gestion', title: 'Bonne gestion', text: 'Gagner 100 000 € par mois.', done: (p) => monthlyBalance(p.stats).net >= 100_000 },
  {
    id: 'no-loss', icon: '⚖️', group: 'Gestion', title: 'Aucune ligne à perte', text: 'Dix lignes ou plus, toutes bénéficiaires.',
    done: (p) => p.lines.length >= 10 && [...p.stats.perLine.values()].every((s) => s.revenue >= s.upkeep),
  },
  { id: 'duel1', icon: '🏅', group: 'Gestion', title: 'Premier badge', text: 'Gagner une manche du duel contre le réseau réel.', done: (p) => p.duelBadges >= 1, when: (c) => !!c.transit?.length },
  { id: 'duel4', icon: '🏆', group: 'Gestion', title: 'Mieux que le vrai', text: 'Gagner toutes les manches du duel.', done: (p) => p.duelRounds > 0 && p.duelBadges >= p.duelRounds, when: (c) => !!c.transit?.length },
  { id: 'free-on', icon: '🎈', group: 'Gestion', title: 'Le grand saut', text: 'Passer aux transports gratuits.', done: (p) => p.free.on || p.free.done },
  { id: 'free-done', icon: '🌟', group: 'Gestion', title: 'Pari tenu', text: 'Un an de gratuité sans déficit.', done: (p) => p.free.done },

  { id: 'rename', icon: '✏️', group: 'Pour le plaisir', title: 'Baptême', text: 'Donner un nom à une ligne.', done: (p) => p.tally.renamed >= 1 },
  { id: 'rainbow', icon: '🌈', group: 'Pour le plaisir', title: 'Arc-en-ciel', text: 'Six lignes de six couleurs différentes.', done: (p) => new Set(p.lines.map((l) => l.color)).size >= 6 },
  { id: 'ride', icon: '🎥', group: 'Pour le plaisir', title: 'En voiture !', text: 'Monter à bord d’un véhicule.', done: (p) => p.tally.rides >= 1 },
  { id: 'photo', icon: '📷', group: 'Pour le plaisir', title: 'Carte postale', text: 'Prendre une photo de la ville.', done: (p) => p.tally.photos >= 1 },
];

/** Les succès qui existent dans cette ville. */
export function achievementsFor(city: CityData): Achievement[] {
  return ACHIEVEMENTS.filter((a) => !a.when || a.when(city));
}

/** Les succès de la liste qui viennent d'être remplis et ne figurent pas encore dans `earned`. */
export function newlyEarned(p: Progress, earned: readonly string[]): Achievement[] {
  return achievementsFor(p.city).filter((a) => !earned.includes(a.id) && a.done(p));
}

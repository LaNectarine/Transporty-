import type { CityData } from '../city/types';
import { BALANCE } from './balance';
import { activityHubs } from './requests';
import type { Line, LineStats, Mode, Stop } from './types';

/** Un habitant qui raconte ce que le réseau change pour lui. */
export interface Voice {
  name: string;
  role: string;
  avatar: string;
  text: string;
  /** où l'afficher sur la carte */
  x: number;
  y: number;
  lineId: number;
  mood: 'happy' | 'crowded' | 'quiet';
}

type Persona = [name: string, role: string, avatar: string];

const PEOPLE: Record<string, { who: Persona[]; why: string[] }> = {
  campus: {
    who: [['Léa', 'étudiante', '👩‍🎓'], ['Hugo', 'étudiant', '🧑‍🎓'], ['Inès', 'doctorante', '👩‍🔬']],
    why: ['je ne rate plus le premier cours.', 'fini le vélo sous la pluie les jours de partiel.'],
  },
  hopital: {
    who: [['Nadia', 'infirmière', '👩‍⚕️'], ['Thomas', 'aide-soignant', '🧑‍⚕️'], ['Colette', 'retraitée', '👵']],
    why: ['même pour la garde de nuit, ça change tout.', 'je vais à mes rendez-vous sans demander à personne.'],
  },
  gare: {
    who: [['Karim', 'commercial', '🧑‍💼'], ['Élodie', 'consultante', '👩‍💼'], ['Paul', 'lycéen', '🧑']],
    why: ['je ne cours plus pour attraper mon départ.', 'je pars en week-end sans chercher où laisser la voiture.'],
  },
  stade: {
    who: [['Enzo', 'supporter', '🧢'], ['Maëlle', 'supportrice', '🧣']],
    why: ['les soirs de match, on y va tous ensemble.', 'et on rentre en chantant.'],
  },
  commerce: {
    who: [['Sophie', 'vendeuse', '🛍️'], ['Marc', 'père de famille', '👨'], ['Jeanne', 'lycéenne', '👧']],
    why: ['les courses sans la voiture, enfin.', 'le samedi, on y va entre amis.'],
  },
  loisirs: {
    who: [['Lucie', 'mère de famille', '👩'], ['André', 'retraité', '👴'], ['Noah', 'collégien', '🧒']],
    why: ['on y va avec les enfants le mercredi.', 'ma promenade du dimanche est toute trouvée.'],
  },
  plage: {
    who: [['Lucie', 'mère de famille', '👩'], ['Hugo', 'étudiant', '🧑'], ['André', 'retraité', '👴']],
    why: ['serviette, parasol, et pas de place à chercher.', 'un bain de mer après le travail, qui dit mieux ?'],
  },
  ecole: {
    who: [['Lina', 'lycéenne', '🧑‍🎓'], ['Noah', 'collégien', '🧒'], ['Sandrine', 'professeure', '👩‍🏫']],
    why: ['plus besoin que papa me dépose.', 'je ne cours plus derrière le car scolaire.'],
  },
  culture: {
    who: [['Camille', 'musicienne', '🎻'], ['Julien', 'spectateur assidu', '🎭']],
    why: ['je rentre du concert sans chercher une place.', 'les soirs de spectacle, plus de stress.'],
  },
  mairie: {
    who: [['Fatima', 'agente municipale', '👩‍💼'], ['Bernard', 'retraité', '👴']],
    why: ['plus besoin de poser ma matinée pour un papier.', 'j’arrive au travail détendue.'],
  },
  centre: {
    who: [['Chloé', 'libraire', '📚'], ['Mehdi', 'serveur', '🧑‍🍳'], ['Rose', 'retraitée', '👵']],
    why: ['je descends en ville quand je veux.', 'et je rentre tard sans y penser.'],
  },
  activites: {
    who: [['Sébastien', 'technicien', '🧑‍🔧'], ['Aurélie', 'comptable', '👩‍💻'], ['Yanis', 'apprenti', '🧑‍🏭']],
    why: ['je laisse la voiture au garage pour aller travailler.', 'un plein d’essence en moins chaque mois.'],
  },
};

const NEIGHBOURS: Persona[] = [
  ['Monique', 'retraitée', '👵'], ['Samir', 'boulanger', '🧑‍🍳'], ['Clara', 'graphiste', '👩‍🎨'], ['Louis', 'collégien', '🧒'],
  ['Amandine', 'institutrice', '👩‍🏫'], ['Gérard', 'retraité', '👴'], ['Zoé', 'lycéenne', '👧'], ['Olivier', 'cuisinier', '🧑‍🍳'],
];

const STOP_OF: Record<Mode, string> = { bus: 'son arrêt de bus', boat: 'son embarcadère', tram: 'sa station de tram', metro: 'sa station de métro', rer: 'sa gare RER' };
const THE: Record<Mode, string> = { bus: 'le bus', boat: 'la navette', tram: 'le tram', metro: 'le métro', rer: 'le train' };
const MANY: Record<Mode, string> = { bus: 'bus', boat: 'navettes', tram: 'trams', metro: 'métros', rer: 'trains' };

const dist = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);
const pick = <T>(list: T[], rnd: () => number): T => list[Math.min(list.length - 1, Math.floor(rnd() * list.length))];

function nearestLabel(city: CityData, p: Stop, maxM: number): string | null {
  let best: string | null = null;
  let d = maxM;
  for (const l of city.labels) {
    const k = dist(l, p);
    if (k <= d) {
      d = k;
      best = l.name;
    }
  }
  return best;
}

/** Minutes de trajet entre deux arrêts d'une ligne, attente comprise, et le même trajet à pied. */
export function tripMinutes(mode: Mode, a: Stop, b: Stop): { ride: number; walk: number } {
  const km = (dist(a, b) * 1.3) / 1000;
  return { ride: Math.max(2, Math.round((km / BALANCE.modes[mode].speedKmh) * 60 + 3)), walk: Math.round((km / 4.5) * 60) };
}

/**
 * Le témoignage d'un habitant sur une ligne : ce qu'elle lui permet, ou — si elle va mal — ce qui cloche.
 * `fresh` : la ligne vient d'ouvrir, on ne se plaint pas encore.
 */
export function makeVoice(city: CityData, line: Line, stats: LineStats | undefined, rnd: () => number, fresh = false): Voice | null {
  if (line.stops.length < 2) return null;
  const base = (p: Persona, at: Stop, text: string, mood: Voice['mood']): Voice => ({
    name: p[0], role: p[1], avatar: p[2], text, x: at.x, y: at.y, lineId: line.id, mood,
  });

  if (stats && !fresh) {
    const at = pick(line.stops, rnd);
    if (stats.saturated) {
      return base(pick(NEIGHBOURS, rnd), at, `Ça se bouscule sur ${line.name} le matin : j'ai laissé passer deux ${MANY[line.mode]} avant de monter.`, 'crowded');
    }
    if (line.vehicles > 1 && stats.capacity > 0 && stats.riders / stats.capacity < 0.25) {
      return base(pick(NEIGHBOURS, rnd), at, `J'ai tout ${THE[line.mode]} pour moi sur ${line.name}. C'est calme… peut-être un peu trop.`, 'quiet');
    }
  }

  // un trajet quartier → lieu connu, s'il en existe un le long de la ligne
  const trips: { from: Stop; quartier: string; hub: { name: string; kind: string }; to: Stop }[] = [];
  for (const hub of activityHubs(city)) {
    const kind = hub.kind ?? '';
    const to = line.stops.find((s) => dist(s, hub) <= 600);
    if (!to || !PEOPLE[kind]) continue;
    for (const from of line.stops) {
      if (dist(from, to) < 1000) continue;
      const quartier = nearestLabel(city, from, 700);
      if (quartier && quartier !== hub.name) trips.push({ from, quartier, hub: { name: hub.name, kind }, to });
    }
  }
  if (trips.length > 0) {
    // les lieux connus de tous passent avant les zones d'activités anonymes
    const famous = trips.filter((k) => k.hub.kind !== 'activites');
    const t = pick(famous.length > 0 ? famous : trips, rnd);
    const place = t.hub.name.replace(/^Zone d['’]activités · (.+)$/, '$1 (zone d’activités)');
    const cast = PEOPLE[t.hub.kind];
    const { ride, walk } = tripMinutes(line.mode, t.from, t.to);
    const before = walk >= 15 && walk >= ride * 2 ? ` À pied, il m'en fallait ${walk}.` : '';
    return base(pick(cast.who, rnd), t.from, `${t.quartier} – ${place} en ${ride} minutes : ${pick(cast.why, rnd)}${before}`, 'happy');
  }

  // sinon, un voisin content d'avoir un arrêt
  const at = pick(line.stops, rnd);
  const quartier = nearestLabel(city, at, 900);
  const text = quartier
    ? `${quartier} a enfin ${STOP_OF[line.mode]}, à deux pas de chez moi. Je l'attendais !`
    : `Enfin ${THE[line.mode]} passe près de chez moi. Je l'attendais !`;
  return base(pick(NEIGHBOURS, rnd), at, text, 'happy');
}

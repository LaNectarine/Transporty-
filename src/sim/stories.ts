import type { CityData } from '../city/types';
import { BALANCE } from './balance';
import { activityHubs, isSatisfied, requestReward, timeGoal, type Request, type RequestPoint, type RequestsState } from './requests';
import type { Router } from './routing';
import type { Line, Mode } from './types';

interface Step {
  /** types de lieux visés, par ordre de préférence */
  kinds: string[];
  /** `time` : le trajet doit tenir en un temps donné */
  kind: 'link' | 'time';
  /** reprend le lieu de l'étape précédente */
  same?: boolean;
  /** {home} : son quartier ; {place} : le lieu visé ; {min} : le temps demandé */
  text: string;
}

export interface Story {
  key: string;
  who: string;
  role: string;
  avatar: string;
  steps: Step[];
  /** quand tout est fait */
  outro: string;
}

/** Petites histoires en trois étapes : un habitant, son quartier, et ce que le réseau change pour lui. */
export const STORIES: Story[] = [
  {
    key: 'ines', who: 'Inès', role: 'étudiante', avatar: '👩‍🎓',
    steps: [
      { kinds: ['campus'], kind: 'link', text: 'Inès vient d’emménager {à home}. Ses cours {à place} commencent lundi : il lui faut un trajet, correspondances permises.' },
      { kinds: ['commerce', 'centre'], kind: 'link', text: 'Inès a trouvé un petit boulot {à place}. Depuis {home}, elle aimerait y aller sans emprunter le vélo de sa colocataire.' },
      { kinds: ['culture', 'loisirs', 'centre'], kind: 'time', text: 'Soirée entre amis {à place} : Inès voudrait y être en {min} minutes depuis {home}.' },
    ],
    outro: 'Inès a ses repères dans toute la ville, et elle parle de votre réseau à toute sa promo.',
  },
  {
    key: 'lina', who: 'Lina', role: 'lycéenne', avatar: '🧑‍🎓',
    steps: [
      { kinds: ['ecole'], kind: 'link', text: 'Lina entre {à place} à la rentrée. Depuis {home}, elle voudrait y aller seule, comme une grande.' },
      { kinds: ['stade', 'loisirs'], kind: 'link', text: 'Le mercredi, Lina s’entraîne {à place}. Il lui faut un trajet depuis {home}, sac de sport sur l’épaule.' },
      { kinds: ['culture', 'centre', 'commerce'], kind: 'time', text: 'Samedi, sortie avec ses amies {à place} : {min} minutes depuis {home}, ou elle ratera le début.' },
    ],
    outro: 'Lina connaît le réseau par cœur. Elle a même corrigé le plan affiché à l’arrêt.',
  },
  {
    key: 'marcel', who: 'Marcel', role: 'retraité', avatar: '👴',
    steps: [
      { kinds: ['hopital'], kind: 'link', text: 'Marcel a des rendez-vous réguliers {à place}. Depuis {home}, il ne veut plus déranger sa voisine pour l’y conduire.' },
      { kinds: ['commerce', 'centre'], kind: 'link', text: 'Le samedi, Marcel fait ses courses {à place}. Un trajet depuis {home}, et son cabas roulera tout seul.' },
      { kinds: ['gare'], kind: 'time', text: 'Ses petits-enfants arrivent {à place}. Marcel veut être sur place en {min} minutes depuis {home}, pour ne pas les faire attendre.' },
    ],
    outro: 'Marcel a rangé ses clés de voiture dans un tiroir. Il dit qu’il ne les cherche plus.',
  },
  {
    key: 'karim', who: 'Karim', role: 'infirmier', avatar: '🧑‍⚕️',
    steps: [
      { kinds: ['hopital'], kind: 'link', text: 'Karim commence {à place} le mois prochain. Il habite {home} et n’a pas de voiture.' },
      { kinds: ['hopital'], kind: 'time', same: true, text: 'Les gardes commencent tôt. Karim aimerait rejoindre {le place} en {min} minutes depuis {home}.' },
      { kinds: ['loisirs', 'culture', 'plage'], kind: 'link', text: 'Jour de repos : Karim voudrait aller souffler {à place} depuis {home}.' },
    ],
    outro: 'Karim dort une demi-heure de plus chaque matin. Tout le service vous dit merci.',
  },
  {
    key: 'awa', who: 'Awa', role: 'supportrice', avatar: '🙋‍♀️',
    steps: [
      { kinds: ['stade'], kind: 'link', text: 'Awa ne rate aucun match {à place}. Depuis {home}, elle cherche un trajet pour y aller avec son écharpe.' },
      { kinds: ['gare', 'centre'], kind: 'link', text: 'Match à l’extérieur ! Le car des supporters part {de place} : Awa doit pouvoir le rejoindre depuis {home}.' },
      { kinds: ['stade'], kind: 'time', text: 'Soir de finale {à place}. Awa veut être dans les tribunes en {min} minutes depuis {home}.' },
    ],
    outro: 'Awa a emmené tout son immeuble au stade. Ils chantent dans le bus du retour.',
  },
  {
    key: 'famille', who: 'Léa et Tom', role: 'jeunes parents', avatar: '👨‍👩‍👧',
    steps: [
      { kinds: ['loisirs', 'plage'], kind: 'link', text: 'Léa et Tom viennent d’avoir une petite fille. Ils rêvent de promenades {à place} depuis {home}, poussette comprise.' },
      { kinds: ['hopital'], kind: 'link', text: 'Visite chez le pédiatre {à place}. Depuis {home}, ils préfèrent éviter la voiture et ses bouchons.' },
      { kinds: ['commerce', 'culture', 'centre'], kind: 'time', text: 'Sortie du dimanche {à place} : en {min} minutes depuis {home}, la petite n’aura pas le temps de s’impatienter.' },
    ],
    outro: 'La petite connaît déjà le nom de tous les arrêts. Son premier mot sera peut-être « terminus ».',
  },
  {
    key: 'nora', who: 'Nora', role: 'boulangère', avatar: '👩‍🍳',
    steps: [
      { kinds: ['commerce', 'activites', 'centre'], kind: 'link', text: 'Nora ouvre sa boulangerie {à place}. Elle habite {home} et commence avant tout le monde.' },
      { kinds: ['mairie', 'centre'], kind: 'link', text: 'Des papiers à déposer {à place} : Nora voudrait y aller depuis {home} entre deux fournées.' },
      { kinds: ['gare', 'culture', 'loisirs'], kind: 'time', text: 'Nora livre le buffet d’une fête {à place}. Depuis {home}, il faut y être en {min} minutes, croissants encore chauds.' },
    ],
    outro: 'La boulangerie de Nora ne désemplit pas. Vous avez votre baguette réservée tous les matins.',
  },
];

/** Genre des premiers mots de lieux courants, pour accorder « au stade », « à la gare », « de l’hôpital ». */
const GENDER: Record<string, 'le' | 'la' | 'l’'> = {
  gare: 'la', place: 'la', faculté: 'la', promenade: 'la', mairie: 'la', plage: 'la', baie: 'la', zone: 'la', clinique: 'la',
  chu: 'le', stade: 'le', zoo: 'le', parc: 'le', domaine: 'le', jardin: 'le', marché: 'le', médipôle: 'le', centre: 'le',
  musée: 'le', campus: 'le', lycée: 'le', collège: 'le',
  université: 'l’', aquarium: 'l’', hôtel: 'l’', hôpital: 'l’', aérodrome: 'l’', aéroport: 'l’',
};

/**
 * Glisse un nom de lieu dans une phrase : `à` → « au stade de la Mosson », « à Odysseum », « aux Arceaux » ;
 * `de` → « du CHU », « d’Odysseum » ; `le` → « le CHU », « Odysseum » ; sans préposition, le nom tel quel.
 */
export function phrase(prep: '' | 'à' | 'de' | 'le', name: string): string {
  name = name.replace(/^Zone d['’]activités · (.+)$/, 'Zone d’activités de $1');
  if (prep === '') return name;
  const lead = /^(Les|Le|La|L['’])\s*(.*)$/.exec(name);
  const first = name.split(/[\s-]/)[0];
  const article = lead ? (lead[1].toLowerCase().replace("'", '’') as 'les' | 'le' | 'la' | 'l’') : GENDER[first.toLowerCase()];
  if (!article) {
    if (prep === 'le') return name;
    return prep === 'de' ? (/^[aeiouyéèêàâîôûh]/i.test(name) ? `d’${name}` : `de ${name}`) : `à ${name}`;
  }
  // un nom commun en tête perd sa majuscule (« la gare Saint-Roch »), sauf un sigle
  const proper = first === first.toUpperCase() || /^médipôle$/i.test(first);
  const rest = lead ? lead[2] : proper ? name : name[0].toLowerCase() + name.slice(1);
  const glue = article === 'l’' ? 'l’' : `${article} `;
  if (prep === 'le') return glue + rest;
  if (article === 'le') return `${prep === 'à' ? 'au' : 'du'} ${rest}`;
  if (article === 'les') return `${prep === 'à' ? 'aux' : 'des'} ${rest}`;
  return `${prep} ${glue}${rest}`;
}

export const storyOf = (key: string): Story | undefined => STORIES.find((s) => s.key === key);

/** Histoire en cours : qui, où il habite, et à quelle étape on en est. */
export interface StoryState {
  key: string;
  home: RequestPoint;
  step: number;
  /** lieu de l'étape précédente */
  last?: RequestPoint;
}

type Rnd = () => number;
const pick = <T>(list: T[], rnd: Rnd): T => list[Math.floor(rnd() * list.length)];

/** Choisit l'histoire suivante et le quartier du personnage ; null si la ville n'a pas de quartier habitable. */
export function startStory(city: CityData, router: Router, state: RequestsState, rnd: Rnd): StoryState | null {
  const told = state.stories ?? [];
  const fresh = STORIES.filter((s) => !told.includes(s.key));
  const story = pick(fresh.length ? fresh : STORIES, rnd);
  const homes = city.labels.filter((l) => router.snap('bus', [l.x, l.y]));
  if (homes.length === 0) return null;
  const h = pick(homes, rnd);
  return { key: story.key, home: { name: h.name, x: h.x, y: h.y }, step: 0 };
}

/** La demande qui correspond à l'étape en cours de l'histoire, ou null si aucun lieu ne convient. */
export function storyRequest(
  city: CityData,
  router: Router,
  lines: Line[],
  unlocked: Mode[],
  story: StoryState,
  id: number,
  rnd: Rnd,
): Request | null {
  const def = storyOf(story.key);
  const step = def?.steps[story.step];
  if (!def || !step) return null;
  const home = story.home;
  const reachable = (h: RequestPoint, minM: number, maxM: number) => {
    const d = Math.hypot(h.x - home.x, h.y - home.y);
    return d >= minM && d <= maxM && !!router.snap('bus', [h.x, h.y]);
  };
  const far = (h: RequestPoint) => reachable(h, BALANCE.requests.storyMinDistM, BALANCE.requests.storyMaxDistM);
  const all = activityHubs(city);
  const make = (place: RequestPoint): Request => {
    const dist = Math.hypot(place.x - home.x, place.y - home.y);
    const base = { id, a: home, b: place, reward: requestReward('link', 'bus', dist) };
    const minutes = step.kind === 'time' ? timeGoal(unlocked, dist) : undefined;
    const text = step.text
      .replace(/\{(à |de |le )?(home|place)\}/g, (_, prep: string | undefined, what: string) =>
        phrase((prep ?? '').trim() as '' | 'à' | 'de' | 'le', what === 'home' ? home.name : place.name),
      )
      .replaceAll('{min}', String(minutes ?? ''));
    return {
      ...base,
      ...(minutes !== undefined ? { kind: 'time' as const, minutes } : { kind: 'link' as const }),
      story: { key: def.key, who: def.who, role: def.role, avatar: def.avatar, step: story.step + 1, of: def.steps.length, text },
    };
  };
  if (step.same && story.last && far(story.last)) return make(story.last);
  // le premier type de lieu présent en ville, même un peu près ou un peu loin : l'histoire doit rester crédible ;
  // de préférence un lieu que le réseau ne relie pas encore
  const choose = (options: RequestPoint[]) => {
    const open = options.filter((h) => !isSatisfied(lines, make(h), city));
    return make(pick(open.length ? open : options, rnd));
  };
  for (const kind of step.kinds) {
    const ofKind = all.filter((h) => h.kind === kind && h.name !== story.last?.name);
    const near = ofKind.filter(far);
    const any = near.length ? near : ofKind.filter((h) => reachable(h, 500, Infinity));
    if (any.length) return choose(any);
  }
  const others = all.filter((h) => far(h) && h.name !== story.last?.name);
  if (others.length) return choose(others);
  return null;
}

import type { Pt, RoadClass } from '../../src/city/types';

/** Montpellier provisoire, placée de mémoire. Mètres, origine place de la Comédie. */
export const BOUNDS = { minX: -6000, minY: -5000, maxX: 6000, maxY: 5000 };

export interface Quartier {
  name: string;
  x: number;
  y: number;
  pop: number;
  dest: number;
  /** rayon bâti, m */
  r: number;
  /** maille des rues, m */
  spacing: number;
  hMin: number;
  hMax: number;
  /** part des emplacements bâtis, 0–1 */
  fill: number;
}

const q = (
  name: string, x: number, y: number, pop: number, dest: number,
  r: number, spacing: number, hMin: number, hMax: number, fill: number,
): Quartier => ({ name, x, y, pop, dest, r: r * 1.35, spacing: spacing * 0.9, hMin, hMax, fill: Math.min(0.95, fill + 0.15) });

export const QUARTIERS: Quartier[] = [
  q('Écusson', 0, 0, 18_000, 14, 520, 70, 9, 18, 0.85),
  q('Gare Saint-Roch', 200, -500, 8_000, 10, 380, 85, 9, 21, 0.8),
  q('Antigone', 900, -100, 9_000, 8, 480, 100, 18, 27, 0.75),
  q('Beaux-Arts', 300, 1100, 16_000, 4, 750, 95, 6, 15, 0.7),
  q('Hôpitaux-Facultés', -600, 3000, 22_000, 16, 1100, 130, 9, 30, 0.5),
  q('Aiguelongue', 1200, 2200, 12_000, 2, 800, 120, 4, 9, 0.6),
  q('Mosson', -4300, 2000, 26_000, 4, 1000, 130, 12, 45, 0.5),
  q('Cévennes', -2300, 1200, 30_000, 4, 1100, 110, 6, 24, 0.65),
  q('Figuerolles', -900, -400, 18_000, 4, 650, 85, 6, 15, 0.8),
  q("Croix d'Argent", -1800, -2600, 32_000, 5, 1250, 115, 4, 15, 0.65),
  q('Estanove', -2800, -800, 20_000, 2, 950, 115, 4, 12, 0.6),
  q("Prés d'Arènes", 400, -2300, 22_000, 5, 1050, 120, 4, 15, 0.55),
  q('Port Marianne', 2400, -1500, 24_000, 8, 900, 120, 15, 36, 0.6),
  q('Millénaire', 3600, 300, 14_000, 6, 950, 130, 6, 21, 0.5),
  q('Odysseum', 3900, -900, 4_000, 9, 600, 140, 6, 15, 0.45),
  q('Pompignane', 1900, 700, 12_000, 2, 800, 115, 4, 15, 0.6),
  q('Celleneuve', -3600, 400, 13_000, 1, 750, 105, 4, 12, 0.65),
];

const at = (name: string): Pt => {
  const found = QUARTIERS.find((k) => k.name === name);
  if (!found) throw new Error(name);
  return [found.x, found.y];
};

export const ARTERIALS: { cls: RoadClass; pts: Pt[] }[] = [
  { cls: 'primary', pts: [[-5600, 2500], at('Mosson'), at('Celleneuve'), at('Cévennes'), at('Figuerolles'), at('Écusson')] },
  { cls: 'primary', pts: [at('Écusson'), at('Antigone'), at('Pompignane'), at('Millénaire'), [5600, 700]] },
  { cls: 'primary', pts: [at('Écusson'), at('Beaux-Arts'), [-100, 2000], at('Hôpitaux-Facultés'), [-900, 4700]] },
  { cls: 'primary', pts: [at('Écusson'), at('Gare Saint-Roch'), [350, -1400], at("Prés d'Arènes"), [500, -4200]] },
  { cls: 'primary', pts: [at('Figuerolles'), [-1300, -1500], at("Croix d'Argent"), [-2600, -4300]] },
  { cls: 'primary', pts: [at('Antigone'), [1700, -800], at('Port Marianne'), at('Odysseum'), [5200, -500]] },
  {
    cls: 'secondary',
    pts: [
      at('Hôpitaux-Facultés'), at('Aiguelongue'), at('Pompignane'), [2300, -400], at('Port Marianne'),
      [1500, -2300], at("Prés d'Arènes"), [-700, -2700], at("Croix d'Argent"), at('Estanove'),
      [-2900, 300], at('Cévennes'), [-1700, 2300], at('Hôpitaux-Facultés'),
    ],
  },
  { cls: 'secondary', pts: [at('Mosson'), [-2600, 2900], at('Hôpitaux-Facultés')] },
  { cls: 'secondary', pts: [at('Estanove'), at('Celleneuve')] },
  { cls: 'secondary', pts: [at('Millénaire'), at('Odysseum')] },
  { cls: 'secondary', pts: [at('Estanove'), at('Figuerolles')] },
  { cls: 'secondary', pts: [at('Aiguelongue'), at('Beaux-Arts')] },
  {
    cls: 'motorway',
    pts: [[-6000, -4300], [-2600, -4300], [500, -4200], [3000, -3300], [4600, -1700], [6000, -800]],
  },
];

export const RIVERS: { width: number; pts: Pt[] }[] = [
  // le Lez
  { width: 46, pts: [[1500, 5000], [1700, 3000], [1500, 1500], [1350, 300], [1500, -600], [2000, -1500], [2300, -2600], [2800, -5000]] },
  // la Mosson
  { width: 24, pts: [[-5200, 5000], [-5000, 2500], [-4750, 300], [-4300, -2000], [-3500, -5000]] },
];

/** Bassin Jacques-Cœur. */
export const BASINS: { x: number; y: number; w: number; h: number; angle: number }[] = [
  { x: 2550, y: -1750, w: 260, h: 90, angle: 0.5 },
];

export const PARKS: { name: string; x: number; y: number; r: number }[] = [
  { name: 'Peyrou', x: -620, y: 60, r: 130 },
  { name: 'Méric', x: 1820, y: 1500, r: 300 },
  { name: 'Montcalm', x: -1350, y: -1250, r: 270 },
  { name: 'Charpak', x: 2700, y: -1150, r: 170 },
  { name: 'Lunaret', x: 100, y: 4200, r: 620 },
  { name: 'Grammont', x: 4750, y: 700, r: 480 },
  { name: 'Esplanade', x: 230, y: 180, r: 110 },
];

export const RAIL: Pt[] = [
  [-6000, -3300], [-3500, -2050], [-1200, -1050], [200, -520], [950, 380], [2250, 1300], [4000, 2500], [6000, 3600],
];

export const OFF_MAP = [
  { name: 'vers Sète', end: 'start' as const, pop: 40_000, dest: 6 },
  { name: 'vers Nîmes', end: 'end' as const, pop: 60_000, dest: 10 },
];

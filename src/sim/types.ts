import type { Pt } from '../city/types';

export type Mode = 'bus' | 'boat' | 'tram' | 'metro' | 'rer';
export const MODES: Mode[] = ['bus', 'boat', 'tram', 'metro', 'rer'];

/** Les modes qu'une ville permet : pas de RER sans voie ferrée, pas de navette sans mer. */
export function cityModes(city: { rails: { nodes: unknown[] }; sea?: unknown }): Mode[] {
  return MODES.filter((m) => (m !== 'rer' || city.rails.nodes.length > 1) && (m !== 'boat' || !!city.sea));
}

export interface Stop {
  x: number;
  y: number;
}

export interface Line {
  id: number;
  name: string;
  mode: Mode;
  color: string;
  stops: Stop[];
  path: Pt[];
  lengthM: number;
  vehicles: number;
  /** améliorations achetées pour cette ligne */
  upgrades?: ('lane' | 'long' | 'night' | 'comfort')[];
}

export type PeriodId = 'peak' | 'day' | 'off';
export const PERIOD_IDS: PeriodId[] = ['peak', 'day', 'off'];
export interface PeriodStats {
  demand: number;
  capacity: number;
  riders: number;
}

export interface LineStats {
  demand: number;
  capacity: number;
  riders: number;
  saturated: boolean;
  popCaptured: number;
  /** habitants autour des arrêts, avant partage avec les autres lignes */
  popAround: number;
  /** part des habitants desservis qui ont une raison de prendre la ligne, 0–1 */
  destFactor: number;
  revenue: number;
  upkeep: number;
  /** automobilistes amenés par les parkings relais reliés à la ligne */
  parkingPop: number;
  /** la journée de la ligne : pointe, journée, soirs et week-ends */
  periods: Record<PeriodId, PeriodStats>;
  /** voyageurs gagnés grâce aux correspondances avec les autres lignes */
  transferRiders: number;
  /** part de l'entretien due aux frais de structure du réseau */
  overhead: number;
}

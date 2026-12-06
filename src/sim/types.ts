import type { Pt } from '../city/types';

export type Mode = 'bus' | 'tram' | 'metro' | 'rer';
export const MODES: Mode[] = ['bus', 'tram', 'metro', 'rer'];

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
  /** part de l'entretien due aux frais de structure du réseau */
  overhead: number;
}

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
  revenue: number;
  upkeep: number;
}

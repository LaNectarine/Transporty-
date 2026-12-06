export type Pt = [number, number];
export type RoadClass = 'residential' | 'tertiary' | 'secondary' | 'primary' | 'motorway';

export interface Graph {
  nodes: Pt[];
  edges: { a: number; b: number; cls?: RoadClass }[];
}

export interface CityGrid {
  cell: 250;
  cols: number;
  rows: number;
  originX: number;
  originY: number;
  /** Habitants par cellule, index = rangée × cols + colonne. */
  pop: number[];
  /** Poids d'attractivité par cellule, somme = 1. */
  dest: number[];
}

export interface OffMapStation {
  name: string;
  x: number;
  y: number;
  pop: number;
  dest: number;
}

export interface CityData {
  id: string;
  name: string;
  provisional: boolean;
  /** Change quand les données de la ville changent : les parties d'une autre version ne sont pas reprises. */
  version: string;
  bounds: { minX: number; minY: number; maxX: number; maxY: number };
  buildings: { poly: Pt[]; h: number }[];
  roads: Graph;
  rails: Graph;
  water: Pt[][];
  parks: Pt[][];
  grid: CityGrid;
  offMapStations: OffMapStation[];
  labels: { name: string; x: number; y: number }[];
}

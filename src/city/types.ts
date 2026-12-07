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

/** Ligne du réseau réel de la ville, montrée pour comparaison (elle ne compte pas dans la partie). */
export interface TransitLine {
  /** numéro de la ligne ; vide quand seuls les rails sont connus */
  ref: string;
  mode: 'tram' | 'bus';
  colour: string;
  paths: Pt[][];
}

/** Mer navigable, en cases carrées : `mask[rangée][colonne]` vaut « 1 » en pleine eau. */
export interface SeaGrid {
  cell: number;
  cols: number;
  rows: number;
  originX: number;
  originY: number;
  mask: string[];
  /** côtés de la carte qui donnent sur le large : lettres parmi n, s, e, w */
  open?: string;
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
  /** `in` : commune voisine dont ce lieu-dit fait partie */
  labels: { name: string; x: number; y: number; in?: string }[];
  /** lieux connus de la ville (gare, hôpital, stade…), que les habitants demandent à relier */
  places?: { name: string; x: number; y: number; kind: string }[];
  /** nom du réseau réel, par exemple « TaM » */
  transitName?: string;
  transit?: TransitLine[];
  /** arrêts connus du réseau réel ; à défaut, on en suppose le long des lignes */
  /** multiplie la demande de transport : une petite ville reste jouable avec les mêmes prix */
  demandScale?: number;
  /** présent dans une ville de bord de mer : permet les navettes maritimes */
  sea?: SeaGrid;
  transitStops?: { x: number; y: number; mode: 'tram' | 'bus' }[];
}

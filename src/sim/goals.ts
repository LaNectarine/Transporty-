import type { CityData } from '../city/types';
import { BALANCE } from './balance';
import { lineCells } from './coverage';
import { forgottenDistricts } from './forgotten';
import type { Line } from './types';

/**
 * Contrat proposé par la métropole : un but chiffré, une échéance, une prime. Un seul à la fois, et
 * le laisser passer ne coûte rien. `district` : desservir un quartier oublié. `served` : part des
 * habitants desservis. `riders` : voyageurs par mois. `co2` : tonnes de CO₂ évitées d'ici l'échéance.
 */
export interface Contract {
  id: number;
  kind: 'district' | 'served' | 'riders' | 'co2';
  /** valeur à atteindre : part 0–1 (district, served), voyageurs par mois, ou kg de CO₂ cumulés */
  target: number;
  /** valeur au moment de la signature, pour dessiner la progression */
  from: number;
  /** mois où le contrat a été proposé, et dernier mois pour le tenir */
  start: number;
  deadline: number;
  reward: number;
  /** le quartier d'un contrat `district` */
  place?: { name: string; x: number; y: number };
}

export type PerkId = 'subsidy' | 'fares' | 'upkeep' | 'demand';

export interface GoalsState {
  contract: Contract | null;
  /** mois à partir duquel un nouveau contrat peut arriver */
  nextAt: number;
  nextId: number;
  seed: number;
  kept: number;
  missed: number;
  /** paliers de réseau franchis (un par tranche de voyageurs), et bonus choisis à chacun */
  tier: number;
  perks: PerkId[];
  /** deux bonus au choix, tant que le joueur n'a pas tranché */
  offer?: [PerkId, PerkId];
  /** objectif climat de l'année : tonnes visées, et CO₂ cumulé au 1er janvier */
  climate: { year: number; targetKg: number; startKg: number; kept: number };
}

export interface GoalsRules {
  firstMonth: number;
  gapMonths: number;
  months: number;
  /** palier de réseau : un tous les tant de voyageurs par mois */
  tierRiders: number;
  perks: { subsidy: number; fares: number; upkeep: number; demand: number };
  climate: { firstKg: number; growth: number; rewardPerTonne: number };
}

export const PERKS: Record<PerkId, { name: string; icon: string; text: string }> = {
  subsidy: { name: 'Dotation exceptionnelle', icon: '💰', text: '' },
  fares: { name: 'Billets mieux vendus', icon: '🎟️', text: '' },
  upkeep: { name: 'Atelier modernisé', icon: '🔧', text: '' },
  demand: { name: 'Campagne d’affichage', icon: '📈', text: '' },
};

const pct = (v: number) => `${Math.round(Math.abs(v - 1) * 100)} %`;

export function perkText(id: PerkId): string {
  const p = BALANCE.goals.perks;
  if (id === 'subsidy') return `${new Intl.NumberFormat('fr-FR').format(p.subsidy)} € versés tout de suite.`;
  if (id === 'fares') return `+${pct(p.fares)} de recettes par voyageur, pour toujours.`;
  if (id === 'upkeep') return `−${pct(p.upkeep)} d’entretien des véhicules, pour toujours.`;
  return `+${pct(p.demand)} de voyageurs sur tout le réseau, pour toujours.`;
}

/** Ce que les bonus déjà choisis changent aux calculs : des multiplicateurs, qui se cumulent. */
export function perkFactors(perks: readonly PerkId[] = []): { fare: number; upkeep: number; demand: number } {
  const p = BALANCE.goals.perks;
  const count = (id: PerkId) => perks.filter((k) => k === id).length;
  return { fare: p.fares ** count('fares'), upkeep: p.upkeep ** count('upkeep'), demand: p.demand ** count('demand') };
}

export function newGoalsState(seed = Math.floor(Math.random() * 2 ** 31)): GoalsState {
  return {
    contract: null, nextAt: BALANCE.goals.firstMonth, nextId: 1, seed, kept: 0, missed: 0, tier: 0, perks: [],
    climate: { year: 0, targetKg: BALANCE.goals.climate.firstKg, startKg: 0, kept: 0 },
  };
}

function rnd(state: GoalsState): number {
  // générateur congruentiel : mêmes tirages pour une même graine
  state.seed = (Math.imul(state.seed, 1103515245) + 12345) & 0x7fffffff;
  return state.seed / 0x7fffffff;
}

export interface GoalsView {
  city: CityData;
  lines: Line[];
  month: number;
  riders: number;
  servedShare: number;
  co2Kg: number;
  /** CO₂ évité le mois dernier, pour viser juste */
  co2MonthKg: number;
}

const round = (v: number, step: number) => Math.max(step, Math.round(v / step) * step);

/** Part des habitants d'un quartier (rayon de 700 m) qui ont un arrêt à portée. */
export function districtServed(city: CityData, lines: Pick<Line, 'mode' | 'stops'>[], place: { x: number; y: number }): number {
  const g = city.grid;
  const covered = new Set<number>();
  for (const line of lines) for (const c of lineCells(city, line)) covered.add(c);
  let pop = 0;
  let served = 0;
  g.pop.forEach((p, i) => {
    if (p <= 0) return;
    const x = g.originX + ((i % g.cols) + 0.5) * g.cell;
    const y = g.originY + (Math.floor(i / g.cols) + 0.5) * g.cell;
    if (Math.hypot(x - place.x, y - place.y) > 700) return;
    pop += p;
    if (covered.has(i)) served += p;
  });
  return pop > 0 ? served / pop : 1;
}

/** Où en est un contrat : la valeur du moment, dans l'unité de sa cible. */
export function contractValue(c: Contract, v: GoalsView): number {
  if (c.kind === 'district') return districtServed(v.city, v.lines, c.place!);
  if (c.kind === 'served') return v.servedShare;
  if (c.kind === 'riders') return v.riders;
  return v.co2Kg;
}

/** Avancement d'un contrat, 0–1, depuis sa signature. */
export function contractProgress(c: Contract, v: GoalsView): number {
  const span = c.target - c.from;
  return span > 0 ? Math.max(0, Math.min(1, (contractValue(c, v) - c.from) / span)) : 1;
}

/** Tire un contrat à la mesure du réseau du moment, ou rien s'il n'y a pas de quoi en proposer un. */
export function proposeContract(state: GoalsState, v: GoalsView): Contract | null {
  if (v.lines.length === 0) return null;
  const base = { id: state.nextId, start: v.month, deadline: v.month + BALANCE.goals.months };
  const options: Contract[] = [];
  const district = forgottenDistricts(v.city, v.lines, 4).filter((d) => districtServed(v.city, v.lines, d) < 0.3);
  if (district.length > 0) {
    const d = district[Math.floor(rnd(state) * district.length)];
    options.push({ ...base, kind: 'district', target: 0.6, from: districtServed(v.city, v.lines, d), reward: round(40_000 + d.unserved * 4, 5_000), place: { name: d.name, x: d.x, y: d.y } });
  }
  if (v.servedShare < 0.9) {
    const target = Math.min(0.95, Math.ceil((v.servedShare + 0.04) * 20) / 20);
    options.push({ ...base, kind: 'served', target, from: v.servedShare, reward: round(60_000 + (target - v.servedShare) * 800_000, 5_000) });
  }
  if (v.riders > 5_000) {
    const target = round(v.riders * 1.25, 5_000);
    options.push({ ...base, kind: 'riders', target, from: v.riders, reward: round(50_000 + (target - v.riders) * 0.8, 5_000) });
  }
  if (v.co2MonthKg > 200) {
    const gain = round(v.co2MonthKg * BALANCE.goals.months * 1.2, 1_000);
    options.push({ ...base, kind: 'co2', target: v.co2Kg + gain, from: v.co2Kg, reward: round(40_000 + (gain / 1000) * 1_500, 5_000) });
  }
  if (options.length === 0) return null;
  return options[Math.floor(rnd(state) * options.length)];
}

/** Deux bonus différents, tirés au sort, pour un palier de réseau. */
export function drawPerks(state: GoalsState): [PerkId, PerkId] {
  const all: PerkId[] = ['subsidy', 'fares', 'upkeep', 'demand'];
  const a = all.splice(Math.floor(rnd(state) * all.length), 1)[0];
  const b = all[Math.floor(rnd(state) * all.length)];
  return [a, b];
}

/** Nombre de paliers de réseau que vaut cette fréquentation. */
export const tierOf = (riders: number): number => Math.floor(riders / BALANCE.goals.tierRiders);

const nf = new Intl.NumberFormat('fr-FR');

/** L'intitulé d'un contrat, en une ligne. */
export function contractTitle(c: Contract): string {
  if (c.kind === 'district') return `Desservir ${c.place!.name} à ${Math.round(c.target * 100)} %`;
  if (c.kind === 'served') return `Desservir ${Math.round(c.target * 100)} % des habitants`;
  if (c.kind === 'riders') return `Atteindre ${nf.format(c.target)} voyageurs par mois`;
  return `Éviter ${nf.format(Math.round((c.target - c.from) / 1000))} t de CO₂ de plus`;
}

/** Où on en est, en clair : « 42 % / 60 % », « 3 / 12 t »… */
export function contractStatus(c: Contract, v: GoalsView): string {
  const now = contractValue(c, v);
  if (c.kind === 'district' || c.kind === 'served') return `${Math.round(now * 100)} % / ${Math.round(c.target * 100)} %`;
  if (c.kind === 'riders') return `${nf.format(Math.round(now / 1000))} k / ${nf.format(Math.round(c.target / 1000))} k`;
  return `${nf.format(Math.max(0, Math.round((now - c.from) / 1000)))} / ${nf.format(Math.round((c.target - c.from) / 1000))} t`;
}

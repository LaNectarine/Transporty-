import { BALANCE } from './balance';
import type { Line, Mode } from './types';

/** Améliorations qu'une ligne peut recevoir, une fois chacune. */
export type UpgradeId = 'lane' | 'long' | 'night' | 'comfort';
export const UPGRADE_IDS: UpgradeId[] = ['lane', 'long', 'night', 'comfort'];

type Upgradable = Pick<Line, 'mode' | 'upgrades'>;
const has = (line: Upgradable, id: UpgradeId) => !!line.upgrades?.includes(id);

/** Ce que vaut une ligne, améliorations comprises. */
export interface LineTraits {
  speedKmh: number;
  /** places par véhicule */
  capacity: number;
  upkeepVehicle: number;
  costVehicle: number;
  appeal: number;
  /** multiplicateur de la demande, à toute heure */
  demand: number;
  /** multiplicateur de la demande des soirs et week-ends (service de nuit) */
  offDemand: number;
  /** multiplicateur des places offertes les soirs et week-ends */
  offCapacity: number;
}

export function lineTraits(line: Upgradable): LineTraits {
  const m = BALANCE.modes[line.mode];
  const u = BALANCE.upgrades;
  const lane = has(line, 'lane');
  const long = has(line, 'long');
  const night = has(line, 'night');
  const comfort = has(line, 'comfort');
  return {
    speedKmh: m.speedKmh * (lane ? u.lane.speed : 1),
    capacity: m.capacity * (long ? u.long.capacity : 1),
    upkeepVehicle: m.upkeepVehicle * (long ? u.long.upkeep : 1) * (night ? u.night.upkeep : 1),
    costVehicle: m.costVehicle * (long ? 1 + u.long.cost : 1),
    appeal: m.appeal * (comfort ? u.comfort.appeal : 1),
    demand: (lane ? u.lane.demand : 1) * (comfort ? u.comfort.demand : 1),
    // le service de nuit ajoute ses voyageurs le soir et le week-end : la même hausse au total, concentrée là
    offCapacity: night ? u.night.offCapacity : 1,
    offDemand: night ? 1 + (u.night.demand - 1) / BALANCE.periods.off.demand : 1,
  };
}

/** Prix d'une amélioration pour la ligne telle qu'elle est aujourd'hui. */
export function upgradeCost(line: Pick<Line, 'mode' | 'lengthM' | 'stops' | 'vehicles'>, id: UpgradeId): number {
  const m = BALANCE.modes[line.mode];
  const u = BALANCE.upgrades;
  const round = (v: number) => Math.round(v / 1000) * 1000;
  if (id === 'lane') {
    const [fixed, perKm] = u.lane.cost[line.mode];
    return round(fixed + (perKm * line.lengthM) / 1000);
  }
  if (id === 'long') return round(line.vehicles * m.costVehicle * u.long.cost);
  if (id === 'night') return round(m.costVehicle * u.night.cost);
  return round(line.stops.length * m.costStop * u.comfort.cost);
}

const pct = (factor: number) => `${Math.round((factor - 1) * 100)} %`;

export interface UpgradeInfo {
  id: UpgradeId;
  icon: string;
  name: string;
  /** ce que ça change, en une phrase */
  text: string;
}

/** Nom et effet d'une amélioration, selon le mode de la ligne. */
export function upgradeInfo(mode: Mode, id: UpgradeId): UpgradeInfo {
  const u = BALANCE.upgrades;
  const vehicles = mode === 'bus' ? 'bus' : mode === 'boat' ? 'bateaux' : mode === 'rer' ? 'trains' : 'rames';
  if (id === 'lane') {
    const name = mode === 'boat' ? 'Vedettes rapides' : mode === 'bus' ? 'Couloir réservé' : mode === 'tram' ? 'Priorité aux feux' : 'Pilotage automatique';
    return { id, icon: '⚡', name, text: `${pct(u.lane.speed)} plus rapide, +${pct(u.lane.demand)} de voyageurs.` };
  }
  if (id === 'long') {
    const name = mode === 'boat' ? 'Grands catamarans' : mode === 'bus' ? 'Bus articulés' : mode === 'rer' ? 'Trains à deux étages' : 'Rames longues';
    return { id, icon: '🚃', name, text: `+${pct(u.long.capacity)} de places, +${pct(u.long.upkeep)} d'entretien. Prochains ${vehicles} ${pct(1 + u.long.cost)} plus chers.` };
  }
  if (id === 'night') {
    return { id, icon: '🌙', name: 'Service de nuit', text: `+${pct(u.night.demand)} de voyageurs, tous le soir et le week-end ; +${pct(u.night.upkeep)} d'entretien des ${vehicles}.` };
  }
  const name = mode === 'boat' ? 'Pontons abrités' : mode === 'bus' ? 'Abris confortables' : 'Stations confortables';
  return { id, icon: '🪑', name, text: `+${pct(u.comfort.demand)} de voyageurs ; attire ${pct(u.comfort.appeal)} de plus face aux autres lignes.` };
}

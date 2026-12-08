import { parkingDrivers } from './parking';
import type { CityData } from '../city/types';
import { BALANCE } from './balance';
import { lineCells } from './coverage';
import { PERIOD_IDS, type Line, type LineStats, type PeriodId, type PeriodStats } from './types';
import { lineTraits } from './upgrades';

export interface NetworkStats {
  perLine: Map<number, LineStats>;
  totalRiders: number;
  /** part de la population vivant dans une cellule desservie, 0–1 */
  servedShare: number;
  /** entretien mensuel des parkings relais */
  parkingUpkeep: number;
}

function near(a: Line, b: Line, dist: number): boolean {
  return a.stops.some((s) => b.stops.some((t) => Math.hypot(s.x - t.x, s.y - t.y) <= dist));
}

/** Fréquentation mensuelle de chaque ligne (modèle agrégé, voir le document de conception). */
export function computeStats(
  city: CityData,
  lines: Line[],
  free = false,
  /** événement en cours : les lignes qui s'arrêtent près du lieu attirent plus de monde */
  event: { x: number; y: number } | null = null,
  /** parkings relais : leurs automobilistes se partagent entre les lignes qui s'arrêtent tout près */
  parkings: { x: number; y: number }[] = [],
  /** bonus de palier : multiplicateurs de recettes, d'entretien des véhicules et de demande */
  perks: { fare: number; upkeep: number; demand: number } = { fare: 1, upkeep: 1, demand: 1 },
): NetworkStats {
  const perRider = (free ? BALANCE.free.compensation : BALANCE.fare) * perks.fare;
  const boost = (free ? BALANCE.free.demandBoost : 1) * (city.demandScale ?? 1) * perks.demand;
  const g = city.grid;
  const cells = lines.map((l) => lineCells(city, l));
  // là où plusieurs lignes passent, les habitants se répartissent selon l'attrait de chaque mode
  const traits = lines.map(lineTraits);
  const appeal = traits.map((t) => t.appeal);
  const sharers = new Map<number, number>();
  cells.forEach((set, i) => {
    for (const c of set) sharers.set(c, (sharers.get(c) ?? 0) + appeal[i]);
  });

  // gares hors carte reliées par chaque ligne de RER
  const links = lines.map((l) =>
    l.mode !== 'rer'
      ? []
      : city.offMapStations.filter((st) =>
          l.stops.some((s) => Math.hypot(s.x - st.x, s.y - st.y) <= BALANCE.offMapLinkDistM),
        ),
  );
  const stationSharers = new Map<string, number>();
  for (const list of links) for (const st of list) stationSharers.set(st.name, (stationSharers.get(st.name) ?? 0) + 1);

  // chaque parking se partage entre les lignes reliées, selon leur attrait
  const parked = lines.map(() => 0);
  for (const park of parkings) {
    const linked = lines.map((l) => l.stops.some((s) => Math.hypot(s.x - park.x, s.y - park.y) <= BALANCE.parking.linkM));
    const total = linked.reduce((sum, on, i) => sum + (on ? appeal[i] : 0), 0);
    if (total <= 0) continue;
    const drivers = parkingDrivers(city, park);
    linked.forEach((on, i) => on && (parked[i] += (drivers * appeal[i]) / total));
  }

  const pop = lines.map((_, i) => {
    let p = parked[i];
    for (const c of cells[i]) p += (g.pop[c] * appeal[i]) / sharers.get(c)!;
    for (const st of links[i]) p += (st.pop * BALANCE.offMapPopShare) / stationSharers.get(st.name)!;
    return p;
  });
  const around = lines.map((_, i) => {
    let p = parked[i];
    for (const c of cells[i]) p += g.pop[c];
    for (const st of links[i]) p += st.pop * BALANCE.offMapPopShare;
    return p;
  });
  const ownDest = lines.map((_, i) => {
    let d = 0;
    for (const c of cells[i]) d += g.dest[c];
    for (const st of links[i]) d += st.dest;
    return d;
  });

  const overhead = BALANCE.overheadPerLine * Math.min(lines.length, BALANCE.overheadMaxLines);
  const perLine = new Map<number, LineStats>();
  let totalRiders = 0;
  lines.forEach((l, i) => {
    const m = BALANCE.modes[l.mode];
    let dest = ownDest[i];
    lines.forEach((other, j) => {
      if (j !== i && near(l, other, BALANCE.transferDistM)) dest += BALANCE.transferShare * ownDest[j];
    });
    const destFactor = Math.min(1, dest * BALANCE.destGain);
    const festive =
      !!event && l.stops.some((s) => Math.hypot(s.x - event.x, s.y - event.y) <= BALANCE.events.radiusM);
    const t = traits[i];
    const perDest = pop[i] * BALANCE.tripsPerResident * m.speedFactor * t.demand * boost * (festive ? BALANCE.events.boost : 1);
    const lengthKm = Math.max(0.1, l.lengthM / 1000);
    const fullCapacity =
      (l.vehicles * t.capacity * BALANCE.turnover * BALANCE.serviceHoursPerMonth * t.speedKmh) / (2 * lengthKm);
    // la journée : chaque moment a sa part de la demande et sa part des places
    const periods = {} as Record<PeriodId, PeriodStats>;
    let demand = 0;
    let riders = 0;
    let capacity = 0;
    let alone = 0;
    const aloneFactor = Math.min(1, ownDest[i] * BALANCE.destGain);
    for (const id of PERIOD_IDS) {
      const p = BALANCE.periods[id];
      const weight = p.demand * (id === 'off' ? t.offDemand : 1);
      const d = perDest * destFactor * weight;
      const c = fullCapacity * p.capacity * (id === 'off' ? t.offCapacity : 1);
      periods[id] = { demand: d, capacity: c, riders: Math.min(d, c) };
      demand += d;
      capacity += c;
      riders += Math.min(d, c);
      alone += Math.min(perDest * aloneFactor * weight, c);
    }
    totalRiders += riders;
    perLine.set(l.id, {
      demand,
      capacity,
      riders,
      saturated: periods.peak.demand > periods.peak.capacity,
      periods,
      transferRiders: Math.max(0, riders - alone),
      popCaptured: pop[i],
      popAround: around[i],
      parkingPop: parked[i],
      destFactor,
      revenue: riders * perRider,
      upkeep: l.vehicles * t.upkeepVehicle * perks.upkeep + lengthKm * m.upkeepKm + overhead,
      overhead,
    });
  });

  const totalPop = g.pop.reduce((s, v) => s + v, 0);
  let served = 0;
  for (const c of sharers.keys()) served += g.pop[c];
  return { perLine, totalRiders, servedShare: totalPop > 0 ? served / totalPop : 0, parkingUpkeep: parkings.length * BALANCE.parking.upkeep };
}

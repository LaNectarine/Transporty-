import { BALANCE } from '../sim/balance';
import type { Line, LineStats } from '../sim/types';
import { euros, int, percent } from './dom';
import { lineTraits, upgradeInfo } from '../sim/upgrades';

export interface Diagnosis {
  /** d'où vient le solde */
  revenue: number;
  perRider: number;
  upkeepVehicles: number;
  upkeepTrack: number;
  /** frais de structure du réseau imputés à la ligne */
  overhead: number;
  net: number;
  /** ce qui pèse sur la ligne, du plus lourd au plus léger, avec un conseil */
  issues: { title: string; text: string }[];
}

const share1 = (v: number) => `${(v * 100).toFixed(1).replace('.', ',')} %`;

/** Habitants par kilomètre en dessous desquels un mode a du mal à se remplir. */
const THIN: Record<Line['mode'], number> = { bus: 1500, boat: 1200, tram: 3500, metro: 6000, rer: 2500 };

/** Explique le solde d'une ligne : la décomposition, puis les causes classées par manque à gagner. */
export function diagnose(line: Line, st: LineStats, free: boolean, reach: { pole: { name: string; share: number }; distM: number }[] = []): Diagnosis {
  const m = BALANCE.modes[line.mode];
  const perRider = free ? BALANCE.free.compensation : BALANCE.fare;
  const km = Math.max(0.1, line.lengthM / 1000);
  const traits = lineTraits(line);
  const upkeepVehicles = line.vehicles * traits.upkeepVehicle;
  const upkeepTrack = km * m.upkeepKm;
  const net = st.revenue - st.upkeep;
  const perVehicle = st.capacity / line.vehicles;
  const issues: { weight: number; title: string; text: string }[] = [];
  const share = (v: number) => (v > 0 && v < 0.01 ? 'moins de 1 %' : percent(v));

  // véhicules en trop
  // il faut assez de véhicules pour l'heure de pointe, la plus chargée
  const peak = st.periods.peak;
  const needed = Math.max(1, Math.ceil(peak.capacity > 0 ? (peak.demand / peak.capacity) * line.vehicles - 1e-9 : 1));
  const fill = st.capacity > 0 ? st.riders / st.capacity : 0;
  if (needed < line.vehicles) {
    const saved = (line.vehicles - needed) * traits.upkeepVehicle;
    issues.push({
      weight: saved,
      title: 'Trop de véhicules',
      text: `Ils ne sont remplis qu'à ${share(fill)}. ${needed} ${needed > 1 ? 'suffiraient' : 'suffirait'} : ${euros(saved)} d'entretien en moins chaque mois.`,
    });
  } else if (line.vehicles === 1 && fill < 0.5) {
    issues.push({
      weight: upkeepVehicles * (1 - fill),
      title: 'Un véhicule presque vide',
      text: `Même seul, il n'est rempli qu'à ${share(fill)} : la ligne manque de voyageurs, voyez les points suivants.`,
    });
  }

  // voyageurs laissés à quai
  if (st.saturated) {
    const left = st.demand - st.riders;
    const gain = Math.min(left, perVehicle) * perRider - traits.upkeepVehicle;
    const full = line.vehicles >= m.maxVehicles;
    const heavier = line.mode === 'bus' ? 'un tram' : line.mode === 'tram' ? 'un métro' : 'une seconde ligne';
    issues.push({
      weight: Math.max(0, gain),
      title: 'Ligne saturée',
      text:
        `${int(left)} voyageurs par mois restent à quai aux heures de pointe. ` +
        (full
          ? line.upgrades?.includes('long')
            ? `La ligne a déjà ses ${m.maxVehicles} véhicules, le maximum : sur ce trajet, il faut ${heavier}.`
            : `La ligne a déjà ses ${m.maxVehicles} véhicules, le maximum : passez aux ${upgradeInfo(line.mode, 'long').name.toLowerCase()} (Améliorations), ou prévoyez ${heavier}.`
          : gain > 0
          ? `Un véhicule de plus rapporterait environ ${euros(gain)} par mois.`
          : 'Mais un véhicule de plus coûterait plus qu’il ne rapporterait.'),
    });
  }

  // peu de raisons de prendre la ligne
  if (st.destFactor < 0.75) {
    issues.push({
      weight: st.revenue * (1 / Math.max(0.05, st.destFactor) - 1),
      title: 'Peu de destinations',
      text:
        `Seuls ${percent(st.destFactor)} des habitants desservis ont une raison de la prendre. ` +
        (reach.length > 0
          ? `Prolongez-la jusqu’à ${reach.slice(0, 2).map((r) => `${r.pole.name} (${share1(r.pole.share)} des destinations de la ville, à ${int(Math.round(r.distM / 50) * 50)} m)`).join(' ou ')} : le calque « Destinations » montre ces pôles. Une correspondance aide aussi.`
          : 'Faites-la passer par un pôle d’activités (calque « Destinations »), ou donnez-lui une correspondance.'),
    });
  }

  // habitants partagés
  const shared = st.popAround > 0 ? 1 - st.popCaptured / st.popAround : 0;
  if (shared > 0.3) {
    issues.push({
      weight: st.revenue * (shared / Math.max(0.05, 1 - shared)),
      title: 'Des lignes en double',
      text: `Elle partage ${percent(shared)} de ses habitants avec d'autres lignes qui passent aux mêmes endroits. Écartez les tracés, ou supprimez un doublon.`,
    });
  }

  // peu d'habitants
  if (st.popAround / km < THIN[line.mode]) {
    issues.push({
      weight: st.upkeep * 0.5,
      title: 'Peu d’habitants sur le parcours',
      text: `${int(st.popAround)} habitants autour des arrêts pour ${km.toFixed(1).replace('.', ',')} km : c'est peu pour ce mode. Voyez le calque « Habitants ».`,
    });
  }

  // tracé coûteux
  if (net < 0 && upkeepTrack > upkeepVehicles && upkeepTrack > st.revenue * 0.5) {
    issues.push({
      weight: upkeepTrack * 0.6,
      title: 'Un long tracé à entretenir',
      text: `Les voies coûtent ${euros(upkeepTrack)} par mois, plus que les véhicules. Raccourcir la ligne ou retirer un terminus peu fréquenté l'allégerait.`,
    });
  }

  // la gratuité
  if (free && net < 0 && st.riders * BALANCE.fare - st.upkeep >= 0) {
    issues.push({
      weight: st.riders * (BALANCE.fare - perRider),
      title: 'L’effet de la gratuité',
      text: `Avec des billets, elle serait bénéficiaire : la compensation n'est que de ${perRider.toFixed(2).replace('.', ',')} € par voyageur.`,
    });
  }

  issues.sort((a, b) => b.weight - a.weight);
  return {
    revenue: st.revenue,
    perRider,
    upkeepVehicles,
    upkeepTrack,
    overhead: st.overhead,
    net,
    issues: issues.slice(0, 4).map(({ title, text }) => ({ title, text })),
  };
}

import type { CityData } from '../city/types';
import { BALANCE } from './balance';
import { buildCost } from './economy';
import type { GameState } from './game';
import { createRouter } from './routing';
import type { Line, Stop } from './types';

export interface Migration {
  state: GameState;
  /** lignes retracées sur la nouvelle carte */
  kept: number;
  /** lignes qui n'ont pas retrouvé leur chemin : retirées et remboursées en entier */
  dropped: string[];
}

/**
 * Adapte une partie à une nouvelle version de la carte : l'argent, la date, les modes débloqués et le
 * carnet restent ; chaque ligne est retracée sur les nouvelles rues, ou remboursée si elle ne passe plus.
 * Ce qui dépend du détail de l'ancienne carte (demandes en cours, habitants gagnés) repart de zéro.
 */
export function migrateState(old: GameState, city: CityData): Migration {
  const router = createRouter(city);
  const state: GameState = JSON.parse(JSON.stringify(old));
  const lines: Line[] = [];
  const dropped: string[] = [];
  for (const line of state.lines) {
    const stops: Stop[] = [];
    for (const s of line.stops) {
      const snapped = router.snap(line.mode, [s.x, s.y]);
      const last = stops[stops.length - 1];
      if (snapped && (!last || Math.hypot(snapped.x - last.x, snapped.y - last.y) >= 30)) stops.push(snapped);
    }
    const route = stops.length >= 2 ? router.route(line.mode, stops) : null;
    if (!route) {
      state.money += buildCost(line.mode, line.lengthM, line.stops.length, line.vehicles);
      if (state.history) delete state.history[line.id];
      dropped.push(line.name);
      continue;
    }
    lines.push({ ...line, stops, path: route.path, lengthM: route.lengthM });
  }
  state.lines = lines;
  // les parkings restent s'ils sont encore au bord d'une rue, à l'entrée de la ville
  const b = city.bounds;
  state.parkings = (state.parkings ?? []).flatMap((p) => {
    const s = router.snap('bus', [p.x, p.y]);
    if (!s || Math.min(s.x - b.minX, b.maxX - s.x, s.y - b.minY, b.maxY - s.y) > BALANCE.parking.edgeM) {
      state.money += BALANCE.parking.cost;
      return [];
    }
    return [s];
  });
  if (state.parkings.length === 0) delete state.parkings;
  state.growth = {};
  state.requests = { ...state.requests, active: [], story: undefined, storyAt: state.month + 1, nextAt: state.month + 1 };
  state.events = { ...state.events, current: null, nextAt: state.month + BALANCE.events.gapMonths };
  state.cityVersion = city.version;
  return { state, kept: lines.length, dropped };
}

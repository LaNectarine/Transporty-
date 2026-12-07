import { BALANCE } from './balance';
import type { Line, LineStats } from './types';

/**
 * CO₂ évité chaque mois (kg) : une part des voyageurs aurait pris la voiture,
 * et chaque kilomètre fait en transport en commun émet moins qu'en voiture.
 */
export function co2SavedKg(lines: Line[], perLine: Map<number, LineStats>): number {
  const rules = BALANCE.co2;
  let grams = 0;
  for (const line of lines) {
    const riders = perLine.get(line.id)?.riders ?? 0;
    const tripKm = (line.lengthM / 1000) * rules.tripShare;
    grams += riders * rules.carShare * tripKm * rules.savedPerKm[line.mode];
  }
  return grams / 1000;
}

import type { CityData } from '../city/types';
import { BALANCE } from './balance';
import { lineCells } from './coverage';
import type { Line, Mode } from './types';

/** Habitants gagnés par cellule depuis le début de la partie, par indice de cellule. */
export type Growth = Record<string, number>;

/** Population de chaque cellule une fois la croissance ajoutée à la carte d'origine. */
export function grownPop(base: number[], growth: Growth): number[] {
  const pop = base.slice();
  for (const [cell, extra] of Object.entries(growth)) {
    const i = Number(cell);
    if (Number.isInteger(i) && i >= 0 && i < pop.length && Number.isFinite(extra) && extra > 0) pop[i] += extra;
  }
  return pop;
}

/**
 * Un pas de croissance : les quartiers déjà habités et desservis gagnent des habitants, d'autant plus
 * vite et d'autant plus loin que le mode qui les dessert est lourd. Modifie `growth`, renvoie le gain.
 */
export function growCity(city: CityData, basePop: number[], growth: Growth, lines: Line[]): number {
  const g = BALANCE.growth;
  const best = new Map<number, Mode>();
  for (const line of lines) {
    for (const c of lineCells(city, line)) {
      const had = best.get(c);
      if (!had || g.cap[line.mode] > g.cap[had]) best.set(c, line.mode);
    }
  }
  let added = 0;
  for (const [c, mode] of best) {
    const base = basePop[c];
    if (base < g.minPop) continue;
    const extra = growth[c] ?? 0;
    const room = base * g.cap[mode] - extra;
    if (room <= 0) continue;
    const step = Math.min(room, (base * g.yearly[mode] * g.everyMonths) / 12);
    growth[c] = Math.round((extra + step) * 10) / 10;
    added += growth[c] - extra;
  }
  return added;
}

export const totalGrowth = (growth: Growth): number => Object.values(growth).reduce((s, v) => s + v, 0);

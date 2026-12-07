import { describe, expect, it } from 'vitest';
import type { CityData, Pt } from '../../src/city/types';
import { BALANCE } from '../../src/sim/balance';
import { co2SavedKg } from '../../src/sim/co2';
import { Game } from '../../src/sim/game';
import { toyCity } from './helpers';

function avenue(): CityData {
  const nodes: Pt[] = Array.from({ length: 14 }, (_, i) => [125 + i * 250, 125]);
  const city = toyCity({ cols: 14, rows: 1, roads: { nodes, edges: nodes.slice(1).map((_, i) => ({ a: i, b: i + 1, cls: 'tertiary' as const })) } });
  city.grid.pop[0] = 20_000;
  city.grid.dest[4] = 0.5;
  return city;
}
const stop = (i: number) => ({ x: 125 + i * 250, y: 125 });

describe('CO₂ évité', () => {
  it('est nul sans ligne, puis suit les voyageurs et la longueur des trajets', () => {
    const game = new Game(avenue());
    expect(co2SavedKg(game.state.lines, game.stats.perLine)).toBe(0);
    const id = game.createLine('bus', [stop(0), stop(4)]).lineId!;
    const riders = game.stats.perLine.get(id)!.riders;
    expect(riders).toBeGreaterThan(0);
    const { carShare, tripShare, savedPerKm } = BALANCE.co2;
    expect(co2SavedKg(game.state.lines, game.stats.perLine)).toBeCloseTo((riders * carShare * 1 * tripShare * savedPerKm.bus) / 1000, 3);
  });

  it('se cumule mois après mois dans la partie', () => {
    const game = new Game(avenue());
    game.createLine('bus', [stop(0), stop(4)]);
    const monthly = co2SavedKg(game.state.lines, game.stats.perLine);
    for (let i = 0; i < 161 && game.state.month === 0; i++) game.update(0.25);
    expect(game.state.month).toBe(1);
    expect(game.state.co2).toBeCloseTo(monthly, 3);
  });
});

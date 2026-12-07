import { afterEach, describe, expect, it } from 'vitest';
import type { CityData, Pt } from '../../src/city/types';
import { BALANCE } from '../../src/sim/balance';
import { Game } from '../../src/sim/game';
import { diagnose } from '../../src/ui/diagnosis';
import { toyCity } from '../sim/helpers';

/** Avenue de 14 nœuds : 20 000 habitants à l'ouest, destinations au nœud 4. */
function avenue(dest = 0.5, pop = 20_000): CityData {
  const nodes: Pt[] = Array.from({ length: 14 }, (_, i) => [125 + i * 250, 125]);
  const city = toyCity({ cols: 14, rows: 1, roads: { nodes, edges: nodes.slice(1).map((_, i) => ({ a: i, b: i + 1, cls: 'tertiary' as const })) } });
  city.grid.pop[0] = pop;
  city.grid.dest[4] = dest;
  return city;
}
const stop = (i: number) => ({ x: 125 + i * 250, y: 125 });
const titles = (game: Game, id: number) =>
  diagnose(game.state.lines.find((l) => l.id === id)!, game.stats.perLine.get(id)!, game.state.free.on).issues.map((i) => i.title);
const free = { ...BALANCE.free };
afterEach(() => void Object.assign(BALANCE.free, free));

describe('diagnostic d’une ligne', () => {
  it('décompose le solde en recettes et entretiens', () => {
    const game = new Game(avenue());
    const id = game.createLine('bus', [stop(0), stop(4)]).lineId!;
    const st = game.stats.perLine.get(id)!;
    const d = diagnose(game.state.lines[0], st, false);
    expect(d.revenue).toBe(st.revenue);
    expect(d.upkeepVehicles + d.upkeepTrack + d.overhead).toBeCloseTo(st.upkeep, 6);
    expect(d.overhead).toBe(BALANCE.overheadPerLine);
    expect(d.net).toBeCloseTo(st.revenue - st.upkeep, 6);
    expect(d.perRider).toBe(BALANCE.fare);
  });

  it('signale une ligne saturée, puis des véhicules en trop', () => {
    const game = new Game(avenue(0.5, 60_000));
    const id = game.createLine('bus', [stop(0), stop(4)]).lineId!;
    expect(titles(game, id)).toContain('Ligne saturée');
    game.state.money = 1e8;
    // au maximum de véhicules, le conseil change : il faut un mode plus lourd
    game.setVehicles(id, BALANCE.modes.bus.maxVehicles);
    const maxed = diagnose(game.state.lines[0], game.stats.perLine.get(id)!, false);
    const sat = maxed.issues.find((i) => i.title === 'Ligne saturée');
    if (sat) expect(sat.text).toMatch(/maximum.*tram/);
    expect(game.setVehicles(id, BALANCE.modes.bus.maxVehicles + 1)).toEqual({ ok: false, reason: 'full' });
    const cap = BALANCE.modes.bus.maxVehicles;
    BALANCE.modes.bus.maxVehicles = 40;
    game.setVehicles(id, 40);
    BALANCE.modes.bus.maxVehicles = cap;
    expect(titles(game, id)[0]).toBe('Trop de véhicules');
    expect(titles(game, id)).not.toContain('Ligne saturée');
    const d = diagnose(game.state.lines[0], game.stats.perLine.get(id)!, false);
    expect(d.issues[0].text).toMatch(/suffiraient|suffirait/);
  });

  it('signale le manque de destinations et le manque d’habitants', () => {
    const game = new Game(avenue(0.05));
    const id = game.createLine('bus', [stop(0), stop(4)]).lineId!;
    expect(titles(game, id)).toContain('Peu de destinations');
    const far = game.createLine('bus', [stop(8), stop(12)]).lineId!;
    expect(titles(game, far)).toContain('Peu d’habitants sur le parcours');
  });

  it('signale les lignes en double', () => {
    const game = new Game(avenue());
    const a = game.createLine('bus', [stop(0), stop(4)]).lineId!;
    expect(titles(game, a)).not.toContain('Des lignes en double');
    game.createLine('bus', [stop(0), stop(5)]);
    expect(titles(game, a)).toContain('Des lignes en double');
  });

  it('dit quand c’est la gratuité qui met la ligne à perte', () => {
    const game = new Game(avenue());
    const id = game.createLine('bus', [stop(0), stop(4)]).lineId!;
    expect(titles(game, id)).not.toContain('L’effet de la gratuité');
    game.state.free.offered = true;
    BALANCE.free.compensation = 0.01;
    game.setFreeFares(true);
    expect(titles(game, id)).toContain('L’effet de la gratuité');
  });

  it('ne trouve rien à redire à une ligne bien réglée', () => {
    const game = new Game(avenue());
    const id = game.createLine('bus', [stop(0), stop(4)]).lineId!;
    game.state.money = 1e8;
    const st = () => game.stats.perLine.get(id)!;
    while (st().saturated) game.setVehicles(id, game.state.lines[0].vehicles + 1);
    expect(titles(game, id)).toEqual([]);
  });
});

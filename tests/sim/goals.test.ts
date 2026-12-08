import { describe, expect, it } from 'vitest';
import { BALANCE } from '../../src/sim/balance';
import { Game, type GameEvent } from '../../src/sim/game';
import { contractProgress, drawPerks, newGoalsState, perkFactors, proposeContract, tierOf, type GoalsView } from '../../src/sim/goals';
import type { CityData, Pt } from '../../src/city/types';
import { toyCity } from './helpers';

function avenue(): CityData {
  const nodes: Pt[] = Array.from({ length: 14 }, (_, i) => [125 + i * 250, 125]);
  const city = toyCity({ cols: 14, rows: 1, roads: { nodes, edges: nodes.slice(1).map((_, i) => ({ a: i, b: i + 1, cls: 'tertiary' as const })) } });
  city.grid.pop[0] = 20_000;
  city.grid.pop[12] = 20_000;
  city.grid.dest[4] = 0.5;
  return city;
}
const stop = (i: number) => ({ x: 125 + i * 250, y: 125 });
const endMonth = (game: Game) => (game as unknown as { endMonth(): void }).endMonth();

function started(): Game {
  const game = new Game(avenue());
  game.state.money = 5_000_000;
  expect(game.createLine('bus', [stop(0), stop(4)]).lineId).toBeTruthy();
  return game;
}

describe('objectifs au long cours', () => {
  it('les bonus se cumulent en multiplicateurs', () => {
    const f = perkFactors(['fares', 'fares', 'upkeep']);
    expect(f.fare).toBeCloseTo(BALANCE.goals.perks.fares ** 2);
    expect(f.upkeep).toBeCloseTo(BALANCE.goals.perks.upkeep);
    expect(f.demand).toBe(1);
    expect(perkFactors()).toEqual({ fare: 1, upkeep: 1, demand: 1 });
  });

  it('un palier offre deux bonus différents', () => {
    const s = newGoalsState(7);
    for (let i = 0; i < 20; i++) {
      const [a, b] = drawPerks(s);
      expect(a).not.toBe(b);
    }
    expect(tierOf(BALANCE.goals.tierRiders * 2.5)).toBe(2);
  });

  it('pas de contrat sans réseau, et un contrat à la mesure du réseau sinon', () => {
    const game = started();
    const view: GoalsView = game.goalsView();
    expect(proposeContract(newGoalsState(1), { ...view, lines: [] })).toBeNull();
    const c = proposeContract(newGoalsState(1), view);
    expect(c).not.toBeNull();
    expect(c!.target).toBeGreaterThan(c!.from);
    expect(c!.deadline).toBe(view.month + BALANCE.goals.months);
    expect(contractProgress(c!, view)).toBe(0);
  });

  it('la métropole propose un contrat, puis le paie ou le laisse échoir', () => {
    const game = started();
    const events: GameEvent[] = [];
    game.on((e) => events.push(e));
    for (let i = 0; i < BALANCE.goals.firstMonth + 2; i++) endMonth(game);
    const c = game.state.goals!.contract;
    expect(c).not.toBeNull();
    expect(events.some((e) => e.type === 'contract-new')).toBe(true);
    // tenu : la cible est ramenée à portée
    c!.target = c!.from;
    const before = game.state.money;
    endMonth(game);
    expect(events.some((e) => e.type === 'contract-kept')).toBe(true);
    expect(game.state.goals!.contract).toBeNull();
    expect(game.state.goals!.kept).toBe(1);
    expect(game.state.money).toBeGreaterThan(before + c!.reward - 100_000);
    // échu : une cible hors d'atteinte
    for (let i = 0; i < BALANCE.goals.gapMonths + 2 && !game.state.goals!.contract; i++) endMonth(game);
    const c2 = game.state.goals!.contract!;
    c2.target = Number.MAX_SAFE_INTEGER;
    for (let i = 0; i < BALANCE.goals.months + 2; i++) endMonth(game);
    expect(events.some((e) => e.type === 'contract-missed')).toBe(true);
    expect(game.state.goals!.missed).toBe(1);
  });

  it('un palier franchi attend un choix, qui s’applique', () => {
    const game = started();
    const g = game.state.goals!;
    g.tier = -1; // n'importe quelle fréquentation franchit un palier
    endMonth(game);
    expect(g.offer).toBeDefined();
    expect(game.choosePerk('nope' as never)).toBe(false);
    const [a] = g.offer!;
    const money = game.state.money;
    const riders = game.stats.totalRiders;
    expect(game.choosePerk(a)).toBe(true);
    expect(g.offer).toBeUndefined();
    expect(g.perks).toEqual([a]);
    if (a === 'subsidy') expect(game.state.money).toBe(money + BALANCE.goals.perks.subsidy);
    if (a === 'demand') expect(game.stats.totalRiders).toBeGreaterThan(riders);
  });

  it('le bilan climat tombe en fin d’année', () => {
    const game = started();
    const events: GameEvent[] = [];
    game.on((e) => events.push(e));
    game.state.goals!.climate.targetKg = 1;
    for (let i = 0; i < 12; i++) endMonth(game);
    const e = events.find((x) => x.type === 'climate');
    expect(e).toBeDefined();
    if (e?.type === 'climate') expect(e.kept).toBe(true);
    expect(game.state.goals!.climate.year).toBe(1);
    expect(game.state.goals!.climate.kept).toBe(1);
    expect(game.state.goals!.climate.targetKg).toBeGreaterThan(1);
  });
});

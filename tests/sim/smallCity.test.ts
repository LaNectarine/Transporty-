import { describe, expect, it } from 'vitest';
import type { CityData, Pt } from '../../src/city/types';
import { achievementsFor } from '../../src/sim/achievements';
import { BALANCE } from '../../src/sim/balance';
import { duel } from '../../src/sim/duel';
import { Game, type GameEvent } from '../../src/sim/game';
import { computeStats } from '../../src/sim/ridership';
import { cityModes, type Line } from '../../src/sim/types';
import { toyCity } from './helpers';

/** Avenue de 6 km ; `rails` pose ou non une voie ferrée, le vrai réseau n'a que des bus. */
function city(rails: boolean, over: Partial<CityData> = {}): CityData {
  const nodes: Pt[] = Array.from({ length: 25 }, (_, i) => [125 + i * 250, 125]);
  const edges = nodes.slice(1).map((_, i) => ({ a: i, b: i + 1, cls: 'tertiary' as const }));
  const c = toyCity({
    cols: 25,
    rows: 1,
    roads: { nodes, edges },
    rails: rails ? { nodes, edges } : { nodes: [], edges: [] },
    labels: [{ name: 'Ouest', x: 125, y: 125 }, { name: 'Est', x: 5875, y: 125 }],
    transitName: 'Régie',
    transit: [{ ref: 'A', mode: 'bus', colour: '#00f', paths: [[[125, 125], [2125, 125]]] }],
    ...over,
  });
  c.grid.pop.fill(1000);
  c.grid.dest.fill(1 / 25);
  return c;
}
const stop = (i: number) => ({ x: 125 + i * 250, y: 125 });

describe('ville sans voie ferrée', () => {
  it('ne propose pas le RER', () => {
    expect(cityModes(city(true))).toEqual(['bus', 'tram', 'metro', 'rer']);
    expect(cityModes(city(false))).toEqual(['bus', 'tram', 'metro']);
  });

  it('ne débloque jamais le RER, et propose la gratuité dès le métro', () => {
    const g = new Game(city(false));
    const events: GameEvent[] = [];
    g.on((e) => events.push(e));
    g.createLine('bus', [stop(0), stop(24)]);
    const saved = { tram: BALANCE.modes.tram.unlockRiders, metro: BALANCE.modes.metro.unlockRiders, rer: BALANCE.modes.rer.unlockRiders, share: BALANCE.free.unlockShare };
    BALANCE.modes.tram.unlockRiders = BALANCE.modes.metro.unlockRiders = BALANCE.modes.rer.unlockRiders = 1;
    BALANCE.free.unlockShare = 0.01;
    try {
      g.setSpeed(1);
      for (let i = 0; i < 400; i++) g.update(0.25);
    } finally {
      BALANCE.modes.tram.unlockRiders = saved.tram;
      BALANCE.modes.metro.unlockRiders = saved.metro;
      BALANCE.modes.rer.unlockRiders = saved.rer;
      BALANCE.free.unlockShare = saved.share;
    }
    expect(g.state.unlocked).toEqual(['bus', 'tram', 'metro']);
    expect(g.state.free.offered).toBe(true);
  });

  it('retire du carnet les succès impossibles', () => {
    const ids = (c: CityData) => achievementsFor(c).map((a) => a.id);
    expect(ids(city(true))).toContain('first-rer');
    expect(ids(city(false))).not.toContain('first-rer');
    expect(ids(city(false))).toContain('all-modes');
    expect(ids(city(false, { transit: undefined }))).not.toContain('duel4');
  });

  it('ne joue pas la manche des rails quand le vrai réseau n’en a pas', () => {
    const c = city(false);
    expect(duel(c, []).map((r) => r.id)).toEqual(['served', 'dest', 'districts']);
    const g = new Game(c);
    const won: boolean[] = [];
    g.on((e) => e.type === 'duel-won' && won.push(e.all));
    g.createLine('bus', Array.from({ length: 25 }, (_, i) => stop(i)));
    expect(won).toEqual([false, false, true]);
  });
});

describe('petite ville', () => {
  it('demandScale multiplie la demande, pas la population affichée', () => {
    const l: Line = {
      id: 1, name: 'L1', mode: 'bus', color: '#000', stops: [stop(0), stop(8)], path: [[125, 125], [2125, 125]],
      lengthM: 2000, vehicles: 1,
    };
    const plain = computeStats(city(false), [l]);
    const scaled = computeStats(city(false, { demandScale: 3 }), [l]);
    expect(scaled.perLine.get(1)!.demand).toBeCloseTo(plain.perLine.get(1)!.demand * 3);
    expect(scaled.perLine.get(1)!.popCaptured).toBe(plain.perLine.get(1)!.popCaptured);
    expect(scaled.servedShare).toBe(plain.servedShare);
  });
});

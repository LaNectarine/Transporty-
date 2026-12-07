import { describe, expect, it } from 'vitest';
import type { CityData, Pt } from '../../src/city/types';
import { BALANCE } from '../../src/sim/balance';
import { duel, measure, rivalMeasure } from '../../src/sim/duel';
import { computeStats } from '../../src/sim/ridership';
import { Game, type GameEvent } from '../../src/sim/game';
import { loadGame, saveGame } from '../../src/sim/save';
import type { Line } from '../../src/sim/types';
import { toyCity } from './helpers';

/** Avenue de 6 km ; le vrai réseau n'en parcourt que la moitié ouest, en tram. */
function city(transit = true): CityData {
  const nodes: Pt[] = Array.from({ length: 25 }, (_, i) => [125 + i * 250, 125]);
  const c = toyCity({
    cols: 25,
    rows: 1,
    roads: { nodes, edges: nodes.slice(1).map((_, i) => ({ a: i, b: i + 1, cls: 'tertiary' as const })) },
    rails: { nodes, edges: nodes.slice(1).map((_, i) => ({ a: i, b: i + 1 })) },
    labels: [{ name: 'Ouest', x: 125, y: 125 }, { name: 'Est', x: 5875, y: 125 }],
    transitName: 'Régie',
    transit: transit
      ? [
          { ref: '1', mode: 'tram', colour: '#00f', paths: [[[125, 125], [3125, 125]]] },
          { ref: '2', mode: 'tram', colour: '#f00', paths: [[[125, 125], [2125, 125]]] },
        ]
      : undefined,
  });
  c.grid.pop.fill(1000);
  c.grid.dest.fill(1 / 25);
  return c;
}
const line = (mode: Line['mode'], xs: number[]): Line => ({
  id: 1, name: 'L1', mode, color: '#000', stops: xs.map((x) => ({ x, y: 125 })), path: xs.map((x) => [x, 125] as Pt),
  lengthM: xs[xs.length - 1] - xs[0], vehicles: 1,
});

describe('duel avec le réseau réel', () => {
  it('mesure le réseau réel une fois, sans compter deux fois les rails partagés', () => {
    const c = city();
    const rival = rivalMeasure(c)!;
    expect(rival.served).toBeGreaterThan(0.45);
    expect(rival.served).toBeLessThanOrEqual(0.6);
    expect(rival.districts).toBe(1);
    expect(rival.railKm).toBeGreaterThan(2.9);
    expect(rival.railKm).toBeLessThan(3.1);
    expect(rivalMeasure(c)).toBe(rival);
  });

  it('préfère les vrais arrêts quand la carte les connaît', () => {
    const c = city();
    c.transitStops = [{ x: 125, y: 125, mode: 'tram' }];
    const rival = rivalMeasure(c)!;
    expect(rival.served).toBeLessThan(0.2);
    expect(rival.railKm).toBeGreaterThan(2.9);
  });

  it('ne propose aucun duel sans réseau réel', () => {
    const c = city(false);
    expect(rivalMeasure(c)).toBeNull();
    expect(duel(c, [])).toEqual([]);
  });

  it('les bus ne comptent pas dans les kilomètres de rails', () => {
    const c = city();
    expect(measure(c, [line('bus', [125, 5875])]).railKm).toBe(0);
    expect(measure(c, [line('tram', [125, 5875])]).railKm).toBeCloseTo(5.75);
  });

  it('une manche est gagnée seulement en faisant strictement mieux', () => {
    const c = city();
    const stops = Array.from({ length: 24 }, (_, i) => 125 + i * 250);
    const rounds = duel(c, [line('bus', stops)]);
    const by = Object.fromEntries(rounds.map((r) => [r.id, r]));
    expect(by.served.won).toBe(true);
    expect(by.districts.won).toBe(true);
    expect(by.railKm.won).toBe(false);
    expect(duel(c, []).every((r) => !r.won)).toBe(true);
  });

  it('donne un badge et une prime par manche, une seule fois, et les garde dans la sauvegarde', () => {
    const c = city();
    const game = new Game(c);
    const events: GameEvent[] = [];
    game.on((e) => events.push(e));
    const stops = Array.from({ length: 24 }, (_, i) => ({ x: 125 + i * 250, y: 125 }));
    const built = game.createLine('bus', stops);
    expect(built.ok).toBe(true);
    const won = events.filter((e) => e.type === 'duel-won');
    expect(won.length).toBeGreaterThanOrEqual(2);
    expect(game.state.duel).toContain('served');
    game.deleteLine(built.lineId!);
    expect(game.state.duel).toContain('served');
    game.createLine('bus', stops);
    expect(events.filter((e) => e.type === 'duel-won').length).toBe(won.length);

    const store = new Map<string, string>();
    const storage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) } as Storage;
    saveGame(storage, game.state);
    expect(loadGame(storage, c.id, c.version)?.duel).toEqual(game.state.duel);
  });
});

describe('personnalisation des lignes', () => {
  const stops = [{ x: 125, y: 125 }, { x: 1125, y: 125 }];
  it('renomme une ligne, sans nom vide ni nom interminable', () => {
    const game = new Game(city());
    const id = game.createLine('bus', stops).lineId!;
    expect(game.renameLine(id, '  La   Plage ').ok).toBe(true);
    expect(game.state.lines[0].name).toBe('La Plage');
    expect(game.renameLine(id, '   ').ok).toBe(false);
    game.renameLine(id, 'x'.repeat(60));
    expect(game.state.lines[0].name).toHaveLength(24);
    expect(game.renameLine(99, 'Rien').ok).toBe(false);
  });

  it('recolore une ligne avec une couleur valide seulement', () => {
    const game = new Game(city());
    const id = game.createLine('bus', stops).lineId!;
    const events: GameEvent[] = [];
    game.on((e) => events.push(e));
    expect(game.recolorLine(id, '#3F7FBF').ok).toBe(true);
    expect(game.state.lines[0].color).toBe('#3f7fbf');
    expect(events.some((e) => e.type === 'changed')).toBe(true);
    expect(game.recolorLine(id, 'red').ok).toBe(false);
    expect(game.state.lines[0].color).toBe('#3f7fbf');
  });
});

describe('milieu de partie', () => {
  it('les voyageurs préfèrent le mode le plus lourd quand deux lignes se superposent', () => {
    const c = city();
    const bus = { ...line('bus', [125, 1125, 2125]), id: 1 };
    const tram = { ...line('tram', [125, 1125, 2125]), id: 2 };
    const game = new Game(c);
    game.state.lines.push(bus, tram);
    const stats = computeStats(c, game.state.lines);
    const b = stats.perLine.get(1)!;
    const t = stats.perLine.get(2)!;
    // sur les cellules communes, le tram prend bien plus que la moitié des habitants
    expect(t.popCaptured).toBeGreaterThan(b.popCaptured * 2);
  });

  it('les frais de structure montent avec le nombre de lignes, jusqu’à un plafond', () => {
    const c = city();
    const one = computeStats(c, [line('bus', [125, 1125])]).perLine.get(1)!;
    expect(one.overhead).toBe(BALANCE.overheadPerLine);
    const many = Array.from({ length: BALANCE.overheadMaxLines + 10 }, (_, i) => ({ ...line('bus', [125, 1125]), id: i + 1 }));
    const s = computeStats(c, many).perLine.get(1)!;
    expect(s.overhead).toBe(BALANCE.overheadPerLine * BALANCE.overheadMaxLines);
    expect(s.upkeep).toBeGreaterThan(s.overhead);
  });
});

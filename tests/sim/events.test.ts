import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { CityData, Pt } from '../../src/city/types';
import { BALANCE } from '../../src/sim/balance';
import { eventReward, newEventsState, scheduleEvent } from '../../src/sim/events';
import { Game, type GameEvent } from '../../src/sim/game';
import { loadGame, saveGame } from '../../src/sim/save';
import { toyCity } from './helpers';

const rules = { ...BALANCE.events };
const minPop = BALANCE.growth.minPop;
// la ville ne grandit pas pendant ces essais : on compare des fréquentations à population égale
beforeEach(() => void (BALANCE.growth.minPop = Infinity));
afterEach(() => {
  Object.assign(BALANCE.events, rules);
  BALANCE.growth.minPop = minPop;
});

function city(): CityData {
  const nodes: Pt[] = Array.from({ length: 25 }, (_, i) => [125 + i * 250, 125]);
  const c = toyCity({
    cols: 25,
    rows: 1,
    roads: { nodes, edges: nodes.slice(1).map((_, i) => ({ a: i, b: i + 1, cls: 'tertiary' as const })) },
    labels: [{ name: 'Ouest', x: 125, y: 125 }],
    places: [{ name: 'Le Stade', x: 3125, y: 125, kind: 'stade' }],
  });
  c.grid.pop.fill(2000);
  c.grid.dest.fill(1 / 25);
  return c;
}
const month = (g: Game) => {
  const m = g.state.month;
  for (let i = 0; i < 400 && g.state.month === m; i++) g.update(0.25);
};
const until = (g: Game, m: number) => {
  while (g.state.month < m) month(g);
};

describe('événements en ville', () => {
  it('annonce un événement du calendrier, à l’avance, sur un lieu de la ville', () => {
    const ev = scheduleEvent(city(), newEventsState(3), 5)!;
    expect(ev.place.name).toBe('Le Stade');
    expect(ev.start).toBeGreaterThanOrEqual(5 + BALANCE.events.announceMonths);
    expect(ev.end).toBeGreaterThan(ev.start);
    expect(ev.reward).toBe(eventReward(ev.start));
    expect(scheduleEvent(toyCity(), newEventsState(3), 5)).toBeNull();
  });

  it('verse la prime et gonfle la fréquentation quand le lieu est desservi au début', () => {
    const g = new Game(city());
    g.setSpeed(3);
    const events: GameEvent[] = [];
    g.on((e) => events.push(e));
    const id = g.createLine('bus', [{ x: 125, y: 125 }, { x: 3125, y: 125 }]).lineId!;
    until(g, BALANCE.events.firstMonth);
    const ev = g.state.events.current!;
    expect(events.some((e) => e.type === 'event-new')).toBe(true);
    const calm = g.stats.perLine.get(id)!.demand;
    const money = () => g.state.money;
    until(g, ev.start - 1);
    const before = money();
    until(g, ev.start);
    expect(events.filter((e) => e.type === 'event-served')).toHaveLength(1);
    expect(money()).toBeGreaterThanOrEqual(before + ev.reward - 1);
    expect(g.stats.perLine.get(id)!.demand).toBeCloseTo(calm * BALANCE.events.boost, 3);
    until(g, ev.end);
    expect(g.state.events.current).toBeNull();
    expect(g.stats.perLine.get(id)!.demand).toBeCloseTo(calm, 3);
    expect(g.state.events.nextAt).toBe(ev.end + BALANCE.events.gapMonths);
  });

  it('paie aussi quand l’arrêt arrive en cours d’événement, mais pas avant ni deux fois', () => {
    const g = new Game(city());
    g.setSpeed(3);
    const events: GameEvent[] = [];
    g.on((e) => events.push(e));
    until(g, BALANCE.events.firstMonth);
    const ev = g.state.events.current!;
    until(g, ev.start);
    expect(events.find((e) => e.type === 'event-start')).toMatchObject({ served: false });
    expect(ev.paid).toBe(false);
    const id = g.createLine('bus', [{ x: 2125, y: 125 }, { x: 3125, y: 125 }]).lineId!;
    expect(ev.paid).toBe(true);
    g.setVehicles(id, 2);
    expect(events.filter((e) => e.type === 'event-served')).toHaveLength(1);
  });

  it('garde l’événement dans la sauvegarde', () => {
    const c = city();
    const g = new Game(c);
    g.setSpeed(3);
    until(g, BALANCE.events.firstMonth);
    const store = new Map<string, string>();
    const storage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) } as Storage;
    saveGame(storage, g.state);
    expect(loadGame(storage, c.id, c.version)?.events.current?.title).toBe(g.state.events.current!.title);
  });
});

import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { CityData, Pt } from '../../src/city/types';
import { BALANCE } from '../../src/sim/balance';
import { Game, type GameEvent } from '../../src/sim/game';
import { generateRequest, isSatisfied, newRequestsState, timeGoal, type Request } from '../../src/sim/requests';
import { createRouter } from '../../src/sim/routing';
import { loadGame, saveGame } from '../../src/sim/save';
import { STORIES } from '../../src/sim/stories';
import { idealMinutes, travelMinutes } from '../../src/sim/travel';
import type { Line } from '../../src/sim/types';
import { toyCity } from './helpers';

const rules = { ...BALANCE.requests };
afterEach(() => void Object.assign(BALANCE.requests, rules));

/** Avenue de 6 km d'ouest en est, un quartier à chaque bout et des lieux de tous les types au milieu et à l'est. */
function city(): CityData {
  const nodes: Pt[] = Array.from({ length: 25 }, (_, i) => [125 + i * 250, 125]);
  const c = toyCity({
    cols: 25,
    rows: 1,
    roads: { nodes, edges: nodes.slice(1).map((_, i) => ({ a: i, b: i + 1, cls: 'tertiary' as const })) },
    labels: [{ name: 'Ouest', x: 125, y: 125 }],
    places: ['campus', 'commerce', 'culture', 'hopital', 'gare', 'stade', 'loisirs', 'mairie', 'centre'].map((kind, i) => ({
      name: `Lieu ${kind}`, x: 3125 + i * 250, y: 125, kind,
    })),
  });
  c.grid.pop.fill(1000);
  c.grid.dest.fill(1 / 25);
  return c;
}
const stop = (i: number) => ({ x: 125 + i * 250, y: 125 });
const line = (id: number, mode: Line['mode'], idx: number[]): Line => ({
  id, name: `L${id}`, mode, color: '#000', stops: idx.map(stop), path: idx.map((i) => [stop(i).x, 125] as Pt),
  lengthM: (idx[idx.length - 1] - idx[0]) * 250, vehicles: 1,
});

describe('temps de trajet', () => {
  it('compte l’attente, la vitesse du mode et les correspondances', () => {
    const a = stop(0);
    const b = stop(24);
    expect(travelMinutes([], a, b)).toBeNull();
    // 6 km en bus à 18 km/h : 20 min, plus 3 min d'attente
    expect(travelMinutes([line(1, 'bus', [0, 24])], a, b)).toBe(23);
    // en métro à 35 km/h : un peu plus de 10 min, plus l'attente
    expect(travelMinutes([line(1, 'metro', [0, 24])], a, b)).toBe(14);
    // deux bus bout à bout : une correspondance en plus (1 min de marche, 3 min d'attente)
    expect(travelMinutes([line(1, 'bus', [0, 12]), line(2, 'bus', [12, 24])], a, b)).toBe(27);
    // deux lignes qui ne se touchent pas
    expect(travelMinutes([line(1, 'bus', [0, 8]), line(2, 'bus', [16, 24])], a, b)).toBeNull();
  });

  it('un tracé qui serpente rallonge le trajet', () => {
    const detour = { ...line(1, 'bus', [0, 24]), lengthM: 12_000 };
    expect(travelMinutes([detour], stop(0), stop(24))).toBe(43);
  });

  it('l’objectif est tenable par une ligne directe, pas par un bus quand le tram existe', () => {
    const d = 6000;
    expect(timeGoal(['bus'], d)).toBeGreaterThan(idealMinutes('bus', d));
    expect(timeGoal(['bus', 'tram'], d)).toBeLessThan(idealMinutes('bus', d));
    expect(timeGoal(['bus', 'tram'], d)).toBeGreaterThan(idealMinutes('tram', d));
    expect(timeGoal(['bus', 'tram', 'metro'], d)).toBeGreaterThan(idealMinutes('metro', d));
  });
});

describe('défis de trajet', () => {
  it('une demande sur quatre environ est un défi, jamais déjà réussi, et il se gagne montre en main', () => {
    const c = city();
    BALANCE.requests.timeChance = 1;
    const state = newRequestsState(7);
    const req = generateRequest(c, createRouter(c), [], ['bus'], state)!;
    expect(req.kind).toBe('time');
    expect(req.minutes).toBeGreaterThan(0);
    expect(req.a!.name).toBe('Ouest');
    const to = Math.round((req.b.x - 125) / 250);
    expect(isSatisfied([line(1, 'bus', [0, to])], req)).toBe(true);
    // la même liaison avec un tracé deux fois plus long ne tient pas le temps
    expect(isSatisfied([{ ...line(1, 'bus', [0, to]), lengthM: to * 500 }], req)).toBe(false);
  });

  it('compte dans la partie et dans la sauvegarde', () => {
    BALANCE.requests.timeChance = 1;
    BALANCE.requests.storyFirstMonth = Infinity;
    const g = new Game(city());
    g.setSpeed(1);
    for (let i = 0; i < 1200 && g.state.requests.active.length === 0; i++) g.update(0.25);
    const req = g.state.requests.active[0];
    expect(req.kind).toBe('time');
    const store = new Map<string, string>();
    const storage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) };
    saveGame(storage, g.state);
    expect(loadGame(storage, g.city.id, g.city.version)!.requests.active[0].minutes).toBe(req.minutes);
    g.state.money = 1e7;
    g.createLine('bus', [stop(0), stop(Math.round((req.b.x - 125) / 250))]);
    expect(g.state.requests.timed).toBe(1);
    expect(g.state.achievements).toContain('timed1');
  });
});

describe('histoires d’habitants', () => {
  beforeEach(() => {
    BALANCE.requests.firstMonth = Infinity as never;
    BALANCE.requests.storyFirstMonth = 1;
  });

  it('chaque histoire a trois étapes et finit par un défi ou une liaison', () => {
    expect(new Set(STORIES.map((s) => s.key)).size).toBe(STORIES.length);
    for (const s of STORIES) {
      expect(s.steps).toHaveLength(3);
      expect(s.steps.some((st) => st.kind === 'time')).toBe(true);
    }
  });

  it('se déroule étape par étape, puis verse une prime de fin', () => {
    const g = new Game(city());
    const events: GameEvent[] = [];
    g.on((e) => events.push(e));
    g.setSpeed(1);
    for (let i = 0; i < 400 && !g.state.requests.story; i++) g.update(0.25);
    g.setSpeed(0);
    const story = g.state.requests.story!;
    expect(story.home.name).toBe('Ouest');
    const first = g.state.requests.active[0];
    expect(first.story).toMatchObject({ step: 1, of: 3 });
    expect(first.story!.text).toContain('Ouest');
    expect(first.story!.text).toContain(first.b.name);
    expect(first.story!.text).not.toMatch(/\{\w+\}/);

    g.state.money = 1e8;
    // une ligne de métro qui s'arrête partout règle toutes les étapes d'un coup
    const before = g.state.money;
    g.state.unlocked.push('tram', 'metro');
    g.createLine('metro', Array.from({ length: 13 }, (_, i) => stop(i * 2)));
    const done = events.filter((e): e is Extract<GameEvent, { type: 'request-done' }> => e.type === 'request-done');
    expect(done.map((e) => e.request.story?.step)).toEqual([1, 2, 3]);
    const end = events.find((e): e is Extract<GameEvent, { type: 'story-done' }> => e.type === 'story-done')!;
    expect(end.story.key).toBe(story.key);
    expect(g.state.requests.story).toBeUndefined();
    expect(g.state.requests.stories).toEqual([story.key]);
    expect(g.state.money).toBeGreaterThan(before - 1e8);
    expect(g.state.achievements).toContain('story1');
    expect(g.state.requests.storyAt).toBe(g.state.month + BALANCE.requests.storyGapMonths);
  });

  it('écarter une étape met fin à l’histoire, sans conséquence', () => {
    const g = new Game(city());
    g.setSpeed(1);
    for (let i = 0; i < 400 && !g.state.requests.story; i++) g.update(0.25);
    g.setSpeed(0);
    const req: Request = g.state.requests.active[0];
    const money = g.state.money;
    g.dismissRequest(req.id);
    expect(g.state.requests.story).toBeUndefined();
    expect(g.state.requests.active).toEqual([]);
    expect(g.state.money).toBe(money);
    expect(g.state.requests.stories ?? []).toEqual([]);
  });

  it('une histoire ne prend pas la place des demandes ordinaires', () => {
    BALANCE.requests.firstMonth = 1;
    BALANCE.requests.everyMonths = 1;
    BALANCE.requests.timeChance = 0;
    const g = new Game(city());
    g.setSpeed(3);
    for (let i = 0; i < 4000 && g.state.month < 12; i++) g.update(0.25);
    const active = g.state.requests.active;
    expect(active.filter((r) => r.story)).toHaveLength(1);
    expect(active.filter((r) => !r.story).length).toBeLessThanOrEqual(BALANCE.requests.maxActive);
  });
});

describe('noms de lieux dans les phrases', () => {
  it('accorde les articles', async () => {
    const { phrase } = await import('../../src/sim/stories');
    expect(phrase('à', 'CHU Lapeyronie')).toBe('au CHU Lapeyronie');
    expect(phrase('à', 'Gare Saint-Roch')).toBe('à la gare Saint-Roch');
    expect(phrase('à', 'Université Paul-Valéry')).toBe('à l’université Paul-Valéry');
    expect(phrase('à', 'Odysseum')).toBe('à Odysseum');
    expect(phrase('à', 'Les Arceaux')).toBe('aux Arceaux');
    expect(phrase('à', 'Le Corum')).toBe('au Corum');
    expect(phrase('à', "L'Écusson")).toBe('à l’Écusson');
    expect(phrase('de', 'Stade de la Mosson')).toBe('du stade de la Mosson');
    expect(phrase('de', 'Odysseum')).toBe('d’Odysseum');
    expect(phrase('de', 'Place des Cocotiers')).toBe('de la place des Cocotiers');
    expect(phrase('le', 'Hôpital Saint-Éloi')).toBe('l’hôpital Saint-Éloi');
    expect(phrase('', 'Les Cévennes')).toBe('Les Cévennes');
  });
});

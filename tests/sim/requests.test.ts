import { describe, expect, it } from 'vitest';
import type { CityData, Pt } from '../../src/city/types';
import { BALANCE } from '../../src/sim/balance';
import { Game, newGameState, type GameEvent } from '../../src/sim/game';
import { activityHubs, generateRequest, isSatisfied, newRequestsState, requestReward, residentsAround, type Request } from '../../src/sim/requests';
import { loadGame, saveGame } from '../../src/sim/save';
import type { Line, Stop } from '../../src/sim/types';
import { afterEach } from 'vitest';
import { toyCity } from './helpers';

const requestRules = { ...BALANCE.requests };
import { beforeEach } from 'vitest';
// les défis de trajet et les histoires ont leurs propres tests
beforeEach(() => void Object.assign(BALANCE.requests, { timeChance: 0, storyFirstMonth: Infinity }));
afterEach(() => void Object.assign(BALANCE.requests, requestRules));

/** Avenue est-ouest de 6 km (y = 125), un quartier à chaque bout et un au milieu. */
function city(): CityData {
  const nodes: Pt[] = Array.from({ length: 25 }, (_, i) => [125 + i * 250, 125]);
  return toyCity({
    cols: 25,
    rows: 1,
    roads: { nodes, edges: nodes.slice(1).map((_, i) => ({ a: i, b: i + 1, cls: 'tertiary' as const })) },
    labels: [{ name: 'Ouest', x: 125, y: 125 }, { name: 'Est', x: 5875, y: 125 }],
    places: [{ name: 'La Gare', x: 3125, y: 125, kind: 'gare' }],
    offMapStations: [{ name: 'vers Ailleurs', x: 6125, y: 125, pop: 1000, dest: 0.1 }],
  });
}
const at = (x: number): Stop => ({ x, y: 125 });
const line = (id: number, mode: Line['mode'], xs: number[]): Line => ({
  id, name: `L${id}`, mode, color: '#000', stops: xs.map(at), path: xs.map((x) => [x, 125] as Pt), lengthM: xs[xs.length - 1] - xs[0], vehicles: 1,
});
const ouest = { name: 'Ouest', x: 125, y: 125 };
const est = { name: 'Est', x: 5875, y: 125 };
const link: Request = { id: 1, kind: 'link', a: ouest, b: est, reward: 50_000 };
const passMonth = (game: Game) => {
  for (let i = 0; i < 161; i++) game.update(0.25);
};

describe('demandes des habitants', () => {
  it('une liaison est satisfaite par une ligne, ou par deux lignes en correspondance', () => {
    expect(isSatisfied([], link)).toBe(false);
    expect(isSatisfied([line(1, 'bus', [125, 5875])], link)).toBe(true);
    expect(isSatisfied([line(1, 'bus', [125, 3125])], link)).toBe(false);
    expect(isSatisfied([line(1, 'bus', [125, 3125]), line(2, 'bus', [3125 + 100, 5875])], link)).toBe(true);
    // trop loin pour une correspondance
    expect(isSatisfied([line(1, 'bus', [125, 3125]), line(2, 'bus', [3625, 5875])], link)).toBe(false);
  });

  it('un arrêt compte dans le rayon de son mode', () => {
    const r = BALANCE.modes.bus.radius;
    expect(isSatisfied([line(1, 'bus', [125 + r, 5875 - r])], link)).toBe(true);
    expect(isSatisfied([line(1, 'bus', [125 + r + 10, 5875])], link)).toBe(false);
  });

  it('une demande de tram direct exige une seule ligne de tram', () => {
    const direct: Request = { ...link, kind: 'direct', mode: 'tram' };
    expect(isSatisfied([line(1, 'bus', [125, 5875])], direct)).toBe(false);
    expect(isSatisfied([line(1, 'tram', [125, 3125]), line(2, 'tram', [3125, 5875])], direct)).toBe(false);
    expect(isSatisfied([line(1, 'tram', [125, 5875])], direct)).toBe(true);
  });

  it('une demande de RER exige un RER jusqu’à la gare hors carte', () => {
    const rer: Request = { id: 1, kind: 'rer', mode: 'rer', b: { name: 'vers Ailleurs', x: 6125, y: 125 }, reward: 1 };
    expect(isSatisfied([line(1, 'bus', [125, 6125])], rer)).toBe(false);
    expect(isSatisfied([line(1, 'rer', [125, 6125 - BALANCE.offMapLinkDistM])], rer)).toBe(true);
  });

  it('les primes grandissent avec la distance et le mode', () => {
    expect(requestReward('link', 'bus', 4000)).toBe(52_000);
    expect(requestReward('direct', 'tram', 4000)).toBeGreaterThan(requestReward('link', 'bus', 4000));
    expect(requestReward('direct', 'metro', 4000)).toBeGreaterThan(requestReward('direct', 'tram', 4000));
  });

  it('ne propose jamais une demande déjà satisfaite ou déjà en cours, et reste reproductible', () => {
    const c = city();
    const game = new Game(c);
    const a = generateRequest(c, game.router, [], ['bus'], newRequestsState(7));
    const b = generateRequest(c, game.router, [], ['bus'], newRequestsState(7));
    expect(a).toEqual(b);
    expect(a!.kind).toBe('link');
    for (let seed = 1; seed < 40; seed++) {
      const state = newRequestsState(seed);
      const lines = [line(1, 'bus', [125, 3125])];
      const first = generateRequest(c, game.router, lines, ['bus'], state);
      expect(first).not.toBeNull();
      expect(isSatisfied(lines, first!)).toBe(false);
      state.active.push(first!);
      const second = generateRequest(c, game.router, lines, ['bus'], state);
      if (second) expect([second.a!.name, second.b.name]).not.toEqual([first!.a!.name, first!.b.name]);
    }
    // tout est relié : plus rien à demander
    expect(generateRequest(c, game.router, [line(1, 'bus', [125, 3125, 5875])], ['bus'], newRequestsState(3))).toBeNull();
  });

  it('en cours de partie : une demande arrive, la satisfaire verse la prime une seule fois', () => {
    const game = new Game(city(), { ...newGameState('jouet'), requests: newRequestsState(5) });
    const events: GameEvent[] = [];
    game.on((e) => events.push(e));
    for (let i = 0; i < BALANCE.requests.firstMonth; i++) passMonth(game);
    expect(game.state.requests.active).toHaveLength(1);
    expect(events.filter((e) => e.type === 'request-new')).toHaveLength(1);
    const req = game.state.requests.active[0];
    const before = game.state.money;
    const res = game.createLine('bus', [at(req.a!.x), at(req.b.x)]);
    expect(res.ok).toBe(true);
    const cost = game.preview('bus', [at(req.a!.x), at(req.b.x)])!.cost;
    expect(game.state.money).toBeCloseTo(before - cost + req.reward, 0);
    expect(game.state.requests).toMatchObject({ active: [], done: 1 });
    expect(events.filter((e) => e.type === 'request-done')).toHaveLength(1);
    game.setVehicles(res.lineId!, 2);
    expect(events.filter((e) => e.type === 'request-done')).toHaveLength(1);
  });

  it('pas plus de trois demandes à la fois ; on peut en écarter une sans conséquence', () => {
    const game = new Game(city(), { ...newGameState('jouet'), requests: newRequestsState(5) });
    game.state.unlocked.push('tram', 'metro', 'rer');
    for (let i = 0; i < 40; i++) passMonth(game);
    const n = game.state.requests.active.length;
    expect(n).toBeGreaterThan(1);
    expect(n).toBeLessThanOrEqual(BALANCE.requests.maxActive);
    const money = game.state.money;
    game.dismissRequest(game.state.requests.active[0].id);
    expect(game.state.requests.active).toHaveLength(n - 1);
    expect(game.state.money).toBe(money);
  });

  it('se sauvegarde, et accepte une partie d’avant les demandes', () => {
    const store = new Map<string, string>();
    const storage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) };
    const game = new Game(city(), { ...newGameState('jouet'), requests: newRequestsState(5) });
    for (let i = 0; i < 3; i++) passMonth(game);
    saveGame(storage, game.state);
    expect(loadGame(storage, 'jouet')!.requests).toEqual(game.state.requests);
    const old = newGameState('jouet');
    delete (old as Partial<typeof old>).requests;
    saveGame(storage, old);
    const loaded = loadGame(storage, 'jouet');
    expect(loaded).not.toBeNull();
    expect(new Game(city(), loaded!).state.requests.active).toEqual([]);
  });

  describe('pôles d’activité et habitants sans transport', () => {
    /** Comme `city()`, avec 4 000 habitants à l'est et une zone d'emplois sans nom vers x = 1 625. */
    const lively = () => {
      const c = city();
      c.grid.pop[23] = 4000;
      c.grid.dest[6] = 0.4;
      return c;
    };

    it('les pôles réunissent les lieux connus et les zones où se concentrent les destinations', () => {
      const hubs = activityHubs(lively());
      expect(hubs.map((h) => h.name)).toEqual(['La Gare', "Zone d'activités · Ouest"]);
      expect(hubs[1]).toMatchObject({ kind: 'activites', y: 125 });
      expect(Math.abs(hubs[1].x - 1625)).toBeLessThanOrEqual(250);
    });

    it('une liaison part toujours d’un quartier et mène à un pôle', () => {
      const c = lively();
      const game = new Game(c);
      const hubs = activityHubs(c).map((h) => h.name);
      BALANCE.requests.serveChance = 0;
      for (let seed = 1; seed < 30; seed++) {
        const req = generateRequest(c, game.router, [], ['bus'], newRequestsState(seed))!;
        expect(req.kind).toBe('link');
        expect(['Ouest', 'Est']).toContain(req.a!.name);
        expect(hubs).toContain(req.b.name);
      }
    });

    it('demande de desservir un quartier habité sans arrêt, et s’en satisfait quand il est couvert', () => {
      const c = lively();
      const game = new Game(c);
      BALANCE.requests.serveChance = 1;
      const req = generateRequest(c, game.router, [], ['bus'], newRequestsState(3))!;
      expect(req).toMatchObject({ kind: 'serve', pop: 4000 });
      expect(req.b.name).toBe('Est');
      expect(req.reward).toBe(31_000);
      expect(residentsAround(c, [], req.b)).toEqual({ pop: 4000, served: 0 });
      expect(isSatisfied([], req, c)).toBe(false);
      expect(isSatisfied([line(1, 'bus', [125, 3125])], req, c)).toBe(false);
      const served = [line(1, 'bus', [3125, 5875])];
      expect(isSatisfied(served, req, c)).toBe(true);
      // une fois le quartier desservi, on ne le redemande plus : il reste les pôles
      for (let seed = 1; seed < 20; seed++) {
        expect(generateRequest(c, game.router, served, ['bus'], newRequestsState(seed))?.kind).not.toBe('serve');
      }
    });

    it('en partie : desservir le quartier verse la prime', () => {
      BALANCE.requests.serveChance = 1;
      const game = new Game(lively(), { ...newGameState('jouet'), requests: newRequestsState(3) });
      for (let i = 0; i < BALANCE.requests.firstMonth; i++) passMonth(game);
      const req = game.state.requests.active[0];
      expect(req.kind).toBe('serve');
      const before = game.state.money;
      const stops = [at(4875), at(5875)];
      const cost = game.preview('bus', stops)!.cost;
      game.createLine('bus', stops);
      expect(game.state.money).toBeCloseTo(before - cost + req.reward, 0);
      expect(game.state.requests.done).toBe(1);
    });
  });
});

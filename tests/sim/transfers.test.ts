import { describe, expect, it } from 'vitest';
import type { CityData, Pt } from '../../src/city/types';
import { Game } from '../../src/sim/game';
import { loadGame, saveGame } from '../../src/sim/save';
import { transferHubs, transfersOf } from '../../src/sim/transfers';
import type { Line } from '../../src/sim/types';
import { momentAt } from '../../src/render/daylight';
import { toyCity } from './helpers';

const line = (id: number, pts: [number, number][]): Line => ({
  id, name: `L${id}`, mode: 'bus', color: '#000', stops: pts.map(([x, y]) => ({ x, y })), path: pts as Pt[], lengthM: 1000, vehicles: 1,
});

describe('correspondances', () => {
  const a = line(1, [[0, 0], [1000, 0], [2000, 0]]);
  const b = line(2, [[1000, 100], [1000, 1000]]);
  const c = line(3, [[1050, 50], [3000, 3000]]);
  const far = line(4, [[5000, 5000], [6000, 5000]]);

  it('reconnaît les lignes dont un arrêt est à quelques pas', () => {
    expect(transfersOf([a, b, c, far], a).map((l) => l.id)).toEqual([2, 3]);
    expect(transfersOf([a, b, c, far], far)).toEqual([]);
  });

  it('ne pose qu’un repère par carrefour, avec toutes ses lignes', () => {
    const hubs = transferHubs([a, b, c, far]);
    expect(hubs).toHaveLength(1);
    expect(hubs[0].lineIds).toEqual([1, 2, 3]);
    expect(Math.hypot(hubs[0].x - 1000, hubs[0].y - 50)).toBeLessThan(80);
    expect(transferHubs([a, far])).toEqual([]);
  });
});

describe('historique des lignes', () => {
  function city(): CityData {
    const nodes: Pt[] = Array.from({ length: 14 }, (_, i) => [125 + i * 250, 125]);
    const c = toyCity({ cols: 14, rows: 1, roads: { nodes, edges: nodes.slice(1).map((_, i) => ({ a: i, b: i + 1, cls: 'tertiary' as const })) } });
    c.grid.pop.fill(3000);
    c.grid.dest.fill(1 / 14);
    return c;
  }
  const month = (g: Game) => {
    const m = g.state.month;
    for (let i = 0; i < 4000 && g.state.month === m; i++) g.update(0.25);
  };

  it('garde les recettes et les coûts des douze derniers mois, et les oublie avec la ligne', () => {
    const g = new Game(city());
    const id = g.createLine('bus', [{ x: 125, y: 125 }, { x: 3375, y: 125 }]).lineId!;
    for (let i = 0; i < 14; i++) month(g);
    const h = g.state.history![id];
    expect(h).toHaveLength(12);
    const st = g.stats.perLine.get(id)!;
    expect(h[11]).toEqual([Math.round(st.revenue), Math.round(st.upkeep)]);
    const store = new Map<string, string>();
    const storage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) } as Storage;
    saveGame(storage, g.state);
    expect(loadGame(storage, g.city.id)?.history?.[id]).toEqual(h);
    g.deleteLine(id);
    expect(g.state.history![id]).toBeUndefined();
  });
});

describe('moment de la semaine', () => {
  it('suit la journée du lundi au vendredi, puis le week-end', () => {
    expect(momentAt(0.05)).toMatchObject({ period: 'peak' });
    expect(momentAt(0.05).label).toContain('Lundi');
    expect(momentAt(0.3).period).toBe('day');
    expect(momentAt(0.5).period).toBe('peak');
    expect(momentAt(0.8).period).toBe('off');
    expect(momentAt(5.3)).toMatchObject({ period: 'off' });
    expect(momentAt(5.3).label).toContain('Samedi');
    expect(momentAt(7.3).label).toContain('Lundi');
  });
});

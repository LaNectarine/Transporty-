import { describe, expect, it } from 'vitest';
import type { Pt } from '../../src/city/types';
import { BALANCE } from '../../src/sim/balance';
import { Game } from '../../src/sim/game';
import type { Stop } from '../../src/sim/types';
import { readFileSync } from 'node:fs';
import type { CityData } from '../../src/city/types';

// La vraie carte, telle que le jeu la charge.
const city = JSON.parse(readFileSync('public/cities/montpellier/city.json', 'utf8')) as CityData;
const at = (name: string): Pt => {
  const l = city.labels.find((x) => x.name === name)!;
  return [l.x, l.y];
};

/** Comme un joueur appliqué : un arrêt tous les 400 m environ le long du trajet entre les quartiers cités. */
function busStops(game: Game, quartiers: string[]): Stop[] {
  const anchors = quartiers.map((q) => game.router.snap('bus', at(q))!);
  const path = game.router.route('bus', anchors)!.path;
  const stops: Stop[] = [anchors[0]];
  let since = 0;
  for (let i = 1; i < path.length; i++) {
    since += Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]);
    if (since >= 400) {
      stops.push({ x: path[i][0], y: path[i][1] });
      since = 0;
    }
  }
  const last = anchors[anchors.length - 1];
  const tail = stops[stops.length - 1];
  if (Math.hypot(tail.x - last.x, tail.y - last.y) >= 30) stops.push(last);
  return stops;
}

const passMonth = (game: Game) => {
  for (let i = 0; i < 161; i++) game.update(0.25);
};

const NETWORK = [
  ['Les Cévennes', 'Les Arceaux', "L'Écusson", 'Antigone', 'Port Marianne'],
  ['Hôpitaux-Facultés', 'Boutonnet', "L'Écusson", 'Saint-Martin', "Prés d'Arènes"],
  ["Croix d'Argent", 'Lemasson', 'Gambetta', 'Antigone', 'Le Millénaire'],
  ['Estanove', 'Figuerolles', "L'Écusson", 'Beaux-Arts', 'Aiguelongue'],
  ['Celleneuve', 'La Chamberte', 'Figuerolles', 'Gambetta'],
];

describe('une partie tranquille', () => {
  it('rend rentable une première grande ligne de bus avec 4 véhicules', () => {
    const game = new Game(city);
    const res = game.createLine('bus', busStops(game, NETWORK[0]));
    expect(res.ok).toBe(true);
    expect(game.setVehicles(res.lineId!, 4).ok).toBe(true);
    const stats = game.stats.perLine.get(res.lineId!)!;
    expect(stats.revenue - stats.upkeep).toBeGreaterThan(5_000);
    // …mais pas au point de rendre l'argent sans intérêt
    expect(stats.revenue - stats.upkeep).toBeLessThan(60_000);
    expect(game.state.money).toBeGreaterThan(100_000);
  });

  it('débloque le tram en moins de trois ans avec cinq lignes de bus, sans jamais passer dans le rouge', () => {
    const game = new Game(city);
    let next = 0;
    let unlockedAt = -1;
    let lowest = game.state.money;
    game.on((e) => {
      if (e.type === 'unlock' && e.mode === 'tram') unlockedAt = game.state.month;
    });
    for (let month = 0; month < 36 && unlockedAt < 0; month++) {
      // le joueur construit dès qu'il peut payer la ligne suivante avec trois bus de plus
      if (next < NETWORK.length) {
        const stops = busStops(game, NETWORK[next]);
        const preview = game.preview('bus', stops)!;
        if (preview.cost + 3 * BALANCE.modes.bus.costVehicle <= game.state.money) {
          const res = game.createLine('bus', stops);
          game.setVehicles(res.lineId!, 4);
          next++;
        }
      } else {
        // puis il renforce les lignes saturées
        for (const line of game.state.lines) {
          if (game.stats.perLine.get(line.id)!.saturated && game.state.money > 2 * BALANCE.modes.bus.costVehicle) {
            game.setVehicles(line.id, line.vehicles + 1);
          }
        }
      }
      passMonth(game);
      lowest = Math.min(lowest, game.state.money);
    }
    expect(unlockedAt).toBeGreaterThan(3);
    expect(unlockedAt).toBeLessThan(36);
    expect(lowest).toBeGreaterThanOrEqual(0);
  });
});

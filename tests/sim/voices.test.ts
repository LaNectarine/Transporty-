import { describe, expect, it } from 'vitest';
import type { CityData, Pt } from '../../src/city/types';
import { makeVoice, tripMinutes } from '../../src/sim/voices';
import type { Line, LineStats } from '../../src/sim/types';
import { toyCity } from './helpers';

function city(): CityData {
  return toyCity({
    cols: 25,
    rows: 1,
    labels: [{ name: 'Ouest', x: 125, y: 125 }, { name: 'Est', x: 5875, y: 125 }],
    places: [{ name: 'La Fac', x: 3125, y: 125, kind: 'campus' }],
  });
}
const line = (mode: Line['mode'], xs: number[]): Line => ({
  id: 7, name: 'Ligne 7', mode, color: '#000', stops: xs.map((x) => ({ x, y: 125 })), path: xs.map((x) => [x, 125] as Pt),
  lengthM: xs[xs.length - 1] - xs[0], vehicles: 3,
});
const stats = (over: Partial<LineStats>): LineStats => ({
  demand: 100, capacity: 200, riders: 100, saturated: false, popCaptured: 0, popAround: 0, destFactor: 1, revenue: 0, upkeep: 0, overhead: 0, parkingPop: 0, periods: { peak: { demand: 0, capacity: 0, riders: 0 }, day: { demand: 0, capacity: 0, riders: 0 }, off: { demand: 0, capacity: 0, riders: 0 } }, transferRiders: 0, ...over,
});
const first = () => 0;

describe('paroles d’habitants', () => {
  it('raconte un trajet du quartier vers un lieu connu, avec un temps crédible', () => {
    const v = makeVoice(city(), line('tram', [125, 3125]), stats({}), first)!;
    expect(v.mood).toBe('happy');
    expect(v.text).toContain('Ouest – La Fac en');
    expect(v.role).toMatch(/étudiant|doctorante/);
    expect([v.x, v.y]).toEqual([125, 125]);
    const t = tripMinutes('tram', { x: 125, y: 125 }, { x: 3125, y: 125 });
    expect(v.text).toContain(`en ${t.ride} minutes`);
    expect(t.walk).toBeGreaterThan(t.ride * 2);
    expect(v.text).toContain(`il m'en fallait ${t.walk}`);
  });

  it('se réjouit d’un simple arrêt quand la ligne ne mène à aucun lieu connu', () => {
    const v = makeVoice(city(), line('bus', [5375, 5875]), stats({}), first)!;
    expect(v.text).toMatch(/Est a enfin son arrêt de bus/);
  });

  it('signale une ligne bondée ou trop vide, sauf le jour de l’ouverture', () => {
    const l = line('bus', [125, 3125]);
    expect(makeVoice(city(), l, stats({ saturated: true }), first)!.mood).toBe('crowded');
    expect(makeVoice(city(), l, stats({ riders: 10 }), first)!.mood).toBe('quiet');
    expect(makeVoice(city(), l, stats({ saturated: true }), first, true)!.mood).toBe('happy');
  });

  it('se tait pour une ligne sans trajet', () => {
    expect(makeVoice(city(), { ...line('bus', [125]) }, undefined, first)).toBeNull();
  });
});

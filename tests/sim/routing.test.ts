import { describe, expect, it } from 'vitest';
import { BALANCE } from '../../src/sim/balance';
import { createRouter } from '../../src/sim/routing';
import { generateMontpellier } from '../../tools/placeholder/generate';
import { toyCity } from './helpers';

// Carré de 400 m : 0 (0,0) — 1 (400,0) — 2 (400,400) — 3 (0,400), une diagonale autoroutière 0–2,
// une impasse résidentielle 2 — 4 (800,400), un nœud 5 isolé relié seulement à 6.
const city = toyCity({
  roads: {
    nodes: [[0, 0], [400, 0], [400, 400], [0, 400], [800, 400], [900, 900], [950, 900]],
    edges: [
      { a: 0, b: 1, cls: 'tertiary' }, { a: 1, b: 2, cls: 'tertiary' },
      { a: 2, b: 3, cls: 'secondary' }, { a: 3, b: 0, cls: 'primary' },
      { a: 0, b: 2, cls: 'motorway' }, { a: 2, b: 4, cls: 'residential' },
      { a: 5, b: 6, cls: 'residential' },
    ],
  },
  rails: { nodes: [[0, 100], [500, 100], [1000, 100]], edges: [{ a: 0, b: 1 }, { a: 1, b: 2 }] },
});
const router = createRouter(city);

describe('tracé des lignes', () => {
  it('aimante un arrêt de bus au nœud de rue proche', () => {
    expect(router.snap('bus', [30, 25])).toEqual({ x: 0, y: 0 });
  });

  it("refuse un arrêt de bus à plus de 150 m d'une rue", () => {
    expect(router.snap('bus', [400, 800])).toBeNull();
  });

  it("fait passer le bus par les rues, jamais par l'autoroute", () => {
    const r = router.route('bus', [{ x: 0, y: 0 }, { x: 400, y: 400 }]);
    expect(r).not.toBeNull();
    expect(r!.lengthM).toBeCloseTo(800, 5);
  });

  it('refuse un tram vers un arrêt desservi seulement par une rue résidentielle', () => {
    expect(router.segment('tram', { x: 0, y: 0 }, { x: 800, y: 400 })).toBeNull();
    expect(router.snap('tram', [800, 400])).toBeNull();
  });

  it('refuse un segment vers une partie isolée du réseau', () => {
    expect(router.segment('bus', { x: 0, y: 0 }, { x: 900, y: 900 })).toBeNull();
    expect(router.route('bus', [{ x: 0, y: 0 }, { x: 400, y: 0 }, { x: 900, y: 900 }])).toBeNull();
  });

  it('trace le métro en ligne droite', () => {
    const r = router.route('metro', [{ x: 0, y: 0 }, { x: 300, y: 400 }]);
    expect(r!.path).toEqual([[0, 0], [300, 400]]);
    expect(r!.lengthM).toBeCloseTo(500, 5);
  });

  it('accepte un arrêt de métro partout dans la ville, mais pas hors des bornes', () => {
    expect(router.snap('metro', [123, 456])).toEqual({ x: 123, y: 456 });
    expect(router.snap('metro', [-50, 100])).toBeNull();
  });

  it('aimante le RER aux voies ferrées', () => {
    expect(router.snap('rer', [480, 160])).toEqual({ x: 500, y: 100 });
    expect(router.snap('rer', [480, 600])).toBeNull();
  });

  it('relie par le rail les deux gares hors carte de Montpellier', () => {
    const mtp = generateMontpellier();
    const [a, b] = mtp.offMapStations;
    const r = createRouter(mtp).route('rer', [{ x: a.x, y: a.y }, { x: b.x, y: b.y }]);
    expect(r).not.toBeNull();
    expect(r!.lengthM).toBeGreaterThan(12000);
  });
});

describe('aimant du métro', () => {
  const withPlaces = createRouter({ ...city, places: [{ name: 'Gare', x: 500, y: 0, kind: 'gare' }, { name: 'Stade', x: 800, y: 0, kind: 'stade' }] });

  it('une station posée près d’un lieu connu se place exactement dessus', () => {
    expect(withPlaces.snap('metro', [560, 90])).toEqual({ x: 500, y: 0 });
    expect(withPlaces.snap('metro', [700, 0])).toEqual({ x: 800, y: 0 });
  });

  it('plus loin, la station reste là où on la pose, et les autres modes ne sont pas concernés', () => {
    const far: [number, number] = [500, BALANCE.metroMagnetM + 30];
    expect(withPlaces.snap('metro', far)).toEqual({ x: far[0], y: far[1] });
    expect(withPlaces.snap('bus', [520, 10])).not.toEqual({ x: 500, y: 0 });
  });
});

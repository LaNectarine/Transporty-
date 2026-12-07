import { describe, expect, it } from 'vitest';
import { validateCity } from '../../src/city/load';
import { buildCity, project, schoolName, type OsmElement } from '../../tools/osm/import';

// Petit monde autour de l'origine (43.6, 3.88) : 0,001° de latitude ≈ 111 m, de longitude ≈ 80,6 m.
const ORIGIN = { lat: 43.6, lon: 3.88 };
const BBOX = { south: 43.59, west: 3.868, north: 43.61, east: 3.892 }; // ≈ 1,9 × 2,2 km
const at = (dy: number, dx: number) => ({ lat: ORIGIN.lat + dy / 111_195, lon: ORIGIN.lon + dx / 80_525 });

let nextId = 1000;
function way(tags: Record<string, string>, pts: [number, number][], nodes?: number[]): OsmElement {
  return {
    type: 'way', id: nextId++, tags,
    nodes: nodes ?? pts.map(() => nextId++),
    geometry: pts.map(([x, y]) => at(y, x)),
  };
}
const square = (cx: number, cy: number, half: number): [number, number][] => [
  [cx - half, cy - half], [cx + half, cy - half], [cx + half, cy + half], [cx - half, cy + half], [cx - half, cy - half],
];
const closed = (tags: Record<string, string>, pts: [number, number][]) => {
  const ids = pts.slice(0, -1).map(() => nextId++);
  return way(tags, pts, [...ids, ids[0]]);
};

const elements: OsmElement[] = [
  // deux rues qui se croisent au nœud 1 (origine)
  way({ highway: 'primary' }, [[-400, 0], [0, 0], [400, 0]], [10, 1, 11]),
  way({ highway: 'residential' }, [[0, -300], [0, 0], [0, 300]], [12, 1, 13]),
  way({ highway: 'tertiary_link' }, [[400, 0], [400, 200]], [11, 14]),
  way({ highway: 'footway' }, [[-400, 50], [400, 50]]),
  way({ highway: 'service' }, [[0, 300], [100, 300]], [13, 15]),
  way({ highway: 'motorway' }, [[-400, 0], [-400, -300]], [10, 16]),
  // un bout de rue isolé, à écarter
  way({ highway: 'residential' }, [[700, 700], [750, 700]]),
  // voie ferrée traversant toute la carte, et une voie de service à ignorer
  way({ railway: 'rail' }, [[-960, -200], [0, -150], [960, -100]], [20, 21, 22]),
  way({ railway: 'rail', service: 'yard' }, [[0, -150], [50, -100]], [21, 23]),
  way({ railway: 'tram' }, [[-400, 20], [400, 20]]),
  // eau et parcs
  closed({ natural: 'water' }, square(-600, 600, 60)),
  way({ waterway: 'river' }, [[-900, 900], [900, 800]]),
  way({ waterway: 'stream' }, [[-900, -900], [900, -900]]),
  closed({ leisure: 'park' }, square(500, -500, 80)),
  closed({ landuse: 'grass' }, square(300, 300, 5)), // trop petit
  // bâtiments : un immeuble dans la commune, une maison dans la commune, un commerce hors commune
  closed({ building: 'apartments', 'building:levels': '5' }, square(100, 100, 10)),
  closed({ building: 'yes' }, square(-100, 100, 10)),
  closed({ building: 'retail', height: '12 m' }, square(700, 100, 20)),
  closed({ building: 'shed' }, square(-200, -200, 2)), // minuscule, à écarter
  // limite de la commune : la moitié ouest de la carte, en deux tronçons à recoudre
  {
    type: 'relation', id: 1, tags: { boundary: 'administrative', admin_level: '8', name: 'Testville' },
    members: [
      { type: 'way', role: 'outer', geometry: [at(-1000, -900), at(-1000, 400), at(1000, 400)] },
      { type: 'way', role: 'outer', geometry: [at(-1000, -900), at(1000, -900), at(1000, 400)] },
    ],
  },
  { type: 'node', id: 2, lat: at(250, 150).lat, lon: at(250, 150).lon, tags: { place: 'suburb', name: 'Les Tests' } },
];

const OPTS = { id: 'testville', name: 'Testville', origin: ORIGIN, bbox: BBOX, population: 10_000, version: 'osm-test' };
const city = buildCity([elements], OPTS);
const sum = (a: number[]) => a.reduce((s, v) => s + v, 0);
const hasNode = (x: number, y: number) => city.roads.nodes.some(([nx, ny]) => Math.hypot(nx - x, ny - y) < 1);

describe('import OpenStreetMap', () => {
  it('projette en mètres autour de la Comédie', () => {
    const [x, y] = project(at(100, 250), ORIGIN);
    expect(x).toBeCloseTo(250, 0);
    expect(y).toBeCloseTo(100, 0);
  });

  it('produit une ville valide, non provisoire, avec ses bornes', () => {
    expect(() => validateCity(city)).not.toThrow();
    expect(city.provisional).toBe(false);
    expect(city.version).toBe('osm-test');
    expect(city.bounds.minX).toBeCloseTo(-966, -1);
    expect(city.bounds.maxY).toBeCloseTo(1112, -1);
  });

  it('relie les rues par leurs nœuds communs et classe les voies', () => {
    expect(hasNode(0, 0)).toBe(true);
    const origin = city.roads.nodes.findIndex(([x, y]) => Math.hypot(x, y) < 1);
    const around = city.roads.edges.filter((e) => e.a === origin || e.b === origin);
    expect(around.length).toBe(4);
    expect(new Set(around.map((e) => e.cls))).toEqual(new Set(['primary', 'residential']));
    expect(city.roads.edges.some((e) => e.cls === 'tertiary')).toBe(true);
    expect(city.roads.edges.some((e) => e.cls === 'motorway')).toBe(true);
  });

  it('écarte chemins piétons, voies de service et bouts de rue isolés', () => {
    expect(hasNode(-400, 50)).toBe(false);
    expect(hasNode(100, 300)).toBe(false);
    expect(hasNode(700, 700)).toBe(false);
  });

  it("ajoute des nœuds sur les longues rues pour qu'on puisse y poser des arrêts", () => {
    for (const e of city.roads.edges) {
      const [ax, ay] = city.roads.nodes[e.a];
      const [bx, by] = city.roads.nodes[e.b];
      expect(Math.hypot(ax - bx, ay - by)).toBeLessThanOrEqual(121);
    }
  });

  it('garde les voies ferrées principales et crée une gare hors carte à chaque sortie', () => {
    expect(city.rails.nodes.some(([x, y]) => Math.hypot(x - 50, y + 100) < 1)).toBe(false);
    expect(city.offMapStations.map((s) => s.name)).toEqual(['vers l’ouest', 'vers l’est']);
    expect(city.offMapStations[0].x).toBeLessThan(-900);
    expect(city.offMapStations[1].x).toBeGreaterThan(900);
  });

  it("garde plans d'eau, rivières et parcs assez grands", () => {
    expect(city.water.length).toBe(2); // le bassin et la rivière, pas le ruisseau
    expect(city.parks.length).toBe(1);
  });

  it('donne une hauteur aux bâtiments et écarte les minuscules', () => {
    expect(city.buildings.map((b) => b.h).sort((a, b) => a - b)).toEqual([9, 12, 15]);
    for (const b of city.buildings) expect(b.poly.length).toBe(4);
  });

  it('répartit la population de la commune sur ses logements, et les destinations sur les commerces', () => {
    const g = city.grid;
    const cell = (x: number, y: number) =>
      Math.floor((y - g.originY) / 250) * g.cols + Math.floor((x - g.originX) / 250);
    const inCommune = g.pop[cell(100, 100)] + (cell(-100, 100) === cell(100, 100) ? 0 : g.pop[cell(-100, 100)]);
    expect(inCommune).toBe(10_000);
    expect(g.pop[cell(700, 100)]).toBe(0);
    expect(Math.abs(sum(g.dest) - 1)).toBeLessThan(1e-9);
    expect(g.dest[cell(700, 100)]).toBeGreaterThan(0.5);
  });

  it('plafonne une commune voisine à sa population connue, et range ses lieux-dits sous son nom', () => {
    const node = (id: number, dy: number, dx: number, tags: Record<string, string>): OsmElement => ({ type: 'node', id, ...at(dy, dx), tags });
    const suburb = [
      // un grand hangar et des maisons hors de la commune, autour du village de Voisin
      closed({ building: 'yes' }, square(700, 600, 40)),
      closed({ building: 'house' }, square(700, 400, 10)),
      node(3, 300, 700, { place: 'village', name: 'Voisin', population: '300' }),
      node(4, 900, 700, { place: 'neighbourhood', name: 'Le Mas' }),
    ];
    const free = buildCity([[...elements, ...suburb.slice(0, 2)]], OPTS);
    const capped = buildCity([[...elements, ...suburb]], OPTS);
    const outside = (c: typeof city) => sum(c.grid.pop) - 10_000;
    expect(outside(free)).toBeGreaterThan(1_000);
    expect(Math.abs(outside(capped) - 300)).toBeLessThanOrEqual(2);
    expect(capped.labels.find((l) => l.name === 'Le Mas')?.in).toBe('Voisin');
    expect(capped.labels.find((l) => l.name === 'Voisin')?.in).toBeUndefined();
    expect(capped.labels.find((l) => l.name === 'Les Tests')?.in).toBeUndefined();
  });

  it('reprend les noms de quartier', () => {
    expect(city.labels).toEqual([{ name: 'Les Tests', x: expect.closeTo(150, 0), y: expect.closeTo(250, 0) }]);
  });

  it('place les lieux connus, sauf ceux hors de la carte', () => {
    expect(city.places).toBeUndefined();
    const c = buildCity([elements], {
      ...OPTS,
      places: [{ name: 'La Gare', ...at(100, 250), kind: 'gare' }, { name: 'Trop loin', ...at(0, 9000), kind: 'stade' }],
    });
    expect(c.places).toHaveLength(1);
    expect(c.places![0]).toMatchObject({ name: 'La Gare', kind: 'gare' });
    // noté à 100 m de la rue principale, le repère est ramené à 25 m d'elle
    expect(c.places![0].x).toBeCloseTo(250, 0);
    expect(c.places![0].y).toBeCloseTo(25, 0);
  });

  it('laisse en place un lieu déjà au bord d’une rue, ou sans rue alentour', () => {
    const c = buildCity([elements], {
      ...OPTS,
      places: [{ name: 'Le Kiosque', ...at(-12, 150), kind: 'loisirs' }, { name: 'Le Phare', ...at(950, -900), kind: 'loisirs' }],
    });
    expect(c.places![0]).toMatchObject({ x: 150, y: -12 });
    expect(c.places![1].x).toBeCloseTo(-900, 0);
    expect(c.places![1].y).toBeCloseTo(950, 0);
  });

  describe('réseau réel', () => {
    const transit = { name: 'TaM', network: /\btam\b/i };
    const member = (ref: number, pts: [number, number][], role = '') => ({
      type: 'way', role, ref, geometry: pts.map(([x, y]) => at(y, x)),
    });
    const route = (tags: Record<string, string>, members: ReturnType<typeof member>[]): OsmElement => ({
      type: 'relation', id: nextId++, tags: { type: 'route', ...tags }, members,
    });

    it("n'ajoute rien quand on ne le demande pas", () => {
      expect(city.transit).toBeUndefined();
    });

    it('à défaut de lignes, montre les rails du tram', () => {
      const c = buildCity([elements], { ...OPTS, transit });
      expect(c.transitName).toBe('TaM');
      expect(c.transit).toHaveLength(1);
      expect(c.transit![0]).toMatchObject({ ref: '', mode: 'tram' });
      expect(c.transit![0].paths[0]).toEqual([[-400, 20], [400, 20]]);
    });

    it('regroupe aller et retour, garde la couleur, coupe aux bornes et écarte les autres réseaux', () => {
      const c = buildCity([[
        ...elements,
        route({ route: 'tram', ref: '1', colour: '#005CA9', network: 'TaM' }, [
          member(1, [[-400, 20], [0, 20]]), member(2, [[0, 20], [400, 20]]), member(3, [[0, 20], [0, 30]], 'platform'),
        ]),
        route({ route: 'tram', ref: '1', colour: '#005CA9', network: 'TaM' }, [member(2, [[400, 20], [0, 20]]), member(1, [[0, 20], [-400, 20]])]),
        route({ route: 'bus', ref: '10', network: 'TaM' }, [member(4, [[0, 0], [500, 0], [5000, 0]])]),
        route({ route: 'bus', ref: '6', operator: 'TaM' }, [member(5, [[0, 0], [0, 300]])]),
        route({ route: 'bus', ref: '602', network: 'liO' }, [member(6, [[0, 0], [0, -300]])]),
      ]], { ...OPTS, transit });
      expect(c.transit!.map((l) => `${l.mode} ${l.ref}`)).toEqual(['tram 1', 'bus 6', 'bus 10']);
      const tram = c.transit![0];
      expect(tram.colour).toBe('#005ca9');
      expect(tram.paths).toHaveLength(2);
      const bus10 = c.transit![2];
      expect(bus10.paths).toEqual([[[0, 0], [500, 0]]]);
    });
  });
});

describe('bord de mer et lignes de bus sans numéro', () => {
  const opts = {
    id: 'ile', name: 'Île', origin: ORIGIN, bbox: BBOX, population: 1000, version: 't',
    transit: { name: 'Régie', network: /régie/i, ref: (t: Record<string, string>) => /^([A-Z]\d+)\b/.exec(t.name ?? '')?.[1] },
  };
  // la côte court du sud au nord à x = 300 : la terre est à gauche du trait, donc à l'ouest
  const coast = way({ natural: 'coastline' }, [[300, -1200], [300, 1200]]);
  // une île carrée au large, tracée dans le sens inverse des aiguilles d'une montre (terre à gauche)
  const island = closed({ natural: 'coastline' }, [[600, -100], [800, -100], [800, 100], [600, 100], [600, -100]]);
  const road = way({ highway: 'primary' }, [[-400, 0], [0, 0], [250, 0]], [10, 1, 11]);
  const route = (name: string, colour?: string): OsmElement => ({
    type: 'relation', id: nextId++, tags: { type: 'route', route: 'bus', name, network: 'Régie', ...(colour ? { colour } : {}) },
    members: [
      { type: 'way', role: '', ref: 5000, geometry: [at(0, -400), at(0, 250)] },
      { type: 'node', role: 'stop', ref: 6000, ...at(0, -400) },
      { type: 'node', role: 'stop_exit_only', ref: 6001, ...at(0, 200) },
    ],
  });
  const city = buildCity([[coast, island, road, route('L3 - Régie', 'orange'), route('N1 - Régie'), route('Sans numéro')]], opts);
  const inSea = (x: number, y: number) =>
    city.water.some((r) => r.length === 4 && x >= r[0][0] && x <= r[1][0] && y >= r[0][1] && y <= r[2][1]);

  it('remplit la mer du bon côté du trait de côte, île comprise', () => {
    expect(inSea(600, 500)).toBe(true);
    expect(inSea(-500, 500)).toBe(false);
    expect(inSea(0, 0)).toBe(false);
    expect(inSea(700, 0)).toBe(false);
    expect(inSea(500, 0)).toBe(true);
    expect(inSea(900, 0)).toBe(true);
  });

  it('lit le numéro dans le nom, traduit les couleurs nommées et prend les arrêts dans les lignes', () => {
    expect(city.transit!.map((l) => l.ref)).toEqual(['L3', 'N1']);
    expect(city.transit![0].colour).toBe('#e8943a');
    expect(city.transit![1].colour).toMatch(/^#[0-9a-f]{6}$/);
    expect(city.transitStops).toHaveLength(2);
    expect(city.offMapStations).toEqual([]);
  });

  it('ramène sur la terre ferme un lieu noté dans l’eau', () => {
    const c = buildCity([[coast, island, road]], {
      ...opts, transit: undefined,
      places: [{ name: 'La Plage', ...at(900, 420), kind: 'loisirs' }, { name: 'La Mairie', ...at(0, -200), kind: 'mairie' }],
    });
    const [beach, hall] = c.places!;
    expect(beach.x).toBeLessThan(300);
    expect(beach.x).toBeGreaterThan(200);
    expect(beach.y).toBeCloseTo(900, -2);
    expect(hall.x).toBeCloseTo(-200, 0);
  });

  it('donne à une plage son attrait et ses estivants, faute de bâtiments', () => {
    const plain = buildCity([elements], { ...OPTS, places: [{ name: 'La Plage', ...at(-600, 600), kind: 'plage' }] });
    const c = buildCity([elements], { ...OPTS, places: [{ name: 'La Plage', ...at(-600, 600), kind: 'plage', dest: 0.25, visitors: 2_000 }] });
    const beach = c.places![0];
    expect(beach).toEqual({ name: 'La Plage', x: beach.x, y: beach.y, kind: 'plage' });
    const g = c.grid;
    const cell = Math.floor((beach.y - g.originY) / g.cell) * g.cols + Math.floor((beach.x - g.originX) / g.cell);
    expect(g.pop[cell] - plain.grid.pop[cell]).toBe(2_000);
    expect(g.dest[cell] - plain.grid.dest[cell] / 1.25).toBeCloseTo(0.2, 6);
    expect(sum(g.dest)).toBeCloseTo(1, 9);
  });

  it('une ville sans trait de côte n’a pas de mer', () => {
    expect(buildCity([[road]], opts).water).toEqual([]);
  });
});

describe('collèges et lycées', () => {
  it('range les noms d’établissement', () => {
    expect(schoolName('Lycée polyvalent privé Jean Mermoz')).toBe('Lycée Jean Mermoz');
    expect(schoolName('Collège De Magenta')).toBe('Collège de Magenta');
    expect(schoolName('Section SEGPA')).toBe('');
    expect(schoolName('École maternelle')).toBe('');
  });

  it('en fait des lieux, lycées d’abord, sans doublon pour un même établissement', () => {
    const school = (name: string, y: number, x: number): OsmElement => ({ type: 'node', id: nextId++, ...at(y, x), tags: { amenity: 'school', name } });
    const c = buildCity([[...elements,
      school('Collège Voltaire', 300, 300),
      school('Lycée général et technologique Clemenceau', -300, 200),
      school('Lycée professionnel Clemenceau', -310, 260),
      school('École primaire', 0, 0),
      school('Lycée Trop Loin', 0, 9000),
      // un bâtiment scolaire reste un bâtiment : seul le relevé des établissements (sans tracé) donne les repères
      closed({ building: 'school', amenity: 'school', name: 'Lycée Bâti' }, square(-300, -300, 15)),
    ]], OPTS);
    expect(c.places!.map((p) => [p.name, p.kind])).toEqual([['Lycée Clemenceau', 'ecole'], ['Collège Voltaire', 'ecole']]);
    // le collège, noté à l'écart, est ramené au bout de la rue la plus proche
    expect(Math.hypot(c.places![1].x - 400, c.places![1].y - 200)).toBeCloseTo(25, 0);
    expect(c.buildings).toHaveLength(city.buildings.length + 1);
  });
});

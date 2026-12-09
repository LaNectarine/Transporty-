import * as THREE from 'three';
import type { CityData, Pt, RoadClass } from '../city/types';

export const PALETTE = {
  background: 0xe7ebe9,
  ground: 0xf4efe5,
  water: 0x93cde6,
  park: 0xb4dba6,
  rail: 0x8a93a8,
  road: 0xfaf8f3,
  roadMajor: 0xffffff,
  motorway: 0xffd98a,
};

// murs clairs, toits de tuiles : la ville du Midi vue d'en haut
const WALL_TINTS = [0xffffff, 0xfbf6ee, 0xf7efe2, 0xfdf9f3, 0xf4ede3, 0xfaf3ea];
const ROOF_TINTS = [0xecb9a0, 0xe8ad93, 0xf1c8b1, 0xe4a58b, 0xf4d6c3, 0xefebe4, 0xe3e0da, 0xf4e1d3];

export const ROAD_WIDTH: Record<RoadClass, number> = {
  residential: 7,
  tertiary: 10,
  secondary: 13,
  primary: 16,
  motorway: 22,
};

/** Coordonnées ville (x est, y nord) → monde 3D (X, hauteur, −Z). */
export function toWorld(p: Pt, height = 0): THREE.Vector3 {
  return new THREE.Vector3(p[0], height, -p[1]);
}

/** Remet un triangle dans le sens antihoraire vu du dessus (face visible vers le haut). */
function ccw(poly: Pt[], [a, b, c]: number[]): number[] {
  const cross =
    (poly[b][0] - poly[a][0]) * (poly[c][1] - poly[a][1]) - (poly[b][1] - poly[a][1]) * (poly[c][0] - poly[a][0]);
  return cross >= 0 ? [a, b, c] : [a, c, b];
}

function flatPolygons(polys: Pt[][], color: number, y: number, order: number): THREE.Mesh {
  const positions: number[] = [];
  for (const poly of polys) {
    const contour = poly.map(([x, yy]) => new THREE.Vector2(x, yy));
    for (const tri of THREE.ShapeUtils.triangulateShape(contour, [])) {
      for (const i of ccw(poly, tri)) positions.push(poly[i][0], y, -poly[i][1]);
    }
  }
  return flatMesh(positions, undefined, color, order);
}

function flatMesh(positions: number[], colors: number[] | undefined, color: number, order: number): THREE.Mesh {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  if (colors) geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({
    color: colors ? 0xffffff : color,
    vertexColors: !!colors,
    roughness: 1,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  mesh.renderOrder = order;
  return mesh;
}

/** Ajoute un ruban plat (deux triangles par segment) le long d'une polyligne. */
export function pushRibbon(positions: number[], pts: Pt[], width: number, y: number): void {
  const h = width / 2;
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, ay] = pts[i];
    const [bx, by] = pts[i + 1];
    const len = Math.hypot(bx - ax, by - ay);
    if (len === 0) continue;
    const nx = (-(by - ay) / len) * h;
    const ny = ((bx - ax) / len) * h;
    // on déborde d'une demi-largeur pour fermer les angles
    const ex = ((bx - ax) / len) * h * 0.5;
    const ey = ((by - ay) / len) * h * 0.5;
    const p = [
      [ax - ex + nx, ay - ey + ny], [ax - ex - nx, ay - ey - ny],
      [bx + ex - nx, by + ey - ny], [bx + ex + nx, by + ey + ny],
    ];
    for (const k of [1, 2, 3, 1, 3, 0]) positions.push(p[k][0], y, -p[k][1]);
  }
}

function roads(city: CityData): THREE.Mesh {
  const positions: number[] = [];
  const colors: number[] = [];
  const order: RoadClass[] = ['residential', 'tertiary', 'secondary', 'primary', 'motorway'];
  const c = new THREE.Color();
  for (const cls of order) {
    c.set(cls === 'motorway' ? PALETTE.motorway : cls === 'residential' ? PALETTE.road : PALETTE.roadMajor);
    for (const e of city.roads.edges) {
      if ((e.cls ?? 'residential') !== cls) continue;
      const before = positions.length;
      pushRibbon(positions, [city.roads.nodes[e.a], city.roads.nodes[e.b]], ROAD_WIDTH[cls], 0.3);
      for (let i = before; i < positions.length; i += 3) colors.push(c.r, c.g, c.b);
    }
  }
  return flatMesh(positions, colors, 0, 3);
}

function rails(city: CityData): THREE.Mesh {
  const positions: number[] = [];
  for (const e of city.rails.edges) {
    pushRibbon(positions, [city.rails.nodes[e.a], city.rails.nodes[e.b]], 9, 0.3);
  }
  return flatMesh(positions, undefined, PALETTE.rail, 4);
}

function buildings(city: CityData): THREE.Mesh {
  const positions: number[] = [];
  const normals: number[] = [];
  const colors: number[] = [];
  const wall = new THREE.Color();
  const roof = new THREE.Color();
  // pour chaque sommet : la cellule de son bâtiment, afin de le rehausser quand le quartier grandit
  const cells: number[] = [];
  const g = city.grid;
  city.buildings.forEach((b, index) => {
    const col = Math.floor((b.poly[0][0] - g.originX) / g.cell);
    const row = Math.floor((b.poly[0][1] - g.originY) / g.cell);
    const cell = col >= 0 && col < g.cols && row >= 0 && row < g.rows ? row * g.cols + col : -1;
    const from = positions.length / 3;
    wall.set(WALL_TINTS[(index * 7) % WALL_TINTS.length]);
    roof.set(ROOF_TINTS[(index * 5) % ROOF_TINTS.length]);
    const n = b.poly.length;
    // sens de parcours, pour orienter les normales vers l'extérieur
    let area = 0;
    for (let i = 0; i < n; i++) {
      const [x1, y1] = b.poly[i];
      const [x2, y2] = b.poly[(i + 1) % n];
      area += x1 * y2 - x2 * y1;
    }
    const sign = area > 0 ? 1 : -1;
    for (let i = 0; i < n; i++) {
      const [x1, y1] = b.poly[i];
      const [x2, y2] = b.poly[(i + 1) % n];
      const len = Math.hypot(x2 - x1, y2 - y1) || 1;
      const nx = ((y2 - y1) / len) * sign;
      const nz = ((x2 - x1) / len) * sign;
      const quad = sign > 0
        ? [[x1, 0, y1], [x2, 0, y2], [x2, b.h, y2], [x1, 0, y1], [x2, b.h, y2], [x1, b.h, y1]]
        : [[x1, 0, y1], [x2, b.h, y2], [x2, 0, y2], [x1, 0, y1], [x1, b.h, y1], [x2, b.h, y2]];
      for (const [x, h, y] of quad) {
        positions.push(x, h, -y);
        normals.push(nx, 0, nz);
        colors.push(wall.r, wall.g, wall.b);
      }
    }
    const contour = b.poly.map(([x, y]) => new THREE.Vector2(x, y));
    for (const tri of THREE.ShapeUtils.triangulateShape(contour, [])) {
      for (const i of ccw(b.poly, tri)) {
        positions.push(b.poly[i][0], b.h, -b.poly[i][1]);
        normals.push(0, 1, 0);
        colors.push(roof.r, roof.g, roof.b);
      }
    }
    for (let v = from; v < positions.length / 3; v++) cells.push(cell);
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 });
  litWindows(mat);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.renderOrder = 10;
  mesh.userData.cells = Int32Array.from(cells);
  mesh.userData.baseY = Float32Array.from(positions.filter((_, i) => i % 3 === 1));
  return mesh;
}

/**
 * Fenêtres éclairées la nuit : un quadrillage dessiné sur les murs par le shader, dont une partie
 * des cases s'allume selon `material.userData.night.value` (0 = jour, 1 = nuit).
 */
function litWindows(mat: THREE.MeshStandardMaterial): void {
  const night = { value: 0 };
  mat.userData.night = night;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uNight = night;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWinPos;\nvarying vec3 vWinNormal;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWinPos = position;\nvWinNormal = normal;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uNight;\nvarying vec3 vWinPos;\nvarying vec3 vWinNormal;')
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        if (uNight > 0.001 && abs(vWinNormal.y) < 0.5) {
          // position le long du mur et hauteur, en cases de 4 m sur 3,2 m
          vec2 uv = vec2(vWinPos.x * -vWinNormal.z + vWinPos.z * vWinNormal.x, vWinPos.y) / vec2(4.0, 3.2);
          vec2 cell = floor(uv);
          vec2 f = fract(uv);
          float pane = step(0.22, f.x) * step(f.x, 0.78) * step(0.28, f.y) * step(f.y, 0.82);
          float lit = step(0.55, fract(sin(dot(cell, vec2(12.9898, 78.233))) * 43758.5453));
          // de loin, les fenêtres se fondent en une lueur moyenne au lieu de scintiller
          float detail = clamp(1.0 - max(fwidth(uv.x), fwidth(uv.y)) * 1.6, 0.0, 1.0);
          totalEmissiveRadiance += vec3(1.0, 0.74, 0.42) * mix(0.2, pane * lit, detail) * uNight * 1.1;
        }`,
      );
  };
}

const TREE_TINTS = [0x8fca8a, 0x7fbf80, 0xa2d49a, 0x96cc8c, 0x88c492, 0xa9d7a0];
const MAX_TREES = 22_000;

function inside(poly: Pt[], x: number, y: number): boolean {
  let hit = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit;
  }
  return hit;
}

/** Des arbres en boule dans les parcs : toujours aux mêmes endroits, et jamais trop nombreux. */
function trees(city: CityData): THREE.InstancedMesh | null {
  const boxes = city.parks.map((poly) => {
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity, twice = 0;
    poly.forEach(([x, y], i) => {
      const [nx, ny] = poly[(i + 1) % poly.length];
      twice += x * ny - nx * y;
      minX = Math.min(minX, x); maxX = Math.max(maxX, x);
      minY = Math.min(minY, y); maxY = Math.max(maxY, y);
    });
    const area = Math.abs(twice) / 2;
    // les squares de quartier sont bien plantés, les grands espaces plus clairsemés
    return { poly, minX, minY, w: maxX - minX, h: maxY - minY, area, want: area / (area < 60_000 ? 420 : 1500) };
  });
  const wanted = boxes.reduce((a, b) => a + b.want, 0);
  if (wanted <= 0) return null;
  const keep = Math.min(1, MAX_TREES / wanted);
  let seed = 20260712;
  const rnd = () => {
    seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff;
    return seed / 0x7fffffff;
  };
  const spots: { x: number; y: number; r: number; tint: number }[] = [];
  for (const b of boxes) {
    // on tire dans la boîte englobante : il faut d'autant plus d'essais que le parc la remplit mal
    const tries = Math.round((b.want * keep * (b.w * b.h)) / Math.max(b.area, 1));
    for (let i = 0; i < tries; i++) {
      const x = b.minX + rnd() * b.w;
      const y = b.minY + rnd() * b.h;
      const r = (b.area < 60_000 ? 4.5 : 6) + rnd() * 4.5;
      const tint = Math.floor(rnd() * TREE_TINTS.length);
      if (inside(b.poly, x, y)) spots.push({ x, y, r, tint });
    }
  }
  if (spots.length === 0) return null;
  const mesh = new THREE.InstancedMesh(
    new THREE.IcosahedronGeometry(1, 0),
    new THREE.MeshStandardMaterial({ roughness: 1, flatShading: true }),
    spots.length,
  );
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const c = new THREE.Color();
  spots.forEach((s, i) => {
    q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, s.r * 7);
    m.compose(new THREE.Vector3(s.x, s.r * 0.95, -s.y), q, new THREE.Vector3(s.r, s.r * 1.15, s.r));
    mesh.setMatrixAt(i, m);
    mesh.setColorAt(i, c.set(TREE_TINTS[s.tint]));
  });
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/** L'eau miroite doucement : de larges reflets clairs qui dérivent, pilotés par `userData.time`. */
function shimmer(mat: THREE.MeshStandardMaterial): void {
  const time = { value: 0 };
  mat.userData.time = time;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = time;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vWater;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWater = position.xz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uTime;\nvarying vec2 vWater;')
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        float w1 = sin(vWater.x * 0.021 + vWater.y * 0.009 + uTime * 0.55);
        float w2 = sin(vWater.y * 0.027 - vWater.x * 0.006 - uTime * 0.4);
        float glint = smoothstep(0.55, 1.0, w1 * w2 * 0.5 + 0.5);
        // de loin, les reflets se fondent au lieu de dessiner une trame
        float calm = clamp(1.0 - max(fwidth(vWater.x), fwidth(vWater.y)) * 0.08, 0.0, 1.0);
        diffuseColor.rgb += (vec3(0.07, 0.065, 0.05) * glint + vec3(0.02) * w1) * calm;`,
      );
  };
}

export interface CityMesh {
  group: THREE.Group;
  buildings: THREE.Mesh;
  /** à appeler à chaque image avec l'heure en secondes, pour faire vivre l'eau */
  tick(seconds: number): void;
  /** 0 = jour, 1 = nuit : les rues s'éclairent d'une lueur de réverbères */
  setNight(night: number): void;
}

export function createCityMesh(city: CityData): CityMesh {
  const group = new THREE.Group();
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(80000, 80000),
    new THREE.MeshStandardMaterial({ color: PALETTE.ground, roughness: 1 }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  ground.renderOrder = 0;
  group.add(ground);
  group.add(flatPolygons(city.parks, PALETTE.park, 0.3, 1));
  const water = flatPolygons(city.water, PALETTE.water, 0.3, 2);
  const waterMat = water.material as THREE.MeshStandardMaterial;
  shimmer(waterMat);
  group.add(water);
  const streets = roads(city);
  const streetMat = streets.material as THREE.MeshStandardMaterial;
  streetMat.emissive = new THREE.Color(0xffc27a);
  streetMat.emissiveIntensity = 0;
  group.add(streets);
  group.add(rails(city));
  const b = buildings(city);
  group.add(b);
  const t = trees(city);
  if (t) group.add(t);
  return {
    group,
    buildings: b,
    tick: (seconds) => { waterMat.userData.time.value = seconds; },
    setNight: (night) => { streetMat.emissiveIntensity = night * 0.36; },
  };
}

/**
 * Rehausse les immeubles des quartiers qui ont grandi : `rise[cellule]` est le facteur appliqué
 * à leur hauteur d'origine (1 = inchangé).
 */
export function raiseBuildings(mesh: THREE.Mesh, rise: ArrayLike<number>): void {
  const cells = mesh.userData.cells as Int32Array;
  const baseY = mesh.userData.baseY as Float32Array;
  const pos = mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
  const arr = pos.array as Float32Array;
  for (let v = 0; v < cells.length; v++) {
    const c = cells[v];
    arr[v * 3 + 1] = baseY[v] * (c >= 0 ? (rise[c] ?? 1) : 1);
  }
  pos.needsUpdate = true;
}

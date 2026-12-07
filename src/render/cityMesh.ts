import * as THREE from 'three';
import type { CityData, Pt, RoadClass } from '../city/types';

export const PALETTE = {
  background: 0xdfe7ee,
  ground: 0xf0ece2,
  water: 0x7fc4e6,
  park: 0xa8d79b,
  rail: 0x8a93a8,
  road: 0xfaf8f3,
  roadMajor: 0xffffff,
  motorway: 0xffd98a,
};

// murs clairs, toits de tuiles : la ville du Midi vue d'en haut
const WALL_TINTS = [0xffffff, 0xfbf6ee, 0xf7efe2, 0xfdf9f3, 0xf4ede3, 0xfaf3ea];
const ROOF_TINTS = [0xeab195, 0xe4a388, 0xf0c2a8, 0xdf9a7e, 0xf3d0bb, 0xece8e1, 0xdedbd5, 0xf2ddcd];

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

export interface CityMesh {
  group: THREE.Group;
  buildings: THREE.Mesh;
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
  group.add(flatPolygons(city.water, PALETTE.water, 0.3, 2));
  group.add(roads(city));
  group.add(rails(city));
  const b = buildings(city);
  group.add(b);
  return { group, buildings: b };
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

import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { Pt } from '../city/types';
import type { Game } from '../sim/game';
import type { Line, Mode, Stop } from '../sim/types';
import { pushRibbon } from './cityMesh';
import { groundPoint } from './picking';
import type { View } from './scene';

import { densityFactor } from '../ui/lineGroups';

const WIDTH: Record<Mode, number> = { bus: 8, boat: 9, tram: 11, metro: 13, rer: 16 };
/** Les modes lourds se dessinent par-dessus les bus ; la ligne choisie par-dessus tout. */
const ORDER: Record<Mode, number> = { bus: 30, boat: 35, tram: 40, metro: 50, rer: 60 };
const ORDER_SELECTED = 80;
/** Opacité des autres lignes quand l'une d'elles est choisie. */
const DIMMED = 0.28;
const VEHICLE: Record<Mode, { len: number; w: number; h: number; kmh: number }> = {
  bus: { len: 13, w: 4.2, h: 4, kmh: 18 },
  boat: { len: 22, w: 7, h: 4.4, kmh: 25 },
  tram: { len: 30, w: 4.4, h: 4.2, kmh: 22 },
  metro: { len: 40, w: 4.6, h: 4.2, kmh: 35 },
  rer: { len: 60, w: 5, h: 4.6, kmh: 60 },
};
export const MODE_COLOR: Record<Mode, string> = { bus: '#e5484d', boat: '#0f9bb3', tram: '#1f9d6b', metro: '#8e4ec6', rer: '#3358d4' };
/** Les véhicules roulent bien plus vite qu'en vrai, pour que la ville paraisse vivante. */
const VISUAL_SPEED = 9;

function overlayMaterial(color: THREE.ColorRepresentation, opacity = 1): THREE.MeshBasicMaterial {
  // toujours « transparent » : tous les tracés passent ainsi dans la même passe, triée par renderOrder
  return new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthTest: false, depthWrite: false });
}

/** Ruban plein, ou en pointillés pour le métro. */
function lineGeometry(path: Pt[], width: number, dashed: boolean): THREE.BufferGeometry {
  const positions: number[] = [];
  if (!dashed) {
    pushRibbon(positions, path, width, 1.2);
  } else {
    const on = width * 3;
    const off = width * 1.6;
    for (let i = 0; i < path.length - 1; i++) {
      const [ax, ay] = path[i];
      const [bx, by] = path[i + 1];
      const len = Math.hypot(bx - ax, by - ay);
      for (let t = 0; t < len; t += on + off) {
        const t2 = Math.min(len, t + on);
        pushRibbon(
          positions,
          [[ax + ((bx - ax) * t) / len, ay + ((by - ay) * t) / len], [ax + ((bx - ax) * t2) / len, ay + ((by - ay) * t2) / len]],
          width,
          1.2,
        );
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  return geo;
}

function discs(stops: Stop[], radius: number, y: number): THREE.BufferGeometry {
  const positions: number[] = [];
  const n = 20;
  for (const s of stops) {
    for (let i = 0; i < n; i++) {
      const a1 = (i / n) * Math.PI * 2;
      const a2 = ((i + 1) / n) * Math.PI * 2;
      positions.push(s.x, y, -s.y);
      positions.push(s.x + Math.cos(a1) * radius, y, -(s.y + Math.sin(a1) * radius));
      positions.push(s.x + Math.cos(a2) * radius, y, -(s.y + Math.sin(a2) * radius));
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  return geo;
}

interface Track {
  path: Pt[];
  cum: number[];
  length: number;
  loop: boolean;
}

function track(line: Line): Track {
  const cum = [0];
  for (let i = 1; i < line.path.length; i++) {
    cum.push(cum[i - 1] + Math.hypot(line.path[i][0] - line.path[i - 1][0], line.path[i][1] - line.path[i - 1][1]));
  }
  const first = line.stops[0];
  const last = line.stops[line.stops.length - 1];
  return { path: line.path, cum, length: cum[cum.length - 1], loop: Math.hypot(first.x - last.x, first.y - last.y) < 30 };
}

/** Position et cap à la distance `s` le long du tracé. */
function sample(t: Track, s: number): { x: number; y: number; angle: number } {
  let lo = 0;
  let hi = t.cum.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (t.cum[mid] <= s) lo = mid;
    else hi = mid;
  }
  const seg = t.cum[hi] - t.cum[lo] || 1;
  const f = (s - t.cum[lo]) / seg;
  const [ax, ay] = t.path[lo];
  const [bx, by] = t.path[hi];
  return { x: ax + (bx - ax) * f, y: ay + (by - ay) * f, angle: Math.atan2(by - ay, bx - ax) };
}

interface LineVisual {
  key: string;
  group: THREE.Group;
  track: Track;
  vehicles: THREE.Mesh[];
  mode: Mode;
}

export interface LinesView {
  setDraft(mode: Mode | null, stops: Stop[], path: Pt[] | null, hover?: Stop | null): void;
  setSelected(lineId: number | null): void;
  /** Masque sur la carte les lignes des modes donnés (elles continuent de rouler). */
  setHidden(modes: ReadonlySet<Mode>): void;
  pickLine(clientX: number, clientY: number): number | null;
  /** Véhicule sous le curseur, s'il y en a un. */
  pickVehicle(clientX: number, clientY: number): { lineId: number; index: number } | null;
  /** Position et cap d'un véhicule à cet instant ; null si la ligne ou le véhicule n'existe plus. */
  vehiclePose(lineId: number, index: number): { x: number; y: number; angle: number } | null;
  vehicleCount(lineId: number): number;
}

export function createLinesView(view: View, game: Game): LinesView {
  const root = new THREE.Group();
  const draftGroup = new THREE.Group();
  view.scene.add(root, draftGroup);
  const visuals = new Map<number, LineVisual>();
  let selected: number | null = null;
  let hidden: ReadonlySet<Mode> = new Set();
  let scale = 1;
  let clock = 0;
  let draft: { mode: Mode; stops: Stop[]; path: Pt[] | null; hover: Stop | null } | null = null;

  const dispose = (group: THREE.Group) => {
    group.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.geometry.dispose();
        (o.material as THREE.Material).dispose();
      }
    });
    group.removeFromParent();
  };

  const add = (group: THREE.Group, geo: THREE.BufferGeometry, mat: THREE.Material, order: number) => {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.renderOrder = order;
    mesh.frustumCulled = false;
    group.add(mesh);
    return mesh;
  };

  const build = (line: Line): LineVisual => {
    const group = new THREE.Group();
    const isSelected = line.id === selected;
    // la ligne choisie s'épaissit pour ressortir du réseau estompé
    const w = WIDTH[line.mode] * scale * (isSelected ? 1.5 : 1);
    const alpha = selected !== null && !isSelected ? DIMMED : 1;
    const order = isSelected ? ORDER_SELECTED : ORDER[line.mode];
    if (isSelected) add(group, lineGeometry(line.path, w * 1.7, false), overlayMaterial(0xffffff, 0.95), order);
    add(group, lineGeometry(line.path, w, line.mode === 'metro' || line.mode === 'boat'), overlayMaterial(line.color, alpha), order + 1);
    add(group, discs(line.stops, w * 0.95, 1.4), overlayMaterial(line.color, alpha), order + 2);
    add(group, discs(line.stops, w * 0.55, 1.5), overlayMaterial(0xfffdf8, alpha), order + 3);
    const v = VEHICLE[line.mode];
    const vehicles: THREE.Mesh[] = [];
    for (let i = 0; i < line.vehicles; i++) {
      const body = new THREE.Mesh(
        // des véhicules longs se voient sur la carte
        new RoundedBoxGeometry(v.len * (line.upgrades?.includes('long') ? 1.45 : 1), v.h, v.w, 3, 1.4),
        new THREE.MeshStandardMaterial({
          color: 0xfffdf8, emissive: line.color, emissiveIntensity: 0.3, roughness: 0.6, depthTest: false, transparent: true, opacity: alpha,
        }),
      );
      body.renderOrder = order + 4;
      // une livrée : toit à la couleur de la ligne, bordé du blanc de la caisse
      const len = v.len * (line.upgrades?.includes('long') ? 1.45 : 1);
      const roof = new THREE.Mesh(
        new RoundedBoxGeometry(len * 0.8, 0.4, v.w * 0.62, 2, 0.2),
        new THREE.MeshBasicMaterial({ color: line.color, depthTest: false, transparent: true, opacity: alpha }),
      );
      roof.position.y = v.h / 2;
      roof.renderOrder = order + 5;
      body.add(roof);
      group.add(body);
      vehicles.push(body);
    }
    root.add(group);
    return { key: '', group, track: track(line), vehicles, mode: line.mode };
  };

  const keyOf = (l: Line) =>
    `${l.color}|${l.path.length}|${l.lengthM}|${l.vehicles}|${l.upgrades?.includes('long') ? 'L' : ''}|${l.stops.length}|${selected === null ? '' : l.id === selected}|${scale}`;

  const sync = () => {
    const alive = new Set<number>();
    for (const line of game.state.lines) {
      alive.add(line.id);
      const key = keyOf(line);
      const old = visuals.get(line.id);
      if (old) old.group.visible = !hidden.has(line.mode);
      if (old?.key === key) continue;
      if (old) dispose(old.group);
      const visual = build(line);
      visual.key = key;
      visual.group.visible = !hidden.has(line.mode);
      visuals.set(line.id, visual);
    }
    for (const [id, visual] of visuals) {
      if (!alive.has(id)) {
        dispose(visual.group);
        visuals.delete(id);
      }
    }
  };

  const renderDraft = () => {
    dispose(draftGroup);
    view.scene.add(draftGroup);
    while (draftGroup.children.length) draftGroup.remove(draftGroup.children[0]);
    if (!draft) return;
    const color = MODE_COLOR[draft.mode];
    const w = WIDTH[draft.mode] * scale;
    if (draft.path && draft.path.length > 1) {
      add(draftGroup, lineGeometry(draft.path, w, draft.mode === 'metro' || draft.mode === 'boat'), overlayMaterial(color, 0.75), 90);
    }
    add(draftGroup, discs(draft.stops, w * 0.95, 1.6), overlayMaterial(color), 91);
    add(draftGroup, discs(draft.stops, w * 0.55, 1.7), overlayMaterial(0xfffdf8), 92);
    if (draft.hover) add(draftGroup, discs([draft.hover], w * 0.95, 1.6), overlayMaterial(color, 0.5), 91);
  };

  game.on((e) => {
    if (e.type === 'changed') sync();
  });
  sync();

  view.onFrame((dt) => {
    // l'épaisseur des lignes suit le zoom pour rester lisible de loin
    // …et s'affine quand le réseau devient dense, pour que les lignes ne se recouvrent pas
    const wanted = Math.min(5.5, Math.max(1, view.rig.distance() / 1500)) * densityFactor(game.state.lines.length);
    if (Math.abs(wanted - scale) / scale > 0.12) {
      scale = wanted;
      sync();
      renderDraft();
    }
    clock += dt * game.state.speed;
    const vScale = Math.min(7, Math.max(1.2, scale * 1.5));
    for (const visual of visuals.values()) {
      const t = visual.track;
      if (t.length <= 0) continue;
      const speed = (VEHICLE[visual.mode].kmh / 3.6) * VISUAL_SPEED;
      const period = t.loop ? t.length : t.length * 2;
      visual.vehicles.forEach((mesh, i) => {
        let s = (clock * speed + (i / visual.vehicles.length) * period) % period;
        let back = false;
        if (!t.loop && s > t.length) {
          s = period - s;
          back = true;
        }
        const p = sample(t, s);
        mesh.position.set(p.x, 3.2 * vScale, -p.y);
        mesh.rotation.y = p.angle + (back ? Math.PI : 0);
        mesh.userData.heading = p.angle + (back ? Math.PI : 0);
        mesh.scale.setScalar(vScale);
      });
    }
  });

  return {
    setDraft(mode, stops, path, hover = null) {
      draft = mode ? { mode, stops, path, hover } : null;
      renderDraft();
    },
    setHidden(modes) {
      hidden = modes;
      sync();
    },
    setSelected(lineId) {
      selected = lineId;
      sync();
    },
    vehicleCount: (lineId) => visuals.get(lineId)?.vehicles.length ?? 0,
    vehiclePose(lineId, index) {
      const mesh = visuals.get(lineId)?.vehicles[index];
      if (!mesh) return null;
      return { x: mesh.position.x, y: -mesh.position.z, angle: (mesh.userData.heading as number) ?? 0 };
    },
    pickVehicle(clientX, clientY) {
      const p = groundPoint(view, clientX, clientY);
      if (!p) return null;
      let best: { lineId: number; index: number } | null = null;
      let bestD = Math.max(28, view.rig.distance() * 0.012);
      for (const [lineId, visual] of visuals) {
        if (hidden.has(visual.mode)) continue;
        visual.vehicles.forEach((mesh, index) => {
          const d = Math.hypot(mesh.position.x - p[0], -mesh.position.z - p[1]);
          if (d < bestD) {
            bestD = d;
            best = { lineId, index };
          }
        });
      }
      return best;
    },
    pickLine(clientX, clientY) {
      const p = groundPoint(view, clientX, clientY);
      if (!p) return null;
      let best: number | null = null;
      let bestD = Math.max(30, view.rig.distance() * 0.014);
      for (const line of game.state.lines) {
        if (hidden.has(line.mode)) continue;
        for (let i = 0; i < line.path.length - 1; i++) {
          const [ax, ay] = line.path[i];
          const [bx, by] = line.path[i + 1];
          const len2 = (bx - ax) ** 2 + (by - ay) ** 2 || 1;
          const t = Math.min(1, Math.max(0, ((p[0] - ax) * (bx - ax) + (p[1] - ay) * (by - ay)) / len2));
          const d = Math.hypot(p[0] - (ax + (bx - ax) * t), p[1] - (ay + (by - ay) * t));
          if (d < bestD) {
            bestD = d;
            best = line.id;
          }
        }
      }
      return best;
    },
  };
}

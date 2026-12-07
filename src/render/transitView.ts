import * as THREE from 'three';
import type { CityData } from '../city/types';
import { pushRibbon } from './cityMesh';
import type { View } from './scene';

const WIDTH = { tram: 16, bus: 7 } as const;

/** Calque du réseau réel de la ville : visible à la demande, sous les lignes du joueur. */
export function createTransitView(
  view: View,
  city: CityData,
): { set(on: boolean): void; visible(): boolean; highlight(index: number | null): void } {
  const positions: number[] = [];
  const colors: number[] = [];
  const c = new THREE.Color();
  // les bus d'abord : les trams, plus larges, se dessinent par-dessus
  const lines = [...(city.transit ?? [])].sort((a, b) => (a.mode === b.mode ? 0 : a.mode === 'bus' ? -1 : 1));
  for (const line of lines) {
    c.set(line.colour);
    for (const path of line.paths) {
      const before = positions.length;
      pushRibbon(positions, path, WIDTH[line.mode], 1.2);
      for (let i = before; i < positions.length; i += 3) colors.push(c.r, c.g, c.b);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  const mesh = new THREE.Mesh(
    geometry,
    new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.8, depthTest: false, depthWrite: false }),
  );
  mesh.renderOrder = 8;
  mesh.visible = false;
  view.scene.add(mesh);
  // la ligne pointée dans la légende : redessinée par-dessus, plus large, le reste s'efface
  let focus: THREE.Mesh | null = null;
  const highlight = (index: number | null) => {
    if (focus) {
      focus.geometry.dispose();
      (focus.material as THREE.Material).dispose();
      focus.removeFromParent();
      focus = null;
    }
    const line = index === null ? undefined : city.transit?.[index];
    (mesh.material as THREE.MeshBasicMaterial).opacity = line ? 0.25 : 0.8;
    if (!line) return;
    const pos: number[] = [];
    for (const path of line.paths) pushRibbon(pos, path, WIDTH[line.mode] * 2.2, 1.3);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    focus = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: line.colour, depthTest: false, depthWrite: false }));
    focus.renderOrder = 9;
    focus.frustumCulled = false;
    focus.visible = mesh.visible;
    view.scene.add(focus);
  };
  return {
    visible: () => mesh.visible,
    set(on) {
      mesh.visible = on;
      if (!on) highlight(null);
    },
    highlight,
  };
}

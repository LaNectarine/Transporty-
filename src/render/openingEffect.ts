import * as THREE from 'three';
import type { Game } from '../sim/game';
import type { View } from './scene';

const DURATION = 1.3;
/** délai entre deux arrêts : l'onde parcourt la ligne */
const STAGGER = 0.07;

/** À l'ouverture d'une ligne, une onde part de chaque arrêt, l'un après l'autre. */
export function createOpeningEffect(view: View, game: Game): void {
  const geo = new THREE.RingGeometry(0.8, 1, 36);
  geo.rotateX(-Math.PI / 2);
  const known = new Set(game.state.lines.map((l) => l.id));
  let rings: { mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; age: number }[] = [];

  game.on((e) => {
    if (e.type !== 'changed') return;
    for (const line of game.state.lines) {
      if (known.has(line.id)) continue;
      known.add(line.id);
      line.stops.slice(0, 60).forEach((s, i) => {
        const mat = new THREE.MeshBasicMaterial({ color: line.color, transparent: true, opacity: 0, depthTest: false, depthWrite: false });
        const mesh = new THREE.Mesh(geo, mat);
        mesh.position.set(s.x, 2.5, -s.y);
        mesh.renderOrder = 96;
        mesh.visible = false;
        view.scene.add(mesh);
        rings.push({ mesh, mat, age: -i * STAGGER });
      });
    }
  });

  view.onFrame((dt) => {
    if (rings.length === 0) return;
    const reach = Math.max(70, view.rig.distance() * 0.035);
    for (const r of rings) {
      r.age += Math.min(dt, 0.1);
      if (r.age < 0) continue;
      const t = r.age / DURATION;
      r.mesh.visible = t < 1;
      r.mesh.scale.setScalar(reach * (0.25 + 0.75 * (1 - (1 - t) ** 3)));
      r.mat.opacity = 0.85 * (1 - t);
    }
    rings = rings.filter((r) => {
      if (r.age < DURATION) return true;
      r.mesh.removeFromParent();
      r.mat.dispose();
      return false;
    });
  });
}

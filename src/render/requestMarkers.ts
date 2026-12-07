import * as THREE from 'three';
import type { Game } from '../sim/game';
import type { View } from './scene';

const COLOR = 0xf2a23c;
const EVENT_COLOR = 0xc56fd0;
/** identifiant du repère de l'événement en ville, hors de la plage des demandes */
const EVENT_MARK = -1;

function ring(inner: number, outer: number): THREE.BufferGeometry {
  const geo = new THREE.RingGeometry(inner, outer, 40);
  geo.rotateX(-Math.PI / 2);
  return geo;
}

/** Repères posés sur les lieux des demandes en cours ; ceux de la demande survolée ressortent. */
export function createRequestMarkers(view: View, game: Game): { highlight(requestId: number | null): void } {
  const group = new THREE.Group();
  view.scene.add(group);
  const halo = ring(0.72, 1);
  const dot = new THREE.CircleGeometry(0.34, 24);
  dot.rotateX(-Math.PI / 2);
  let highlighted: number | null = null;
  let marks: { mesh: THREE.Group; requestId: number }[] = [];
  let key = '';

  const material = (opacity: number) =>
    new THREE.MeshBasicMaterial({ color: COLOR, transparent: true, opacity, depthTest: false, depthWrite: false });
  const soft = material(0.55);
  const strong = material(1);
  const festive = new THREE.MeshBasicMaterial({ color: EVENT_COLOR, transparent: true, opacity: 0.8, depthTest: false, depthWrite: false });

  const sync = () => {
    const active = game.state.requests.active;
    const ev = game.state.events.current;
    const k = active.map((r) => r.id).join(',') + '|' + highlighted + '|' + (ev?.id ?? '');
    if (k === key) return;
    key = k;
    group.clear();
    marks = [];
    for (const req of active) {
      for (const p of [req.a, req.b]) {
        if (!p) continue;
        const mesh = new THREE.Group();
        const mat = req.id === highlighted ? strong : soft;
        for (const geo of [halo, dot]) {
          const m = new THREE.Mesh(geo, mat);
          m.renderOrder = 95;
          mesh.add(m);
        }
        mesh.position.set(p.x, 2, -p.y);
        group.add(mesh);
        marks.push({ mesh, requestId: req.id });
      }
    }
    if (ev) {
      const mesh = new THREE.Group();
      for (const geo of [halo, dot]) {
        const m = new THREE.Mesh(geo, festive);
        m.renderOrder = 95;
        mesh.add(m);
      }
      mesh.position.set(ev.place.x, 2, -ev.place.y);
      group.add(mesh);
      marks.push({ mesh, requestId: EVENT_MARK });
    }
  };
  game.on((e) => {
    if (e.type === 'changed' || e.type === 'request-new') sync();
  });
  sync();

  let clock = 0;
  view.onFrame((dt) => {
    clock += dt;
    // taille liée au zoom, avec une respiration lente
    const base = Math.max(45, view.rig.distance() * 0.022);
    for (const m of marks) {
      const pulse = m.requestId === EVENT_MARK ? 1.2 + 0.2 * Math.sin(clock * 3) : m.requestId === highlighted ? 1.35 + 0.15 * Math.sin(clock * 4) : 1 + 0.06 * Math.sin(clock * 2);
      m.mesh.scale.setScalar(base * pulse);
    }
  });

  return {
    highlight(requestId) {
      highlighted = requestId;
      sync();
    },
  };
}

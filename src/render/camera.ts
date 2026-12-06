import * as THREE from 'three';
import type { CityData } from '../city/types';

const TILT_MIN = (30 * Math.PI) / 180;
const TILT_MAX = (65 * Math.PI) / 180;
const DIST_MIN = 350;
const DIST_MAX = 13000;

export interface CameraRig {
  camera: THREE.PerspectiveCamera;
  target: THREE.Vector3;
  distance(): number;
  update(dt: number): void;
  /** vrai si le dernier appui de souris a déplacé la caméra (ce n'était pas un clic) */
  dragged(): boolean;
  /** Vue d'ensemble qui tourne lentement (écran d'accueil), ou arrivée sur la ville. */
  setIdle(idle: boolean): void;
  /** Cadre en douceur les points donnés (mètres de la carte). */
  frame(points: [number, number][]): void;
}

export function createCameraRig(canvas: HTMLCanvasElement, city: CityData): CameraRig {
  const camera = new THREE.PerspectiveCamera(32, 1, 10, 60000);
  const target = new THREE.Vector3(200, 0, 300);
  let azimuth = -0.35;
  let tilt = (48 * Math.PI) / 180;
  let dist = 11000;
  let goalDist = 5200;
  let arriving = true;
  let idle = false;
  const keys = new Set<string>();
  let drag: { button: number; x: number; y: number; moved: number } | null = null;
  let lastMoved = 0;

  const clampTarget = () => {
    target.x = Math.min(city.bounds.maxX, Math.max(city.bounds.minX, target.x));
    target.z = Math.min(-city.bounds.minY, Math.max(-city.bounds.maxY, target.z));
  };

  const pan = (dx: number, dy: number) => {
    // déplacement dans le plan du sol, relatif à l'orientation de la caméra
    const s = Math.sin(azimuth);
    const c = Math.cos(azimuth);
    target.x += dx * c + dy * s;
    target.z += -dx * s + dy * c;
    clampTarget();
  };

  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  canvas.addEventListener('pointerdown', (e) => {
    drag = { button: e.button, x: e.clientX, y: e.clientY, moved: 0 };
    lastMoved = 0;
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const dx = e.clientX - drag.x;
    const dy = e.clientY - drag.y;
    drag.x = e.clientX;
    drag.y = e.clientY;
    drag.moved += Math.abs(dx) + Math.abs(dy);
    lastMoved = drag.moved;
    if (drag.moved < 5) return;
    arriving = false;
    if (drag.button === 0) {
      const scale = (dist * 2 * Math.tan((camera.fov * Math.PI) / 360)) / canvas.clientHeight;
      pan(-dx * scale, (-dy * scale) / Math.sin(tilt));
    } else {
      azimuth -= dx * 0.005;
      tilt = Math.min(TILT_MAX, Math.max(TILT_MIN, tilt + dy * 0.004));
    }
  });
  const end = () => {
    drag = null;
  };
  canvas.addEventListener('pointerup', end);
  canvas.addEventListener('pointercancel', end);
  canvas.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      arriving = false;
      goalDist = Math.min(DIST_MAX, Math.max(DIST_MIN, goalDist * Math.exp(e.deltaY * 0.0012)));
    },
    { passive: false },
  );
  window.addEventListener('keydown', (e) => {
    if ((e.target as HTMLElement)?.tagName === 'INPUT') return;
    keys.add(e.code);
  });
  window.addEventListener('keyup', (e) => keys.delete(e.code));
  window.addEventListener('blur', () => keys.clear());

  return {
    camera,
    target,
    distance: () => dist,
    dragged: () => lastMoved >= 5,
    frame(points) {
      if (points.length === 0) return;
      const xs = points.map((p) => p[0]);
      const ys = points.map((p) => p[1]);
      target.x = (Math.min(...xs) + Math.max(...xs)) / 2;
      target.z = -(Math.min(...ys) + Math.max(...ys)) / 2;
      const span = Math.hypot(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
      goalDist = Math.min(9000, Math.max(1800, span * 1.7));
      arriving = true;
    },
    setIdle(value: boolean) {
      idle = value;
      arriving = true;
      goalDist = value ? 9500 : 5200;
    },
    update(dt: number) {
      if (idle) azimuth += dt * 0.025;
      const speed = dist * 0.9 * dt;
      let kx = 0;
      let ky = 0;
      if (keys.has('KeyW') || keys.has('ArrowUp')) ky -= 1;
      if (keys.has('KeyS') || keys.has('ArrowDown')) ky += 1;
      if (keys.has('KeyA') || keys.has('ArrowLeft')) kx -= 1;
      if (keys.has('KeyD') || keys.has('ArrowRight')) kx += 1;
      if (kx || ky) {
        arriving = false;
        pan(kx * speed, ky * speed);
      }
      if (keys.has('KeyQ')) azimuth += dt * 1.2;
      if (keys.has('KeyE')) azimuth -= dt * 1.2;
      // l'arrivée est lente, le zoom à la molette est vif
      const k = 1 - Math.exp(-dt * (arriving ? 1.6 : 9));
      dist += (goalDist - dist) * k;
      const horiz = Math.cos(tilt) * dist;
      camera.position.set(
        target.x + Math.sin(azimuth) * horiz,
        Math.sin(tilt) * dist,
        target.z + Math.cos(azimuth) * horiz,
      );
      camera.near = Math.max(5, dist / 60);
      camera.far = dist * 6 + 8000;
      camera.lookAt(target);
      camera.updateProjectionMatrix();
    },
  };
}

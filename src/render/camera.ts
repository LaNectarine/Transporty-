import * as THREE from 'three';
import type { CityData } from '../city/types';

const TILT_MIN = (30 * Math.PI) / 180;
const TILT_MAX = (65 * Math.PI) / 180;
const DIST_MIN = 350;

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
  /**
   * Suit un mobile de près, par l'arrière : `pose` donne sa position et son cap à chaque image, null s'il a disparu.
   * Un déplacement à la souris ou au clavier, ou `follow(null)`, rend la main et rétablit la vue d'avant.
   */
  follow(pose: (() => { x: number; y: number; angle: number } | null) | null, onEnd?: () => void): void;
  following(): boolean;
}

export function createCameraRig(canvas: HTMLCanvasElement, city: CityData): CameraRig {
  // on peut reculer jusqu'à voir toute la carte, même sur une grande ville
  const DIST_MAX = Math.max(13000, Math.hypot(city.bounds.maxX - city.bounds.minX, city.bounds.maxY - city.bounds.minY) * 0.83);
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
  let ride: { pose: () => { x: number; y: number; angle: number } | null; onEnd?: () => void; back: { x: number; z: number; azimuth: number; tilt: number; dist: number } } | null = null;
  const TILT_RIDE = (24 * Math.PI) / 180;
  const leave = () => {
    if (!ride) return;
    const { back, onEnd } = ride;
    ride = null;
    target.x = back.x;
    target.z = back.z;
    azimuth = back.azimuth;
    tilt = back.tilt;
    goalDist = back.dist;
    arriving = true;
    onEnd?.();
  };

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
  // doigts posés sur la carte : un seul déplace, deux zooment, tournent et inclinent
  const fingers = new Map<number, { x: number; y: number }>();
  let pinch: { gap: number; angle: number; y: number } | null = null;
  /** seuil sous lequel un appui reste un clic : un doigt tremble plus qu'une souris */
  let slack = 5;
  const twoFingers = () => {
    const [a, b] = [...fingers.values()];
    return { gap: Math.max(1, Math.hypot(b.x - a.x, b.y - a.y)), angle: Math.atan2(b.y - a.y, b.x - a.x), y: (a.y + b.y) / 2 };
  };
  canvas.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'touch') {
      fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (fingers.size >= 2) {
        // un deuxième doigt : ce n'est plus un clic
        pinch = fingers.size === 2 ? twoFingers() : null;
        drag = null;
        lastMoved = 999;
        return;
      }
    }
    slack = e.pointerType === 'touch' ? 10 : 5;
    drag = { button: e.button, x: e.clientX, y: e.clientY, moved: 0 };
    lastMoved = 0;
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (fingers.has(e.pointerId)) {
      fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pinch && fingers.size === 2) {
        const now = twoFingers();
        leave();
        arriving = false;
        const zoomed = Math.min(ride ? 1600 : DIST_MAX, Math.max(ride ? 220 : DIST_MIN, goalDist * (pinch.gap / now.gap)));
        dist *= zoomed / goalDist;
        goalDist = zoomed;
        azimuth -= Math.atan2(Math.sin(now.angle - pinch.angle), Math.cos(now.angle - pinch.angle));
        tilt = Math.min(TILT_MAX, Math.max(TILT_MIN, tilt + (now.y - pinch.y) * 0.004));
        pinch = now;
        return;
      }
    }
    if (!drag) return;
    const dx = e.clientX - drag.x;
    const dy = e.clientY - drag.y;
    drag.x = e.clientX;
    drag.y = e.clientY;
    drag.moved += Math.abs(dx) + Math.abs(dy);
    if (drag.moved < slack) return;
    lastMoved = Math.max(lastMoved, drag.moved);
    leave();
    arriving = false;
    if (drag.button === 0) {
      const scale = (dist * 2 * Math.tan((camera.fov * Math.PI) / 360)) / canvas.clientHeight;
      pan(-dx * scale, (-dy * scale) / Math.sin(tilt));
    } else {
      azimuth -= dx * 0.005;
      tilt = Math.min(TILT_MAX, Math.max(TILT_MIN, tilt + dy * 0.004));
    }
  });
  const end = (e: PointerEvent) => {
    fingers.delete(e.pointerId);
    pinch = null;
    drag = null;
  };
  canvas.addEventListener('pointerup', end);
  canvas.addEventListener('pointercancel', end);
  canvas.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      arriving = false;
      goalDist = Math.min(ride ? 1600 : DIST_MAX, Math.max(ride ? 220 : DIST_MIN, goalDist * Math.exp(e.deltaY * 0.0012)));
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
    dragged: () => lastMoved >= slack,
    following: () => ride !== null,
    follow(pose, onEnd) {
      if (!pose) return leave();
      const back = ride?.back ?? { x: target.x, z: target.z, azimuth, tilt, dist: goalDist };
      ride = { pose, onEnd, back };
      goalDist = 460;
      arriving = true;
    },
    frame(points) {
      if (points.length === 0) return;
      leave();
      const xs = points.map((p) => p[0]);
      const ys = points.map((p) => p[1]);
      target.x = (Math.min(...xs) + Math.max(...xs)) / 2;
      target.z = -(Math.min(...ys) + Math.max(...ys)) / 2;
      const span = Math.hypot(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
      goalDist = Math.min(DIST_MAX * 0.7, Math.max(1800, span * 1.7));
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
        leave();
        arriving = false;
        pan(kx * speed, ky * speed);
      }
      if (ride) {
        const p = ride.pose();
        if (!p) leave();
        else {
          const near = 1 - Math.exp(-dt * 5);
          target.x += (p.x - target.x) * near;
          target.z += (-p.y - target.z) * near;
          // derrière le véhicule, en tournant par le plus court chemin
          const wanted = Math.atan2(-Math.cos(p.angle), Math.sin(p.angle));
          const turn = Math.atan2(Math.sin(wanted - azimuth), Math.cos(wanted - azimuth));
          azimuth += turn * (1 - Math.exp(-dt * 1.4));
          tilt += (TILT_RIDE - tilt) * (1 - Math.exp(-dt * 2));
        }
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

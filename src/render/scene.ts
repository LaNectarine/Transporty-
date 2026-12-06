import * as THREE from 'three';
import type { CityData, Pt } from '../city/types';
import { createCameraRig, type CameraRig } from './camera';
import { createCityMesh, PALETTE, toWorld } from './cityMesh';

export interface View {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  canvas: HTMLCanvasElement;
  rig: CameraRig;
  city: CityData;
  onFrame(cb: (dtSeconds: number) => void): void;
  setBuildingsFaded(faded: boolean): void;
}

export function createView(container: HTMLElement, city: CityData): View {
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const canvas = renderer.domElement;
  canvas.className = 'view';
  container.appendChild(canvas);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(PALETTE.background);
  const fog = new THREE.Fog(PALETTE.background, 1000, 20000);
  scene.fog = fog;

  scene.add(new THREE.HemisphereLight(0xffffff, 0xead9c4, 2.2));
  const sun = new THREE.DirectionalLight(0xfff1df, 1.55);
  sun.castShadow = true;
  sun.shadow.mapSize.set(4096, 4096);
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 1.5;
  sun.shadow.radius = 5;
  scene.add(sun, sun.target);
  const sunDir = new THREE.Vector3(-0.62, 0.62, 0.48).normalize();

  const mesh = createCityMesh(city);
  scene.add(mesh.group);
  const buildingMat = mesh.buildings.material as THREE.MeshStandardMaterial;

  const rig = createCameraRig(canvas, city);

  // étiquettes de quartier, en HTML par-dessus la carte
  const labelLayer = document.createElement('div');
  labelLayer.className = 'labels';
  container.appendChild(labelLayer);
  const labels = city.labels.map((l) => {
    const el = document.createElement('span');
    el.textContent = l.name;
    labelLayer.appendChild(el);
    return { el, pos: toWorld([l.x, l.y] as Pt, 0) };
  });

  const resize = () => {
    const w = container.clientWidth;
    const h = container.clientHeight;
    renderer.setSize(w, h);
    rig.camera.aspect = w / Math.max(1, h);
  };
  window.addEventListener('resize', resize);
  resize();

  const callbacks: ((dt: number) => void)[] = [];
  const projected = new THREE.Vector3();
  let last = performance.now();

  const frame = (now: number) => {
    const elapsed = (now - last) / 1000;
    const dt = Math.min(0.1, elapsed);
    last = now;
    rig.update(dt);
    const d = rig.distance();
    fog.near = d * 1.1;
    fog.far = d * 4.5 + 3000;

    // l'ombre suit la zone regardée
    const extent = Math.min(5200, Math.max(500, d * 0.85));
    const cam = sun.shadow.camera;
    cam.left = cam.bottom = -extent;
    cam.right = cam.top = extent;
    cam.near = 100;
    cam.far = extent * 6;
    cam.updateProjectionMatrix();
    sun.target.position.copy(rig.target);
    sun.position.copy(rig.target).addScaledVector(sunDir, extent * 3);

    // le jeu reçoit le temps réel écoulé et applique son propre plafond
    for (const cb of callbacks) cb(elapsed);
    renderer.render(scene, rig.camera);

    const showLabels = d > 1800;
    labelLayer.style.opacity = showLabels ? '1' : '0';
    if (showLabels) {
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      for (const l of labels) {
        projected.copy(l.pos).project(rig.camera);
        const visible = projected.z < 1 && Math.abs(projected.x) < 1.1 && Math.abs(projected.y) < 1.1;
        l.el.style.display = visible ? '' : 'none';
        if (visible) {
          l.el.style.transform =
            `translate(-50%, -50%) translate(${((projected.x + 1) / 2) * w}px, ${((1 - projected.y) / 2) * h}px)`;
        }
      }
    }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);

  return {
    scene,
    camera: rig.camera,
    canvas,
    rig,
    city,
    onFrame: (cb) => void callbacks.push(cb),
    setBuildingsFaded(faded: boolean) {
      buildingMat.transparent = faded;
      buildingMat.opacity = faded ? 0.22 : 1;
      buildingMat.depthWrite = !faded;
      buildingMat.needsUpdate = true;
      mesh.buildings.castShadow = !faded;
    },
  };
}

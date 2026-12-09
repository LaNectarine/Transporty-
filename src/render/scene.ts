import * as THREE from 'three';
import { PLACE_PIN } from '../ui/icons';
import type { CityData, Pt } from '../city/types';
import { createCameraRig, type CameraRig } from './camera';
import { createCityMesh, PALETTE, raiseBuildings, toWorld } from './cityMesh';

import type { Sky } from './daylight';

export interface View {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  canvas: HTMLCanvasElement;
  rig: CameraRig;
  city: CityData;
  onFrame(cb: (dtSeconds: number) => void): void;
  setBuildingsFaded(faded: boolean): void;
  /** Ambiance lumineuse : voir `skyAt`. */
  setSky(sky: Sky): void;
  /** Redessine la scène et renvoie le canevas, prêt à être copié dans une image. */
  capture(): HTMLCanvasElement;
  /** Hauteur des immeubles par cellule, en facteur de leur hauteur d'origine. */
  setRise(rise: ArrayLike<number>): void;
  /** Arrête le rendu et retire la carte de la page (pour changer de ville). */
  dispose(): void;
  /** Fait ressortir le repère d'un lieu (celui où une station s'aimante), ou aucun. */
  highlightPlace(index: number | null): void;
  /** Les repères des parkings relais ; `ghost` et `bad` servent à l'aperçu de l'outil. */
  setParkings(list: readonly { x: number; y: number; state: 'on' | 'idle' | 'ghost' | 'bad' }[]): void;
  /** Les repères des correspondances entre lignes. */
  setHubs(list: readonly { x: number; y: number; label: string }[]): void;
  /** Les pôles d'activité, montrés avec le calque des destinations : leur poids et s'ils sont desservis. */
  setPoles(list: readonly { x: number; y: number; share: string; label: string; title: string; state: 'served' | 'partial' | 'missed' }[]): void;
  /** Masque les repères des lieux, quand les pôles d'activité prennent leur place. */
  setPlacesHidden(hidden: boolean): void;
}

const SKY = {
  dayLight: new THREE.Color(0xffffff),
  nightLight: new THREE.Color(0x8ea3e6),
  dayGround: new THREE.Color(0xd9dfe6),
  nightGround: new THREE.Color(0x26305a),
  sun: new THREE.Color(0xffedd6),
  moon: new THREE.Color(0x9db4ff),
  dusk: new THREE.Color(0xffa76a),
  dayBack: new THREE.Color(PALETTE.background),
  nightBack: new THREE.Color(0x101a33),
  duskBack: new THREE.Color(0xf2a67e),
};

/** L'épingle d'un lieu : son type, sauf pour un port, un aéroport ou une plage reconnus à leur nom. */
function placePin(p: { name: string; kind: string }): { color: string; icon: string } {
  if (/maritime|port\b/i.test(p.name) && (p.kind === 'gare' || p.kind === 'plage')) return PLACE_PIN.port;
  if (/a[ée]ro/i.test(p.name)) return PLACE_PIN.aeroport;
  if (/plage|baie/i.test(p.name)) return PLACE_PIN.plage;
  return PLACE_PIN[p.kind] ?? PLACE_PIN.autre;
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

  const hemi = new THREE.HemisphereLight(0xffffff, 0xd9dfe6, 2.2);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffedd6, 1.55);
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

  // repères des lieux importants : une pastille toujours visible, le nom quand on s'approche
  const placeLayer = document.createElement('div');
  placeLayer.className = 'places';
  container.appendChild(placeLayer);
  const places = (city.places ?? []).map((p) => {
    const el = document.createElement('span');
    el.dataset.place = p.name;
    // collèges et lycées, nombreux : visibles seulement de près
    if (p.kind === 'ecole') el.className = 'minor';
    const icon = document.createElement('i');
    const pin = placePin(p);
    icon.innerHTML = pin.icon;
    icon.style.setProperty('--pin', pin.color);
    const name = document.createElement('b');
    name.textContent = p.name;
    el.append(icon, name);
    placeLayer.appendChild(el);
    return { el, pos: toWorld([p.x, p.y] as Pt, 0), minor: p.kind === 'ecole' };
  });
  let strongPlace: number | null = null;
  // repères posés par le jeu (parkings relais, correspondances), par famille
  const pins = new Map<string, { el: HTMLElement; pos: THREE.Vector3 }[]>();
  const setPins = (family: string, list: { x: number; y: number; cls: string; icon: string; label: string; title?: string }[]) => {
    for (const p of pins.get(family) ?? []) p.el.remove();
    pins.set(family, list.map((k) => {
      const el = document.createElement('span');
      el.className = k.cls;
      el.style.display = 'none';
      if (k.title) el.title = k.title;
      const icon = document.createElement('i');
      icon.textContent = k.icon;
      const name = document.createElement('b');
      name.textContent = k.label;
      el.append(icon, name);
      placeLayer.appendChild(el);
      return { el, pos: toWorld([k.x, k.y] as Pt, 0) };
    }));
  };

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

  let disposed = false;
  const frame = (now: number) => {
    mesh.tick(now / 1000);
    if (disposed) return;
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
    {
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      placeLayer.classList.toggle('named', d < 5200);
      for (const p of places) {
        projected.copy(p.pos).project(rig.camera);
        const shown = !p.minor || d < 5200 || places[strongPlace ?? -1] === p;
        const visible = shown && projected.z < 1 && Math.abs(projected.x) < 1.05 && Math.abs(projected.y) < 1.05;
        p.el.style.display = visible ? '' : 'none';
        if (visible) {
          p.el.style.transform =
            `translate(-50%, -100%) translate(${((projected.x + 1) / 2) * w}px, ${((1 - projected.y) / 2) * h}px)`;
        }
      }
    }
    {
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      for (const p of [...pins.values()].flat()) {
        projected.copy(p.pos).project(rig.camera);
        const visible = projected.z < 1 && Math.abs(projected.x) < 1.05 && Math.abs(projected.y) < 1.05;
        p.el.style.display = visible ? '' : 'none';
        if (visible) {
          p.el.style.transform =
            `translate(-50%, -100%) translate(${((projected.x + 1) / 2) * w}px, ${((1 - projected.y) / 2) * h}px)`;
        }
      }
    }
    if (!disposed) requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);

  return {
    scene,
    camera: rig.camera,
    canvas,
    rig,
    city,
    onFrame: (cb) => void callbacks.push(cb),
    setParkings(list) {
      setPins('park', list.map((k) => ({ x: k.x, y: k.y, cls: `park ${k.state}`, icon: 'P', label: k.state === 'idle' ? 'Parking relais · sans arrêt' : 'Parking relais' })));
    },
    setPoles(list) {
      setPins('pole', list.map((k) => ({ x: k.x, y: k.y, cls: `pole ${k.state}`, icon: k.share, label: k.label, title: k.title })));
    },
    setPlacesHidden: (hidden) => void placeLayer.classList.toggle('poles-only', hidden),
    setHubs(list) {
      setPins('hub', list.map((k) => ({ x: k.x, y: k.y, cls: 'hub', icon: '⇄', label: k.label })));
    },
    highlightPlace(index) {
      if (index === strongPlace) return;
      if (strongPlace !== null) places[strongPlace]?.el.classList.remove('strong');
      strongPlace = index;
      if (index !== null) places[index]?.el.classList.add('strong');
    },
    dispose() {
      disposed = true;
      window.removeEventListener('resize', resize);
      scene.traverse((o) => {
        const m = o as THREE.Mesh;
        m.geometry?.dispose();
        for (const mat of Array.isArray(m.material) ? m.material : m.material ? [m.material] : []) mat.dispose();
      });
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
      labelLayer.remove();
      placeLayer.remove();
    },
    setRise: (rise) => raiseBuildings(mesh.buildings, rise),
    capture() {
      renderer.render(scene, rig.camera);
      return canvas;
    },
    setSky({ night, dusk }) {
      const mix = (day: number, nightValue: number) => day + (nightValue - day) * night;
      hemi.intensity = mix(2.2, 0.8);
      hemi.color.copy(SKY.dayLight).lerp(SKY.nightLight, night);
      hemi.groundColor.copy(SKY.dayGround).lerp(SKY.nightGround, night);
      sun.intensity = mix(1.55, 0.4);
      sun.color.copy(SKY.sun).lerp(SKY.moon, night).lerp(SKY.dusk, dusk * 0.6);
      (scene.background as THREE.Color).copy(SKY.dayBack).lerp(SKY.nightBack, night).lerp(SKY.duskBack, dusk * 0.35);
      fog.color.copy(scene.background as THREE.Color);
      buildingMat.userData.night.value = night;
      mesh.setNight(night);
      container.classList.toggle('night', night > 0.5);
    },
    setBuildingsFaded(faded: boolean) {
      buildingMat.transparent = faded;
      buildingMat.opacity = faded ? 0.22 : 1;
      buildingMat.depthWrite = !faded;
      buildingMat.needsUpdate = true;
      mesh.buildings.castShadow = !faded;
    },
  };
}

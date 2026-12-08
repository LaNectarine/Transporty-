import * as THREE from 'three';
import type { CityData } from '../city/types';
import { lineCells } from '../sim/coverage';
import type { Game } from '../sim/game';
import { activityPoles, coveredCells, poleService } from '../sim/poles';
import type { View } from './scene';

export type Overlay = 'none' | 'population' | 'destinations' | 'coverage';

const RAMP: Record<Exclude<Overlay, 'none'>, [number, number, number]> = {
  population: [236, 122, 96],
  destinations: [94, 62, 210],
  coverage: [86, 190, 150],
};

export function createOverlays(view: View, city: CityData, game: Game): { set(o: Overlay): void; current(): Overlay } {
  const g = city.grid;
  const data = new Uint8Array(g.cols * g.rows * 4);
  const texture = new THREE.DataTexture(data, g.cols, g.rows, THREE.RGBAFormat);
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearFilter;
  texture.colorSpace = THREE.SRGBColorSpace;
  const plane = new THREE.Mesh(
    new THREE.PlaneGeometry(g.cols * g.cell, g.rows * g.cell),
    new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false }),
  );
  plane.rotation.x = -Math.PI / 2;
  plane.position.set(g.originX + (g.cols * g.cell) / 2, 0.8, -(g.originY + (g.rows * g.cell) / 2));
  plane.renderOrder = 5;
  plane.visible = false;
  view.scene.add(plane);
  let current: Overlay = 'none';

  const paint = () => {
    if (current === 'none') return;
    const [r, gr, b] = RAMP[current];
    let values: number[];
    if (current === 'coverage') {
      values = new Array<number>(g.pop.length).fill(0);
      for (const line of game.state.lines) for (const c of lineCells(city, line)) values[c] = 1;
    } else {
      const src = current === 'population' ? g.pop : g.dest;
      // les destinations se concentrent sur quelques cases : on règle l'échelle sur les plus chargées après elles
      const sorted = current === 'destinations' ? src.filter((v) => v > 0).sort((a, b) => b - a) : [];
      const max = (sorted.length ? sorted[Math.floor(sorted.length * 0.02)] : Math.max(...src)) || 1;
      // racine carrée : les quartiers moyens restent visibles à côté des plus denses
      values = src.map((v) => Math.pow(v / max, current === 'destinations' ? 0.5 : 0.65));
    }
    values.forEach((v, i) => {
      data[i * 4] = r;
      data[i * 4 + 1] = gr;
      data[i * 4 + 2] = b;
      data[i * 4 + 3] = Math.round(Math.min(1, v) * (current === 'coverage' ? 140 : current === 'destinations' ? 235 : 200));
    });
    texture.needsUpdate = true;
  };

  // les pôles d'activité, avec leur poids dans la ville et ce que le réseau en dessert déjà
  const pins = () => {
    if (current !== 'destinations') return view.setPoles([]);
    const covered = coveredCells(city, game.state.lines);
    view.setPoles(activityPoles(city).map((pole) => {
      const served = poleService(city, pole, covered);
      const state = served >= 0.67 ? 'served' : served >= 0.2 ? 'partial' : 'missed';
      const share = `${(pole.share * 100).toFixed(pole.share < 0.0995 ? 1 : 0).replace('.', ',')} %`;
      const note = state === 'served' ? 'desservi' : state === 'partial' ? `desservi à ${Math.round(served * 100)} %` : 'pas desservi';
      return { x: pole.x, y: pole.y, share, label: pole.name.replace(/^Pôle d’activités · /, ''), title: `${pole.name} : ${share} des destinations de la ville, ${note}`, state };
    }));
  };

  game.on((e) => {
    if (e.type === 'changed' && current === 'destinations') pins();
    if (e.type === 'changed' && current === 'coverage') paint();
    if (e.type === 'growth' && current === 'population') paint();
  });

  return {
    current: () => current,
    set(o) {
      current = o;
      plane.visible = o !== 'none';
      view.setPlacesHidden(o === 'destinations');
      view.setBuildingsFaded(o !== 'none');
      paint();
      pins();
    },
  };
}

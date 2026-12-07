import * as THREE from 'three';
import type { Pt } from '../city/types';
import { groundPoint } from '../render/picking';
import type { View } from '../render/scene';
import { BALANCE } from '../sim/balance';
import type { Game, ParkingSpot } from '../sim/game';
import { parkingDrivers } from '../sim/parking';
import { euros, int } from './dom';

export interface ParkingTool {
  /** Prend l'outil en main, ou le range s'il y est déjà. */
  toggle(): void;
  cancel(): void;
  active(): boolean;
  /** un emplacement désigné au doigt attend d'être validé */
  pending(): boolean;
  confirm(): void;
}

const WHY: Record<Exclude<ParkingSpot, { ok: true }>['reason'], string> = {
  locked: 'Les parkings relais arrivent avec votre deuxième mode de transport.',
  full: `La ville compte déjà ${BALANCE.parking.max} parkings relais : fermez-en un pour en ouvrir un autre.`,
  road: 'Posez le parking plus près d’une rue.',
  edge: `Un parking relais se pose dans la bande verte, à l’entrée de la ville : à moins de ${(BALANCE.parking.edgeM / 1000).toFixed(1).replace('.', ',')} km du bord de la carte.`,
  near: 'Trop près d’un autre parking relais.',
};

/** Vrai si un arrêt du réseau est à portée de marche du parking. */
export function parkingLinked(game: Game, p: { x: number; y: number }): boolean {
  const reach = BALANCE.parking.linkM;
  return game.state.lines.some((l) => l.stops.some((s) => Math.hypot(s.x - p.x, s.y - p.y) <= reach));
}

/**
 * L'outil des parkings relais : un clic à l'entrée de la ville en ouvre un,
 * un clic sur un parking existant le ferme.
 */
export function createParkingTool(
  view: View,
  game: Game,
  ui: { hint(message: string | null, warn?: boolean): void; toast(message: string): void; onStateChange(): void },
): ParkingTool {
  let on = false;
  let ghost: { x: number; y: number; ok: boolean } | null = null;

  // les zones où un parking peut s'ouvrir : une bande verte le long du bord de la carte,
  // moins un disque rouge autour de chaque parking déjà ouvert
  const zones = new THREE.Group();
  zones.visible = false;
  view.scene.add(zones);
  {
    const b = game.city.bounds;
    const m = BALANCE.parking.edgeM;
    const band = new THREE.Shape([
      new THREE.Vector2(b.minX, b.minY), new THREE.Vector2(b.maxX, b.minY), new THREE.Vector2(b.maxX, b.maxY), new THREE.Vector2(b.minX, b.maxY),
    ]);
    band.holes.push(new THREE.Path([
      new THREE.Vector2(b.minX + m, b.minY + m), new THREE.Vector2(b.minX + m, b.maxY - m), new THREE.Vector2(b.maxX - m, b.maxY - m), new THREE.Vector2(b.maxX - m, b.minY + m),
    ]));
    const mesh = new THREE.Mesh(
      new THREE.ShapeGeometry(band),
      new THREE.MeshBasicMaterial({ color: 0x56be96, transparent: true, opacity: 0.32, depthWrite: false }),
    );
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.y = 0.9;
    mesh.renderOrder = 5;
    zones.add(mesh);
  }
  const taken = new THREE.Group();
  zones.add(taken);
  const takenMaterial = new THREE.MeshBasicMaterial({ color: 0xd9634c, transparent: true, opacity: 0.28, depthWrite: false });
  const drawZones = () => {
    for (const child of [...taken.children]) {
      (child as THREE.Mesh).geometry.dispose();
      taken.remove(child);
    }
    for (const k of game.state.parkings ?? []) {
      const disc = new THREE.Mesh(new THREE.CircleGeometry(BALANCE.parking.gapM, 48), takenMaterial);
      disc.rotation.x = -Math.PI / 2;
      disc.position.set(k.x, 1, -k.y);
      disc.renderOrder = 6;
      taken.add(disc);
    }
  };

  const draw = () => {
    if (on) drawZones();
    const pins = (game.state.parkings ?? []).map((p) => ({ x: p.x, y: p.y, state: parkingLinked(game, p) ? 'on' : 'idle' } as const));
    view.setParkings(ghost ? [...pins, { x: ghost.x, y: ghost.y, state: ghost.ok ? 'ghost' : 'bad' } as const] : pins);
  };

  const help = () =>
    ui.hint(
      `Parking relais — cliquez dans la bande verte, au bord de la carte, près d’un arrêt (${euros(BALANCE.parking.cost)}, ` +
        `${euros(BALANCE.parking.upkeep)}/mois) · cliquez sur un parking pour le fermer · Échap pour terminer`,
    );

  /** Le parking existant sous le pointeur, s'il y en a un. */
  const existing = (p: Pt): number => {
    const reach = Math.max(120, view.rig.distance() * 0.03);
    let best = -1;
    let bestD = reach;
    (game.state.parkings ?? []).forEach((k, i) => {
      const d = Math.hypot(k.x - p[0], k.y - p[1]);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    });
    return best;
  };

  /** au doigt, pas de survol : un premier appui montre le prix, le bouton « Valider » construit */
  let pending: [number, number] | null = null;
  const stop = () => {
    if (!on) return;
    on = false;
    zones.visible = false;
    pending = null;
    ghost = null;
    view.canvas.style.cursor = '';
    draw();
    ui.hint(null);
    ui.onStateChange();
  };

  view.canvas.addEventListener('pointermove', (e) => {
    if (!on || e.pointerType === 'touch') return;
    const p = groundPoint(view, e.clientX, e.clientY);
    if (p) hoverAt(p);
  });
  const hoverAt = (p: Pt) => {
    if (existing(p) >= 0) {
      ghost = null;
      draw();
      return ui.hint(`Cliquez pour fermer ce parking relais (${euros(BALANCE.parking.cost * BALANCE.refundShare)} rendus)`);
    }
    const spot = game.parkingSpot(p);
    if (spot.ok) {
      ghost = { x: spot.stop.x, y: spot.stop.y, ok: true };
      const linked = parkingLinked(game, spot.stop);
      const dear = !game.canBuild() || BALANCE.parking.cost > game.state.money;
      ui.hint(
        dear
          ? `Parking relais : ${euros(BALANCE.parking.cost)} — budget insuffisant`
          : linked
            ? `Ouvrir un parking relais ici : ${euros(BALANCE.parking.cost)} · ${int(parkingDrivers(game.city, spot.stop))} automobilistes · un arrêt est à deux pas`
            : `Ouvrir un parking relais ici : ${euros(BALANCE.parking.cost)} · ${int(parkingDrivers(game.city, spot.stop))} automobilistes · aucun arrêt à moins de ${BALANCE.parking.linkM} m pour l’instant`,
        dear || !linked,
      );
    } else {
      ghost = spot.reason === 'road' ? null : { x: p[0], y: p[1], ok: false };
      ui.hint(WHY[spot.reason], true);
    }
    draw();
  };

  view.canvas.addEventListener('pointerup', (e) => {
    if (!on || e.button !== 0 || view.rig.dragged()) return;
    const p = groundPoint(view, e.clientX, e.clientY);
    if (!p) return;
    if (e.pointerType === 'touch') {
      pending = null;
      hoverAt(p);
      pending = existing(p) >= 0 || game.parkingSpot(p).ok ? p : null;
      return ui.onStateChange();
    }
    clickAt(p);
  });
  const clickAt = (p: Pt) => {
    const hit = existing(p);
    if (hit >= 0) {
      game.removeParking(hit);
      ghost = null;
      draw();
      ui.toast('🅿️ Parking relais fermé.');
      return help();
    }
    const spot = game.parkingSpot(p);
    if (!spot.ok) return ui.hint(WHY[spot.reason], true);
    const res = game.buildParking(p);
    if (!res.ok) return ui.hint(res.reason === 'funds' ? 'Budget insuffisant pour le moment.' : WHY.road, true);
    ghost = null;
    draw();
    ui.toast(
      parkingLinked(game, spot.stop)
        ? `🅿️ Parking relais ouvert : ${int(parkingDrivers(game.city, spot.stop))} automobilistes des alentours peuvent y laisser leur voiture.`
        : `🅿️ Parking relais ouvert. Amenez-y un arrêt (à moins de ${BALANCE.parking.linkM} m) pour qu’il serve.`,
    );
    help();
  };

  window.addEventListener('keydown', (e) => {
    if (on && (e.key === 'Escape' || e.key === 'Enter')) stop();
  });

  game.on((e) => {
    if (e.type === 'changed') draw();
  });
  draw();

  return {
    toggle() {
      if (on) return stop();
      if (!game.parkingsUnlocked()) return;
      on = true;
      zones.visible = true;
      drawZones();
      // on recule pour voir toute la bande où un parking peut s'ouvrir
      const b = game.city.bounds;
      view.rig.frame([[b.minX, b.minY], [b.maxX, b.maxY]]);
      view.canvas.style.cursor = 'crosshair';
      help();
      ui.onStateChange();
    },
    cancel: stop,
    active: () => on,
    pending: () => pending !== null,
    confirm() {
      const p = pending;
      pending = null;
      if (on && p) clickAt(p);
      ui.onStateChange();
    },
  };
}

import * as THREE from 'three';
import type { View } from '../render/scene';
import type { Voice } from '../sim/voices';
import { el } from './dom';
import { avatar } from './icons';

const SECONDS = 10;
const MAX = 2;

/** Bulles des habitants, accrochées à leur arrêt sur la carte. */
export function createVoices(parent: HTMLElement, view: View): { show(voice: Voice): void; clear(): void } {
  const layer = el('div', 'voices');
  parent.appendChild(layer);
  const live: { node: HTMLElement; pos: THREE.Vector3; timer: number }[] = [];
  const projected = new THREE.Vector3();

  const drop = (item: (typeof live)[number]) => {
    const i = live.indexOf(item);
    if (i < 0) return;
    live.splice(i, 1);
    clearTimeout(item.timer);
    item.node.classList.add('leaving');
    setTimeout(() => item.node.remove(), 400);
  };

  view.onFrame(() => {
    const w = view.canvas.clientWidth;
    const h = view.canvas.clientHeight;
    for (const item of live) {
      projected.copy(item.pos).project(view.camera);
      // une bulle hors champ reste au bord de l'écran plutôt que de disparaître
      const x = Math.min(w - 150, Math.max(150, ((projected.x + 1) / 2) * w));
      const y = Math.min(h - 130, Math.max(210, ((1 - projected.y) / 2) * h));
      item.node.style.transform = `translate(-50%, -100%) translate(${x}px, ${y - 14}px)`;
    }
  });

  return {
    show(voice) {
      while (live.length >= MAX) drop(live[0]);
      const node = el('div', `voice panel ${voice.mood}`, '', { 'data-voice': String(voice.lineId) });
      const text = el('div', 'voice-text');
      text.append(el('b', '', `${voice.name}, ${voice.role}`), el('p', '', `«\u00a0${voice.text}\u00a0»`));
      node.append(avatar(voice.name), text);
      const item = { node, pos: new THREE.Vector3(voice.x, 0, -voice.y), timer: 0 };
      item.timer = window.setTimeout(() => drop(item), SECONDS * 1000);
      node.addEventListener('click', () => drop(item));
      layer.appendChild(node);
      live.push(item);
    },
    clear() {
      for (const item of [...live]) drop(item);
    },
  };
}

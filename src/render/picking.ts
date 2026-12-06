import * as THREE from 'three';
import type { Pt } from '../city/types';
import type { View } from './scene';

const raycaster = new THREE.Raycaster();
const ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const hit = new THREE.Vector3();

/** Point du sol sous le curseur, en coordonnées ville ; null si le rayon ne touche pas le sol. */
export function groundPoint(view: View, clientX: number, clientY: number): Pt | null {
  const rect = view.canvas.getBoundingClientRect();
  const ndc = new THREE.Vector2(
    ((clientX - rect.left) / rect.width) * 2 - 1,
    -((clientY - rect.top) / rect.height) * 2 + 1,
  );
  raycaster.setFromCamera(ndc, view.camera);
  if (!raycaster.ray.intersectPlane(ground, hit)) return null;
  return [hit.x, -hit.z];
}

// @ts-check
/** Columns of light over the places to reach on foot (arcade mode, ADR 0027), seen from the end of the street. */
import * as THREE from 'three';

/** @typedef {import('../settings/settings.js').Settings['arcade']['beacon']} BeaconSettings */

/** From the colour of the light at the bottom to nothing at the top. */
function fadeTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 1;
  canvas.height = 64;
  const g = /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d'));
  const fade = g.createLinearGradient(0, 0, 0, canvas.height);
  fade.addColorStop(0, 'rgba(255, 255, 255, 0)');
  fade.addColorStop(1, 'rgba(255, 255, 255, 1)');
  g.fillStyle = fade;
  g.fillRect(0, 0, 1, canvas.height);
  return new THREE.CanvasTexture(canvas);
}

export class Beacons3d {
  /** @param {THREE.Scene} scene @param {BeaconSettings} p @param {number} count most places at once */
  constructor(scene, p, count) {
    this.p = p;
    const shape = new THREE.CylinderGeometry(p.radius, p.radius, p.height, 20, 1, true);
    shape.translate(0, p.height / 2, 0);
    this.material = new THREE.MeshBasicMaterial({
      map: fadeTexture(),
      color: '#ffd23e',
      transparent: true,
      side: THREE.DoubleSide,
      depthWrite: false,
      fog: false,
    });
    this.meshes = Array.from({ length: count }, () => {
      const mesh = new THREE.Mesh(shape, this.material);
      mesh.visible = false;
      scene.add(mesh);
      return mesh;
    });
  }

  /** @param {readonly {x: number, y: number, z: number}[]} places @param {number} now s, for the light that breathes */
  draw(places, now) {
    this.material.opacity = this.p.light * (0.8 + 0.2 * Math.sin(now * 3));
    this.meshes.forEach((mesh, k) => {
      const at = places[k];
      mesh.visible = Boolean(at);
      if (at) mesh.position.set(at.x, at.z, -at.y);
    });
  }
}

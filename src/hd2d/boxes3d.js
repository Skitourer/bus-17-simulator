// @ts-check
/** The electric boxes along a broken-down tram (arcade mode, ADR 0027) and the sparks of the faulty one. */
import * as THREE from 'three';
import { BillboardPool } from './instances.js';

/** @typedef {import('./faultyBox.js').FaultyBox} FaultyBox */

/** Front of a box, closed with its warning sign or open on its wires. @param {boolean} open */
function frontTexture(open) {
  const size = 32;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const g = /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d'));
  g.fillStyle = '#8b949c';
  g.fillRect(0, 0, size, size);
  g.fillStyle = open ? '#191d22' : '#c3cbd2';
  g.fillRect(2, 2, size - 4, size - 4);
  if (open)
    ['#d8453b', '#e9b92f', '#3f8fd6'].forEach((colour, k) => {
      g.fillStyle = colour;
      g.fillRect(8 + 7 * k, 3, 2, 12 + 4 * k);
      g.fillRect(8 + 7 * k, 15 + 4 * k, 8 - 2 * k, 2);
    });
  else {
    g.fillStyle = '#14191e';
    for (let y = 0; y < 17; y++) g.fillRect(16 - (y + 1) / 2, 6 + y, y + 1, 1);
    g.fillStyle = '#ffd02e';
    for (let y = 3; y < 15; y++) g.fillRect(16 - (y - 2) / 2, 6 + y, y - 2, 1);
    g.fillStyle = '#14191e';
    g.fillRect(16, 12, 2, 4);
    g.fillRect(14, 15, 3, 2);
    g.fillRect(14, 17, 2, 3);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.magFilter = THREE.NearestFilter;
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** A spark: a bright cross. */
function sparkSheet() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 8;
  const g = /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d'));
  g.fillStyle = '#ffc21f';
  g.fillRect(3, 0, 2, 8);
  g.fillRect(0, 3, 8, 2);
  g.fillStyle = '#fffbe0';
  g.fillRect(2, 2, 4, 4);
  return canvas;
}

export class Boxes3d {
  /** @param {THREE.Scene} scene @param {readonly import('./faultyBox.js').BoxPlace[]} places @param {import('./faultyBox.js').BoxSettings} p */
  constructor(scene, places, p) {
    this.glow = p.nightGlow;
    const front = (/** @type {boolean} */ open) => {
      const map = frontTexture(open);
      return new THREE.MeshLambertMaterial({ map, emissiveMap: map, emissive: '#ffffff' });
    };
    this.closed = front(false);
    this.open = front(true);
    const side = new THREE.MeshLambertMaterial({ color: '#98a1a9' });
    const shape = new THREE.BoxGeometry(p.depth, p.tall, p.width);
    /** the front of each box is its first face */
    this.boxes = places.map(({ x, y, z, h }) => {
      const mesh = new THREE.Mesh(shape, [this.closed, side, side, side, side, side]);
      mesh.position.set(x, z, -y);
      mesh.rotation.y = h;
      scene.add(mesh);
      return mesh;
    });
    /** sparks in the air at once: a handful reads as a burst */
    this.most = 7;
    this.sparks = new BillboardPool(sparkSheet(), 1, this.most, true);
    scene.add(this.sparks.mesh);
  }

  /** The tram has left with them. */
  hide() {
    for (const mesh of this.boxes) mesh.visible = false;
    this.sparks.show(0);
  }

  /** @param {FaultyBox} search @param {number} now s @param {number} night from 0 by day to 1 */
  draw(search, now, night) {
    this.closed.emissiveIntensity = this.open.emissiveIntensity = night * this.glow;
    this.boxes.forEach((mesh, k) => {
      mesh.visible = true;
      /** @type {THREE.Material[]} */ (mesh.material)[0] = search.opened.has(k) ? this.open : this.closed;
    });
    const sparking = search.sparking(now);
    if (sparking) this.burst(search.places[search.faulty], now);
    this.sparks.show(sparking ? this.most : 0);
  }

  /** The sparks jump to other places a few times a second. @param {import('./faultyBox.js').BoxPlace} at @param {number} now s */
  burst({ x, y, z, h }, now) {
    const jump = Math.floor(now * 14);
    for (let k = 0; k < this.most; k++) {
      const angle = (k * 2.4 + jump * 1.7) % (2 * Math.PI);
      const far = 0.25 + 0.45 * Math.abs(Math.sin(k * 12.9898 + jump * 78.233));
      const along = Math.cos(angle) * far;
      const size = 0.12 + 0.1 * (k % 3);
      const out = 0.2 + 0.3 * far;
      this.sparks.set(
        k,
        x + Math.cos(h) * out - Math.sin(h) * along,
        y + Math.sin(h) * out + Math.cos(h) * along,
        z + Math.sin(angle) * far,
        size,
        size,
        0,
      );
    }
  }
}

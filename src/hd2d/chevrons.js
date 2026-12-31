// @ts-check
/** The green chevrons that show the way on the ground: of a line (key G), or of a mission of the arcade mode. */
import * as THREE from 'three';

/** A chevron that points up the picture, repeated along the way. */
function chevron() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 16;
  const g = /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d'));
  g.fillStyle = '#33a457';
  for (let y = 0; y < 8; y++) {
    g.fillRect(y, 15 - y - 4, 2, 2);
    g.fillRect(14 - y, 15 - y - 4, 2, 2);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.NearestMipmapNearestFilter;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapT = THREE.RepeatWrapping;
  return texture;
}

/** @param {THREE.BufferGeometry} geometry a strip on the ground, `v` growing along the way */
export function chevronStrip(geometry) {
  const strip = new THREE.Mesh(
    geometry,
    new THREE.MeshBasicMaterial({
      map: chevron(),
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -20,
    }),
  );
  strip.renderOrder = 6;
  return strip;
}

/** Half the width of the strip, its height over the ground, and the length of road of one chevron (m). */
export const STRIP = { half: 0.9, lift: 0.32, chevron: 3 };

/** The way ahead of the player, drawn again as it moves (arcade mode, ADR 0027). */
export class WayStrip {
  /** @param {THREE.Scene} scene @param {number} capacity most points of the way */
  constructor(scene, capacity) {
    this.capacity = capacity;
    this.position = new THREE.BufferAttribute(new Float32Array(capacity * 6), 3);
    this.uv = new THREE.BufferAttribute(new Float32Array(capacity * 4), 2);
    const index = [];
    for (let q = 0; q < 2 * (capacity - 1); q += 2) index.push(q, q + 1, q + 2, q + 1, q + 3, q + 2);
    this.geometry = new THREE.BufferGeometry();
    this.geometry.setAttribute('position', this.position);
    this.geometry.setAttribute('uv', this.uv);
    this.geometry.setIndex(index);
    this.mesh = chevronStrip(this.geometry);
    // its points change with the player: the bounds of the first ones would hide it
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    scene.add(this.mesh);
  }

  /**
   * @param {import('./routeFinder.js').WayAhead} way @param {number} z height of the player (m)
   * @param {(x: number, y: number, zRef: number) => number} surface ground nearest to a height
   */
  show({ x, y, left }, z, surface) {
    const count = Math.min(x.length, this.capacity);
    this.mesh.visible = count > 1;
    if (count < 2) return;
    for (let i = 0; i < count; i++) {
      const a = Math.max(0, i - 1),
        b = Math.min(count - 1, i + 1);
      const length = Math.hypot(x[b] - x[a], y[b] - y[a]) || 1;
      const rx = ((y[b] - y[a]) / length) * STRIP.half,
        ry = (-(x[b] - x[a]) / length) * STRIP.half;
      // each point from the height of the one before: the way stays on its bridge, or under it
      z = surface(x[i], y[i], z);
      const at = [
        [x[i] - rx, y[i] - ry],
        [x[i] + rx, y[i] + ry],
      ];
      at.forEach(([px, py], k) => {
        this.position.setXYZ(2 * i + k, px, surface(px, py, z) + STRIP.lift, -py);
        // counted from the end of the way: the chevrons stay where they are on the road
        this.uv.setXY(2 * i + k, k, -left[i] / STRIP.chevron);
      });
    }
    this.position.needsUpdate = this.uv.needsUpdate = true;
    this.geometry.setDrawRange(0, (count - 1) * 6);
  }

  hide() {
    this.mesh.visible = false;
  }
}

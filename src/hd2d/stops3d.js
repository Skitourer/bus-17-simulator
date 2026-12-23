// @ts-check
/**
 * The stops around the pedestrian (#205): the shelters and poles of the stops of a driver's line (world.js),
 * with every line on the sign, drawn again as the pedestrian moves. Three draw calls: the walls and the roofs
 * instanced, the poles in one mesh with their signs on one texture.
 */
import * as THREE from 'three';
import { linesPole, shelter } from './sprites.js';

/** @param {HTMLCanvasElement} canvas */
function pixelTexture(canvas) {
  const texture = new THREE.CanvasTexture(canvas);
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.NearestMipmapNearestFilter;
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** @param {THREE.Texture} map @param {number} alphaTest @param {THREE.Side} side */
function signMaterial(map, alphaTest, side) {
  return new THREE.MeshLambertMaterial({ map, transparent: true, alphaTest, side });
}

/**
 * The geometry of a stop in its own frame: +X the direction of travel, +Z right (away from the kerb), the
 * origin in the middle of the shelter.
 */
function stopGeometry() {
  return {
    /** back wall, on the outer side */
    wall: new THREE.PlaneGeometry(4.6, 3.1).translate(0, 1.55, 0.9),
    roof: new THREE.BoxGeometry(4.8, 0.15, 2.0).translate(0, 3.05, 0),
    /** pole near the kerb, its sign readable from both sides along the street @param {number} width m */
    pole: (width) =>
      [Math.PI / 2, -Math.PI / 2].map((turn) =>
        new THREE.PlaneGeometry(width, 3.4).rotateY(turn).translate(3.2, 1.7, -0.7),
      ),
  };
}

/**
 * @typedef {object} DrawnStop
 * @property {number} shelterX @property {number} shelterY @property {number} z ground there (m)
 * @property {number} h heading of the vehicles @property {boolean} shelter false: its pole only
 * @property {{id: string, color: string, text: string}[]} badges the lines of its sign
 */

/** The stops around the pedestrian. */
export class CityStopsLook {
  /** @param {THREE.Scene} scene */
  constructor(scene) {
    this.scene = scene;
    this.geometry = stopGeometry();
    this.wallMaterial = signMaterial(pixelTexture(shelter()), 0.1, THREE.DoubleSide);
    this.roofMaterial = new THREE.MeshLambertMaterial({ color: '#2c3038' });
    /** @type {THREE.Group | null} */
    this.group = null;
    /** @type {THREE.MeshLambertMaterial | null} */
    this.poleMaterial = null;
  }

  /** Draw these stops instead of the last ones. @param {readonly DrawnStop[]} stops */
  show(stops) {
    this.clear();
    if (!stops.length) return;
    const matrices = stops.map((stop) =>
      new THREE.Matrix4().makeRotationY(stop.h).setPosition(stop.shelterX, stop.z, -stop.shelterY),
    );
    const sheltered = matrices.filter((_, k) => stops[k].shelter);
    const group = new THREE.Group();
    for (const [geometry, material] of /** @type {const} */ ([
      [this.geometry.wall, this.wallMaterial],
      [this.geometry.roof, this.roofMaterial],
    ])) {
      if (!sheltered.length) break;
      const mesh = new THREE.InstancedMesh(geometry, material, sheltered.length);
      sheltered.forEach((matrix, k) => mesh.setMatrixAt(k, matrix));
      mesh.castShadow = material === this.roofMaterial;
      // culled as a whole: the sphere around every instance, not around the model at the origin
      mesh.computeBoundingSphere();
      group.add(mesh);
    }
    group.add(this.poles(stops, matrices));
    this.group = group;
    this.scene.add(group);
  }

  /**
   * The poles in one mesh: their signs side by side on one texture.
   * @param {readonly DrawnStop[]} stops @param {readonly THREE.Matrix4[]} matrices
   */
  poles(stops, matrices) {
    const signs = stops.map((stop) => linesPole(stop.badges));
    const { width, height } = signs[0];
    const columns = Math.min(signs.length, Math.floor(2048 / width)),
      rows = Math.ceil(signs.length / columns);
    const atlas = document.createElement('canvas');
    atlas.width = columns * width;
    atlas.height = rows * height;
    const g = /** @type {CanvasRenderingContext2D} */ (atlas.getContext('2d'));
    /** @type {number[]} */
    const position = [];
    /** @type {number[]} */
    const normal = [];
    /** @type {number[]} */
    const uv = [];
    /** @type {number[]} */
    const index = [];
    const faces = this.geometry.pole((3.4 * width) / height);
    signs.forEach((sign, k) => {
      const column = k % columns,
        row = Math.floor(k / columns);
      g.drawImage(sign, column * width, row * height);
      for (const face of faces) {
        const plane = face.clone().applyMatrix4(matrices[k]);
        const first = position.length / 3;
        position.push(...plane.attributes.position.array);
        normal.push(...plane.attributes.normal.array);
        const corners = plane.attributes.uv.array;
        for (let c = 0; c < corners.length; c += 2)
          uv.push((column + corners[c]) / columns, 1 - (row + 1 - corners[c + 1]) / rows);
        if (plane.index) for (const i of plane.index.array) index.push(first + i);
      }
    });
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geometry.setIndex(index);
    this.poleMaterial = signMaterial(pixelTexture(atlas), 0.5, THREE.FrontSide);
    return new THREE.Mesh(geometry, this.poleMaterial);
  }

  clear() {
    if (!this.group) return;
    this.scene.remove(this.group);
    for (const child of this.group.children) {
      // the shelters share their geometry, the poles have their own
      if (child instanceof THREE.InstancedMesh) child.dispose();
      else if (child instanceof THREE.Mesh) child.geometry.dispose();
    }
    this.poleMaterial?.map?.dispose();
    this.poleMaterial?.dispose();
    this.group = null;
  }
}

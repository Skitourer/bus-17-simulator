// @ts-check
/**
 * World tiles in the scene (#12): every tile has a light ground, always drawn when its detailed layers are
 * not; the detailed layers (5 m ground, streets, trees, buildings) are built as the bus comes near, a few
 * milliseconds per frame, shown by distance and freed once the bus is far (tiling.js).
 */
import * as THREE from 'three';
import { buildOrder, nearestDistance, tileLevels } from './tiling.js';

/**
 * @typedef {object} TileLayers
 * @property {THREE.Object3D} fineGround @property {THREE.Object3D} streets
 * @property {THREE.Object3D} trees @property {THREE.Object3D} buildings
 * @property {THREE.Object3D} roadside road signs and parked cars (#80)
 */

/** @param {THREE.Object3D} object */
function dispose(object) {
  object.traverse((child) => {
    const mesh = /** @type {THREE.Mesh} */ (child);
    if (!mesh.geometry) return;
    mesh.geometry.dispose();
    for (const material of [mesh.material].flat()) material.dispose(); // textures are shared: kept
  });
}

export class TileSet {
  /**
   * @param {THREE.Scene} scene
   * @param {{key: string, rect: import('./tiling.js').Rect}[]} tiles
   * @param {(key: string) => THREE.Object3D} light light ground of a tile, built at once for all tiles
   * @param {(key: string) => TileLayers} build detailed layers of a tile
   * @param {import('../settings/settings.js').Settings['tiles']} params
   */
  constructor(scene, tiles, light, build, params) {
    this.scene = scene;
    this.tiles = tiles;
    this.build = build;
    this.makeLight = light;
    this.p = params;
    /** @type {Map<string, THREE.Object3D>} */
    this.light = new Map(tiles.map((t) => [t.key, light(t.key)]));
    for (const ground of this.light.values()) scene.add(ground);
    /** @type {Map<string, TileLayers>} */
    this.built = new Map();
  }

  /**
   * Build the tiles near the vehicles within `budget` ms (at least one), free the far ones, and show each
   * layer by the distance to the nearest vehicle (#51).
   * @param {readonly import('./tiling.js').Point[]} points positions of the vehicles (m) @param {number} budget milliseconds
   */
  update(points, budget) {
    const start = performance.now();
    for (const key of buildOrder(this.tiles, new Set(this.built.keys()), points, this.p)) {
      const layers = this.build(key);
      for (const layer of Object.values(layers)) this.scene.add(layer);
      this.built.set(key, layers);
      if (performance.now() - start > budget) break;
    }
    for (const { key, rect } of this.tiles) {
      const levels = tileLevels(nearestDistance(rect, points), this.p);
      const layers = this.built.get(key);
      if (layers && !levels.keep) {
        for (const layer of Object.values(layers)) {
          this.scene.remove(layer);
          dispose(layer);
        }
        this.built.delete(key);
      }
      const fine = Boolean(layers && levels.keep && levels.fineGround);
      /** @type {THREE.Object3D} */ (this.light.get(key)).visible = !fine;
      if (!layers || !levels.keep) continue;
      layers.fineGround.visible = fine;
      layers.streets.visible = levels.streets;
      layers.trees.visible = levels.trees;
      layers.roadside.visible = levels.roadside;
    }
  }

  /**
   * A tile loaded on the way (#149): its light ground at once, its detailed layers by distance like the others.
   * @param {string} key @param {import('./tiling.js').Rect} rect
   */
  add(key, rect) {
    if (this.light.has(key)) return;
    const ground = this.makeLight(key);
    this.scene.add(ground);
    this.light.set(key, ground);
    this.tiles.push({ key, rect });
  }

  /**
   * Forget a tile loaded on the way, once far (#149).
   * @param {string} key
   */
  remove(key) {
    const ground = this.light.get(key);
    if (!ground) return;
    for (const object of [ground, ...Object.values(this.built.get(key) ?? {})]) {
      this.scene.remove(object);
      dispose(object);
    }
    this.light.delete(key);
    this.built.delete(key);
    this.tiles = this.tiles.filter((t) => t.key !== key);
  }

  /** Number of tiles with their detailed layers built, for the debug panel. */
  get count() {
    return this.built.size;
  }
}
